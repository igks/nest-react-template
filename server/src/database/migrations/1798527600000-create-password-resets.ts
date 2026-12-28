import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePasswordResets1798527600000 implements MigrationInterface {
  name = 'CreatePasswordResets1798527600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`password_resets\` (
        \`id\` int unsigned NOT NULL AUTO_INCREMENT,
        \`created_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        \`created_by\` int unsigned NULL,
        \`updated_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        \`updated_by\` int unsigned NULL,
        \`user_id\` int unsigned NOT NULL,
        \`token_hash\` binary(32) NOT NULL,
        \`expires_at\` datetime(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_password_resets_token_hash\` (\`token_hash\`),
        KEY \`idx_password_resets_user_id\` (\`user_id\`),
        KEY \`idx_password_resets_expires_at\` (\`expires_at\`),
        CONSTRAINT \`fk_password_resets_user_id\` FOREIGN KEY (\`user_id\`)
          REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `password_resets`');
  }
}
