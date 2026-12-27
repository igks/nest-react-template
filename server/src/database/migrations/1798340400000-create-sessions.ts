import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSessions1798340400000 implements MigrationInterface {
  name = 'CreateSessions1798340400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`sessions\` (
        \`id\` char(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\` int unsigned NOT NULL,
        \`token_hash\` binary(32) NOT NULL,
        \`created_at\` datetime(3) NOT NULL,
        \`expires_at\` datetime(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_sessions_user_id\` (\`user_id\`),
        CONSTRAINT \`fk_sessions_user_id\` FOREIGN KEY (\`user_id\`)
          REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `sessions`');
  }
}
