import { DataSource, Repository } from 'typeorm';
import {
  cleanAllTables,
  createTestDataSource,
} from '../../test/create-test-data-source';
import { Video, VideoStatus } from './video.entity';

const ALL_ENTITIES = [Video];

describe('Video entity (integration)', () => {
  let dataSource: DataSource;
  let videoRepository: Repository<Video>;

  beforeAll(async () => {
    dataSource = createTestDataSource(ALL_ENTITIES);
    await dataSource.initialize();
    videoRepository = dataSource.getRepository(Video);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await cleanAllTables(dataSource);
  });

  it('should default status to draft when not provided', async () => {
    const video = videoRepository.create({
      userId: '11111111-1111-1111-1111-111111111111',
      originalFilename: 'video.mp4',
      storageKey: 'videos/video-1.mp4',
    });
    const saved = await videoRepository.save(video);

    expect(saved.status).toBe(VideoStatus.DRAFT);
  });

  it('should auto-generate uuid, created_at, and updated_at', async () => {
    const video = videoRepository.create({
      userId: '11111111-1111-1111-1111-111111111111',
      originalFilename: 'video.mp4',
      storageKey: 'videos/video-2.mp4',
    });
    const saved = await videoRepository.save(video);

    expect(saved.id).toBeDefined();
    expect(saved.created_at).toBeInstanceOf(Date);
    expect(saved.updated_at).toBeInstanceOf(Date);
  });

  it('should enforce unique storageKey constraint', async () => {
    await videoRepository.save(
      videoRepository.create({
        userId: '11111111-1111-1111-1111-111111111111',
        originalFilename: 'video.mp4',
        storageKey: 'videos/duplicate.mp4',
      }),
    );

    await expect(
      videoRepository.save(
        videoRepository.create({
          userId: '22222222-2222-2222-2222-222222222222',
          originalFilename: 'other.mp4',
          storageKey: 'videos/duplicate.mp4',
        }),
      ),
    ).rejects.toThrow();
  });

  it('should accept every status enum value', async () => {
    const statuses = [
      VideoStatus.DRAFT,
      VideoStatus.PROCESSING,
      VideoStatus.READY,
      VideoStatus.FAILED,
    ];

    for (const [index, status] of statuses.entries()) {
      const saved = await videoRepository.save(
        videoRepository.create({
          userId: '11111111-1111-1111-1111-111111111111',
          originalFilename: 'video.mp4',
          storageKey: `videos/status-${index}.mp4`,
          status,
        }),
      );
      expect(saved.status).toBe(status);
    }
  });
});
