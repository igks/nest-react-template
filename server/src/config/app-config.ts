import { isIP } from 'node:net';
import { type DatabaseConfig, readDatabaseConfig } from './database-config.js';
import type { EnvReader } from './env-reader.js';

const nodeEnvs = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof nodeEnvs)[number];

// A class, so Nest can inject it by type.
export class AppConfig {
  nodeEnv!: NodeEnv;
  host!: string;
  port!: number;
  // The origin of the SPA, exactly as a browser sends it in "Origin".
  appOrigin!: string;
  registrationEnabled!: boolean;
  database!: DatabaseConfig;
}

export function readAppConfig(reader: EnvReader): AppConfig {
  const nodeEnv = reader.required('NODE_ENV') as NodeEnv;
  if (nodeEnv && !nodeEnvs.includes(nodeEnv)) {
    reader.fail('NODE_ENV', `must be one of ${nodeEnvs.join(', ')}`);
  }

  // Production has no defaults: every setting is a deliberate choice there.
  const read = (name: string, fallback: string): string =>
    reader.production
      ? reader.required(name)
      : (reader.optional(name) ?? fallback);

  const host = read('HOST', '127.0.0.1');
  if (host && host !== 'localhost' && !isIP(host)) {
    reader.fail('HOST', 'must be an IP address or localhost');
  }
  const port = reader.port('PORT', reader.production ? undefined : '3010');
  const appOrigin = read('APP_ORIGIN', 'http://127.0.0.1:5000');
  if (appOrigin && !isOrigin(appOrigin, reader.production)) {
    reader.fail(
      'APP_ORIGIN',
      'must be an origin such as https://example.com, without a path; production needs https',
    );
  }

  return {
    nodeEnv,
    host,
    port,
    appOrigin,
    registrationEnabled: reader.boolean(
      'REGISTRATION_ENABLED',
      reader.production ? undefined : 'true',
    ),
    database: readDatabaseConfig(reader),
  };
}

function isOrigin(value: string, httpsOnly: boolean): boolean {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  const protocols = httpsOnly ? ['https:'] : ['https:', 'http:'];
  return url?.origin === value && protocols.includes(url.protocol);
}
