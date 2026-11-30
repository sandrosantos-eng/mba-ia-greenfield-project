import { DataSource, EntitySchema, MigrationInterface } from 'typeorm';

interface TestDataSourceOptions {
  synchronize?: boolean;
  migrations?: (new () => MigrationInterface)[];
}

type EntityClass = new (...args: unknown[]) => unknown;

export function createTestDataSource(
  entities: (EntityClass | string | EntitySchema<any>)[],
  options: TestDataSourceOptions = {},
): DataSource {
  const { synchronize = true, migrations } = options;
  return new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? 'db',
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USERNAME ?? 'streamtube',
    password: process.env.DB_PASSWORD ?? 'streamtube',
    database: process.env.DB_DATABASE ?? 'streamtube',
    entities,
    synchronize,
    ...(migrations !== undefined && { migrations, migrationsRun: false }),
  });
}

export async function cleanAllTables(dataSource: DataSource): Promise<void> {
  const tableNames = dataSource.entityMetadatas.map(
    (metadata) => metadata.tableName,
  );
  const knownOrder = [
    'refresh_tokens',
    'verification_tokens',
    'channels',
    'users',
    'videos',
  ];
  for (const tableName of knownOrder) {
    if (tableNames.includes(tableName)) {
      await dataSource.query(`DELETE FROM "${tableName}"`);
    }
  }

  // Test-fixture categories (e.g. `Cat-<uuid>` / `Cat <uuid>`, created
  // directly via `categoryRepository.save(...)` in videos.e2e-spec.ts) must
  // not accumulate in the shared dev/test DB across runs. Scoped to the
  // `Cat` prefix only — unlike the tables above, `categories` also holds the
  // real seeded rows (Música, Jogos, ...) that other specs
  // (categories.e2e-spec.ts) assert on, so a blanket
  // `DELETE FROM "categories"` would be unsafe here.
  if (tableNames.includes('categories')) {
    await dataSource.query(
      `DELETE FROM "categories" WHERE name LIKE 'Cat-%' OR name LIKE 'Cat %'`,
    );
  }
}
