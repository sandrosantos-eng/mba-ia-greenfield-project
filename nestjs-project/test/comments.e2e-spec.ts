import { randomUUID } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { DomainExceptionFilter } from '../src/common/filters/domain-exception.filter';
import { ValidationExceptionFilter } from '../src/common/filters/validation-exception.filter';
import { cleanAllTables } from '../src/test/create-test-data-source';
import { Video, VideoStatus } from '../src/videos/entities/video.entity';

describe('Comments (e2e, phase-06-social-interactions)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let videoRepository: Repository<Video>;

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
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await cleanAllTables(dataSource);
  });

  async function seedVideo(overrides: Partial<Video> = {}): Promise<Video> {
    return videoRepository.save(
      videoRepository.create({
        userId: randomUUID(),
        originalFilename: 'movie.mp4',
        storageKey: randomUUID(),
        status: VideoStatus.READY,
        ...overrides,
      }),
    );
  }

  let userCounter = 0;
  async function registerAndLogin(): Promise<{
    accessToken: string;
    userId: string;
  }> {
    const authService = app.get(AuthService);
    const mailServiceInstance = (authService as any).mailService;
    let capturedToken = '';
    jest
      .spyOn(mailServiceInstance, 'sendConfirmationEmail')
      .mockImplementationOnce(async (_e: string, _n: string, t: string) => {
        capturedToken = t;
      });

    const email = `commenter_${++userCounter}@example.com`;
    const password = 'password123';
    const registerRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password });

    await request(app.getHttpServer())
      .get('/auth/confirm-email')
      .query({ token: capturedToken });

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password });

    return {
      accessToken: loginRes.body.access_token,
      userId: registerRes.body.id,
    };
  }

  describe('POST /videos/:id/comments', () => {
    it('creates a top-level comment', async () => {
      const { accessToken, userId } = await registerAndLogin();
      const video = await seedVideo();

      const res = await request(app.getHttpServer())
        .post(`/videos/${video.id}/comments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ content: 'Great video!' })
        .expect(201);

      expect(res.body).toMatchObject({
        videoId: video.id,
        userId,
        parentId: null,
        content: 'Great video!',
        likesCount: 0,
        dislikesCount: 0,
      });
    });

    it('creates a reply when parentId is provided', async () => {
      const { accessToken } = await registerAndLogin();
      const video = await seedVideo();

      const parent = await request(app.getHttpServer())
        .post(`/videos/${video.id}/comments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ content: 'Top-level' })
        .expect(201);

      const reply = await request(app.getHttpServer())
        .post(`/videos/${video.id}/comments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ content: 'A reply', parentId: parent.body.id })
        .expect(201);

      expect(reply.body.parentId).toBe(parent.body.id);
    });

    it('returns 404 VIDEO_NOT_FOUND for a non-existent video', async () => {
      const { accessToken } = await registerAndLogin();

      const res = await request(app.getHttpServer())
        .post(`/videos/${randomUUID()}/comments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ content: 'hi' })
        .expect(404);

      expect(res.body.error).toBe('VIDEO_NOT_FOUND');
    });

    it('returns 400 INVALID_COMMENT_PARENT when the parent belongs to another video', async () => {
      const { accessToken } = await registerAndLogin();
      const videoA = await seedVideo();
      const videoB = await seedVideo();

      const parent = await request(app.getHttpServer())
        .post(`/videos/${videoA.id}/comments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ content: 'on video A' })
        .expect(201);

      const res = await request(app.getHttpServer())
        .post(`/videos/${videoB.id}/comments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ content: 'cross-video reply', parentId: parent.body.id })
        .expect(400);

      expect(res.body.error).toBe('INVALID_COMMENT_PARENT');
    });

    it('requires authentication', async () => {
      const video = await seedVideo();

      await request(app.getHttpServer())
        .post(`/videos/${video.id}/comments`)
        .send({ content: 'hi' })
        .expect(401);
    });
  });

  describe('GET /videos/:id/comments', () => {
    it('lists comments ordered by creation date, with reaction counts, anonymously', async () => {
      const { accessToken } = await registerAndLogin();
      const video = await seedVideo();

      const first = await request(app.getHttpServer())
        .post(`/videos/${video.id}/comments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ content: 'First' })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/videos/${video.id}/comments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ content: 'Second' })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/comments/${first.body.id}/reactions`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ type: 'like' })
        .expect(204);

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}/comments`)
        .expect(200);

      expect(res.body).toHaveLength(2);
      expect(res.body[0].content).toBe('First');
      expect(res.body[0].likesCount).toBe(1);
      expect(res.body[1].content).toBe('Second');
    });

    it('returns 404 for a non-existent video', async () => {
      await request(app.getHttpServer())
        .get(`/videos/${randomUUID()}/comments`)
        .expect(404);
    });
  });
});
