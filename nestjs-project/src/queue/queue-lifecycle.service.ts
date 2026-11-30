import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { PgBoss } from 'pg-boss';
import { PG_BOSS } from './queue.constants';

/**
 * `useFactory` providers return plain objects — Nest never calls lifecycle
 * hooks on them directly, so `PgBoss`'s internal connection pool would
 * otherwise leak across every `app.close()` (each e2e test file boots its
 * own `AppModule`/`QueueModule` instance). This service exists purely to
 * hook `boss.stop()` into `onModuleDestroy`.
 */
@Injectable()
export class QueueLifecycleService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueLifecycleService.name);

  constructor(@Inject(PG_BOSS) private readonly boss: PgBoss) {}

  async onModuleDestroy(): Promise<void> {
    try {
      await this.boss.stop({ graceful: false });
    } catch (error) {
      this.logger.warn(
        `Failed to stop PgBoss cleanly: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
