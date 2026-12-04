import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateAdminBootstrap1760600000000 implements MigrationInterface {
  name = "CreateAdminBootstrap1760600000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`admin_bootstrap\` (
        \`id\` tinyint NOT NULL,
        \`usedAt\` timestamp NULL,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);
    await queryRunner.query("INSERT INTO `admin_bootstrap` (`id`) VALUES (1)");
  }

  async down(): Promise<void> {
    throw new Error(
      "No se puede revertir el registro de inicialización de administrador.",
    );
  }
}
