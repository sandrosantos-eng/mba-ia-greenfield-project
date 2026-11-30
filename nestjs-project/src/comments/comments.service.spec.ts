import { Repository } from 'typeorm';
import { CommentsService } from './comments.service';
import { Comment } from './entities/comment.entity';
import { Video } from '../videos/entities/video.entity';

interface MockRepo {
  findOneBy: jest.Mock;
  find: jest.Mock;
  save: jest.Mock;
  create: jest.Mock;
  delete: jest.Mock;
}

function makeRepo(overrides: Partial<MockRepo> = {}): MockRepo {
  return {
    findOneBy: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    save: jest.fn().mockImplementation((v) => Promise.resolve(v)),
    create: jest.fn().mockImplementation((v) => v),
    delete: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function createService(
  commentRepository: MockRepo,
  videoRepository: MockRepo,
): CommentsService {
  return new CommentsService(
    commentRepository as unknown as Repository<Comment>,
    videoRepository as unknown as Repository<Video>,
  );
}

describe('CommentsService', () => {
  describe('create', () => {
    it('throws VIDEO_NOT_FOUND when the video does not exist', async () => {
      const commentRepository = makeRepo();
      const videoRepository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue(null),
      });
      const service = createService(commentRepository, videoRepository);

      await expect(
        service.create('video-1', 'user-1', { content: 'hi' }),
      ).rejects.toMatchObject({ errorCode: 'VIDEO_NOT_FOUND' });
    });

    it('creates a top-level comment', async () => {
      const commentRepository = makeRepo();
      const videoRepository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue({ id: 'video-1' }),
      });
      const service = createService(commentRepository, videoRepository);

      const result = await service.create('video-1', 'user-1', {
        content: 'Great video!',
      });

      expect(result).toMatchObject({
        videoId: 'video-1',
        userId: 'user-1',
        parentId: null,
        content: 'Great video!',
      });
    });

    it('throws COMMENT_NOT_FOUND when the parent does not exist', async () => {
      const commentRepository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue(null),
      });
      const videoRepository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue({ id: 'video-1' }),
      });
      const service = createService(commentRepository, videoRepository);

      await expect(
        service.create('video-1', 'user-1', {
          content: 'reply',
          parentId: 'missing',
        }),
      ).rejects.toMatchObject({ errorCode: 'COMMENT_NOT_FOUND' });
    });

    it('throws INVALID_COMMENT_PARENT when the parent belongs to another video', async () => {
      const commentRepository = makeRepo({
        findOneBy: jest
          .fn()
          .mockResolvedValue({ id: 'parent-1', videoId: 'other-video' }),
      });
      const videoRepository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue({ id: 'video-1' }),
      });
      const service = createService(commentRepository, videoRepository);

      await expect(
        service.create('video-1', 'user-1', {
          content: 'reply',
          parentId: 'parent-1',
        }),
      ).rejects.toMatchObject({ errorCode: 'INVALID_COMMENT_PARENT' });
    });

    it('creates a reply when the parent belongs to the same video', async () => {
      const commentRepository = makeRepo({
        findOneBy: jest
          .fn()
          .mockResolvedValue({ id: 'parent-1', videoId: 'video-1' }),
      });
      const videoRepository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue({ id: 'video-1' }),
      });
      const service = createService(commentRepository, videoRepository);

      const result = await service.create('video-1', 'user-1', {
        content: 'reply',
        parentId: 'parent-1',
      });

      expect(result.parentId).toBe('parent-1');
    });
  });

  describe('findByVideo', () => {
    it('throws VIDEO_NOT_FOUND when the video does not exist', async () => {
      const commentRepository = makeRepo();
      const videoRepository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue(null),
      });
      const service = createService(commentRepository, videoRepository);

      await expect(service.findByVideo('missing')).rejects.toMatchObject({
        errorCode: 'VIDEO_NOT_FOUND',
      });
    });
  });

  describe('remove', () => {
    it('throws COMMENT_NOT_FOUND when missing', async () => {
      const commentRepository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue(null),
      });
      const videoRepository = makeRepo();
      const service = createService(commentRepository, videoRepository);

      await expect(service.remove('missing', 'user-1')).rejects.toMatchObject({
        errorCode: 'COMMENT_NOT_FOUND',
      });
    });

    it('throws COMMENT_FORBIDDEN when the user is not the owner', async () => {
      const commentRepository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue({ id: 'c1', userId: 'owner' }),
      });
      const videoRepository = makeRepo();
      const service = createService(commentRepository, videoRepository);

      await expect(service.remove('c1', 'someone-else')).rejects.toMatchObject({
        errorCode: 'COMMENT_FORBIDDEN',
      });
    });

    it('deletes the comment when owned', async () => {
      const commentRepository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue({ id: 'c1', userId: 'owner' }),
      });
      const videoRepository = makeRepo();
      const service = createService(commentRepository, videoRepository);

      await service.remove('c1', 'owner');

      expect(commentRepository.delete).toHaveBeenCalledWith({ id: 'c1' });
    });
  });
});
