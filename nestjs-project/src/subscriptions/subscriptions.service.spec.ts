import { Repository } from 'typeorm';
import { SubscriptionsService } from './subscriptions.service';
import { Subscription } from './entities/subscription.entity';

interface MockChannelRepo {
  findBy: jest.Mock;
}

interface MockSubscriptionRepo {
  findOneBy: jest.Mock;
  save: jest.Mock;
  create: jest.Mock;
  delete: jest.Mock;
  countBy: jest.Mock;
  find: jest.Mock;
  manager: { getRepository: jest.Mock };
}

function makeChannelRepo(
  overrides: Partial<MockChannelRepo> = {},
): MockChannelRepo {
  return { findBy: jest.fn().mockResolvedValue([]), ...overrides };
}

function makeRepo(
  overrides: Partial<MockSubscriptionRepo> = {},
  channelRepo: MockChannelRepo = makeChannelRepo(),
): MockSubscriptionRepo {
  return {
    findOneBy: jest.fn().mockResolvedValue(null),
    save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
    create: jest.fn().mockImplementation((v: unknown) => v),
    delete: jest.fn().mockResolvedValue(undefined),
    countBy: jest.fn().mockResolvedValue(0),
    find: jest.fn().mockResolvedValue([]),
    manager: { getRepository: jest.fn().mockReturnValue(channelRepo) },
    ...overrides,
  };
}

function createService(repository: MockSubscriptionRepo): SubscriptionsService {
  return new SubscriptionsService(
    repository as unknown as Repository<Subscription>,
  );
}

describe('SubscriptionsService', () => {
  describe('subscribe', () => {
    it('creates a subscription when none exists', async () => {
      const repository = makeRepo();
      const service = createService(repository);

      await service.subscribe('user-1', 'channel-1');

      expect(repository.save).toHaveBeenCalledWith({
        subscriberUserId: 'user-1',
        channelId: 'channel-1',
      });
    });

    it('is a no-op when already subscribed', async () => {
      const repository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue({ id: 's1' }),
      });
      const service = createService(repository);

      await service.subscribe('user-1', 'channel-1');

      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  describe('unsubscribe', () => {
    it('deletes by composite key', async () => {
      const repository = makeRepo();
      const service = createService(repository);

      await service.unsubscribe('user-1', 'channel-1');

      expect(repository.delete).toHaveBeenCalledWith({
        subscriberUserId: 'user-1',
        channelId: 'channel-1',
      });
    });
  });

  describe('isSubscribed', () => {
    it('returns false when there is no subscription', async () => {
      const repository = makeRepo();
      const service = createService(repository);

      expect(await service.isSubscribed('user-1', 'channel-1')).toBe(false);
    });

    it('returns true when a subscription exists', async () => {
      const repository = makeRepo({
        findOneBy: jest.fn().mockResolvedValue({ id: 's1' }),
      });
      const service = createService(repository);

      expect(await service.isSubscribed('user-1', 'channel-1')).toBe(true);
    });
  });

  describe('countSubscribers', () => {
    it('delegates to countBy', async () => {
      const repository = makeRepo({ countBy: jest.fn().mockResolvedValue(42) });
      const service = createService(repository);

      expect(await service.countSubscribers('channel-1')).toBe(42);
    });
  });

  describe('findFollowedChannels', () => {
    it('returns an empty array when there are no subscriptions', async () => {
      const repository = makeRepo();
      const service = createService(repository);

      expect(await service.findFollowedChannels('user-1')).toEqual([]);
    });

    it('returns channels in subscription order, most recent first', async () => {
      const channelA = { id: 'chan-a', name: 'A' };
      const channelB = { id: 'chan-b', name: 'B' };
      const channelRepo = makeChannelRepo({
        findBy: jest.fn().mockResolvedValue([channelA, channelB]),
      });
      const repository = makeRepo(
        {
          find: jest.fn().mockResolvedValue([
            { channelId: 'chan-b', created_at: new Date('2026-01-02') },
            { channelId: 'chan-a', created_at: new Date('2026-01-01') },
          ]),
        },
        channelRepo,
      );
      const service = createService(repository);

      const result = await service.findFollowedChannels('user-1');

      expect(result).toEqual([channelB, channelA]);
    });
  });
});
