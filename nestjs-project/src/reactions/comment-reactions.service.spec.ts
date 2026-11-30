import { Repository } from 'typeorm';
import { CommentReactionsService } from './comment-reactions.service';
import { CommentReaction } from './entities/comment-reaction.entity';
import { ReactionType } from './reaction-type';

function makeQueryBuilder(rows: unknown[]): Record<string, jest.Mock> {
  const builder: Record<string, jest.Mock> = {};
  ['select', 'addSelect', 'where', 'groupBy', 'addGroupBy'].forEach((m) => {
    builder[m] = jest.fn().mockReturnValue(builder);
  });
  builder.getRawMany = jest.fn().mockResolvedValue(rows);
  return builder;
}

interface MockRepo {
  findOneBy: jest.Mock;
  save: jest.Mock;
  create: jest.Mock;
  delete: jest.Mock;
  createQueryBuilder: jest.Mock;
}

function makeRepo(overrides: Partial<MockRepo> = {}): MockRepo {
  return {
    findOneBy: jest.fn().mockResolvedValue(null),
    save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
    create: jest.fn().mockImplementation((v: unknown) => v),
    delete: jest.fn().mockResolvedValue(undefined),
    createQueryBuilder: jest.fn().mockReturnValue(makeQueryBuilder([])),
    ...overrides,
  };
}

function createService(repository: MockRepo): CommentReactionsService {
  return new CommentReactionsService(
    repository as unknown as Repository<CommentReaction>,
  );
}

describe('CommentReactionsService', () => {
  describe('toggle', () => {
    it('creates a reaction when none exists', async () => {
      const repository = makeRepo();
      const service = createService(repository);

      await service.toggle('comment-1', 'user-1', ReactionType.LIKE);

      expect(repository.save).toHaveBeenCalledWith({
        commentId: 'comment-1',
        userId: 'user-1',
        type: ReactionType.LIKE,
      });
    });

    it('removes the reaction on repeated same-type toggle', async () => {
      const repository = makeRepo({
        findOneBy: jest
          .fn()
          .mockResolvedValue({ id: 'r1', type: ReactionType.DISLIKE }),
      });
      const service = createService(repository);

      await service.toggle('comment-1', 'user-1', ReactionType.DISLIKE);

      expect(repository.delete).toHaveBeenCalledWith({ id: 'r1' });
    });
  });

  describe('getCountsForComments', () => {
    it('returns zeroed counts for all ids when there are no reactions', async () => {
      const repository = makeRepo();
      const service = createService(repository);

      const result = await service.getCountsForComments(['c1', 'c2']);

      expect(result.get('c1')).toEqual({ likesCount: 0, dislikesCount: 0 });
      expect(result.get('c2')).toEqual({ likesCount: 0, dislikesCount: 0 });
    });

    it('returns an empty map for an empty id list without querying', async () => {
      const repository = makeRepo();
      const service = createService(repository);

      const result = await service.getCountsForComments([]);

      expect(result.size).toBe(0);
      expect(repository.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('aggregates counts per comment', async () => {
      const repository = makeRepo({
        createQueryBuilder: jest.fn().mockReturnValue(
          makeQueryBuilder([
            { commentId: 'c1', type: ReactionType.LIKE, count: '2' },
            { commentId: 'c1', type: ReactionType.DISLIKE, count: '1' },
            { commentId: 'c2', type: ReactionType.LIKE, count: '5' },
          ]),
        ),
      });
      const service = createService(repository);

      const result = await service.getCountsForComments(['c1', 'c2']);

      expect(result.get('c1')).toEqual({ likesCount: 2, dislikesCount: 1 });
      expect(result.get('c2')).toEqual({ likesCount: 5, dislikesCount: 0 });
    });
  });
});
