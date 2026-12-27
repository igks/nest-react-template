import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { type AppConfig, readAppConfig } from './app-config.js';
import { EnvReader } from './env-reader.js';
import { withEnvFile } from './load-config.js';

const accessTokenKey = Buffer.alloc(32, 'current');
const previousKey = Buffer.alloc(32, 'previous');
const common = {
  ACCESS_TOKEN_KEY: accessTokenKey.toString('base64'),
  DB_USER: 'someone',
  DB_PASSWORD: 'not-a-real-password',
  DB_NAME: 'some_database',
};
const development = {
  ...common,
  NODE_ENV: 'development',
  DB_HOST: 'db.example',
  DB_PORT: '3307',
};
const production = {
  ...common,
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  PORT: '3010',
  APP_ORIGIN: 'https://app.example',
  DB_SOCKET: '/run/some.sock',
  REGISTRATION_ENABLED: 'false',
};

function read(env: NodeJS.ProcessEnv): AppConfig {
  const reader = new EnvReader(env);
  const config = readAppConfig(reader);
  reader.finish();
  return config;
}

function errorFor(env: NodeJS.ProcessEnv): string {
  try {
    read(env);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('Expected the configuration to be refused');
}

describe('configuration', () => {
  it('has defaults for local development', () => {
    expect(read(development)).toEqual({
      nodeEnv: 'development',
      host: '127.0.0.1',
      port: 3010,
      appOrigin: 'http://127.0.0.1:5000',
      accessTokenKeys: [accessTokenKey],
      registrationEnabled: true,
      database: {
        username: 'someone',
        password: 'not-a-real-password',
        database: 'some_database',
        connection: { host: 'db.example', port: 3307, caFile: undefined },
      },
    });
  });

  it('reads a complete production setup', () => {
    const config = read({ ...production, HOST: '::1', PORT: '8080' });
    expect(config).toMatchObject({
      host: '::1',
      port: 8080,
      appOrigin: 'https://app.example',
      registrationEnabled: false,
      database: { connection: { socketPath: '/run/some.sock' } },
    });
  });

  it('names every missing variable in production', () => {
    const message = errorFor({ NODE_ENV: 'production' });
    for (const name of [
      'HOST',
      'PORT',
      'APP_ORIGIN',
      'ACCESS_TOKEN_KEY',
      'REGISTRATION_ENABLED',
      'DB_HOST',
      'DB_PORT',
      'DB_USER',
      'DB_PASSWORD',
      'DB_NAME',
      'DB_SOCKET or DB_SSL_CA',
    ]) {
      expect(message).toContain(name);
    }
  });

  it('treats an empty variable as missing and names only that one', () => {
    expect(errorFor({ ...development, DB_PASSWORD: '' })).toBe(
      'Invalid configuration: DB_PASSWORD is missing',
    );
  });

  it('refuses to guess NODE_ENV', () => {
    expect(errorFor({ ...development, NODE_ENV: undefined })).toBe(
      'Invalid configuration: NODE_ENV is missing',
    );
  });

  it.each([
    ['NODE_ENV', 'staging'],
    ['HOST', 'some-host'],
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '33.5'],
    ['PORT', '0x50'],
    ['DB_PORT', 'abc'],
    ['APP_ORIGIN', 'app.example'],
    ['APP_ORIGIN', 'https://app.example/'],
    ['APP_ORIGIN', 'ftp://app.example'],
    ['REGISTRATION_ENABLED', 'yes'],
    ['REGISTRATION_ENABLED', 'TRUE'],
    ['ACCESS_TOKEN_KEY', Buffer.alloc(31, 'short').toString('base64')],
    ['ACCESS_TOKEN_KEY', 'not base64, but longer than thirty-two bytes!'],
    ['ACCESS_TOKEN_KEY', 'ab'.repeat(32).slice(0, 63)],
    ['ACCESS_TOKEN_PREVIOUS_KEY', Buffer.alloc(31, 'x').toString('base64')],
  ])('refuses %s=%s without showing the value', (name, value) => {
    const message = errorFor({ ...development, [name]: value });
    expect(message).toContain(name);
    expect(message).not.toContain(value);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('reads REGISTRATION_ENABLED=%s', (value, registrationEnabled) => {
    const env = { ...development, REGISTRATION_ENABLED: value };
    expect(read(env)).toMatchObject({ registrationEnabled });
  });

  it.each([development, production])(
    'requires ACCESS_TOKEN_KEY in $NODE_ENV',
    (env) => {
      expect(errorFor({ ...env, ACCESS_TOKEN_KEY: undefined })).toBe(
        'Invalid configuration: ACCESS_TOKEN_KEY is missing',
      );
    },
  );

  it('puts the previous access token key after the current one', () => {
    const env = {
      ...development,
      ACCESS_TOKEN_PREVIOUS_KEY: previousKey.toString('base64'),
    };
    expect(read(env).accessTokenKeys).toEqual([accessTokenKey, previousKey]);
  });

  it('requires https for APP_ORIGIN in production', () => {
    const env = { ...production, APP_ORIGIN: 'http://app.example' };
    expect(errorFor(env)).toContain('APP_ORIGIN');
  });

  describe('database connection', () => {
    const tcp = { DB_SOCKET: '', DB_HOST: 'db.example', DB_PORT: '3306' };

    it('refuses TCP without TLS in production', () => {
      expect(errorFor({ ...production, ...tcp })).toContain(
        'DB_SOCKET or DB_SSL_CA',
      );
    });

    it('accepts TCP with a CA file in production', () => {
      const env = { ...production, ...tcp, DB_SSL_CA: '/etc/ca.pem' };
      expect(read(env).database.connection).toEqual({
        host: 'db.example',
        port: 3306,
        caFile: '/etc/ca.pem',
      });
    });

    it('refuses an IP address with a CA file', () => {
      const env = { ...development, DB_HOST: '10.0.0.1', DB_SSL_CA: '/ca.pem' };
      expect(errorFor(env)).toContain('DB_HOST must be a host name');
    });

    it('refuses a socket together with a CA file', () => {
      const env = { ...production, DB_SSL_CA: '/ca.pem' };
      expect(errorFor(env)).toContain('DB_SSL_CA cannot be combined');
    });
  });
});

describe('env files', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'config-'));
    writeFileSync(join(directory, '.env'), 'A=dev-file\nB=dev-file\n');
    writeFileSync(join(directory, '.env.test'), 'A=test-file\n');
  });

  afterEach(() => {
    rmSync(directory, { recursive: true });
  });

  const load = (env: NodeJS.ProcessEnv) =>
    withEnvFile(env, pathToFileURL(`${directory}/`));

  it('reads .env in development, below the real environment', () => {
    const env = load({ NODE_ENV: 'development', A: 'real' });
    expect(env).toMatchObject({ A: 'real', B: 'dev-file' });
  });

  it('reads only .env.test in tests', () => {
    const env = load({ NODE_ENV: 'test' });
    expect(env).toEqual({ NODE_ENV: 'test', A: 'test-file' });
  });

  it.each(['production', undefined])(
    'reads no file when NODE_ENV is %s',
    (nodeEnv) => {
      expect(load({ NODE_ENV: nodeEnv })).toEqual({ NODE_ENV: nodeEnv });
    },
  );
});
