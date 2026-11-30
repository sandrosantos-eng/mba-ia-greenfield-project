import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import {
  CreateBucketCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import type { S3Client } from '@aws-sdk/client-s3';
import type { PgBoss } from 'pg-boss';
import {
  cleanAllTables,
  createTestDataSource,
} from '../test/create-test-data-source';
import type { DataSource, Repository } from 'typeorm';
import { TypeOrmModule } from '@nestjs/typeorm';
import storageConfig from '../config/storage.config';
import { StorageModule } from '../storage/storage.module';
import { S3_CLIENT } from '../storage/storage.constants';
import { PG_BOSS } from '../queue/queue.constants';
import { Video, VideoStatus } from './entities/video.entity';
import { VideoProcessingWorker } from './video-processing.worker';

const execFileAsync = promisify(execFile);

/**
 * This suite needs a real `ffmpeg`/`ffprobe` binary, which is only present
 * in the `video-worker` image (per `phase-03-videos/TD-03`/TD-07`) — the
 * `nestjs-api` image does not install it. Skip gracefully when the binary
 * is missing instead of failing `npm test` in the API container.
 */
async function hasFfmpeg(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version']);
    return true;
  } catch {
    return false;
  }
}

async function generateTestVideo(filePath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc=duration=2:size=320x240:rate=10',
    '-pix_fmt',
    'yuv420p',
    filePath,
  ]);
}

describe('VideoProcessingWorker (integration)', () => {
  let ffmpegAvailable: boolean;
  let dataSource: DataSource;
  let videoRepository: Repository<Video>;
  let moduleRef: TestingModule;
  let worker: VideoProcessingWorker;
  let s3Client: S3Client;
  let tmpDir: string;

  beforeAll(async () => {
    ffmpegAvailable = await hasFfmpeg();
    if (!ffmpegAvailable) return;

    dataSource = createTestDataSource([Video]);
    await dataSource.initialize();
    videoRepository = dataSource.getRepository(Video);

    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, load: [storageConfig] }),
        TypeOrmModule.forRoot({
          type: 'postgres',
          host: process.env.DB_HOST ?? 'db',
          port: Number(process.env.DB_PORT ?? 5432),
          username: process.env.DB_USERNAME ?? 'streamtube',
          password: process.env.DB_PASSWORD ?? 'streamtube',
          database: process.env.DB_DATABASE ?? 'streamtube',
          entities: [Video],
        }),
        TypeOrmModule.forFeature([Video]),
        StorageModule,
      ],
      providers: [
        VideoProcessingWorker,
        // `boss.work()` is only called when ENABLE_VIDEO_WORKER=true (see
        // onModuleInit); the handler under test (`processJob`) is invoked
        // directly below, so a stub is enough to satisfy the constructor.
        { provide: PG_BOSS, useValue: {} as PgBoss },
      ],
    }).compile();

    worker = moduleRef.get(VideoProcessingWorker);
    s3Client = moduleRef.get(S3_CLIENT);

    const bucket = storageConfig().bucket;
    try {
      await s3Client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch {
      await s3Client.send(new CreateBucketCommand({ Bucket: bucket }));
    }

    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ffmpeg-test-'));
  });

  afterAll(async () => {
    if (!ffmpegAvailable) return;
    await dataSource.destroy();
    await moduleRef.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    if (!ffmpegAvailable) return;
    await cleanAllTables(dataSource);
  });

  it('extracts metadata, generates a thumbnail, and marks the video ready', async () => {
    if (!ffmpegAvailable) {
      console.warn(
        'Skipping VideoProcessingWorker integration spec: ffmpeg not found (only available in the video-worker image).',
      );
      return;
    }

    const sourceFile = path.join(tmpDir, `${Date.now()}.mp4`);
    await generateTestVideo(sourceFile);
    const sourceBuffer = await fs.readFile(sourceFile);

    const storageKey = `videos/worker-spec-${Date.now()}.mp4`;
    await s3Client.send(
      new PutObjectCommand({
        Bucket: storageConfig().bucket,
        Key: storageKey,
        Body: sourceBuffer,
      }),
    );

    const video = await videoRepository.save(
      videoRepository.create({
        userId: '11111111-1111-1111-1111-111111111111',
        originalFilename: 'worker-spec.mp4',
        storageKey,
        status: VideoStatus.DRAFT,
      }),
    );

    // `processJob` is private; integration-tested directly per the phase
    // plan (no `process-video` queue message is published in this spec).
    await (
      worker as unknown as {
        processJob: (payload: { videoId: string }) => Promise<void>;
      }
    ).processJob({ videoId: video.id });

    const updated = await videoRepository.findOneBy({ id: video.id });
    expect(updated?.status).toBe(VideoStatus.READY);
    expect(updated?.durationSeconds).toBeGreaterThanOrEqual(1);
    expect(updated?.thumbnailKey).toBe(`${storageKey}-thumbnail.jpg`);

    await expect(
      s3Client.send(
        new HeadObjectCommand({
          Bucket: storageConfig().bucket,
          Key: updated!.thumbnailKey!,
        }),
      ),
    ).resolves.toBeDefined();
  }, 30_000);

  it('marks the video as failed when the source object does not exist', async () => {
    if (!ffmpegAvailable) return;

    const video = await videoRepository.save(
      videoRepository.create({
        userId: '11111111-1111-1111-1111-111111111111',
        originalFilename: 'missing.mp4',
        storageKey: `videos/missing-${Date.now()}.mp4`,
        status: VideoStatus.DRAFT,
      }),
    );

    await expect(
      (
        worker as unknown as {
          processJob: (payload: { videoId: string }) => Promise<void>;
        }
      ).processJob({ videoId: video.id }),
    ).rejects.toThrow();

    const updated = await videoRepository.findOneBy({ id: video.id });
    expect(updated?.status).toBe(VideoStatus.FAILED);
    expect(updated?.failureReason).toBeTruthy();
  }, 15_000);
});
