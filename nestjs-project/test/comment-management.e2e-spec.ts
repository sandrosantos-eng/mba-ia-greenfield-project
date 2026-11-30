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

/**
 * Split from `comments.e2e-spec.ts` (separate file = separate app instance =
 * separate `ThrottlerGuard` counters, per phase-05-video-viewing's rate
 * limiting gotcha) — `DELETE /comments/:id` and `POST /comments/:id/reactions`
 * each needed their own `POST /videos/:id/comments` fixture setup, which
 * would have pushed the shared file over the per-route request limit.
 */
describe('Comment deletion & reactions (e2e, phase-06-social-interactions)', () => {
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

    const email = `comment_manager_${++userCounter}@example.com`;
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

  describe('DELETE /comments/:id', () => {
    it('deletes an owned comment', async () => {
      const { accessToken } = await registerAndLogin();
      const video = await seedVideo();

      const created = await request(app.getHttpServer())
        .post(`/videos/${video.id}/comments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ content: 'to delete' })
        .expect(201);

      await request(app.getHttpServer())
        .delete(`/comments/${created.body.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      const list = await request(app.getHttpServer())
        .get(`/videos/${video.id}/comments`)
        .expect(200);
      expect(list.body).toHaveLength(0);
    });

    it('returns 403 COMMENT_FORBIDDEN for a non-owner', async () => {
      const owner = await registerAndLogin();
      const other = await registerAndLogin();
      const video = await seedVideo();

      const created = await request(app.getHttpServer())
        .post(`/videos/${video.id}/comments`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ content: 'mine' })
        .expect(201);

      await request(app.getHttpServer())
        .delete(`/comments/${created.body.id}`)
        .set('Authorization', `Bearer ${other.accessToken}`)
        .expect(403);
    });

    it('returns 404 for a non-existent comment', async () => {
      const { accessToken } = await registerAndLogin();

      await request(app.getHttpServer())
        .delete(`/comments/${randomUUID()}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(404);
    });

    it('requires authentication', async () => {
      await request(app.getHttpServer())
        .delete(`/comments/${randomUUID()}`)
        .expect(401);
    });
  });

  describe('POST /comments/:id/reactions', () => {
    it('toggles a reaction and reflects counts on the comments list', async () => {
      const { accessToken } = await registerAndLogin();
      const video = await seedVideo();

      const comment = await request(app.getHttpServer())
        .post(`/videos/${video.id}/comments`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ content: 'react to me' })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/comments/${comment.body.id}/reactions`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ type: 'dislike' })
        .expect(204);

      const list = await request(app.getHttpServer())
        .get(`/videos/${video.id}/comments`)
        .expect(200);
      expect(list.body[0].dislikesCount).toBe(1);
      expect(list.body[0].likesCount).toBe(0);
    });

    it('requires authentication', async () => {
      await request(app.getHttpServer())
        .post(`/comments/${randomUUID()}/reactions`)
        .send({ type: 'like' })
        .expect(401);
    });
  });
});
