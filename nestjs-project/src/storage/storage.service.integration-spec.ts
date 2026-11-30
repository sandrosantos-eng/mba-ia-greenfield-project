import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import storageConfig from '../config/storage.config';
import { StorageModule } from './storage.module';
import { StorageService } from './storage.service';
import { S3_CLIENT } from './storage.constants';

describe('StorageService (integration)', () => {
  let moduleRef: TestingModule;
  let storageService: StorageService;
  let s3Client: S3Client;
  const bucket = storageConfig().bucket;
  const key = `storage-service-spec/${Date.now()}.txt`;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, load: [storageConfig] }),
        StorageModule,
      ],
    }).compile();

    storageService = moduleRef.get(StorageService);
    s3Client = moduleRef.get(S3_CLIENT);

    try {
      await s3Client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch {
      await s3Client.send(new CreateBucketCommand({ Bucket: bucket }));
    }
    await s3Client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: 'storage-service-integration-spec-content',
      }),
    );
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('should return a presigned URL that serves the object over HTTP', async () => {
    const url = await storageService.getPresignedGetUrl(key);

    const response = await fetch(url);

    expect([200, 206]).toContain(response.status);
  });

  it('should expire the presigned URL after expiresIn seconds', async () => {
    const originalExpiry = process.env.MINIO_PRESIGNED_URL_EXPIRY_SECONDS;
    process.env.MINIO_PRESIGNED_URL_EXPIRY_SECONDS = '1';

    const shortLivedModuleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, load: [storageConfig] }),
        StorageModule,
      ],
    }).compile();
    const shortLivedService = shortLivedModuleRef.get(StorageService);

    const url = await shortLivedService.getPresignedGetUrl(key);
    await new Promise((resolve) => setTimeout(resolve, 2000));

    const response = await fetch(url);

    expect(response.status).toBe(403);

    await shortLivedModuleRef.close();
    process.env.MINIO_PRESIGNED_URL_EXPIRY_SECONDS = originalExpiry;
  });
});
