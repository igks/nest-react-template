import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFiles1798534800000 implements MigrationInterface {
  name = 'CreateFiles1798534800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`files\` (
        \`id\` int unsigned NOT NULL AUTO_INCREMENT,
        \`created_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        \`created_by\` int unsigned NULL,
        \`updated_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        \`updated_by\` int unsigned NULL,
        \`user_id\` int unsigned NOT NULL,
        \`name\` varchar(255) NOT NULL,
        \`type\` varchar(50) NOT NULL,
        \`size\` int unsigned NOT NULL,
        \`storage_name\` char(36) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_files_storage_name\` (\`storage_name\`),
        KEY \`idx_files_user_id_created_at_id\` (\`user_id\`, \`created_at\`, \`id\`),
        CONSTRAINT \`fk_files_user_id\` FOREIGN KEY (\`user_id\`)
          REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `files`');
  }
}
