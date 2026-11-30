import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, Repository } from 'typeorm';
import type { PgBoss } from 'pg-boss';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { DomainExceptionFilter } from '../src/common/filters/domain-exception.filter';
import { ValidationExceptionFilter } from '../src/common/filters/validation-exception.filter';
import { cleanAllTables } from '../src/test/create-test-data-source';
import { Video, VideoStatus } from '../src/videos/entities/video.entity';
import { PG_BOSS } from '../src/queue/queue.constants';
import { PROCESS_VIDEO_JOB } from '../src/videos/videos.constants';

const TUS_RESUMABLE = '1.0.0';

describe('POST /videos/upload (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let videoRepository: Repository<Video>;
  let boss: PgBoss;
  let accessToken: string;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(
      new DomainExceptionFilter(),
      new ValidationExceptionFilter(),
    );
    await app.init();

    dataSource = moduleFixture.get(DataSource);
    videoRepository = dataSource.getRepository(Video);
    boss = moduleFixture.get(PG_BOSS);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await cleanAllTables(dataSource);

    const email = `upload-${Date.now()}-${Math.random()}@example.com`;
    const password = 'password123';
    const authService = app.get(AuthService);
    const mailServiceInstance = (authService as any).mailService;
    let capturedToken = '';
    jest
      .spyOn(mailServiceInstance, 'sendConfirmationEmail')
      .mockImplementationOnce(async (_e: string, _n: string, t: string) => {
        capturedToken = t;
      });

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password });
    await request(app.getHttpServer())
      .get('/auth/confirm-email')
      .query({ token: capturedToken });
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password });
    accessToken = loginRes.body.access_token;
  });

  it('creates a draft Video owned by the authenticated user on upload create', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/videos/upload')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Tus-Resumable', TUS_RESUMABLE)
      .set('Upload-Length', '1024')
      .expect(201);

    const videos = await videoRepository.find();
    expect(videos).toHaveLength(1);
    expect(videos[0].status).toBe(VideoStatus.DRAFT);
    // Surfaced for the frontend (phase-03-videos-frontend/OQ-1): the tus
    // protocol's own 201 only carries `Location` (whose last segment is
    // `storageKey`, not `Video.id`); `X-Video-Id` lets the upload client
    // navigate straight to `/videos/:id` without a lookup-by-storageKey
    // endpoint that doesn't otherwise exist.
    expect(createRes.headers['x-video-id']).toBe(videos[0].id);
  });

  it('returns 413 UPLOAD_SIZE_EXCEEDED when Upload-Length exceeds 10GB', async () => {
    const elevenGb = 11 * 1024 * 1024 * 1024;

    await request(app.getHttpServer())
      .post('/videos/upload')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Tus-Resumable', TUS_RESUMABLE)
      .set('Upload-Length', String(elevenGb))
      .expect(413);

    const videos = await videoRepository.find();
    expect(videos).toHaveLength(0);
  });

  it('returns 401 without an Authorization header', async () => {
    await request(app.getHttpServer())
      .post('/videos/upload')
      .set('Tus-Resumable', TUS_RESUMABLE)
      .set('Upload-Length', '1024')
      .expect(401);
  });

  it('enqueues a process-video job with the correct videoId on upload finish', async () => {
    const payload = Buffer.from('fake-video-bytes');
    const sendSpy = jest.spyOn(boss, 'send');

    const createRes = await request(app.getHttpServer())
      .post('/videos/upload')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Tus-Resumable', TUS_RESUMABLE)
      .set('Upload-Length', String(payload.length))
      .expect(201);

    const location: string = createRes.headers.location;
    const uploadId = location.split('/').pop()!;

    await request(app.getHttpServer())
      .patch(`/videos/upload/${uploadId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Tus-Resumable', TUS_RESUMABLE)
      .set('Upload-Offset', '0')
      .set('Content-Type', 'application/offset+octet-stream')
      .send(payload)
      .expect(204);

    const video = await videoRepository.findOneByOrFail({
      storageKey: uploadId,
    });

    expect(sendSpy).toHaveBeenCalledWith(PROCESS_VIDEO_JOB, {
      videoId: video.id,
    });
  });
});
