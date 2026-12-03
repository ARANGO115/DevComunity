import { MigrationInterface, QueryRunner } from "typeorm";

export class AddCommentSoftDeletion1760500000000 implements MigrationInterface {
  name = "AddCommentSoftDeletion1760500000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TABLE `comentarios` ADD `deletedAt` timestamp NULL",
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TABLE `comentarios` DROP COLUMN `deletedAt`",
    );
  }
}
