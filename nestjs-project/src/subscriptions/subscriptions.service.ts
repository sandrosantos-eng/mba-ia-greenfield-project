import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Channel } from '../channels/entities/channel.entity';
import { Subscription } from './entities/subscription.entity';

@Injectable()
export class SubscriptionsService {
  constructor(
    @InjectRepository(Subscription)
    private readonly subscriptionRepository: Repository<Subscription>,
  ) {}

  /** Idempotent (phase-06-social-interactions/TD-05): no-op if already subscribed. */
  async subscribe(subscriberUserId: string, channelId: string): Promise<void> {
    const existing = await this.subscriptionRepository.findOneBy({
      subscriberUserId,
      channelId,
    });
    if (existing) return;

    await this.subscriptionRepository.save(
      this.subscriptionRepository.create({ subscriberUserId, channelId }),
    );
  }

  /** Idempotent: no-op if not subscribed. */
  async unsubscribe(
    subscriberUserId: string,
    channelId: string,
  ): Promise<void> {
    await this.subscriptionRepository.delete({ subscriberUserId, channelId });
  }

  async isSubscribed(
    subscriberUserId: string,
    channelId: string,
  ): Promise<boolean> {
    const existing = await this.subscriptionRepository.findOneBy({
      subscriberUserId,
      channelId,
    });
    return existing !== null;
  }

  async countSubscribers(channelId: string): Promise<number> {
    return this.subscriptionRepository.countBy({ channelId });
  }

  /** Followed channels, most recently subscribed first ("área de canais seguidos"). */
  async findFollowedChannels(subscriberUserId: string): Promise<Channel[]> {
    const subscriptions = await this.subscriptionRepository.find({
      where: { subscriberUserId },
      order: { created_at: 'DESC' },
    });
    if (subscriptions.length === 0) return [];

    const channelRepository =
      this.subscriptionRepository.manager.getRepository(Channel);
    const channels = await channelRepository.findBy({
      id: In(subscriptions.map((s) => s.channelId)),
    });
    const byId = new Map(channels.map((c) => [c.id, c]));
    return subscriptions
      .map((s) => byId.get(s.channelId))
      .filter((c): c is Channel => c !== undefined);
  }
}
