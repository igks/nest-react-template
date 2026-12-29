import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import mysql from 'mysql2/promise';
import {
  createAccounts,
  freePorts,
  makeUploadFolder,
  migrate,
  needBuild,
  startApi,
  startMysql,
  until,
  work,
} from '../deploy/check-support.js';
import { domain, startNginx } from '../deploy/nginx/start.js';
import { startFakeMailProvider } from './fake-mail-provider.js';

needBuild('client/dist', 'server/dist');
const [httpPort, api, database, mailPort, mail, dns, provider] =
  await freePorts(7);
const httpsPort = Number(process.env.E2E_PORT || 5443);
const mails = [];
await startFakeMailProvider({
  port: mailPort,
  onMail: (mail) => mails.push(mail),
});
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
  APP_ORIGIN: `https://${domain}:${httpsPort}`,
  REGISTRATION_ENABLED: 'true',
  MAIL_ENABLED: 'true',
  EMAIL_VERIFICATION_ENABLED: 'true',
  UPLOAD_DIR: makeUploadFolder(),
  MAIL_FROM: 'no-reply@example.test',
  MAIL_API_URL: `http://127.0.0.1:${mailPort}`,
  MAIL_API_TOKEN: 'not-a-real-token',
  ACCESS_TOKEN_KEY: randomBytes(32).toString('base64'),
});
await startNginx({
  http: httpPort,
  https: httpsPort,
  api,
  mail,
  dns,
  provider,
});
showMailsAndLogs(httpsPort + 1);
console.log(`The production build runs on https://${domain}:${httpsPort}`);

function showMailsAndLogs(port) {
  http
    .createServer((request, response) => {
      if (request.url === '/mails') {
        response.end(JSON.stringify(mails));
      } else if (request.url === '/logs') {
        response.end(readLogs());
      } else {
        response.writeHead(404).end();
      }
    })
    .listen(port, '127.0.0.1');
}

function readLogs() {
  return ['access.log', 'error.log', 'node.log']
    .map((name) => readFileSync(path.join(work, name), 'utf8'))
    .join('\n');
}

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
