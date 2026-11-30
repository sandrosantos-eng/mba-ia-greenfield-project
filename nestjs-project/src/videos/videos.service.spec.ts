import { Repository } from 'typeorm';
import { VideosService } from './videos.service';
import { Video, VideoStatus, VideoVisibility } from './entities/video.entity';
import { Category } from '../categories/entities/category.entity';
import { StorageService } from '../storage/storage.service';

function makeVideo(overrides: Partial<Video> = {}): Video {
  const v = new Video();
  v.id = 'video-id';
  v.userId = 'owner-id';
  v.originalFilename = 'movie.mp4';
  v.storageKey = 'key';
  v.status = VideoStatus.READY;
  v.thumbnailKey = null;
  v.durationSeconds = null;
  v.sizeBytes = null;
  v.failureReason = null;
  v.title = null;
  v.description = null;
  v.categoryId = null;
  v.visibility = VideoVisibility.PUBLIC;
  v.publishedAt = null;
  v.viewsCount = 0;
  v.created_at = new Date();
  v.updated_at = new Date();
  return Object.assign(v, overrides);
}

interface MockVideoRepository {
  findOneBy: jest.Mock;
  save: jest.Mock;
  increment: jest.Mock;
  createQueryBuilder: jest.Mock;
}

interface MockCategoryRepository {
  findOneBy: jest.Mock;
}

interface MockStorageService {
  putObject: jest.Mock;
}

function makeQueryBuilder(result: Video[]): Record<string, jest.Mock> {
  const builder: Record<string, jest.Mock> = {};
  ['where', 'andWhere', 'orderBy', 'limit'].forEach((method) => {
    builder[method] = jest.fn().mockReturnValue(builder);
  });
  builder.getMany = jest.fn().mockResolvedValue(result);
  return builder;
}

function makeVideoRepository(
  overrides: Partial<MockVideoRepository> = {},
): MockVideoRepository {
  return {
    findOneBy: jest.fn(),
    save: jest.fn().mockImplementation((v: Video) => Promise.resolve(v)),
    increment: jest.fn().mockResolvedValue(undefined),
    createQueryBuilder: jest.fn().mockReturnValue(makeQueryBuilder([])),
    ...overrides,
  };
}

function makeCategoryRepository(
  overrides: Partial<MockCategoryRepository> = {},
): MockCategoryRepository {
  return { findOneBy: jest.fn(), ...overrides };
}

function makeStorageService(
  overrides: Partial<MockStorageService> = {},
): MockStorageService {
  return { putObject: jest.fn().mockResolvedValue(undefined), ...overrides };
}

function createService(
  videoRepository: MockVideoRepository,
  categoryRepository: MockCategoryRepository,
  storageService: MockStorageService,
): VideosService {
  return new VideosService(
    videoRepository as unknown as Repository<Video>,
    categoryRepository as unknown as Repository<Category>,
    storageService as unknown as StorageService,
  );
}

describe('VideosService', () => {
  describe('findOwnedOrFail', () => {
    it('throws VIDEO_NOT_FOUND when missing', async () => {
      const videoRepository = makeVideoRepository({
        findOneBy: jest.fn().mockResolvedValue(null),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      await expect(
        service.findOwnedOrFail('missing', 'owner-id'),
      ).rejects.toMatchObject({ errorCode: 'VIDEO_NOT_FOUND' });
    });

    it('throws VIDEO_FORBIDDEN when the user is not the owner', async () => {
      const videoRepository = makeVideoRepository({
        findOneBy: jest.fn().mockResolvedValue(makeVideo()),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      await expect(
        service.findOwnedOrFail('video-id', 'someone-else'),
      ).rejects.toMatchObject({ errorCode: 'VIDEO_FORBIDDEN' });
    });

    it('returns the video when owned', async () => {
      const video = makeVideo();
      const videoRepository = makeVideoRepository({
        findOneBy: jest.fn().mockResolvedValue(video),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      const result = await service.findOwnedOrFail('video-id', 'owner-id');

      expect(result).toBe(video);
    });
  });

  describe('updateMetadata', () => {
    it('updates title/description/visibility', async () => {
      const video = makeVideo();
      const videoRepository = makeVideoRepository({
        findOneBy: jest.fn().mockResolvedValue(video),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      const result = await service.updateMetadata('video-id', 'owner-id', {
        title: 'My Title',
        description: 'My Description',
        visibility: VideoVisibility.UNLISTED,
      });

      expect(result.title).toBe('My Title');
      expect(result.description).toBe('My Description');
      expect(result.visibility).toBe(VideoVisibility.UNLISTED);
    });

    it('throws CATEGORY_NOT_FOUND when categoryId does not exist', async () => {
      const video = makeVideo();
      const videoRepository = makeVideoRepository({
        findOneBy: jest.fn().mockResolvedValue(video),
      });
      const categoryRepository = makeCategoryRepository({
        findOneBy: jest.fn().mockResolvedValue(null),
      });
      const service = createService(
        videoRepository,
        categoryRepository,
        makeStorageService(),
      );

      await expect(
        service.updateMetadata('video-id', 'owner-id', {
          categoryId: 'missing-category',
        }),
      ).rejects.toMatchObject({ errorCode: 'CATEGORY_NOT_FOUND' });
    });

    it('throws VIDEO_FORBIDDEN when not the owner', async () => {
      const video = makeVideo();
      const videoRepository = makeVideoRepository({
        findOneBy: jest.fn().mockResolvedValue(video),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      await expect(
        service.updateMetadata('video-id', 'someone-else', { title: 'x' }),
      ).rejects.toMatchObject({ errorCode: 'VIDEO_FORBIDDEN' });
    });
  });

  describe('publish', () => {
    it('sets publishedAt when ready and titled', async () => {
      const video = makeVideo({ status: VideoStatus.READY, title: 'Title' });
      const videoRepository = makeVideoRepository({
        findOneBy: jest.fn().mockResolvedValue(video),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      const result = await service.publish('video-id', 'owner-id');

      expect(result.publishedAt).toBeInstanceOf(Date);
    });

    it('is idempotent — does not change publishedAt when already published', async () => {
      const publishedAt = new Date('2026-01-01T00:00:00.000Z');
      const video = makeVideo({
        status: VideoStatus.READY,
        title: 'Title',
        publishedAt,
      });
      const videoRepository = makeVideoRepository({
        findOneBy: jest.fn().mockResolvedValue(video),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      const result = await service.publish('video-id', 'owner-id');

      expect(result.publishedAt).toBe(publishedAt);
      expect(videoRepository.save).not.toHaveBeenCalled();
    });

    it('throws VIDEO_NOT_PUBLISHABLE when not ready', async () => {
      const video = makeVideo({
        status: VideoStatus.PROCESSING,
        title: 'Title',
      });
      const videoRepository = makeVideoRepository({
        findOneBy: jest.fn().mockResolvedValue(video),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      await expect(
        service.publish('video-id', 'owner-id'),
      ).rejects.toMatchObject({ errorCode: 'VIDEO_NOT_PUBLISHABLE' });
    });

    it('throws VIDEO_NOT_PUBLISHABLE when there is no title', async () => {
      const video = makeVideo({ status: VideoStatus.READY, title: null });
      const videoRepository = makeVideoRepository({
        findOneBy: jest.fn().mockResolvedValue(video),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      await expect(
        service.publish('video-id', 'owner-id'),
      ).rejects.toMatchObject({ errorCode: 'VIDEO_NOT_PUBLISHABLE' });
    });
  });

  describe('updateThumbnail', () => {
    it('uploads the file and updates thumbnailKey', async () => {
      const video = makeVideo();
      const videoRepository = makeVideoRepository({
        findOneBy: jest.fn().mockResolvedValue(video),
      });
      const storageService = makeStorageService();
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        storageService,
      );

      const result = await service.updateThumbnail('video-id', 'owner-id', {
        buffer: Buffer.from('fake-image'),
        mimetype: 'image/png',
      });

      expect(storageService.putObject).toHaveBeenCalledTimes(1);
      expect(result.thumbnailKey).toContain('thumbnails/video-id/');
    });
  });

  describe('incrementViews', () => {
    it('atomically increments viewsCount by 1', async () => {
      const videoRepository = makeVideoRepository();
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      await service.incrementViews('video-id');

      expect(videoRepository.increment).toHaveBeenCalledWith(
        { id: 'video-id' },
        'viewsCount',
        1,
      );
    });
  });

  describe('findSuggestions', () => {
    it('returns only same-category results when there are already enough of them', async () => {
      const video = makeVideo({ categoryId: 'cat-1' });
      const sameCategory = Array.from({ length: 10 }, (_, i) =>
        makeVideo({ id: `other-${i}` }),
      );
      const videoRepository = makeVideoRepository({
        createQueryBuilder: jest
          .fn()
          .mockReturnValueOnce(makeQueryBuilder(sameCategory)),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      const result = await service.findSuggestions(video);

      expect(result).toBe(sameCategory);
      expect(videoRepository.createQueryBuilder).toHaveBeenCalledTimes(1);
    });

    it('falls back to the most recent videos when there is no category', async () => {
      const video = makeVideo({ categoryId: null });
      const fallback = [makeVideo({ id: 'recent-1' })];
      const videoRepository = makeVideoRepository({
        createQueryBuilder: jest
          .fn()
          .mockReturnValueOnce(makeQueryBuilder(fallback)),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      const result = await service.findSuggestions(video);

      expect(result).toEqual(fallback);
      expect(videoRepository.createQueryBuilder).toHaveBeenCalledTimes(1);
    });

    it('completes with the fallback when same-category results are insufficient', async () => {
      const video = makeVideo({ categoryId: 'cat-1' });
      const sameCategory = [makeVideo({ id: 'other-1' })];
      const fallback = [makeVideo({ id: 'recent-1' })];
      const videoRepository = makeVideoRepository({
        createQueryBuilder: jest
          .fn()
          .mockReturnValueOnce(makeQueryBuilder(sameCategory))
          .mockReturnValueOnce(makeQueryBuilder(fallback)),
      });
      const service = createService(
        videoRepository,
        makeCategoryRepository(),
        makeStorageService(),
      );

      const result = await service.findSuggestions(video);

      expect(result).toEqual([...sameCategory, ...fallback]);
      expect(videoRepository.createQueryBuilder).toHaveBeenCalledTimes(2);
    });
  });

  describe('isAllowedThumbnailMimeType', () => {
    it.each(['image/jpeg', 'image/png', 'image/webp'])('allows %s', (mime) => {
      expect(VideosService.isAllowedThumbnailMimeType(mime)).toBe(true);
    });

    it('rejects video/mp4', () => {
      expect(VideosService.isAllowedThumbnailMimeType('video/mp4')).toBe(false);
    });
  });
});
