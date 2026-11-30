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
import { Category } from '../src/categories/entities/category.entity';
import { Channel } from '../src/channels/entities/channel.entity';
import { User } from '../src/users/entities/user.entity';
import {
  Video,
  VideoStatus,
  VideoVisibility,
} from '../src/videos/entities/video.entity';

describe('Videos (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let videoRepository: Repository<Video>;
  let categoryRepository: Repository<Category>;
  let channelRepository: Repository<Channel>;
  let userRepository: Repository<User>;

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
    categoryRepository = dataSource.getRepository(Category);
    channelRepository = dataSource.getRepository(Channel);
    userRepository = dataSource.getRepository(User);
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

  // Seeds a user + channel directly via repositories (bypasses the
  // `/auth/register` HTTP endpoint and its rate limiter — this test only
  // needs a real `user_id` to satisfy the `channels.user_id` FK, not a
  // usable session).
  async function seedUserWithChannel(
    overrides: Partial<Channel> = {},
  ): Promise<{ userId: string; channel: Channel }> {
    const user = await userRepository.save(
      userRepository.create({
        email: `channel_owner_${randomUUID()}@example.com`,
        password: 'hashed',
        is_confirmed: true,
      }),
    );
    const channel = await channelRepository.save(
      channelRepository.create({
        name: 'My Channel',
        nickname: `channel_${randomUUID().slice(0, 8)}`,
        user_id: user.id,
        ...overrides,
      }),
    );
    return { userId: user.id, channel };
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

    const email = `video_owner_${++userCounter}@example.com`;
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

  describe('GET /videos/:id', () => {
    it('returns 404 with VIDEO_NOT_FOUND for a non-existent id', async () => {
      const res = await request(app.getHttpServer())
        .get(`/videos/${randomUUID()}`)
        .expect(404);

      expect(res.body.error).toBe('VIDEO_NOT_FOUND');
    });

    it('returns 200 with video status for an existing video', async () => {
      const video = await seedVideo({ status: VideoStatus.DRAFT });

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}`)
        .expect(200);

      expect(res.body.id).toBe(video.id);
      expect(res.body.status).toBe('draft');
      expect(res.body.originalFilename).toBe('movie.mp4');
    });

    it('does not require authentication', async () => {
      const video = await seedVideo();

      await request(app.getHttpServer()).get(`/videos/${video.id}`).expect(200);
    });

    it('includes viewsCount defaulting to 0 and a null channel when the owner has none', async () => {
      const video = await seedVideo();

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}`)
        .expect(200);

      expect(res.body.viewsCount).toBe(0);
      expect(res.body.channel).toBeNull();
    });

    it('includes the owner channel info when one exists', async () => {
      const { userId, channel } = await seedUserWithChannel({
        name: 'Cool Channel',
        nickname: 'cool-channel',
      });
      const video = await seedVideo({ userId });

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}`)
        .expect(200);

      expect(res.body.channel).toEqual({
        id: channel.id,
        name: 'Cool Channel',
        nickname: 'cool-channel',
      });
    });
  });

  describe('GET /videos/:id/stream', () => {
    it('redirects (302) with a signed Location header when ready', async () => {
      const video = await seedVideo({ status: VideoStatus.READY });

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}/stream`)
        .expect(302);

      expect(res.headers.location).toBeDefined();
      expect(res.headers.location).toContain(video.storageKey);
    });

    it('increments viewsCount on each stream request', async () => {
      const video = await seedVideo({ status: VideoStatus.READY });

      await request(app.getHttpServer())
        .get(`/videos/${video.id}/stream`)
        .expect(302);
      await request(app.getHttpServer())
        .get(`/videos/${video.id}/stream`)
        .expect(302);

      const updated = await videoRepository.findOneBy({ id: video.id });
      expect(updated?.viewsCount).toBe(2);
    });

    it('returns 409 with VIDEO_NOT_READY while processing', async () => {
      const video = await seedVideo({ status: VideoStatus.PROCESSING });

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}/stream`)
        .expect(409);

      expect(res.body.error).toBe('VIDEO_NOT_READY');
    });

    it('returns 409 with VIDEO_NOT_READY while draft', async () => {
      const video = await seedVideo({ status: VideoStatus.DRAFT });

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}/stream`)
        .expect(409);

      expect(res.body.error).toBe('VIDEO_NOT_READY');
    });

    it('returns 422 with VIDEO_PROCESSING_FAILED when failed', async () => {
      const video = await seedVideo({
        status: VideoStatus.FAILED,
        failureReason: 'ffmpeg exploded',
      });

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}/stream`)
        .expect(422);

      expect(res.body.error).toBe('VIDEO_PROCESSING_FAILED');
    });

    it('returns 404 with VIDEO_NOT_FOUND for a non-existent id', async () => {
      const res = await request(app.getHttpServer())
        .get(`/videos/${randomUUID()}/stream`)
        .expect(404);

      expect(res.body.error).toBe('VIDEO_NOT_FOUND');
    });
  });

  describe('GET /videos/:id/download', () => {
    it('redirects (302) with a signed Location header when ready', async () => {
      const video = await seedVideo({ status: VideoStatus.READY });

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}/download`)
        .expect(302);

      expect(res.headers.location).toBeDefined();
    });

    it('returns 422 with VIDEO_PROCESSING_FAILED when failed', async () => {
      const video = await seedVideo({ status: VideoStatus.FAILED });

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}/download`)
        .expect(422);

      expect(res.body.error).toBe('VIDEO_PROCESSING_FAILED');
    });
  });

  describe('Anonymous access', () => {
    it('does not require authentication on any of the three endpoints', async () => {
      const ready = await seedVideo({ status: VideoStatus.READY });
      const processing = await seedVideo({ status: VideoStatus.PROCESSING });

      const statusRes = await request(app.getHttpServer()).get(
        `/videos/${ready.id}`,
      );
      const streamRes = await request(app.getHttpServer()).get(
        `/videos/${ready.id}/stream`,
      );
      const processingStreamRes = await request(app.getHttpServer()).get(
        `/videos/${processing.id}/stream`,
      );
      const downloadRes = await request(app.getHttpServer()).get(
        `/videos/${ready.id}/download`,
      );

      expect(statusRes.status).not.toBe(401);
      expect(streamRes.status).not.toBe(401);
      expect(processingStreamRes.status).not.toBe(401);
      expect(downloadRes.status).not.toBe(401);
    });
  });

  describe('PATCH /videos/:id', () => {
    it('updates title/description/visibility for the owner', async () => {
      const { accessToken, userId } = await registerAndLogin();
      const video = await seedVideo({ userId });

      const res = await request(app.getHttpServer())
        .patch(`/videos/${video.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'My Title',
          description: 'Desc',
          visibility: 'unlisted',
        })
        .expect(200);

      expect(res.body.title).toBe('My Title');
      expect(res.body.description).toBe('Desc');
      expect(res.body.visibility).toBe('unlisted');
    });

    it('validates categoryId exists', async () => {
      const { accessToken, userId } = await registerAndLogin();
      const video = await seedVideo({ userId });

      const res = await request(app.getHttpServer())
        .patch(`/videos/${video.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ categoryId: randomUUID() })
        .expect(404);

      expect(res.body.error).toBe('CATEGORY_NOT_FOUND');
    });

    it('accepts a valid categoryId', async () => {
      const { accessToken, userId } = await registerAndLogin();
      const video = await seedVideo({ userId });
      const category = await categoryRepository.save(
        categoryRepository.create({
          name: `Cat-${randomUUID()}`,
          slug: `cat-${randomUUID()}`,
        }),
      );

      const res = await request(app.getHttpServer())
        .patch(`/videos/${video.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ categoryId: category.id })
        .expect(200);

      expect(res.body.categoryId).toBe(category.id);
    });

    it('returns 403 VIDEO_FORBIDDEN for a non-owner', async () => {
      const { accessToken } = await registerAndLogin();
      const video = await seedVideo({ userId: randomUUID() });

      const res = await request(app.getHttpServer())
        .patch(`/videos/${video.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ title: 'Hacked' })
        .expect(403);

      expect(res.body.error).toBe('VIDEO_FORBIDDEN');
    });

    it('returns 401 without authentication', async () => {
      const video = await seedVideo();

      await request(app.getHttpServer())
        .patch(`/videos/${video.id}`)
        .send({ title: 'x' })
        .expect(401);
    });
  });

  describe('POST /videos/:id/publish', () => {
    it('publishes a ready, titled video', async () => {
      const { accessToken, userId } = await registerAndLogin();
      const video = await seedVideo({
        userId,
        status: VideoStatus.READY,
        title: 'Title',
      });

      const res = await request(app.getHttpServer())
        .post(`/videos/${video.id}/publish`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.publishedAt).not.toBeNull();
    });

    it('returns 409 VIDEO_NOT_PUBLISHABLE when not ready', async () => {
      const { accessToken, userId } = await registerAndLogin();
      const video = await seedVideo({
        userId,
        status: VideoStatus.PROCESSING,
        title: 'Title',
      });

      const res = await request(app.getHttpServer())
        .post(`/videos/${video.id}/publish`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(409);

      expect(res.body.error).toBe('VIDEO_NOT_PUBLISHABLE');
    });

    it('returns 409 VIDEO_NOT_PUBLISHABLE when there is no title', async () => {
      const { accessToken, userId } = await registerAndLogin();
      const video = await seedVideo({ userId, status: VideoStatus.READY });

      const res = await request(app.getHttpServer())
        .post(`/videos/${video.id}/publish`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(409);

      expect(res.body.error).toBe('VIDEO_NOT_PUBLISHABLE');
    });

    it('returns 403 VIDEO_FORBIDDEN for a non-owner', async () => {
      const { accessToken } = await registerAndLogin();
      const video = await seedVideo({
        userId: randomUUID(),
        status: VideoStatus.READY,
        title: 'Title',
      });

      await request(app.getHttpServer())
        .post(`/videos/${video.id}/publish`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);
    });
  });

  describe('POST /videos/:id/thumbnail', () => {
    it('returns 400 INVALID_THUMBNAIL_FILE for a non-image file', async () => {
      const { accessToken, userId } = await registerAndLogin();
      const video = await seedVideo({ userId });

      const res = await request(app.getHttpServer())
        .post(`/videos/${video.id}/thumbnail`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', Buffer.from('not an image'), {
          filename: 'file.txt',
          contentType: 'text/plain',
        })
        .expect(400);

      expect(res.body.error).toBe('INVALID_THUMBNAIL_FILE');
    });

    it('returns 403 VIDEO_FORBIDDEN for a non-owner', async () => {
      const { accessToken } = await registerAndLogin();
      const video = await seedVideo({ userId: randomUUID() });

      await request(app.getHttpServer())
        .post(`/videos/${video.id}/thumbnail`)
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('file', Buffer.from('fake-png-bytes'), {
          filename: 'thumb.png',
          contentType: 'image/png',
        })
        .expect(403);
    });

    it('returns 401 without authentication', async () => {
      const video = await seedVideo();

      await request(app.getHttpServer())
        .post(`/videos/${video.id}/thumbnail`)
        .attach('file', Buffer.from('fake-png-bytes'), {
          filename: 'thumb.png',
          contentType: 'image/png',
        })
        .expect(401);
    });
  });

  describe('GET /videos/:id/suggestions', () => {
    it('returns 404 with VIDEO_NOT_FOUND for a non-existent id', async () => {
      const res = await request(app.getHttpServer())
        .get(`/videos/${randomUUID()}/suggestions`)
        .expect(404);

      expect(res.body.error).toBe('VIDEO_NOT_FOUND');
    });

    it('returns same-category published public videos, excluding the current one and unlisted/unpublished ones', async () => {
      const uniqueSuffix = randomUUID();
      const category = await categoryRepository.save(
        categoryRepository.create({
          name: `Cat ${uniqueSuffix}`,
          slug: `cat-${uniqueSuffix}`,
        }),
      );
      const video = await seedVideo({
        categoryId: category.id,
        visibility: VideoVisibility.PUBLIC,
        publishedAt: new Date(),
      });
      const sameCategoryPublished = await seedVideo({
        categoryId: category.id,
        visibility: VideoVisibility.PUBLIC,
        publishedAt: new Date(),
        title: 'Same category published',
      });
      await seedVideo({
        categoryId: category.id,
        visibility: VideoVisibility.UNLISTED,
        publishedAt: new Date(),
        title: 'Same category but unlisted',
      });
      await seedVideo({
        categoryId: category.id,
        visibility: VideoVisibility.PUBLIC,
        publishedAt: null,
        title: 'Same category but unpublished',
      });

      const res = await request(app.getHttpServer())
        .get(`/videos/${video.id}/suggestions`)
        .expect(200);

      expect(res.body).toEqual([
        expect.objectContaining({ id: sameCategoryPublished.id }),
      ]);
    });

    it('does not require authentication', async () => {
      const video = await seedVideo();

      await request(app.getHttpServer())
        .get(`/videos/${video.id}/suggestions`)
        .expect(200);
    });
  });
});
