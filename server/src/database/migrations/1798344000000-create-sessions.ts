import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSessions1798344000000 implements MigrationInterface {
  name = 'CreateSessions1798344000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`sessions\` (
        \`id\` int unsigned NOT NULL AUTO_INCREMENT,
        \`created_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        \`created_by\` int unsigned NULL,
        \`updated_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        \`updated_by\` int unsigned NULL,
        \`user_id\` int unsigned NOT NULL,
        \`token_hash\` binary(32) NOT NULL,
        \`expires_at\` datetime(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_sessions_token_hash\` (\`token_hash\`),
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
