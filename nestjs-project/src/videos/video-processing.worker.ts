import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { ConfigType } from '@nestjs/config';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import ffmpeg from 'fluent-ffmpeg';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { PgBoss } from 'pg-boss';
import { Video, VideoStatus } from './entities/video.entity';
import { PG_BOSS } from '../queue/queue.constants';
import { S3_CLIENT } from '../storage/storage.constants';
import storageConfig from '../config/storage.config';
import { PROCESS_VIDEO_JOB, ProcessVideoJobPayload } from './videos.constants';

/**
 * Consumes `process-video` jobs (per phase-03-videos/TD-02) and closes the
 * video status lifecycle (TD-08): draft -> processing -> ready|failed.
 *
 * Registered in `VideosModule` (part of `AppModule`, shared by both the API
 * and `video-worker` processes per TD-07). Only the `video-worker` process
 * sets `ENABLE_VIDEO_WORKER=true` — the API image has no `ffmpeg` binary, so
 * `boss.work()` must not run there.
 */
@Injectable()
export class VideoProcessingWorker implements OnModuleInit {
  private readonly logger = new Logger(VideoProcessingWorker.name);

  constructor(
    @InjectRepository(Video)
    private readonly videoRepository: Repository<Video>,
    @Inject(PG_BOSS) private readonly boss: PgBoss,
    @Inject(S3_CLIENT) private readonly s3Client: S3Client,
    @Inject(storageConfig.KEY)
    private readonly storage: ConfigType<typeof storageConfig>,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.ENABLE_VIDEO_WORKER !== 'true') return;

    await this.boss.work<ProcessVideoJobPayload>(
      PROCESS_VIDEO_JOB,
      async ([job]) => {
        await this.processJob(job.data);
      },
    );

    this.logger.log(`Listening for "${PROCESS_VIDEO_JOB}" jobs.`);
  }

  private async processJob({ videoId }: ProcessVideoJobPayload): Promise<void> {
    const video = await this.videoRepository.findOneBy({ id: videoId });
    if (!video) {
      this.logger.warn(`Video ${videoId} not found; skipping job.`);
      return;
    }

    await this.videoRepository.update(video.id, {
      status: VideoStatus.PROCESSING,
    });

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'video-'));
    const sourcePath = path.join(tmpDir, 'source');
    const thumbnailFilename = 'thumbnail.jpg';

    try {
      await this.downloadToFile(video.storageKey, sourcePath);
      const durationSeconds = await this.extractDurationSeconds(sourcePath);
      await this.generateThumbnail(sourcePath, tmpDir, thumbnailFilename);

      const thumbnailKey = `${video.storageKey}-thumbnail.jpg`;
      const thumbnailBuffer = await fs.readFile(
        path.join(tmpDir, thumbnailFilename),
      );
      await this.uploadBuffer(thumbnailKey, thumbnailBuffer);

      await this.videoRepository.update(video.id, {
        status: VideoStatus.READY,
        durationSeconds,
        thumbnailKey,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown processing error';
      await this.videoRepository.update(video.id, {
        status: VideoStatus.FAILED,
        failureReason: message.slice(0, 255),
      });
      // Re-throw so pg-boss registers the failure and applies the retry
      // policy configured on the queue (per phase-03-videos/TD-08) — only
      // after retries are exhausted does `status: failed` stick permanently
      // (a later successful retry would overwrite it back to `ready`).
      throw error;
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }

  private async downloadToFile(
    key: string,
    destination: string,
  ): Promise<void> {
    const object = await this.s3Client.send(
      new GetObjectCommand({ Bucket: this.storage.bucket, Key: key }),
    );
    if (!object.Body) throw new Error(`Object "${key}" has no body`);

    const bytes = await object.Body.transformToByteArray();
    await fs.writeFile(destination, Buffer.from(bytes));
  }

  private async uploadBuffer(key: string, body: Buffer): Promise<void> {
    await this.s3Client.send(
      new PutObjectCommand({
        Bucket: this.storage.bucket,
        Key: key,
        Body: body,
      }),
    );
  }

  private extractDurationSeconds(filePath: string): Promise<number> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(filePath, (err: Error | null, metadata) => {
        if (err) return reject(err);
        resolve(Math.round(metadata.format.duration ?? 0));
      });
    });
  }

  private generateThumbnail(
    filePath: string,
    folder: string,
    filename: string,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      ffmpeg(filePath)
        .on('end', () => resolve())
        .on('error', (err: Error) =>
          reject(err instanceof Error ? err : new Error(String(err))),
        )
        .screenshots({ count: 1, folder, filename, size: '320x240' });
    });
  }
}
