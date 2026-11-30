import { Repository } from 'typeorm';
import { VideoReactionsService } from './video-reactions.service';
import { VideoReaction } from './entities/video-reaction.entity';
import { ReactionType } from './reaction-type';

interface MockReactionRepository {
  findOneBy: jest.Mock;
  save: jest.Mock;
  delete: jest.Mock;
  create: jest.Mock;
  createQueryBuilder: jest.Mock;
}

function makeQueryBuilder(rows: unknown[]): Record<string, jest.Mock> {
  const builder: Record<string, jest.Mock> = {};
  ['select', 'addSelect', 'where', 'groupBy'].forEach((m) => {
    builder[m] = jest.fn().mockReturnValue(builder);
  });
  builder.getRawMany = jest.fn().mockResolvedValue(rows);
  return builder;
}

function makeRepository(
  overrides: Partial<MockReactionRepository> = {},
): MockReactionRepository {
  return {
    findOneBy: jest.fn().mockResolvedValue(null),
    save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
    delete: jest.fn().mockResolvedValue(undefined),
    create: jest.fn().mockImplementation((v: unknown) => v),
    createQueryBuilder: jest.fn().mockReturnValue(makeQueryBuilder([])),
    ...overrides,
  };
}

function createService(
  repository: MockReactionRepository,
): VideoReactionsService {
  return new VideoReactionsService(
    repository as unknown as Repository<VideoReaction>,
  );
}

describe('VideoReactionsService', () => {
  describe('toggle', () => {
    it('creates a reaction when none exists', async () => {
      const repository = makeRepository();
      const service = createService(repository);

      await service.toggle('video-1', 'user-1', ReactionType.LIKE);

      expect(repository.save).toHaveBeenCalledWith({
        videoId: 'video-1',
        userId: 'user-1',
        type: ReactionType.LIKE,
      });
    });

    it('removes the reaction when reacting again with the same type', async () => {
      const repository = makeRepository({
        findOneBy: jest
          .fn()
          .mockResolvedValue({ id: 'r1', type: ReactionType.LIKE }),
      });
      const service = createService(repository);

      await service.toggle('video-1', 'user-1', ReactionType.LIKE);

      expect(repository.delete).toHaveBeenCalledWith({ id: 'r1' });
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('switches the type when reacting with a different type', async () => {
      const existing = { id: 'r1', type: ReactionType.LIKE };
      const repository = makeRepository({
        findOneBy: jest.fn().mockResolvedValue(existing),
      });
      const service = createService(repository);

      await service.toggle('video-1', 'user-1', ReactionType.DISLIKE);

      expect(repository.delete).not.toHaveBeenCalled();
      expect(repository.save).toHaveBeenCalledWith({
        id: 'r1',
        type: ReactionType.DISLIKE,
      });
    });
  });

  describe('getMyReaction', () => {
    it('returns null when there is no reaction', async () => {
      const repository = makeRepository();
      const service = createService(repository);

      expect(await service.getMyReaction('video-1', 'user-1')).toBeNull();
    });

    it('returns the reaction type when one exists', async () => {
      const repository = makeRepository({
        findOneBy: jest.fn().mockResolvedValue({ type: ReactionType.DISLIKE }),
      });
      const service = createService(repository);

      expect(await service.getMyReaction('video-1', 'user-1')).toBe(
        ReactionType.DISLIKE,
      );
    });
  });

  describe('getCounts', () => {
    it('aggregates likes and dislikes from raw rows', async () => {
      const repository = makeRepository({
        createQueryBuilder: jest.fn().mockReturnValue(
          makeQueryBuilder([
            { type: ReactionType.LIKE, count: '3' },
            { type: ReactionType.DISLIKE, count: '1' },
          ]),
        ),
      });
      const service = createService(repository);

      expect(await service.getCounts('video-1')).toEqual({
        likesCount: 3,
        dislikesCount: 1,
      });
    });

    it('defaults to zero when there are no reactions', async () => {
      const repository = makeRepository();
      const service = createService(repository);

      expect(await service.getCounts('video-1')).toEqual({
        likesCount: 0,
        dislikesCount: 0,
      });
    });
  });
});
