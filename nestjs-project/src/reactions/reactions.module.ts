import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommentReaction } from './entities/comment-reaction.entity';
import { VideoReaction } from './entities/video-reaction.entity';
import { CommentReactionsService } from './comment-reactions.service';
import { VideoReactionsService } from './video-reactions.service';

@Module({
  imports: [TypeOrmModule.forFeature([VideoReaction, CommentReaction])],
  providers: [VideoReactionsService, CommentReactionsService],
  exports: [VideoReactionsService, CommentReactionsService],
})
export class ReactionsModule {}
