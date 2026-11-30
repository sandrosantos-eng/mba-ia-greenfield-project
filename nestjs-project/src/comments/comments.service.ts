import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CommentForbiddenException,
  CommentNotFoundException,
  InvalidCommentParentException,
  VideoNotFoundException,
} from '../common/exceptions/domain.exception';
import { Video } from '../videos/entities/video.entity';
import { CreateCommentDto } from './dto/create-comment.dto';
import { Comment } from './entities/comment.entity';

@Injectable()
export class CommentsService {
  constructor(
    @InjectRepository(Comment)
    private readonly commentRepository: Repository<Comment>,
    @InjectRepository(Video)
    private readonly videoRepository: Repository<Video>,
  ) {}

  private async assertVideoExists(videoId: string): Promise<void> {
    const video = await this.videoRepository.findOneBy({ id: videoId });
    if (!video) throw new VideoNotFoundException();
  }

  async create(
    videoId: string,
    userId: string,
    dto: CreateCommentDto,
  ): Promise<Comment> {
    await this.assertVideoExists(videoId);

    if (dto.parentId) {
      const parent = await this.commentRepository.findOneBy({
        id: dto.parentId,
      });
      if (!parent) throw new CommentNotFoundException();
      if (parent.videoId !== videoId) {
        throw new InvalidCommentParentException();
      }
    }

    return this.commentRepository.save(
      this.commentRepository.create({
        videoId,
        userId,
        parentId: dto.parentId ?? null,
        content: dto.content,
      }),
    );
  }

  async findByVideo(videoId: string): Promise<Comment[]> {
    await this.assertVideoExists(videoId);
    return this.commentRepository.find({
      where: { videoId },
      order: { created_at: 'ASC' },
    });
  }

  async remove(commentId: string, userId: string): Promise<void> {
    const comment = await this.commentRepository.findOneBy({ id: commentId });
    if (!comment) throw new CommentNotFoundException();
    if (comment.userId !== userId) throw new CommentForbiddenException();
    // ON DELETE CASCADE removes replies and reactions for this comment.
    await this.commentRepository.delete({ id: commentId });
  }
}
