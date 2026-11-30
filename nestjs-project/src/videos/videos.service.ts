import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CategoryNotFoundException,
  VideoForbiddenException,
  VideoNotFoundException,
  VideoNotPublishableException,
} from '../common/exceptions/domain.exception';
import { Category } from '../categories/entities/category.entity';
import { StorageService } from '../storage/storage.service';
import { UpdateVideoDto } from './dto/update-video.dto';
import { Video, VideoStatus, VideoVisibility } from './entities/video.entity';

const ALLOWED_THUMBNAIL_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const SUGGESTIONS_LIMIT = 10;

@Injectable()
export class VideosService {
  constructor(
    @InjectRepository(Video)
    private readonly videoRepository: Repository<Video>,
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
    private readonly storageService: StorageService,
  ) {}

  async findOwnedOrFail(videoId: string, userId: string): Promise<Video> {
    const video = await this.videoRepository.findOneBy({ id: videoId });
    if (!video) throw new VideoNotFoundException();
    if (video.userId !== userId) throw new VideoForbiddenException();
    return video;
  }

  async updateMetadata(
    videoId: string,
    userId: string,
    dto: UpdateVideoDto,
  ): Promise<Video> {
    const video = await this.findOwnedOrFail(videoId, userId);

    if (dto.categoryId) {
      const category = await this.categoryRepository.findOneBy({
        id: dto.categoryId,
      });
      if (!category) throw new CategoryNotFoundException();
    }

    Object.assign(video, dto);
    return this.videoRepository.save(video);
  }

  async publish(videoId: string, userId: string): Promise<Video> {
    const video = await this.findOwnedOrFail(videoId, userId);

    // Idempotent: publishing an already-published video is a no-op (keeps
    // the original publishedAt), per phase-04-channel-management/TD-02.
    if (video.publishedAt) return video;

    if (video.status !== VideoStatus.READY || !video.title) {
      throw new VideoNotPublishableException();
    }

    video.publishedAt = new Date();
    return this.videoRepository.save(video);
  }

  async updateThumbnail(
    videoId: string,
    userId: string,
    file: { buffer: Buffer; mimetype: string },
  ): Promise<Video> {
    const video = await this.findOwnedOrFail(videoId, userId);

    const thumbnailKey = `thumbnails/${videoId}/${randomUUID()}`;
    await this.storageService.putObject(
      thumbnailKey,
      file.buffer,
      file.mimetype,
    );

    video.thumbnailKey = thumbnailKey;
    return this.videoRepository.save(video);
  }

  static isAllowedThumbnailMimeType(mimetype: string): boolean {
    return ALLOWED_THUMBNAIL_MIME_TYPES.includes(mimetype);
  }

  /**
   * Atomic increment (phase-05-video-viewing/TD-01) — avoids a
   * read-then-write race between concurrent stream requests.
   */
  async incrementViews(videoId: string): Promise<void> {
    await this.videoRepository.increment({ id: videoId }, 'viewsCount', 1);
  }

  /**
   * Suggested videos (phase-05-video-viewing/TD-02): same category as
   * `video`, public + published, excluding `video` itself. Falls back to
   * the most recent public+published videos (any category) if there
   * aren't enough same-category matches.
   */
  async findSuggestions(video: Video): Promise<Video[]> {
    const baseWhere = {
      visibility: VideoVisibility.PUBLIC,
    } as const;

    const sameCategory = video.categoryId
      ? await this.videoRepository
          .createQueryBuilder('video')
          .where('video.id != :id', { id: video.id })
          .andWhere('video.visibility = :visibility', baseWhere)
          .andWhere('video.publishedAt IS NOT NULL')
          .andWhere('video.categoryId = :categoryId', {
            categoryId: video.categoryId,
          })
          .orderBy('video.publishedAt', 'DESC')
          .limit(SUGGESTIONS_LIMIT)
          .getMany()
      : [];

    if (sameCategory.length >= SUGGESTIONS_LIMIT) return sameCategory;

    const excludeIds = [video.id, ...sameCategory.map((v) => v.id)];
    const fallback = await this.videoRepository
      .createQueryBuilder('video')
      .where('video.id NOT IN (:...excludeIds)', { excludeIds })
      .andWhere('video.visibility = :visibility', baseWhere)
      .andWhere('video.publishedAt IS NOT NULL')
      .orderBy('video.publishedAt', 'DESC')
      .limit(SUGGESTIONS_LIMIT - sameCategory.length)
      .getMany();

    return [...sameCategory, ...fallback];
  }
}
