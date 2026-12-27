import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAuditColumns1798340400000 implements MigrationInterface {
  name = 'AddAuditColumns1798340400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['users', 'todos']) {
      await queryRunner.query(`
        ALTER TABLE \`${table}\`
          ADD \`created_by\` int unsigned NULL,
          ADD \`updated_at\` datetime(3) NULL,
          ADD \`updated_by\` int unsigned NULL
      `);
      await queryRunner.query(
        `UPDATE \`${table}\` SET \`updated_at\` = \`created_at\``,
      );
      await queryRunner.query(`
        ALTER TABLE \`${table}\`
          MODIFY \`updated_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3))
      `);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['todos', 'users']) {
      await queryRunner.query(`
        ALTER TABLE \`${table}\`
          DROP \`created_by\`,
          DROP \`updated_at\`,
          DROP \`updated_by\`
      `);
    }
  }
}
