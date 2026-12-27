import { isIP } from 'node:net';
import type { EnvReader } from './env-reader.js';

export interface DatabaseConfig {
  username: string;
  password: string;
  database: string;
  // Either a Unix socket, or TCP with optional TLS.
  connection:
    { socketPath: string } | { host: string; port: number; caFile?: string };
}

export function readDatabaseConfig(reader: EnvReader): DatabaseConfig {
  return {
    username: reader.required('DB_USER'),
    password: reader.required('DB_PASSWORD'),
    database: reader.required('DB_NAME'),
    connection: readConnection(reader),
  };
}

function readConnection(reader: EnvReader): DatabaseConfig['connection'] {
  const socketPath = reader.optional('DB_SOCKET');
  const caFile = reader.optional('DB_SSL_CA');
  if (socketPath) {
    if (caFile) {
      reader.fail('DB_SSL_CA', 'cannot be combined with DB_SOCKET');
    }
    return { socketPath };
  }

  const host = reader.required('DB_HOST');
  const port = reader.port('DB_PORT');
  if (caFile) {
    // mysql2 does not check the certificate against an IP address.
    if (isIP(host)) {
      reader.fail('DB_HOST', 'must be a host name when DB_SSL_CA is set');
    }
  } else if (reader.production) {
    // Without either, logins fail after a MySQL restart; see README.md.
    reader.fail('DB_SOCKET or DB_SSL_CA', 'is required in production');
  }
  return { host, port, caFile };
}
