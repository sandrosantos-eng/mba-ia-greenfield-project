import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from '../categories/entities/category.entity';
import { Channel } from '../channels/entities/channel.entity';
import { QueueModule } from '../queue/queue.module';
import { ReactionsModule } from '../reactions/reactions.module';
import { StorageModule } from '../storage/storage.module';
import { Video } from './entities/video.entity';
import { UploadController } from './upload.controller';
import { VideosController } from './videos.controller';
import { VideosService } from './videos.service';
import { VideoProcessingWorker } from './video-processing.worker';

@Module({
  imports: [
    TypeOrmModule.forFeature([Video, Category, Channel]),
    QueueModule,
    StorageModule,
    ReactionsModule,
  ],
  // UploadController is registered before VideosController: the tus
  // protocol handler matches `ALL /videos/upload*` and must take precedence
  // over VideosController's `GET /videos/:id` (otherwise `:id` would match
  // the literal "upload" path segment first).
  controllers: [UploadController, VideosController],
  providers: [VideoProcessingWorker, VideosService],
  exports: [TypeOrmModule, VideosService],
})
export class VideosModule {}
