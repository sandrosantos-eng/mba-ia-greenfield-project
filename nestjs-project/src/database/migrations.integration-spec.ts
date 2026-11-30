import { DataSource } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { Channel } from '../channels/entities/channel.entity';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { VerificationToken } from '../auth/entities/verification-token.entity';
import { CreateUsersAndChannels1775687773260 } from './migrations/1775687773260-CreateUsersAndChannels';
import { CreateAuthTokens1777579850478 } from './migrations/1777579850478-CreateAuthTokens';
import { createTestDataSource } from '../test/create-test-data-source';

const MANAGED_TABLES = [
  'users',
  'channels',
  'refresh_tokens',
  'verification_tokens',
];

describe('Database migrations (integration)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = createTestDataSource(
      [User, Channel, RefreshToken, VerificationToken],
      {
        synchronize: false,
        migrations: [
          CreateUsersAndChannels1775687773260,
          CreateAuthTokens1777579850478,
        ],
      },
    );

    await dataSource.initialize();

    // Sequential, not Promise.all: concurrent DDL from multiple connections
    // on overlapping CASCADE targets (e.g. two tables referencing the same
    // FK) can trigger spurious Postgres deadlocks.
    for (const table of MANAGED_TABLES) {
      await dataSource.query(`DROP TABLE IF EXISTS "${table}" CASCADE`);
    }
    await dataSource.query(`DROP TABLE IF EXISTS "migrations" CASCADE`);
    // `DROP TABLE ... CASCADE` does not drop enum types created by a
    // previous (possibly interrupted) run of this suite; leaving it behind
    // makes the next `CREATE TYPE` in the migration fail.
    await dataSource.query(
      `DROP TYPE IF EXISTS "public"."verification_tokens_type_enum" CASCADE`,
    );
  });

  afterAll(async () => {
    // The second test undoes the last migration, leaving token tables missing.
    // Re-apply so the shared DB is fully migrated when subsequent suites run.
    await dataSource.runMigrations();

    // This suite drops the whole `migrations` tracking table (see
    // beforeAll), which also wipes the tracking rows for every migration
    // *after* CreateAuthTokens even though it never touches their
    // underlying tables (videos/categories). Re-insert those records so the
    // shared DB's migration history stays consistent for the rest of the
    // test run (and for a real app bootstrap, e.g. openapi export).
    await dataSource.query(
      `INSERT INTO "migrations" ("timestamp", "name") VALUES
         (1794265474261, 'CreateVideos1794265474261'),
         (1794700000000, 'CreateCategories1794700000000'),
         (1794700000001, 'AddMetadataToVideos1794700000001'),
         (1794800000000, 'AddViewsCountToVideos1794800000000'),
         (1794900000000, 'CreateSocialInteractions1794900000000')
       ON CONFLICT DO NOTHING`,
    );

    // Dropping `users`/`channels` with CASCADE above also silently drops
    // every FK *constraint* that references them from tables created by
    // later migrations (it does not drop those tables, just the
    // constraint) — e.g. `videos.categoryId` has no such FK either
    // (pre-existing gap from phase-04-channel-management, confirmed still
    // present). Re-add the ones introduced by phase-06-social-interactions
    // so the shared DB keeps referential integrity for the rest of the run.
    await dataSource.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_comments_userId') THEN
          ALTER TABLE "comments" ADD CONSTRAINT "FK_comments_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_video_reactions_userId') THEN
          ALTER TABLE "video_reactions" ADD CONSTRAINT "FK_video_reactions_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_comment_reactions_userId') THEN
          ALTER TABLE "comment_reactions" ADD CONSTRAINT "FK_comment_reactions_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_subscriptions_subscriberUserId') THEN
          ALTER TABLE "subscriptions" ADD CONSTRAINT "FK_subscriptions_subscriberUserId" FOREIGN KEY ("subscriberUserId") REFERENCES "users"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_subscriptions_channelId') THEN
          ALTER TABLE "subscriptions" ADD CONSTRAINT "FK_subscriptions_channelId" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE CASCADE;
        END IF;
        -- Pre-existing gap from phase-04-channel-management (fixed here):
        -- videos.categoryId's FK never survived a run of this suite either.
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_videos_categoryId') THEN
          ALTER TABLE "videos" ADD CONSTRAINT "FK_videos_categoryId" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    await dataSource.destroy();
  });

  it('should apply all migrations and create all four tables', async () => {
    const ranMigrations = await dataSource.runMigrations();

    expect(ranMigrations).toHaveLength(2);

    const result = await dataSource.query<{ table_name: string }[]>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])
       ORDER BY table_name`,
      [MANAGED_TABLES],
    );
    const tableNames = result.map((r) => r.table_name);
    expect(tableNames).toEqual([
      'channels',
      'refresh_tokens',
      'users',
      'verification_tokens',
    ]);
  });

  it('should revert the last migration and remove token tables', async () => {
    await dataSource.undoLastMigration();

    const result = await dataSource.query<{ table_name: string }[]>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])`,
      [['refresh_tokens', 'verification_tokens']],
    );
    expect(result).toHaveLength(0);
  });
});
