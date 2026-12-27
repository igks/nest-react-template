import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserToTodos1798344000000 implements MigrationInterface {
  name = 'AddUserToTodos1798344000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const [found] = await queryRunner.query('SELECT 1 FROM `todos` LIMIT 1');
    if (found) {
      throw new Error(
        'The todos table has todos without an owner. Delete them, or change this migration to give them to a user.',
      );
    }
    await queryRunner.query(`
      ALTER TABLE \`todos\`
        ADD COLUMN \`user_id\` int unsigned NOT NULL AFTER \`id\`,
        DROP INDEX \`idx_todos_created_at_id\`,
        ADD INDEX \`idx_todos_user_id_created_at_id\`
          (\`user_id\`, \`created_at\`, \`id\`),
        ADD CONSTRAINT \`fk_todos_user_id\` FOREIGN KEY (\`user_id\`)
          REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`todos\`
        DROP FOREIGN KEY \`fk_todos_user_id\`,
        DROP INDEX \`idx_todos_user_id_created_at_id\`,
        DROP COLUMN \`user_id\`,
        ADD INDEX \`idx_todos_created_at_id\` (\`created_at\`, \`id\`)
    `);
  }
}
