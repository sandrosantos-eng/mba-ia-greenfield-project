import { registerAs } from '@nestjs/config';

export default registerAs('storage', () => ({
  endpoint: process.env.MINIO_ENDPOINT || 'http://minio:9000',
  accessKeyId: process.env.MINIO_ACCESS_KEY || 'streamtube',
  secretAccessKey: process.env.MINIO_SECRET_KEY || 'streamtube',
  bucket: process.env.MINIO_BUCKET || 'videos',
  presignedUrlExpirySeconds: parseInt(
    process.env.MINIO_PRESIGNED_URL_EXPIRY_SECONDS || '900',
    10,
  ),
}));
