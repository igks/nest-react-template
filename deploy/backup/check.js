import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import {
  check,
  finish,
  freePorts,
  gpg,
  makeKeys,
  needBuild,
  onExit,
  repoRoot,
  startMysql,
  until,
  work,
} from '../check-support.js';

const scripts = path.join(repoRoot, 'deploy/backup');
const backups = path.join(work, 'backups');
const publicKey = path.join(work, 'backup-key.asc');
const title = 'Buy "milk" & café 🥛; it\'s \\ urgent\nsoon';

needBuild('server/dist');
const [port] = await freePorts(1);
const { socketPath } = startMysql(port);
const password = randomBytes(12).toString('hex');
const root = await until(() =>
  mysql.createConnection({
    socketPath,
    user: 'root',
    multipleStatements: true,
  }),
);
onExit(() => root.destroy());
await fillDatabase();
const keys = makeKeys('gnupg');
const otherKeys = makeKeys('other-gnupg');
writeFileSync(publicKey, gpg(keys, '--armor', '--export', 'app backup'));
const before = await contents('app');
let backup;

await check('a backup is one file that only its owner can read', () => {
  const { status, output } = run('backup.sh');
  assert.equal(status, 0, output);
  const files = readdirSync(backups);
  assert.equal(files.length, 1);
  assert.match(files[0], /^app-\d{8}T\d{6}Z\.sql\.gpg$/);
  backup = path.join(backups, files[0]);
  assert.match(output, new RegExp(backup));
  assert.equal(statSync(backup).mode & 0o777, 0o600);
  assert.equal(statSync(backups).mode & 0o777, 0o700);
});

await check('the backup has no readable text', () => {
  const bytes = readFileSync(backup);
  for (const text of ['milk', 'example.test', 'CREATE', 'todos', 'MySQL']) {
    assert.ok(!bytes.includes(text), text);
  }
});

await check('a restore makes a new, equal database', async () => {
  const { status, output } = run('restore.sh', backup);
  assert.equal(status, 0, output);
  const name = output.match(/app_restored_\w+/)?.[0];
  assert.deepEqual((await databases()).toSorted(), ['app', name]);
  assert.deepEqual(await contents(name), before);
  const [[todo]] = await root.query(`SELECT title FROM ${name}.todos LIMIT 1`);
  assert.equal(todo.title, title);
  assert.deepEqual(await contents('app'), before);
});

await check('a restore can use a name of your choice', async () => {
  const { status, output } = run('restore.sh', backup, 'chosen');
  assert.equal(status, 0, output);
  assert.deepEqual(await contents('chosen'), before);
});

await check('a readable dump can be restored too', async () => {
  const dump = path.join(work, 'dump.sql');
  writeFileSync(dump, gpg(keys, '--decrypt', backup));
  const { status, output } = run('restore.sh', dump, 'readable');
  assert.equal(status, 0, output);
  assert.deepEqual(await contents('readable'), before);
});

const damaged = path.join(work, 'damaged.sql.gpg');
const cut = path.join(work, 'cut.sql.gpg');
const unfinished = path.join(work, 'unfinished.sql');
if (backup) {
  const bytes = readFileSync(backup);
  writeFileSync(cut, bytes.subarray(0, bytes.length - 100));
  bytes[bytes.length - 100] ^= 1;
  writeFileSync(damaged, bytes);
  const dump = gpg(keys, '--decrypt', backup).toString();
  writeFileSync(unfinished, dump.slice(0, dump.length / 2));
}
for (const [name, args, message, env] of [
  ['an existing database', [backup, 'app'], /app already exists/],
  ['the wrong key', [backup], /private key/, { GNUPGHOME: otherKeys }],
  ['a damaged backup', [damaged], /damaged/],
  ['a backup that is cut off', [cut], /damaged/],
  ['an unfinished dump', [unfinished], /not complete/],
  ['a missing file', [path.join(work, 'missing.sql.gpg')], /not found/],
  ['a dangerous database name', [backup, 'a`; DROP'], /letters/],
  ['no file at all', [], /Usage/],
]) {
  await check(`a restore refuses ${name} and changes nothing`, async () => {
    const existing = await databases();
    const { status, output } = run({ script: 'restore.sh', env }, ...args);
    assert.notEqual(status, 0);
    assert.match(output, message);
    assert.deepEqual(await databases(), existing);
    assert.deepEqual(await contents('app'), before);
  });
}

await check('a restore that MySQL refuses leaves no database', async () => {
  const wrong = path.join(work, 'wrong.sql');
  writeFileSync(
    wrong,
    'CREATE TABLE a (id INT);\nWRONG;\n-- Dump completed on 2026-12-28\n',
  );
  const { status, output } = run('restore.sh', wrong, 'wrong');
  assert.notEqual(status, 0);
  assert.match(output, /failed/);
  assert.ok(!(await databases()).includes('wrong'));
});

const emptyKey = path.join(work, 'empty.asc');
writeFileSync(emptyKey, '');
for (const [name, env, message] of [
  ['the database is missing', { DB_NAME: 'missing' }, /failed/],
  ['the key is missing', { BACKUP_KEY: '/missing.asc' }, /not found/],
  ['the key is not a key', { BACKUP_KEY: emptyKey }, /failed/],
]) {
  await check(`a backup fails clearly when ${name}`, () => {
    const existing = readdirSync(backups);
    const { status, output } = run({ script: 'backup.sh', env });
    assert.notEqual(status, 0);
    assert.match(output, message);
    assert.deepEqual(readdirSync(backups), existing);
  });
}

finish(`Look into the backup, which is not readable:
head -c 300 ${backup}
Look at the restored databases:
mysql --defaults-file=${work}/.my.cnf -e 'SHOW DATABASES; SELECT id, title FROM chosen.todos'`);

async function fillDatabase() {
  await root.query('CREATE DATABASE app CHARACTER SET utf8mb4');
  await root.query('ALTER USER root@localhost IDENTIFIED BY ?', [password]);
  writeFileSync(
    path.join(work, '.my.cnf'),
    `[client]\nuser=root\npassword=${password}\nsocket=${socketPath}\n`,
    { mode: 0o600 },
  );
  execFileSync(
    'npx',
    ['typeorm', 'migration:run', '-d', 'dist/database/data-source.js'],
    {
      cwd: path.join(repoRoot, 'server'),
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        DB_SOCKET: socketPath,
        DB_USER: 'root',
        DB_PASSWORD: password,
        DB_NAME: 'app',
      },
      stdio: 'pipe',
    },
  );
  const [{ insertId }] = await root.query('INSERT INTO app.users SET ?', {
    email: 'someone@example.test',
    password_hash: 'not a real hash',
  });
  for (const each of [title, 'Second todo', 'Third todo']) {
    await root.query('INSERT INTO app.todos SET ?', {
      title: each,
      user_id: insertId,
    });
  }
}

function run(script, ...args) {
  const { script: name = script, env } = script;
  const { status, stdout, stderr } = spawnSync(path.join(scripts, name), args, {
    cwd: work,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      HOME: work,
      GNUPGHOME: keys,
      BACKUP_DIR: backups,
      BACKUP_KEY: publicKey,
      MYSQL: 'mysql',
      ...env,
    },
  });
  return { status, output: stdout + stderr };
}

async function databases() {
  const [rows] = await root.query(
    "SELECT schema_name AS name FROM information_schema.schemata WHERE schema_name NOT IN ('mysql', 'sys', 'information_schema', 'performance_schema')",
  );
  return rows.map(({ name }) => name);
}

async function contents(database) {
  const [tables] = await root.query(
    'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? ORDER BY name',
    [database],
  );
  assert.ok(tables.length >= 5, `${database} has ${tables.length} tables`);
  const found = {};
  for (const { name } of tables) {
    const [[{ count }]] = await root.query(
      `SELECT COUNT(*) AS count FROM ${database}.${name}`,
    );
    const [[{ Checksum: checksum }]] = await root.query(
      `CHECKSUM TABLE ${database}.${name}`,
    );
    found[name] = { count, checksum };
  }
  return found;
}
