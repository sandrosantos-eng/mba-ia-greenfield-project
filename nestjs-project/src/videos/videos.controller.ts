import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Redirect,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApiErrorEnvelope } from '../common/openapi/api-error-envelope.dto';
import {
  InvalidThumbnailFileException,
  VideoNotFoundException,
  VideoNotReadyException,
  VideoProcessingFailedException,
} from '../common/exceptions/domain.exception';
import { StorageService } from '../storage/storage.service';
import { Channel } from '../channels/entities/channel.entity';
import { CreateReactionDto } from '../reactions/dto/create-reaction.dto';
import { ReactionType } from '../reactions/reaction-type';
import { VideoReactionsService } from '../reactions/video-reactions.service';
import { UpdateVideoDto } from './dto/update-video.dto';
import { Video, VideoStatus, VideoVisibility } from './entities/video.entity';
import { VideosService } from './videos.service';

const MAX_THUMBNAIL_SIZE_BYTES = 5 * 1024 * 1024;

interface VideoChannelResponse {
  id: string;
  name: string;
  nickname: string;
}

interface VideoStatusResponse {
  id: string;
  status: VideoStatus;
  originalFilename: string;
  durationSeconds: number | null;
  sizeBytes: number | null;
  createdAt: Date;
  title: string | null;
  description: string | null;
  categoryId: string | null;
  visibility: VideoVisibility;
  publishedAt: Date | null;
  viewsCount: number;
  channel: VideoChannelResponse | null;
  likesCount: number;
  dislikesCount: number;
}

interface VideoSuggestionResponse {
  id: string;
  title: string | null;
  thumbnailKey: string | null;
  durationSeconds: number | null;
  viewsCount: number;
}

const CHANNEL_RESPONSE_SCHEMA = {
  type: 'object',
  nullable: true,
  required: ['id', 'name', 'nickname'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    name: { type: 'string' },
    nickname: { type: 'string' },
  },
};

const VIDEO_STATUS_RESPONSE_SCHEMA = {
  required: [
    'id',
    'status',
    'originalFilename',
    'durationSeconds',
    'sizeBytes',
    'createdAt',
    'title',
    'description',
    'categoryId',
    'visibility',
    'publishedAt',
    'viewsCount',
    'channel',
    'likesCount',
    'dislikesCount',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    status: {
      type: 'string',
      enum: Object.values(VideoStatus),
    },
    originalFilename: { type: 'string' },
    durationSeconds: { type: 'number', nullable: true },
    sizeBytes: { type: 'number', nullable: true },
    createdAt: { type: 'string', format: 'date-time' },
    title: { type: 'string', nullable: true },
    description: { type: 'string', nullable: true },
    categoryId: { type: 'string', format: 'uuid', nullable: true },
    visibility: { type: 'string', enum: Object.values(VideoVisibility) },
    publishedAt: { type: 'string', format: 'date-time', nullable: true },
    viewsCount: { type: 'number' },
    channel: CHANNEL_RESPONSE_SCHEMA,
    likesCount: { type: 'number' },
    dislikesCount: { type: 'number' },
  },
};

const VIDEO_SUGGESTION_RESPONSE_SCHEMA = {
  type: 'object',
  required: ['id', 'title', 'thumbnailKey', 'durationSeconds', 'viewsCount'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    title: { type: 'string', nullable: true },
    thumbnailKey: { type: 'string', nullable: true },
    durationSeconds: { type: 'number', nullable: true },
    viewsCount: { type: 'number' },
  },
};

function toSuggestionResponse(video: Video): VideoSuggestionResponse {
  return {
    id: video.id,
    title: video.title,
    thumbnailKey: video.thumbnailKey,
    durationSeconds: video.durationSeconds,
    viewsCount: video.viewsCount,
  };
}

/**
 * Public read/delivery endpoints for videos (per phase-03-videos/TD-06).
 * Anonymous users can watch freely — only `/videos/upload*` (UploadController)
 * requires authentication, so every route here is explicitly `@Public()`
 * despite the global `JwtAuthGuard`.
 */
@ApiTags('videos')
@Controller('videos')
export class VideosController {
  constructor(
    @InjectRepository(Video)
    private readonly videoRepository: Repository<Video>,
    @InjectRepository(Channel)
    private readonly channelRepository: Repository<Channel>,
    private readonly storageService: StorageService,
    private readonly videosService: VideosService,
    private readonly videoReactionsService: VideoReactionsService,
  ) {}

  private async toStatusResponse(video: Video): Promise<VideoStatusResponse> {
    const [channel, counts] = await Promise.all([
      this.channelRepository.findOneBy({ user_id: video.userId }),
      this.videoReactionsService.getCounts(video.id),
    ]);

    return {
      id: video.id,
      status: video.status,
      originalFilename: video.originalFilename,
      durationSeconds: video.durationSeconds,
      sizeBytes: video.sizeBytes,
      createdAt: video.created_at,
      title: video.title,
      description: video.description,
      categoryId: video.categoryId,
      visibility: video.visibility,
      publishedAt: video.publishedAt,
      viewsCount: video.viewsCount,
      channel: channel
        ? { id: channel.id, name: channel.name, nickname: channel.nickname }
        : null,
      likesCount: counts.likesCount,
      dislikesCount: counts.dislikesCount,
    };
  }

  @Public()
  @Get(':id')
  @ApiOperation({
    summary: 'Get video status and metadata',
    description:
      'Returns the current processing status (draft/processing/ready/failed), metadata and size of a video. Anonymous access.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: 'Video status and metadata',
    schema: VIDEO_STATUS_RESPONSE_SCHEMA,
  })
  @ApiResponse({
    status: 404,
    description: 'Video not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async getVideo(@Param('id') id: string): Promise<VideoStatusResponse> {
    const video = await this.findVideoOrFail(id);
    return this.toStatusResponse(video);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update video metadata',
    description:
      'Updates title, description, category, and/or visibility. Owner-only (phase-04-channel-management/TD-05).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: 'Updated video metadata',
    schema: VIDEO_STATUS_RESPONSE_SCHEMA,
  })
  @ApiResponse({
    status: 403,
    description: 'Not the owner of this video',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  @ApiResponse({
    status: 404,
    description: 'Video or category not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async updateMetadata(
    @Param('id') id: string,
    @Body() dto: UpdateVideoDto,
    @CurrentUser() user: { sub: string },
  ): Promise<VideoStatusResponse> {
    const video = await this.videosService.updateMetadata(id, user.sub, dto);
    return this.toStatusResponse(video);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Publish a video',
    description:
      'Publishes a ready video (sets publishedAt). Idempotent — publishing an already-published video is a no-op. Owner-only.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: 'Published (or already-published) video',
    schema: VIDEO_STATUS_RESPONSE_SCHEMA,
  })
  @ApiResponse({
    status: 403,
    description: 'Not the owner of this video',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  @ApiResponse({
    status: 404,
    description: 'Video not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  @ApiResponse({
    status: 409,
    description: 'Video is not ready or has no title',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async publish(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
  ): Promise<VideoStatusResponse> {
    const video = await this.videosService.publish(id, user.sub);
    return this.toStatusResponse(video);
  }

  @Post(':id/thumbnail')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_THUMBNAIL_SIZE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({
    summary: 'Upload a custom thumbnail',
    description:
      'Uploads a custom thumbnail image (JPEG/PNG/WebP, max 5MB), replacing the auto-generated one. Owner-only.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: 'Updated video with new thumbnailKey',
    schema: VIDEO_STATUS_RESPONSE_SCHEMA,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid file type',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  @ApiResponse({
    status: 403,
    description: 'Not the owner of this video',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  @ApiResponse({
    status: 404,
    description: 'Video not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async uploadThumbnail(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
    @UploadedFile() file: Express.Multer.File,
  ): Promise<VideoStatusResponse> {
    if (!file || !VideosService.isAllowedThumbnailMimeType(file.mimetype)) {
      throw new InvalidThumbnailFileException();
    }
    const video = await this.videosService.updateThumbnail(id, user.sub, {
      buffer: file.buffer,
      mimetype: file.mimetype,
    });
    return this.toStatusResponse(video);
  }

  @Public()
  @Get(':id/stream')
  @Redirect(undefined, 302)
  @ApiOperation({
    summary: 'Redirect to a presigned streaming URL',
    description:
      'Redirects (302) to a time-limited presigned URL for streaming the video file. Anonymous access.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 302, description: 'Redirect to presigned URL' })
  @ApiResponse({
    status: 404,
    description: 'Video not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  @ApiResponse({
    status: 409,
    description: 'Video is not ready yet',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  @ApiResponse({
    status: 422,
    description: 'Video processing has failed',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async stream(@Param('id') id: string): Promise<{ url: string }> {
    const video = await this.findVideoOrFail(id);
    this.assertReady(video);
    // Fire-and-forget-ish but awaited: counts a view per stream request
    // (phase-05-video-viewing/TD-01) — not deduplicated per user/session.
    await this.videosService.incrementViews(id);
    const url = await this.storageService.getPresignedGetUrl(video.storageKey);
    return { url };
  }

  @Public()
  @Get(':id/suggestions')
  @ApiOperation({
    summary: 'List suggested videos',
    description:
      'Returns up to 10 public, published videos from the same category, falling back to the most recent public videos. Anonymous access.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: 'Suggested videos',
    schema: { type: 'array', items: VIDEO_SUGGESTION_RESPONSE_SCHEMA },
  })
  @ApiResponse({
    status: 404,
    description: 'Video not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async suggestions(
    @Param('id') id: string,
  ): Promise<VideoSuggestionResponse[]> {
    const video = await this.findVideoOrFail(id);
    const suggestions = await this.videosService.findSuggestions(video);
    return suggestions.map(toSuggestionResponse);
  }

  @Post(':id/reactions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Toggle a like/dislike on a video',
    description:
      'Idempotent toggle (phase-06-social-interactions/TD-02): reacting again with the same type removes it; a different type switches it. Authenticated.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Reaction toggled' })
  @ApiResponse({
    status: 404,
    description: 'Video not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async react(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
    @Body() dto: CreateReactionDto,
  ): Promise<void> {
    await this.findVideoOrFail(id);
    await this.videoReactionsService.toggle(id, user.sub, dto.type);
  }

  @Get(':id/my-reaction')
  @ApiOperation({
    summary: "Get the authenticated user's own reaction",
    description:
      'Returns the current reaction type, or null, for the authenticated user — used to render the like/dislike buttons highlighted on initial load (phase-06-social-interactions/TD-03).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description: 'Current reaction',
    schema: {
      required: ['type'],
      properties: {
        type: {
          type: 'string',
          enum: Object.values(ReactionType),
          nullable: true,
        },
      },
    },
  })
  async myReaction(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
  ): Promise<{ type: ReactionType | null }> {
    const type = await this.videoReactionsService.getMyReaction(id, user.sub);
    return { type };
  }

  @Public()
  @Get(':id/download')
  @Redirect(undefined, 302)
  @ApiOperation({
    summary: 'Redirect to a presigned download URL',
    description:
      'Redirects (302) to a time-limited presigned URL for downloading the video file. Anonymous access.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 302, description: 'Redirect to presigned URL' })
  @ApiResponse({
    status: 404,
    description: 'Video not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  @ApiResponse({
    status: 409,
    description: 'Video is not ready yet',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  @ApiResponse({
    status: 422,
    description: 'Video processing has failed',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async download(@Param('id') id: string): Promise<{ url: string }> {
    const video = await this.findVideoOrFail(id);
    this.assertReady(video);
    const url = await this.storageService.getPresignedGetUrl(video.storageKey);
    return { url };
  }

  private async findVideoOrFail(id: string): Promise<Video> {
    const video = await this.videoRepository.findOneBy({ id });
    if (!video) throw new VideoNotFoundException();
    return video;
  }

  private assertReady(video: Video): void {
    if (video.status === VideoStatus.FAILED) {
      throw new VideoProcessingFailedException();
    }
    if (video.status !== VideoStatus.READY) {
      throw new VideoNotReadyException();
    }
  }
}
