import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsers1798336800000 implements MigrationInterface {
  name = 'CreateUsers1798336800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`users\` (
        \`id\` int unsigned NOT NULL AUTO_INCREMENT,
        \`email\` varchar(254) COLLATE utf8mb4_bin NOT NULL,
        \`password_hash\` varchar(255) NOT NULL,
        \`created_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_users_email\` (\`email\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `users`');
  }
}
