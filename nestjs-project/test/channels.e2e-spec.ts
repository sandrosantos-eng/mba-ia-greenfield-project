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
import { Channel } from '../src/channels/entities/channel.entity';
import { User } from '../src/users/entities/user.entity';
import {
  Video,
  VideoStatus,
  VideoVisibility,
} from '../src/videos/entities/video.entity';

describe('Channels (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let channelRepository: Repository<Channel>;
  let videoRepository: Repository<Video>;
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
    channelRepository = dataSource.getRepository(Channel);
    videoRepository = dataSource.getRepository(Video);
    userRepository = dataSource.getRepository(User);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await cleanAllTables(dataSource);
  });

  let userCounter = 0;
  async function registerAndLogin(): Promise<{
    accessToken: string;
    userId: string;
    channel: Channel;
  }> {
    const authService = app.get(AuthService);
    const mailServiceInstance = (authService as any).mailService;
    let capturedToken = '';
    jest
      .spyOn(mailServiceInstance, 'sendConfirmationEmail')
      .mockImplementationOnce(async (_e: string, _n: string, t: string) => {
        capturedToken = t;
      });

    const email = `channel_owner_${++userCounter}@example.com`;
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

    const channel = await channelRepository.findOneByOrFail({
      user_id: registerRes.body.id,
    });

    return {
      accessToken: loginRes.body.access_token,
      userId: registerRes.body.id,
      channel,
    };
  }

  // Seeds a user + channel directly via repositories (bypasses the
  // `/auth/register` HTTP endpoint and its rate limiter — phase-05-video-viewing's
  // gotcha) — used when a test only needs a target channel owner, not a
  // usable session.
  async function seedUserWithChannel(
    overrides: Partial<Channel> = {},
  ): Promise<Channel> {
    const user = await userRepository.save(
      userRepository.create({
        email: `subscription_target_${randomUUID()}@example.com`,
        password: 'hashed',
        is_confirmed: true,
      }),
    );
    return channelRepository.save(
      channelRepository.create({
        name: 'Target Channel',
        nickname: `target_${randomUUID().slice(0, 8)}`,
        user_id: user.id,
        ...overrides,
      }),
    );
  }

  describe('GET /channels/me', () => {
    it('returns the authenticated user own channel', async () => {
      const { accessToken, channel } = await registerAndLogin();

      const res = await request(app.getHttpServer())
        .get('/channels/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.id).toBe(channel.id);
      expect(res.body.nickname).toBe(channel.nickname);
    });

    it('returns 401 without authentication', async () => {
      await request(app.getHttpServer()).get('/channels/me').expect(401);
    });
  });

  describe('GET /channels/me/videos', () => {
    it('returns every owned video regardless of visibility/publish state', async () => {
      const { accessToken, userId } = await registerAndLogin();
      await videoRepository.save(
        videoRepository.create({
          userId,
          originalFilename: 'a.mp4',
          storageKey: randomUUID(),
          status: VideoStatus.DRAFT,
          visibility: VideoVisibility.UNLISTED,
        }),
      );
      await videoRepository.save(
        videoRepository.create({
          userId,
          originalFilename: 'b.mp4',
          storageKey: randomUUID(),
          status: VideoStatus.READY,
          title: 'Published',
          publishedAt: new Date(),
        }),
      );

      const res = await request(app.getHttpServer())
        .get('/channels/me/videos')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body).toHaveLength(2);
    });

    it('returns 401 without authentication', async () => {
      await request(app.getHttpServer()).get('/channels/me/videos').expect(401);
    });
  });

  describe('PATCH /channels/me', () => {
    it('updates name/description', async () => {
      const { accessToken } = await registerAndLogin();

      const res = await request(app.getHttpServer())
        .patch('/channels/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ name: 'New Name', description: 'New description' })
        .expect(200);

      expect(res.body.name).toBe('New Name');
      expect(res.body.description).toBe('New description');
    });

    it('updates nickname when available', async () => {
      const { accessToken } = await registerAndLogin();
      const newNickname = `nick_${randomUUID().slice(0, 8)}`;

      const res = await request(app.getHttpServer())
        .patch('/channels/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ nickname: newNickname })
        .expect(200);

      expect(res.body.nickname).toBe(newNickname);
    });

    it('returns 409 CHANNEL_NICKNAME_TAKEN when the nickname is already in use', async () => {
      const first = await registerAndLogin();
      const second = await registerAndLogin();

      const res = await request(app.getHttpServer())
        .patch('/channels/me')
        .set('Authorization', `Bearer ${second.accessToken}`)
        .send({ nickname: first.channel.nickname })
        .expect(409);

      expect(res.body.error).toBe('CHANNEL_NICKNAME_TAKEN');
    });

    it('returns 401 without authentication', async () => {
      await request(app.getHttpServer())
        .patch('/channels/me')
        .send({ name: 'x' })
        .expect(401);
    });
  });

  describe('GET /channels/:nickname', () => {
    it('returns channel info and only public+published videos, anonymously', async () => {
      const { userId, channel } = await registerAndLogin();
      await videoRepository.save(
        videoRepository.create({
          userId,
          originalFilename: 'public-published.mp4',
          storageKey: randomUUID(),
          status: VideoStatus.READY,
          title: 'Public Published',
          visibility: VideoVisibility.PUBLIC,
          publishedAt: new Date(),
        }),
      );
      await videoRepository.save(
        videoRepository.create({
          userId,
          originalFilename: 'draft.mp4',
          storageKey: randomUUID(),
          status: VideoStatus.DRAFT,
          visibility: VideoVisibility.PUBLIC,
        }),
      );
      await videoRepository.save(
        videoRepository.create({
          userId,
          originalFilename: 'unlisted-published.mp4',
          storageKey: randomUUID(),
          status: VideoStatus.READY,
          title: 'Unlisted',
          visibility: VideoVisibility.UNLISTED,
          publishedAt: new Date(),
        }),
      );

      const res = await request(app.getHttpServer())
        .get(`/channels/${channel.nickname}`)
        .expect(200);

      expect(res.body.nickname).toBe(channel.nickname);
      expect(res.body.videos).toHaveLength(1);
      expect(res.body.videos[0].title).toBe('Public Published');
    });

    it('returns 404 CHANNEL_NOT_FOUND for a non-existent nickname', async () => {
      const res = await request(app.getHttpServer())
        .get(`/channels/does-not-exist-${randomUUID()}`)
        .expect(404);

      expect(res.body.error).toBe('CHANNEL_NOT_FOUND');
    });

    it('does not require authentication', async () => {
      const { channel } = await registerAndLogin();

      const res = await request(app.getHttpServer()).get(
        `/channels/${channel.nickname}`,
      );
      expect(res.status).not.toBe(401);
    });

    it('includes subscribersCount', async () => {
      const target = await seedUserWithChannel();

      const res = await request(app.getHttpServer())
        .get(`/channels/${target.nickname}`)
        .expect(200);

      expect(res.body.subscribersCount).toBe(0);
    });
  });

  describe('Subscriptions (phase-06-social-interactions)', () => {
    it('subscribes, reports status/subscribersCount, unsubscribes idempotently', async () => {
      const target = await seedUserWithChannel();
      const { accessToken } = await registerAndLogin();

      await request(app.getHttpServer())
        .get(`/channels/${target.nickname}/subscription-status`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200)
        .expect((res) => expect(res.body.subscribed).toBe(false));

      await request(app.getHttpServer())
        .post(`/channels/${target.nickname}/subscribe`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      // Idempotent — subscribing again is a no-op.
      await request(app.getHttpServer())
        .post(`/channels/${target.nickname}/subscribe`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      await request(app.getHttpServer())
        .get(`/channels/${target.nickname}/subscription-status`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200)
        .expect((res) => expect(res.body.subscribed).toBe(true));

      const publicRes = await request(app.getHttpServer())
        .get(`/channels/${target.nickname}`)
        .expect(200);
      expect(publicRes.body.subscribersCount).toBe(1);

      await request(app.getHttpServer())
        .delete(`/channels/${target.nickname}/subscribe`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      // Idempotent — unsubscribing again is a no-op.
      await request(app.getHttpServer())
        .delete(`/channels/${target.nickname}/subscribe`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      const afterRes = await request(app.getHttpServer())
        .get(`/channels/${target.nickname}`)
        .expect(200);
      expect(afterRes.body.subscribersCount).toBe(0);
    });

    it('requires authentication for subscribe/unsubscribe/status/my-subscriptions', async () => {
      const target = await seedUserWithChannel();

      await request(app.getHttpServer())
        .post(`/channels/${target.nickname}/subscribe`)
        .expect(401);
      await request(app.getHttpServer())
        .delete(`/channels/${target.nickname}/subscribe`)
        .expect(401);
      await request(app.getHttpServer())
        .get(`/channels/${target.nickname}/subscription-status`)
        .expect(401);
      await request(app.getHttpServer())
        .get('/channels/me/subscriptions')
        .expect(401);
    });

    it('lists followed channels, most recently subscribed first', async () => {
      const { accessToken } = await registerAndLogin();
      const channelA = await seedUserWithChannel({ name: 'Channel A' });
      const channelB = await seedUserWithChannel({ name: 'Channel B' });

      await request(app.getHttpServer())
        .post(`/channels/${channelA.nickname}/subscribe`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);
      await request(app.getHttpServer())
        .post(`/channels/${channelB.nickname}/subscribe`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      const res = await request(app.getHttpServer())
        .get('/channels/me/subscriptions')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.map((c: { nickname: string }) => c.nickname)).toEqual([
        channelB.nickname,
        channelA.nickname,
      ]);
    });
  });
});
