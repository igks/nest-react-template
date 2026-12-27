import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateReplacedTokens1798347600000 implements MigrationInterface {
  name = 'CreateReplacedTokens1798347600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`replaced_tokens\` (
        \`id\` int unsigned NOT NULL AUTO_INCREMENT,
        \`created_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        \`created_by\` int unsigned NULL,
        \`updated_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        \`updated_by\` int unsigned NULL,
        \`session_id\` int unsigned NOT NULL,
        \`token_hash\` binary(32) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_replaced_tokens_token_hash\` (\`token_hash\`),
        KEY \`idx_replaced_tokens_session_id\` (\`session_id\`),
        CONSTRAINT \`fk_replaced_tokens_session_id\` FOREIGN KEY (\`session_id\`)
          REFERENCES \`sessions\` (\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `replaced_tokens`');
  }
}
