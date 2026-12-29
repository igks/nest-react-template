import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRegistrationLinks1798531200000 implements MigrationInterface {
  name = 'CreateRegistrationLinks1798531200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`registration_links\` (
        \`id\` int unsigned NOT NULL AUTO_INCREMENT,
        \`created_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        \`created_by\` int unsigned NULL,
        \`updated_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        \`updated_by\` int unsigned NULL,
        \`email\` varchar(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`token_hash\` binary(32) NOT NULL,
        \`expires_at\` datetime(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_registration_links_token_hash\` (\`token_hash\`),
        KEY \`idx_registration_links_email\` (\`email\`),
        KEY \`idx_registration_links_expires_at\` (\`expires_at\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `registration_links`');
  }
}
