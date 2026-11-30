import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddViewsCountToVideos1794800000000 implements MigrationInterface {
  name = 'AddViewsCountToVideos1794800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "videos" ADD "viewsCount" integer NOT NULL DEFAULT 0`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "videos" DROP COLUMN "viewsCount"`);
  }
}
