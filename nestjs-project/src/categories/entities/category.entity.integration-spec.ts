import { DataSource, Repository } from 'typeorm';
import { createTestDataSource } from '../../test/create-test-data-source';
import { Category } from './category.entity';

const ALL_ENTITIES = [Category];

// NOTE: the real `categories` table is pre-seeded by a migration (12 fixed
// categories, phase-04-channel-management/TD-01) and is NOT part of
// `cleanAllTables`'s wipe list (it's reference/lookup data, not
// user-generated — other suites depend on the seed surviving across the
// whole test run). This spec therefore uses uniquely-generated
// names/slugs per test (never the seeded ones) instead of relying on a
// clean table.
let counter = 0;
function unique(): string {
  return `test-category-${Date.now()}-${++counter}`;
}

describe('Category entity (integration)', () => {
  let dataSource: DataSource;
  let categoryRepository: Repository<Category>;

  beforeAll(async () => {
    dataSource = createTestDataSource(ALL_ENTITIES);
    await dataSource.initialize();
    categoryRepository = dataSource.getRepository(Category);
  });

  afterAll(async () => {
    // Clean up this spec's own fixture rows (never the real seed data —
    // `unique()` guarantees the `test-category-` prefix never collides with
    // a seeded category name) so repeated runs don't accumulate garbage in
    // the shared dev/test DB.
    await dataSource.query(
      `DELETE FROM "categories" WHERE name LIKE 'test-category-%'`,
    );
    await dataSource.destroy();
  });

  it('auto-generates uuid, created_at, and updated_at', async () => {
    const name = unique();
    const saved = await categoryRepository.save(
      categoryRepository.create({ name, slug: name }),
    );

    expect(saved.id).toBeDefined();
    expect(saved.created_at).toBeInstanceOf(Date);
    expect(saved.updated_at).toBeInstanceOf(Date);
  });

  it('enforces unique name constraint', async () => {
    const name = unique();
    await categoryRepository.save(
      categoryRepository.create({ name, slug: `${name}-a` }),
    );

    await expect(
      categoryRepository.save(
        categoryRepository.create({ name, slug: `${name}-b` }),
      ),
    ).rejects.toThrow();
  });

  it('enforces unique slug constraint', async () => {
    const slug = unique();
    await categoryRepository.save(
      categoryRepository.create({ name: `${slug}-a`, slug }),
    );

    await expect(
      categoryRepository.save(
        categoryRepository.create({ name: `${slug}-b`, slug }),
      ),
    ).rejects.toThrow();
  });
});
