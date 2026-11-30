import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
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
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { Video, VideoVisibility } from '../videos/entities/video.entity';
import { ChannelsService } from './channels.service';
import { UpdateChannelDto } from './dto/update-channel.dto';
import { Channel } from './entities/channel.entity';

interface ChannelResponse {
  id: string;
  name: string;
  nickname: string;
  description: string | null;
}

interface VideoSummaryResponse {
  id: string;
  title: string | null;
  status: string;
  visibility: VideoVisibility;
  publishedAt: Date | null;
  createdAt: Date;
}

const CHANNEL_RESPONSE_SCHEMA = {
  required: ['id', 'name', 'nickname', 'description'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    name: { type: 'string' },
    nickname: { type: 'string' },
    description: { type: 'string', nullable: true },
  },
};

const PUBLIC_CHANNEL_RESPONSE_SCHEMA = {
  required: [...CHANNEL_RESPONSE_SCHEMA.required, 'subscribersCount'],
  properties: {
    ...CHANNEL_RESPONSE_SCHEMA.properties,
    subscribersCount: { type: 'number' },
  },
};

const VIDEO_SUMMARY_RESPONSE_SCHEMA = {
  type: 'object',
  required: ['id', 'title', 'status', 'visibility', 'publishedAt', 'createdAt'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    title: { type: 'string', nullable: true },
    status: { type: 'string' },
    visibility: { type: 'string', enum: Object.values(VideoVisibility) },
    publishedAt: { type: 'string', format: 'date-time', nullable: true },
    createdAt: { type: 'string', format: 'date-time' },
  },
};

function toChannelResponse(channel: Channel): ChannelResponse {
  return {
    id: channel.id,
    name: channel.name,
    nickname: channel.nickname,
    description: channel.description,
  };
}

function toVideoSummary(video: Video): VideoSummaryResponse {
  return {
    id: video.id,
    title: video.title,
    status: video.status,
    visibility: video.visibility,
    publishedAt: video.publishedAt,
    createdAt: video.created_at,
  };
}

/**
 * Per phase-04-channel-management/TD-05, ownership for `/channels/me*`
 * routes is enforced implicitly by scoping every query to the authenticated
 * `userId` — there is no `:id` param an attacker could substitute.
 */
@ApiTags('channels')
@Controller('channels')
export class ChannelsController {
  constructor(
    private readonly channelsService: ChannelsService,
    @InjectRepository(Video)
    private readonly videoRepository: Repository<Video>,
    private readonly subscriptionsService: SubscriptionsService,
  ) {}

  @Get('me/subscriptions')
  @ApiOperation({
    summary: "List the authenticated user's followed channels",
    description:
      'Returns channels the authenticated user is subscribed to, most recently subscribed first ("área de canais seguidos").',
  })
  @ApiResponse({
    status: 200,
    description: 'List of followed channels',
    schema: { type: 'array', items: CHANNEL_RESPONSE_SCHEMA },
  })
  async listMySubscriptions(
    @CurrentUser() user: { sub: string },
  ): Promise<ChannelResponse[]> {
    const channels = await this.subscriptionsService.findFollowedChannels(
      user.sub,
    );
    return channels.map(toChannelResponse);
  }

  @Get('me')
  @ApiOperation({
    summary: "Get the authenticated user's own channel",
    description:
      'Returns the current channel info for the management/edit forms.',
  })
  @ApiResponse({
    status: 200,
    description: 'Own channel',
    schema: CHANNEL_RESPONSE_SCHEMA,
  })
  async getMyChannel(
    @CurrentUser() user: { sub: string },
  ): Promise<ChannelResponse> {
    const channel = await this.channelsService.findByUserId(user.sub);
    return toChannelResponse(channel);
  }

  @Get('me/videos')
  @ApiOperation({
    summary: "List the authenticated user's own videos",
    description:
      'Returns every video owned by the authenticated user, regardless of status, visibility, or publish state — the data source for the channel management panel.',
  })
  @ApiResponse({
    status: 200,
    description: 'List of owned videos',
    schema: { type: 'array', items: VIDEO_SUMMARY_RESPONSE_SCHEMA },
  })
  async listMyVideos(
    @CurrentUser() user: { sub: string },
  ): Promise<VideoSummaryResponse[]> {
    const videos = await this.videoRepository.find({
      where: { userId: user.sub },
      order: { created_at: 'DESC' },
    });
    return videos.map(toVideoSummary);
  }

  @Patch('me')
  @ApiOperation({
    summary: "Update the authenticated user's own channel",
    description: 'Updates name, nickname, and/or description.',
  })
  @ApiResponse({
    status: 200,
    description: 'Updated channel',
    schema: CHANNEL_RESPONSE_SCHEMA,
  })
  @ApiResponse({
    status: 404,
    description: 'Channel not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  @ApiResponse({
    status: 409,
    description: 'Nickname already taken',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async updateMyChannel(
    @CurrentUser() user: { sub: string },
    @Body() dto: UpdateChannelDto,
  ): Promise<ChannelResponse> {
    const channel = await this.channelsService.updateChannel(user.sub, dto);
    return toChannelResponse(channel);
  }

  @Public()
  @Get(':nickname')
  @ApiOperation({
    summary: 'Get a public channel profile',
    description:
      'Returns channel info, subscribersCount, and its public, published videos. Anonymous access.',
  })
  @ApiParam({ name: 'nickname' })
  @ApiResponse({
    status: 200,
    description: 'Channel profile and public videos',
    schema: {
      required: [...PUBLIC_CHANNEL_RESPONSE_SCHEMA.required, 'videos'],
      properties: {
        ...PUBLIC_CHANNEL_RESPONSE_SCHEMA.properties,
        videos: { type: 'array', items: VIDEO_SUMMARY_RESPONSE_SCHEMA },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Channel not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async getPublicChannel(@Param('nickname') nickname: string): Promise<
    ChannelResponse & {
      subscribersCount: number;
      videos: VideoSummaryResponse[];
    }
  > {
    const channel = await this.channelsService.findByNickname(nickname);
    const [videos, subscribersCount] = await Promise.all([
      this.videoRepository.find({
        where: {
          userId: channel.user_id,
          visibility: VideoVisibility.PUBLIC,
          publishedAt: Not(IsNull()),
        },
        order: { publishedAt: 'DESC' },
      }),
      this.subscriptionsService.countSubscribers(channel.id),
    ]);

    return {
      ...toChannelResponse(channel),
      subscribersCount,
      videos: videos.map(toVideoSummary),
    };
  }

  @Get(':nickname/subscription-status')
  @ApiOperation({
    summary: "Get the authenticated user's subscription status",
    description:
      'Returns whether the authenticated user is subscribed to this channel (phase-06-social-interactions/TD-03).',
  })
  @ApiParam({ name: 'nickname' })
  @ApiResponse({
    status: 200,
    description: 'Subscription status',
    schema: {
      required: ['subscribed'],
      properties: { subscribed: { type: 'boolean' } },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Channel not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async getSubscriptionStatus(
    @Param('nickname') nickname: string,
    @CurrentUser() user: { sub: string },
  ): Promise<{ subscribed: boolean }> {
    const channel = await this.channelsService.findByNickname(nickname);
    const subscribed = await this.subscriptionsService.isSubscribed(
      user.sub,
      channel.id,
    );
    return { subscribed };
  }

  @Post(':nickname/subscribe')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Subscribe to a channel',
    description: 'Idempotent — no-op if already subscribed.',
  })
  @ApiParam({ name: 'nickname' })
  @ApiResponse({ status: 204, description: 'Subscribed' })
  @ApiResponse({
    status: 404,
    description: 'Channel not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async subscribe(
    @Param('nickname') nickname: string,
    @CurrentUser() user: { sub: string },
  ): Promise<void> {
    const channel = await this.channelsService.findByNickname(nickname);
    await this.subscriptionsService.subscribe(user.sub, channel.id);
  }

  @Delete(':nickname/subscribe')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Unsubscribe from a channel',
    description: 'Idempotent — no-op if not subscribed.',
  })
  @ApiParam({ name: 'nickname' })
  @ApiResponse({ status: 204, description: 'Unsubscribed' })
  @ApiResponse({
    status: 404,
    description: 'Channel not found',
    schema: { $ref: getSchemaPath(ApiErrorEnvelope) },
  })
  async unsubscribe(
    @Param('nickname') nickname: string,
    @CurrentUser() user: { sub: string },
  ): Promise<void> {
    const channel = await this.channelsService.findByNickname(nickname);
    await this.subscriptionsService.unsubscribe(user.sub, channel.id);
  }
}
