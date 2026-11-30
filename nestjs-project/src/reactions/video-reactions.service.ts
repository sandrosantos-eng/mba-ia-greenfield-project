import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ReactionType } from './reaction-type';
import { VideoReaction } from './entities/video-reaction.entity';

export interface ReactionCounts {
  likesCount: number;
  dislikesCount: number;
}

@Injectable()
export class VideoReactionsService {
  constructor(
    @InjectRepository(VideoReaction)
    private readonly reactionRepository: Repository<VideoReaction>,
  ) {}

  /**
   * Idempotent toggle (phase-06-social-interactions/TD-02): reacting again
   * with the same type removes the reaction; reacting with a different type
   * switches it.
   */
  async toggle(
    videoId: string,
    userId: string,
    type: ReactionType,
  ): Promise<void> {
    const existing = await this.reactionRepository.findOneBy({
      videoId,
      userId,
    });

    if (existing && existing.type === type) {
      await this.reactionRepository.delete({ id: existing.id });
      return;
    }

    if (existing) {
      existing.type = type;
      await this.reactionRepository.save(existing);
      return;
    }

    await this.reactionRepository.save(
      this.reactionRepository.create({ videoId, userId, type }),
    );
  }

  async getMyReaction(
    videoId: string,
    userId: string,
  ): Promise<ReactionType | null> {
    const existing = await this.reactionRepository.findOneBy({
      videoId,
      userId,
    });
    return existing?.type ?? null;
  }

  async getCounts(videoId: string): Promise<ReactionCounts> {
    const rows = await this.reactionRepository
      .createQueryBuilder('reaction')
      .select('reaction.type', 'type')
      .addSelect('COUNT(*)', 'count')
      .where('reaction.videoId = :videoId', { videoId })
      .groupBy('reaction.type')
      .getRawMany<{ type: ReactionType; count: string }>();

    const counts: ReactionCounts = { likesCount: 0, dislikesCount: 0 };
    for (const row of rows) {
      if (row.type === ReactionType.LIKE) counts.likesCount = Number(row.count);
      if (row.type === ReactionType.DISLIKE)
        counts.dislikesCount = Number(row.count);
    }
    return counts;
  }
}
