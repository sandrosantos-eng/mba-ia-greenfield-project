import { MigrationInterface, QueryRunner } from 'typeorm';

const CATEGORIES: Array<{ name: string; slug: string }> = [
  { name: 'Música', slug: 'musica' },
  { name: 'Jogos', slug: 'jogos' },
  { name: 'Educação', slug: 'educacao' },
  { name: 'Esportes', slug: 'esportes' },
  { name: 'Tecnologia', slug: 'tecnologia' },
  { name: 'Culinária', slug: 'culinaria' },
  { name: 'Viagem', slug: 'viagem' },
  { name: 'Notícias', slug: 'noticias' },
  { name: 'Comédia', slug: 'comedia' },
  { name: 'Filmes e Séries', slug: 'filmes-e-series' },
  { name: 'Ciência', slug: 'ciencia' },
  { name: 'Outros', slug: 'outros' },
];

export class CreateCategories1794700000000 implements MigrationInterface {
  name = 'CreateCategories1794700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "categories" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(50) NOT NULL, "slug" character varying(50) NOT NULL, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_categories_name" UNIQUE ("name"), CONSTRAINT "UQ_categories_slug" UNIQUE ("slug"), CONSTRAINT "PK_categories_id" PRIMARY KEY ("id"))`,
    );

    for (const category of CATEGORIES) {
      await queryRunner.query(
        `INSERT INTO "categories" ("name", "slug") VALUES ($1, $2)`,
        [category.name, category.slug],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "categories"`);
  }
}
