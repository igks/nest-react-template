import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import type { DataSourceOptions } from 'typeorm';
import { TodoEntity } from '../todos/todo.entity.js';
import { CreateTodos1798156800000 } from './migrations/1798156800000-create-todos.js';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));

export interface DatabaseConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
}

export function readDatabaseConfig(env: NodeJS.ProcessEnv): DatabaseConfig {
  const missing: string[] = [];
  const read = (name: string): string => {
    const value = env[name];
    if (!value) {
      missing.push(name);
      return '';
    }
    return value;
  };

  const host = read('DB_HOST');
  const port = Number(read('DB_PORT'));
  const username = read('DB_USER');
  const password = read('DB_PASSWORD');
  const database = read('DB_NAME');

  if (missing.length > 0) {
    throw new Error(`Missing database settings: ${missing.join(', ')}`);
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DB_PORT must be a valid port number');
  }
  return { host, port, username, password, database };
}

export function databaseOptions(): DataSourceOptions {
  const fileEnv = existsSync(envFile)
    ? parseEnv(readFileSync(envFile, 'utf8'))
    : {};
  return {
    type: 'mysql',
    ...readDatabaseConfig({ ...fileEnv, ...process.env }),
    timezone: 'Z',
    synchronize: false,
    entities: [TodoEntity],
    migrations: [CreateTodos1798156800000],
  };
}
