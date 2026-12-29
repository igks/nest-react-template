import { isIP } from 'node:net';
import { type DatabaseConfig, readDatabaseConfig } from './database-config.js';
import type { EnvReader } from './env-reader.js';
import { type MailConfig, readMailConfig } from './mail-config.js';
import { readUploadDir } from './upload-config.js';

const nodeEnvs = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof nodeEnvs)[number];

// A class, so Nest can inject it by type.
export class AppConfig {
  nodeEnv!: NodeEnv;
  host!: string;
  port!: number;
  // The origin of the SPA, exactly as a browser sends it in "Origin".
  appOrigin!: string;
  accessTokenKeys!: Uint8Array[];
  registrationEnabled!: boolean;
  mail!: MailConfig | null;
  emailVerificationEnabled!: boolean;
  uploadDir!: string;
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

  const mail = readMailConfig(reader);

  return {
    nodeEnv,
    host,
    port,
    appOrigin,
    accessTokenKeys: readAccessTokenKeys(reader),
    registrationEnabled: reader.boolean(
      'REGISTRATION_ENABLED',
      reader.production ? undefined : 'true',
    ),
    mail,
    emailVerificationEnabled: readEmailVerification(reader, mail !== null),
    uploadDir: readUploadDir(reader, nodeEnv),
    database: readDatabaseConfig(reader),
  };
}

function readEmailVerification(
  reader: EnvReader,
  mailEnabled: boolean,
): boolean {
  const name = 'EMAIL_VERIFICATION_ENABLED';
  const enabled = reader.boolean(name, reader.production ? undefined : 'false');
  if (enabled && !mailEnabled) {
    reader.fail(name, 'can only be true when MAIL_ENABLED is true');
  }
  return enabled;
}

function readAccessTokenKeys(reader: EnvReader): Uint8Array[] {
  const names = ['ACCESS_TOKEN_KEY'];
  if (reader.optional('ACCESS_TOKEN_PREVIOUS_KEY')) {
    names.push('ACCESS_TOKEN_PREVIOUS_KEY');
  }
  return names.map((name) => readKey(reader, name));
}

function readKey(reader: EnvReader, name: string): Uint8Array {
  const value = reader.required(name);
  const key = Buffer.from(value, 'base64');
  if (value && (key.length < 32 || key.toString('base64') !== value)) {
    reader.fail(name, 'must be at least 32 random bytes in base64');
  }
  return key;
}

function isOrigin(value: string, httpsOnly: boolean): boolean {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  const protocols = httpsOnly ? ['https:'] : ['https:', 'http:'];
  return url?.origin === value && protocols.includes(url.protocol);
}
