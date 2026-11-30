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

describe('Video reactions (e2e, phase-06-social-interactions)', () => {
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
  async function registerAndLogin(): Promise<{ accessToken: string }> {
    const authService = app.get(AuthService);
    const mailServiceInstance = (authService as any).mailService;
    let capturedToken = '';
    jest
      .spyOn(mailServiceInstance, 'sendConfirmationEmail')
      .mockImplementationOnce(async (_e: string, _n: string, t: string) => {
        capturedToken = t;
      });

    const email = `reactor_${++userCounter}@example.com`;
    const password = 'password123';
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password });

    await request(app.getHttpServer())
      .get('/auth/confirm-email')
      .query({ token: capturedToken });

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password });

    return { accessToken: loginRes.body.access_token };
  }

  describe('POST /videos/:id/reactions', () => {
    it('requires authentication', async () => {
      const video = await seedVideo();

      await request(app.getHttpServer())
        .post(`/videos/${video.id}/reactions`)
        .send({ type: 'like' })
        .expect(401);
    });

    it('returns 404 for a non-existent video', async () => {
      const { accessToken } = await registerAndLogin();

      const res = await request(app.getHttpServer())
        .post(`/videos/${randomUUID()}/reactions`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ type: 'like' })
        .expect(404);

      expect(res.body.error).toBe('VIDEO_NOT_FOUND');
    });

    it('rejects an invalid reaction type', async () => {
      const { accessToken } = await registerAndLogin();
      const video = await seedVideo();

      await request(app.getHttpServer())
        .post(`/videos/${video.id}/reactions`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ type: 'love' })
        .expect(400);
    });

    it('toggles like on/off and reflects counts on GET /videos/:id and GET /videos/:id/my-reaction', async () => {
      const { accessToken } = await registerAndLogin();
      const video = await seedVideo();

      await request(app.getHttpServer())
        .post(`/videos/${video.id}/reactions`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ type: 'like' })
        .expect(204);

      const afterLike = await request(app.getHttpServer())
        .get(`/videos/${video.id}`)
        .expect(200);
      expect(afterLike.body.likesCount).toBe(1);
      expect(afterLike.body.dislikesCount).toBe(0);

      const myReaction = await request(app.getHttpServer())
        .get(`/videos/${video.id}/my-reaction`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(myReaction.body.type).toBe('like');

      // Switching to dislike.
      await request(app.getHttpServer())
        .post(`/videos/${video.id}/reactions`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ type: 'dislike' })
        .expect(204);

      const afterSwitch = await request(app.getHttpServer())
        .get(`/videos/${video.id}`)
        .expect(200);
      expect(afterSwitch.body.likesCount).toBe(0);
      expect(afterSwitch.body.dislikesCount).toBe(1);

      // Toggling the same type off.
      await request(app.getHttpServer())
        .post(`/videos/${video.id}/reactions`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ type: 'dislike' })
        .expect(204);

      const afterToggleOff = await request(app.getHttpServer())
        .get(`/videos/${video.id}`)
        .expect(200);
      expect(afterToggleOff.body.likesCount).toBe(0);
      expect(afterToggleOff.body.dislikesCount).toBe(0);

      const myReactionAfter = await request(app.getHttpServer())
        .get(`/videos/${video.id}/my-reaction`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(myReactionAfter.body.type).toBeNull();
    });
  });

  describe('GET /videos/:id/my-reaction', () => {
    it('requires authentication', async () => {
      const video = await seedVideo();

      await request(app.getHttpServer())
        .get(`/videos/${video.id}/my-reaction`)
        .expect(401);
    });

    it('returns null when the user has not reacted', async () => {
      const { accessToken } = await registerAndLogin();
      const video = await seedVideo();

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}/my-reaction`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.type).toBeNull();
    });
  });
});
