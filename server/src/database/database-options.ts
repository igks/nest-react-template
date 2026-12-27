import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import type { DatabaseConfig } from '../config/database-config.js';
import { UpdatedAtSubscriber } from './auditable-entity.js';
import { loadClasses } from './load-classes.js';

export async function databaseOptions(
  config: DatabaseConfig,
): Promise<DataSourceOptions> {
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
    entities: await loadClasses(
      join(import.meta.dirname, '..'),
      /\.entity\.[jt]s$/,
    ),
    migrations: await loadClasses(
      join(import.meta.dirname, 'migrations'),
      /\.[jt]s$/,
    ),
    subscribers: [UpdatedAtSubscriber],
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
