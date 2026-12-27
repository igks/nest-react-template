import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTodos1798156800000 implements MigrationInterface {
  name = 'CreateTodos1798156800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`todos\` (
        \`id\` int unsigned NOT NULL AUTO_INCREMENT,
        \`title\` varchar(200) NOT NULL,
        \`done\` boolean NOT NULL DEFAULT false,
        \`created_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `todos`');
  }
}
