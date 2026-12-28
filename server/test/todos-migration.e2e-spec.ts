import { randomUUID } from 'node:crypto';
import { DataSource, type QueryRunner } from 'typeorm';
import { loadDatabaseConfig } from '../src/config/load-config.js';
import { databaseOptions } from '../src/database/database-options.js';
import { CreateTodos1798156800000 } from '../src/database/migrations/1798156800000-create-todos.js';
import { IndexTodosForPaging1798329600000 } from '../src/database/migrations/1798329600000-index-todos-for-paging.js';
import { AddUserToTodos1798437600000 } from '../src/database/migrations/1798437600000-add-user-to-todos.js';

describe('the migration that gives todos a user', () => {
  const table = `todos_${randomUUID().slice(0, 8)}`;
  const migration = new AddUserToTodos1798437600000();
  let dataSource: DataSource;
  let onCopy: QueryRunner;

  beforeAll(async () => {
    dataSource = new DataSource(await databaseOptions(loadDatabaseConfig()));
    await dataSource.initialize();
    await dataSource.runMigrations();
    onCopy = {
      query: (sql: string) => dataSource.query(sql.replaceAll('todos', table)),
    } as QueryRunner;
  });

  beforeEach(async () => {
    await new CreateTodos1798156800000().up(onCopy);
    await new IndexTodosForPaging1798329600000().up(onCopy);
  });

  afterEach(async () => {
    await onCopy.query('DROP TABLE IF EXISTS `todos`');
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  const columns = async (): Promise<string[]> => {
    const rows: { Field: string }[] = await onCopy.query(
      'SHOW COLUMNS FROM `todos`',
    );
    return rows.map(({ Field }) => Field);
  };

  it('deletes the todos that exist', async () => {
    await onCopy.query("INSERT INTO `todos` (`title`) VALUES ('old')");
    await migration.up(onCopy);
    expect(await onCopy.query('SELECT * FROM `todos`')).toEqual([]);
    expect(await columns()).toContain('user_id');
  });

  it('works on an empty table, and can be undone and run again', async () => {
    await migration.up(onCopy);
    await migration.down(onCopy);
    expect(await columns()).not.toContain('user_id');
    await migration.up(onCopy);
    expect(await columns()).toContain('user_id');
  });

  it('accepts only todos of an existing user', async () => {
    await migration.up(onCopy);
    await expect(
      onCopy.query("INSERT INTO `todos` (`title`) VALUES ('nobody')"),
    ).rejects.toThrow(/user_id/);
    await expect(
      onCopy.query(
        "INSERT INTO `todos` (`title`, `user_id`) VALUES ('unknown', 4294967295)",
      ),
    ).rejects.toThrow(/foreign key/i);
  });
});
