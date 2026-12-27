import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { type AppConfig, readAppConfig } from './app-config.js';
import { type DatabaseConfig, readDatabaseConfig } from './database-config.js';
import { EnvReader } from './env-reader.js';

const repoRoot = new URL('../../../', import.meta.url);

export function loadAppConfig(): AppConfig {
  return load(readAppConfig);
}

// For migrations, which need no HTTP settings.
export function loadDatabaseConfig(): DatabaseConfig {
  return load(readDatabaseConfig);
}

function load<T>(read: (reader: EnvReader) => T): T {
  const reader = new EnvReader(withEnvFile(process.env));
  const config = read(reader);
  reader.finish();
  return config;
}

// Tests have their own file, so they never pick up settings from .env.
// Production reads no file: its settings come only from the environment.
export function withEnvFile(
  env: NodeJS.ProcessEnv,
  directory: URL = repoRoot,
): NodeJS.ProcessEnv {
  const name = { development: '.env', test: '.env.test' }[env.NODE_ENV ?? ''];
  if (!name) {
    return env;
  }
  const file = fileURLToPath(new URL(name, directory));
  if (!existsSync(file)) {
    return env;
  }
  return { ...parseEnv(readFileSync(file, 'utf8')), ...env };
}
