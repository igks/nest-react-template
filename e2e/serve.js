import { randomBytes } from 'node:crypto';
import mysql from 'mysql2/promise';
import {
  createAccounts,
  freePorts,
  migrate,
  needBuild,
  startApi,
  startMysql,
  until,
} from '../deploy/check-support.js';
import { domain, startNginx } from '../deploy/nginx/start.js';

needBuild('client/dist', 'server/dist');
const [http, api, database] = await freePorts(3);
const https = Number(process.env.E2E_PORT || 5443);
const { socketPath } = startMysql(database);
await until(async () => {
  const connection = await mysql.createConnection({ socketPath, user: 'root' });
  await connection.end();
});
const passwords = await createAccounts(socketPath);

migrate(databaseEnv('app_migration'));
startApi({
  ...databaseEnv('app'),
  HOST: '127.0.0.1',
  PORT: String(api),
  APP_ORIGIN: `https://${domain}:${https}`,
  REGISTRATION_ENABLED: 'true',
  MAIL_ENABLED: 'false',
  ACCESS_TOKEN_KEY: randomBytes(32).toString('base64'),
});
await startNginx({ http, https, api });
console.log(`The production build runs on https://${domain}:${https}`);

function databaseEnv(user) {
  return {
    PATH: process.env.PATH,
    NODE_ENV: 'production',
    DB_SOCKET: socketPath,
    DB_USER: user,
    DB_PASSWORD: passwords[user],
    DB_NAME: 'app',
  };
}
