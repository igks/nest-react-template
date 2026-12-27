import type { MigrationInterface, QueryRunner } from 'typeorm';

export class IndexSessionsForCleanup1798351200000 implements MigrationInterface {
  name = 'IndexSessionsForCleanup1798351200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE INDEX `idx_sessions_expires_at` ON `sessions` (`expires_at`)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP INDEX `idx_sessions_expires_at` ON `sessions`',
    );
  }
}
