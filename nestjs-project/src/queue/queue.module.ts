import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import type { ConfigType } from '@nestjs/config';
import type { PgBoss as PgBossType } from 'pg-boss';
import queueConfig from '../config/queue.config';
import { PG_BOSS } from './queue.constants';
import { PROCESS_VIDEO_JOB } from '../videos/videos.constants';
import { QueueLifecycleService } from './queue-lifecycle.service';

@Module({
  imports: [ConfigModule.forFeature(queueConfig)],
  providers: [
    {
      provide: PG_BOSS,
      inject: [queueConfig.KEY],
      useFactory: async (
        config: ConfigType<typeof queueConfig>,
      ): Promise<PgBossType> => {
        // pg-boss is an ESM-only package; a dynamic import keeps this
        // module (imported by every other test suite via AppModule) free
        // of the CJS/ESM interop plumbing Jest needs for static imports of
        // ESM packages (see upload.controller.ts for the same pattern).
        const { PgBoss } = await import('pg-boss');
        const boss = new PgBoss(config.connectionString);
        await boss.start();
        // Queues must exist before send()/work() can target them (pg-boss >=10).
        // Created here so both the API (producer) and the worker (consumer)
        // processes converge on the same retry policy regardless of boot order.
        await boss.createQueue(PROCESS_VIDEO_JOB, {
          retryLimit: 3,
          retryBackoff: true,
        });
        return boss;
      },
    },
    QueueLifecycleService,
  ],
  exports: [PG_BOSS],
})
export class QueueModule {}
