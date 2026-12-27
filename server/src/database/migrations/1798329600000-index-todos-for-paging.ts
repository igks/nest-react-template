import type { MigrationInterface, QueryRunner } from 'typeorm';

export class IndexTodosForPaging1798329600000 implements MigrationInterface {
  name = 'IndexTodosForPaging1798329600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE INDEX `idx_todos_created_at_id` ON `todos` (`created_at`, `id`)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX `idx_todos_created_at_id` ON `todos`');
  }
}
