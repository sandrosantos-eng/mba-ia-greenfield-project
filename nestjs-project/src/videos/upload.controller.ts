import { randomUUID } from 'node:crypto';
import { All, Controller, Inject, Logger, Req, Res } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { ConfigType } from '@nestjs/config';
import type { Request, Response } from 'express';
import type { Server as TusServer } from '@tus/server';
import type { PgBoss } from 'pg-boss';
import { ApiExcludeController } from '@nestjs/swagger';
import { Video, VideoStatus } from './entities/video.entity';
import storageConfig from '../config/storage.config';
import { PG_BOSS } from '../queue/queue.constants';
import { MAX_UPLOAD_SIZE_BYTES, PROCESS_VIDEO_JOB } from './videos.constants';
import { JwtPayload } from '../auth/auth.types';

/**
 * The tus protocol uses raw HTTP verbs (PATCH with Upload-Offset, etc.) that
 * are incompatible with Nest's declarative DTO-based routing, so this
 * controller only exists to delegate every verb under `/videos/upload*` to
 * `@tus/server`'s own request handler (per phase-03-videos/TD-01).
 *
 * `req.runtime.node.req` (set by `@tus/server`'s Node adapter) is the exact
 * same Express `Request` object this controller receives via `@Req()` — the
 * same object the global `JwtAuthGuard` already populated with `.user`
 * before this handler ran, so hooks can read the authenticated user from it
 * without re-implementing auth inside tus.
 */
interface NodeRuntimeRequest {
  runtime?: {
    node?: { req?: { user?: JwtPayload }; res?: Response };
  };
}

@ApiExcludeController()
@Controller('videos')
export class UploadController {
  private readonly logger = new Logger(UploadController.name);
  private tusServer: TusServer | null = null;

  constructor(
    @InjectRepository(Video)
    private readonly videoRepository: Repository<Video>,
    @Inject(PG_BOSS) private readonly boss: PgBoss,
    @Inject(storageConfig.KEY)
    private readonly storage: ConfigType<typeof storageConfig>,
  ) {}

  /**
   * Builds the tus server lazily, on the first request to
   * `/videos/upload*`, rather than eagerly in `onModuleInit`.
   *
   * `@tus/server`/`@tus/s3-store` are ESM-only. Loading them via dynamic
   * `import()` keeps every other module that transitively depends on
   * `VideosModule`/`AppModule` (virtually all other test suites) free of
   * that ESM interop entirely — only a request that actually reaches this
   * controller pays for it.
   */
  private async getTusServer(): Promise<TusServer> {
    if (this.tusServer) return this.tusServer;

    const { Server } = await import('@tus/server');
    const { S3Store } = await import('@tus/s3-store');

    const s3Store = new S3Store({
      partSize: 8 * 1024 * 1024,
      s3ClientConfig: {
        bucket: this.storage.bucket,
        region: 'us-east-1',
        endpoint: this.storage.endpoint,
        forcePathStyle: true,
        credentials: {
          accessKeyId: this.storage.accessKeyId,
          secretAccessKey: this.storage.secretAccessKey,
        },
      },
    });

    const server = new Server({
      path: '/videos/upload',
      datastore: s3Store,
      maxSize: MAX_UPLOAD_SIZE_BYTES,
      onUploadCreate: async (req, upload) => {
        const runtime = (req as unknown as NodeRuntimeRequest).runtime?.node;
        const user = runtime?.req?.user;
        const originalFilename =
          upload.metadata?.filename ?? upload.id ?? 'unknown';

        // Self-assigned id (instead of letting Postgres generate it on
        // INSERT) so it can be handed back to the client in this same
        // response — the tus protocol's own success response only carries
        // the `Location` header (whose last segment is `upload.id` /
        // `storageKey`, not `Video.id`). The frontend needs the real
        // `Video.id` to navigate to `/videos/[id]` right after upload
        // completes, so it is surfaced via a custom response header.
        const video = this.videoRepository.create({
          id: randomUUID(),
          userId: user?.sub ?? '',
          originalFilename,
          storageKey: upload.id,
          status: VideoStatus.DRAFT,
        });
        await this.videoRepository.save(video);
        runtime?.res?.setHeader('X-Video-Id', video.id);

        return {};
      },
      onUploadFinish: async (_req, upload) => {
        const video = await this.videoRepository.findOneBy({
          storageKey: upload.id,
        });

        if (!video) {
          this.logger.warn(
            `onUploadFinish: no Video row found for storageKey ${upload.id}`,
          );
          return {};
        }

        await this.videoRepository.update(video.id, {
          sizeBytes: upload.size ?? video.sizeBytes,
        });

        await this.boss.send(PROCESS_VIDEO_JOB, { videoId: video.id });

        return {};
      },
    });

    this.tusServer = server;
    return server;
  }

  @All(['upload', 'upload/*'])
  async handleUpload(@Req() req: Request, @Res() res: Response): Promise<void> {
    const tusServer = await this.getTusServer();
    return tusServer.handle(req, res);
  }
}
