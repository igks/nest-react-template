import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserToTodos1798437600000 implements MigrationInterface {
  name = 'AddUserToTodos1798437600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DELETE FROM `todos`');
    await queryRunner.query(`
      ALTER TABLE \`todos\`
        ADD \`user_id\` int unsigned NOT NULL,
        ADD KEY \`idx_todos_user_id_created_at_id\` (\`user_id\`, \`created_at\`, \`id\`),
        DROP KEY \`idx_todos_created_at_id\`,
        ADD CONSTRAINT \`fk_todos_user_id\` FOREIGN KEY (\`user_id\`)
          REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`todos\`
        DROP FOREIGN KEY \`fk_todos_user_id\`,
        DROP KEY \`idx_todos_user_id_created_at_id\`,
        DROP \`user_id\`,
        ADD KEY \`idx_todos_created_at_id\` (\`created_at\`, \`id\`)
    `);
  }
}
