import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMetadataToVideos1794700000001 implements MigrationInterface {
  name = 'AddMetadataToVideos1794700000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."videos_visibility_enum" AS ENUM('public', 'unlisted')`,
    );
    await queryRunner.query(
      `ALTER TABLE "videos" ADD "title" character varying(255)`,
    );
    await queryRunner.query(`ALTER TABLE "videos" ADD "description" text`);
    await queryRunner.query(`ALTER TABLE "videos" ADD "categoryId" uuid`);
    await queryRunner.query(
      `ALTER TABLE "videos" ADD "visibility" "public"."videos_visibility_enum" NOT NULL DEFAULT 'public'`,
    );
    await queryRunner.query(`ALTER TABLE "videos" ADD "publishedAt" TIMESTAMP`);
    await queryRunner.query(
      `CREATE INDEX "IDX_videos_visibility" ON "videos" ("visibility")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_videos_categoryId" ON "videos" ("categoryId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "videos" ADD CONSTRAINT "FK_videos_categoryId" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "videos" DROP CONSTRAINT "FK_videos_categoryId"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_videos_categoryId"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_videos_visibility"`);
    await queryRunner.query(`ALTER TABLE "videos" DROP COLUMN "publishedAt"`);
    await queryRunner.query(`ALTER TABLE "videos" DROP COLUMN "visibility"`);
    await queryRunner.query(`ALTER TABLE "videos" DROP COLUMN "categoryId"`);
    await queryRunner.query(`ALTER TABLE "videos" DROP COLUMN "description"`);
    await queryRunner.query(`ALTER TABLE "videos" DROP COLUMN "title"`);
    await queryRunner.query(`DROP TYPE "public"."videos_visibility_enum"`);
  }
}
