import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApiErrorEnvelope } from '../common/openapi/api-error-envelope.dto';
import { CommentReactionsService } from '../reactions/comment-reactions.service';
import { CreateReactionDto } from '../reactions/dto/create-reaction.dto';
import { CommentsService } from './comments.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { Comment } from './entities/comment.entity';

interface CommentResponse {
  id: string;
  videoId: string;
  userId: string;
  parentId: string | null;
  content: string;
  createdAt: Date;
  likesCount: number;
  dislikesCount: number;
}

const COMMENT_RESPONSE_SCHEMA = {
  type: 'object',
  required: [
    'id',
    'videoId',
    'userId',
    'parentId',
    'content',
    'createdAt',
    'likesCount',
    'dislikesCount',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    videoId: { type: 'string', format: 'uuid' },
    userId: { type: 'string', format: 'uuid' },
    parentId: { type: 'string', format: 'uuid', nullable: true },
    content: { type: 'string' },
    createdAt: { type: 'string', format: 'date-time' },
    likesCount: { type: 'number' },
    dislikesCount: { type: 'number' },
  },
};

@ApiTags('comments')
@Controller()
export class CommentsController {
  constructor(
    private readonly commentsService: CommentsService,
    private readonly commentReactionsService: CommentReactionsService,
  ) {}

  @Public()
  @Get('videos/:videoId/comments')
  @ApiOperation({
    summary: 'List a video\u2019s comments',
    description:
      'Returns a flat list ordered by creation date; replies carry a non-null parentId. Anonymous access.',
  })
  @ApiParam({ name: 'videoId', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: 'List of comments',
    schema: { type: 'array', items: COMMENT_RESPONSE_SCHEMA },
  })
  @ApiResponse({
    status: 404,
    description: 'Video not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async listComments(
    @Param('videoId') videoId: string,
  ): Promise<CommentResponse[]> {
    const comments = await this.commentsService.findByVideo(videoId);
    const counts = await this.commentReactionsService.getCountsForComments(
      comments.map((c) => c.id),
    );
    return comments.map((c) => this.toResponse(c, counts));
  }

  @Post('videos/:videoId/comments')
  @ApiOperation({
    summary: 'Create a comment or reply',
    description:
      'Creates a top-level comment, or a reply when `parentId` is provided. Authenticated.',
  })
  @ApiParam({ name: 'videoId', format: 'uuid' })
  @ApiResponse({
    status: 201,
    description: 'Created comment',
    schema: COMMENT_RESPONSE_SCHEMA,
  })
  @ApiResponse({
    status: 404,
    description: 'Video or parent comment not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async createComment(
    @Param('videoId') videoId: string,
    @CurrentUser() user: { sub: string },
    @Body() dto: CreateCommentDto,
  ): Promise<CommentResponse> {
    const comment = await this.commentsService.create(videoId, user.sub, dto);
    return this.toResponse(
      comment,
      new Map([[comment.id, { likesCount: 0, dislikesCount: 0 }]]),
    );
  }

  @Delete('comments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a comment',
    description: 'Deletes a comment (and its replies, cascaded). Owner-only.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse({
    status: 403,
    description: 'Not the owner of this comment',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  @ApiResponse({
    status: 404,
    description: 'Comment not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async deleteComment(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
  ): Promise<void> {
    await this.commentsService.remove(id, user.sub);
  }

  @Post('comments/:id/reactions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Toggle a like/dislike on a comment',
    description:
      'Idempotent toggle (phase-06-social-interactions/TD-02). Authenticated.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Reaction toggled' })
  async reactToComment(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
    @Body() dto: CreateReactionDto,
  ): Promise<void> {
    await this.commentReactionsService.toggle(id, user.sub, dto.type);
  }

  private toResponse(
    comment: Comment,
    counts: Map<string, { likesCount: number; dislikesCount: number }>,
  ): CommentResponse {
    const reactionCounts = counts.get(comment.id) ?? {
      likesCount: 0,
      dislikesCount: 0,
    };
    return {
      id: comment.id,
      videoId: comment.videoId,
      userId: comment.userId,
      parentId: comment.parentId,
      content: comment.content,
      createdAt: comment.created_at,
      likesCount: reactionCounts.likesCount,
      dislikesCount: reactionCounts.dislikesCount,
    };
  }
}
