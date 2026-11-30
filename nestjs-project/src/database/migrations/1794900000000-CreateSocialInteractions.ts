import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSocialInteractions1794900000000 implements MigrationInterface {
  name = 'CreateSocialInteractions1794900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // comments
    await queryRunner.query(
      `CREATE TABLE "comments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "videoId" uuid NOT NULL,
        "userId" uuid NOT NULL,
        "parentId" uuid,
        "content" character varying(2000) NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_comments_id" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_comments_videoId" ON "comments" ("videoId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_comments_parentId" ON "comments" ("parentId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "comments" ADD CONSTRAINT "FK_comments_videoId" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "comments" ADD CONSTRAINT "FK_comments_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "comments" ADD CONSTRAINT "FK_comments_parentId" FOREIGN KEY ("parentId") REFERENCES "comments"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    // video_reactions
    await queryRunner.query(
      `CREATE TYPE "public"."video_reactions_type_enum" AS ENUM('like', 'dislike')`,
    );
    await queryRunner.query(
      `CREATE TABLE "video_reactions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "videoId" uuid NOT NULL,
        "userId" uuid NOT NULL,
        "type" "public"."video_reactions_type_enum" NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_video_reactions_id" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_video_reactions_videoId_userId" ON "video_reactions" ("videoId", "userId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "video_reactions" ADD CONSTRAINT "FK_video_reactions_videoId" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "video_reactions" ADD CONSTRAINT "FK_video_reactions_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    // comment_reactions
    await queryRunner.query(
      `CREATE TYPE "public"."comment_reactions_type_enum" AS ENUM('like', 'dislike')`,
    );
    await queryRunner.query(
      `CREATE TABLE "comment_reactions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "commentId" uuid NOT NULL,
        "userId" uuid NOT NULL,
        "type" "public"."comment_reactions_type_enum" NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_comment_reactions_id" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_comment_reactions_commentId_userId" ON "comment_reactions" ("commentId", "userId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "comment_reactions" ADD CONSTRAINT "FK_comment_reactions_commentId" FOREIGN KEY ("commentId") REFERENCES "comments"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "comment_reactions" ADD CONSTRAINT "FK_comment_reactions_userId" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    // subscriptions
    await queryRunner.query(
      `CREATE TABLE "subscriptions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "subscriberUserId" uuid NOT NULL,
        "channelId" uuid NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_subscriptions_id" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_subscriptions_subscriberUserId_channelId" ON "subscriptions" ("subscriberUserId", "channelId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscriptions" ADD CONSTRAINT "FK_subscriptions_subscriberUserId" FOREIGN KEY ("subscriberUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscriptions" ADD CONSTRAINT "FK_subscriptions_channelId" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "subscriptions"`);

    await queryRunner.query(`DROP TABLE "comment_reactions"`);
    await queryRunner.query(`DROP TYPE "public"."comment_reactions_type_enum"`);

    await queryRunner.query(`DROP TABLE "video_reactions"`);
    await queryRunner.query(`DROP TYPE "public"."video_reactions_type_enum"`);

    await queryRunner.query(`DROP TABLE "comments"`);
  }
}
