import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ReactionType } from './reaction-type';
import { CommentReaction } from './entities/comment-reaction.entity';
import { ReactionCounts } from './video-reactions.service';

@Injectable()
export class CommentReactionsService {
  constructor(
    @InjectRepository(CommentReaction)
    private readonly reactionRepository: Repository<CommentReaction>,
  ) {}

  /** Same idempotent toggle semantics as `VideoReactionsService` (TD-06: duplicated on purpose). */
  async toggle(
    commentId: string,
    userId: string,
    type: ReactionType,
  ): Promise<void> {
    const existing = await this.reactionRepository.findOneBy({
      commentId,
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
      this.reactionRepository.create({ commentId, userId, type }),
    );
  }

  /** Batch-computed to avoid N+1 queries when listing a video's comments. */
  async getCountsForComments(
    commentIds: string[],
  ): Promise<Map<string, ReactionCounts>> {
    const counts = new Map<string, ReactionCounts>(
      commentIds.map((id) => [id, { likesCount: 0, dislikesCount: 0 }]),
    );
    if (commentIds.length === 0) return counts;

    const rows = await this.reactionRepository
      .createQueryBuilder('reaction')
      .select('reaction.commentId', 'commentId')
      .addSelect('reaction.type', 'type')
      .addSelect('COUNT(*)', 'count')
      .where('reaction.commentId IN (:...commentIds)', { commentIds })
      .groupBy('reaction.commentId')
      .addGroupBy('reaction.type')
      .getRawMany<{ commentId: string; type: ReactionType; count: string }>();

    for (const row of rows) {
      const entry = counts.get(row.commentId);
      if (!entry) continue;
      if (row.type === ReactionType.LIKE) entry.likesCount = Number(row.count);
      if (row.type === ReactionType.DISLIKE)
        entry.dislikesCount = Number(row.count);
    }
    return counts;
  }
}
