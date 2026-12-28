import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTemporaryPasswords1798441200000 implements MigrationInterface {
  name = 'AddTemporaryPasswords1798441200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`users\`
        ADD \`temporary_password_expires_at\` datetime(3) NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `users` DROP `temporary_password_expires_at`',
    );
  }
}
