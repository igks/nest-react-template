import { readFileSync } from 'node:fs';
import type { DataSourceOptions } from 'typeorm';
import type { DatabaseConfig } from '../config/database-config.js';
import { TodoEntity } from '../todos/todo.entity.js';
import { CreateTodos1798156800000 } from './migrations/1798156800000-create-todos.js';
import { IndexTodosForPaging1798329600000 } from './migrations/1798329600000-index-todos-for-paging.js';

export function databaseOptions(config: DatabaseConfig): DataSourceOptions {
  const { username, password, database, connection } = config;
  return {
    type: 'mysql',
    username,
    password,
    database,
    ...connectionOptions(connection),
    connectTimeout: 5_000,
    timezone: 'Z',
    synchronize: false,
    entities: [TodoEntity],
    migrations: [CreateTodos1798156800000, IndexTodosForPaging1798329600000],
  };
}

function connectionOptions(connection: DatabaseConfig['connection']) {
  if ('socketPath' in connection) {
    return { socketPath: connection.socketPath };
  }
  const { host, port, caFile } = connection;
  return {
    host,
    port,
    ssl: caFile && {
      ca: readFileSync(caFile, 'utf8'),
      rejectUnauthorized: true,
      verifyIdentity: true, // off by default in mysql2
    },
  };
}
