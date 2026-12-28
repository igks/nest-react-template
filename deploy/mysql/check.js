import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import {
  check,
  createAccounts,
  finish,
  freePorts,
  needBuild,
  onExit,
  repoRoot,
  start,
  startMysql,
  until,
  work,
} from '../check-support.js';

const server = path.join(repoRoot, 'server');

needBuild('server/dist');
const [databasePort, apiPort] = await freePorts(2);
const { pid, socketPath } = startMysql(databasePort);
const root = await until(() => connect('root', ''));
await root.query('CREATE DATABASE other');
await root.query('CREATE TABLE other.secrets (id INT)');
const passwords = await createAccounts(socketPath);
const app = await connect('app', passwords.app, 'app');
const migration = await connect(
  'app_migration',
  passwords.app_migration,
  'app',
);

await check('MySQL listens on loopback only', () => {
  const addresses = execFileSync('ss', ['-ltnpH'], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.includes(`pid=${pid},`))
    .map((line) => line.trim().split(/\s+/)[3]);
  assert.deepEqual(addresses, [`127.0.0.1:${databasePort}`]);
});

await check('the X Protocol is off', async () => {
  const [plugins] = await root.query(
    "SELECT plugin_status AS status FROM information_schema.plugins WHERE plugin_name = 'mysqlx'",
  );
  assert.deepEqual(plugins, [{ status: 'DISABLED' }]);
});

await check('only the two accounts are added, for this machine', async () => {
  const [users] = await root.query(
    "SELECT CONCAT(user, '@', host) AS name FROM mysql.user WHERE user NOT LIKE 'mysql.%' ORDER BY name",
  );
  assert.deepEqual(
    users.map(({ name }) => name),
    ['app@localhost', 'app_migration@localhost', 'root@localhost'],
  );
  assert.notEqual(passwords.app, passwords.app_migration);
});

await check('the migration user creates the tables', () => {
  migrate('run');
});

await check('the migration user can undo a migration', () => {
  migrate('revert');
  migrate('run');
});

await check('the API works as the app user', async () => {
  startApi();
  await until(async () =>
    assert.equal((await call('GET', '/health/ready')).status, 200),
  );
  const account = {
    email: 'someone@example.test',
    password: randomBytes(12).toString('hex'),
  };
  const { body: login } = await call('POST', '/auth/register', account);
  const as = { Authorization: `Bearer ${login.accessToken}` };
  const todo = await call('POST', '/todos', { title: 'Try it' }, as);
  assert.equal(todo.status, 201);
  const url = `/todos/${todo.body.id}`;
  const done = await call('PATCH', url, { done: true }, as);
  assert.equal(done.status, 200);
  const list = await call('GET', '/todos', undefined, as);
  assert.equal(list.body.items.length, 1);
  assert.equal((await call('DELETE', url, undefined, as)).status, 204);
});

for (const [name, statement] of [
  ['create a table', 'CREATE TABLE extra (id INT)'],
  ['change a table', 'ALTER TABLE todos ADD extra INT'],
  ['drop a table', 'DROP TABLE todos'],
  ['empty a table at once', 'TRUNCATE TABLE todos'],
  ['add an index', 'CREATE INDEX extra ON todos (title)'],
  ['create a view', 'CREATE VIEW extra AS SELECT 1'],
  [
    'add a trigger',
    'CREATE TRIGGER t BEFORE DELETE ON todos FOR EACH ROW SET @a = 1',
  ],
  ['drop the database', 'DROP DATABASE app'],
]) {
  await check(`the app user cannot ${name}`, () => refused(app, statement));
}

for (const [user, connection] of [
  ['app user', app],
  ['migration user', migration],
]) {
  await check(`the ${user} cannot leave its database`, async () => {
    await refused(connection, 'SELECT * FROM other.secrets');
    await refused(connection, 'SELECT * FROM mysql.user');
    await refused(connection, 'CREATE DATABASE extra');
    await refused(connection, 'CREATE USER extra@localhost');
    await refused(connection, 'GRANT SELECT ON app.* TO root@localhost');
    await refused(connection, "SELECT 'a' INTO OUTFILE '/tmp/app-check'");
    await refused(connection, 'SET GLOBAL max_connections = 1');
  });
}

const client = path.join(work, 'app.cnf');
writeFileSync(
  client,
  `[client]\nuser=app\npassword="${passwords.app}"\nsocket=${socketPath}\n`,
  { mode: 0o600 },
);
finish(`The API runs on http://127.0.0.1:${apiPort}/api/health/ready
Try something as the app user:
mysql --defaults-file=${client} app -e 'SHOW TABLES'
mysql --defaults-file=${client} app -e 'DROP TABLE todos'`);

async function connect(user, password, database) {
  const connection = await mysql.createConnection({
    socketPath,
    user,
    password,
    database,
  });
  onExit(() => connection.destroy());
  return connection;
}

async function refused(connection, statement) {
  await assert.rejects(connection.query(statement), (error) => {
    assert.match(
      error.code,
      /ACCESS_DENIED|ACCESSDENIED|NEED_SUPER/,
      `${error.code}: ${error.message}`,
    );
    return true;
  });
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

function migrate(action) {
  execFileSync(
    'npx',
    ['typeorm', `migration:${action}`, '-d', 'dist/database/data-source.js'],
    { cwd: server, env: databaseEnv('app_migration'), stdio: 'pipe' },
  );
}

function startApi() {
  start('The API', process.execPath, [path.join(server, 'dist/main.js')], {
    env: {
      ...databaseEnv('app'),
      HOST: '127.0.0.1',
      PORT: String(apiPort),
      APP_ORIGIN: 'https://app.localhost',
      REGISTRATION_ENABLED: 'true',
      ACCESS_TOKEN_KEY: randomBytes(32).toString('base64'),
    },
  });
}

async function call(method, url, body, headers) {
  const response = await fetch(`http://127.0.0.1:${apiPort}/api${url}`, {
    method,
    headers: {
      Origin: 'https://app.localhost',
      'X-CSRF': '1',
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text && JSON.parse(text) };
}
