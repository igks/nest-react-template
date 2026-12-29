import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  cpSync,
  readdirSync,
  readFileSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import mysql from 'mysql2/promise';
import {
  check,
  finish,
  freePorts,
  gpg,
  makeKeys,
  migrate,
  needBuild,
  onExit,
  repoRoot,
  startMysql,
  unpackPackages,
  until,
  work,
} from '../check-support.js';
import { checkFiles } from './check-files.js';

const scripts = path.join(repoRoot, 'deploy/backup');
const backups = path.join(work, 'backups');
const publicKey = path.join(work, 'backup-key.asc');
const text = 'Buy "milk" & café 🥛; it\'s \\ urgent\nsoon';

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
  for (const word of ['milk', 'example.test', 'CREATE', 'users', 'MySQL']) {
    assert.ok(!bytes.includes(word), word);
  }
});

await check('a restore makes a new, equal database', async () => {
  const { status, output } = run('restore.sh', backup);
  assert.equal(status, 0, output);
  const name = output.match(/app_restored_\w+/)?.[0];
  assert.deepEqual((await databases()).toSorted(), ['app', name]);
  assert.deepEqual(await contents(name), before);
  const [[user]] = await root.query(`SELECT email FROM ${name}.users LIMIT 1`);
  assert.equal(user.email, text);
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

const day = 24 * 60 * 60 * 1000;
const kept = ['app-13-days.sql.gpg', 'other-20-days.sql.gpg', '99-notes.txt'];
const expired = ['app-15-days.sql.gpg', 'app-30-days.sql.gpg'];
for (const name of [...kept, ...expired]) {
  const file = path.join(backups, name);
  const time = new Date(Date.now() - Number(name.match(/\d+/)[0]) * day);
  writeFileSync(file, 'old');
  utimesSync(file, time, time);
}

await check('a failed backup removes no old one', () => {
  const existing = readdirSync(backups);
  const env = { DB_NAME: 'missing' };
  assert.notEqual(run({ script: 'backup.sh', env }).status, 0);
  assert.deepEqual(readdirSync(backups), existing);
});

await check('a backup removes those older than 14 days', async () => {
  await sleep(1000);
  const existing = readdirSync(backups);
  const { status, output } = run('backup.sh');
  assert.equal(status, 0, output);
  const files = readdirSync(backups);
  assert.equal(files.length, existing.length - expired.length + 1);
  kept.forEach((name) => assert.ok(files.includes(name), name));
  expired.forEach((name) => assert.ok(!files.includes(name), name));
});

const remote = path.join(work, 'remote');
const withRclone = {
  PATH: `${path.join(unpackPackages('rclone'), 'usr/bin')}:${process.env.PATH}`,
  RCLONE_CONFIG: '/dev/null',
};
await check('a backup can be copied to another place', async () => {
  await sleep(1000);
  const env = { ...withRclone, BACKUP_REMOTE: remote };
  const { status, output } = run({ script: 'backup.sh', env });
  assert.equal(status, 0, output);
  const [name, ...others] = readdirSync(remote);
  assert.deepEqual(others, []);
  assert.deepEqual(
    readFileSync(path.join(remote, name)),
    readFileSync(path.join(backups, name)),
  );
});

await check('a failed copy is reported, and the backup is kept', async () => {
  await sleep(1000);
  const existing = readdirSync(backups);
  const env = { ...withRclone, BACKUP_REMOTE: 'missing:folder' };
  const { status, output } = run({ script: 'backup.sh', env });
  assert.notEqual(status, 0);
  assert.match(output, /copy .* failed/i);
  assert.equal(readdirSync(backups).length, existing.length + 1);
});

await checkFiles({ run, backups, keys, otherKeys, remote, withRclone });

await check('systemd accepts the service, and the timer runs daily', () => {
  const units = path.join(work, 'units');
  cpSync(path.join(scripts, 'systemd'), units, { recursive: true });
  const service = path.join(units, 'app-backup.service');
  const timer = path.join(units, 'app-backup.timer');
  const installed = '/srv/app/current/deploy/backup';
  const services = readdirSync(units).filter((name) => /service$/.test(name));
  for (const name of services) {
    const content = readFileSync(path.join(units, name), 'utf8');
    assert.ok(content.includes(installed));
    writeFileSync(path.join(units, name), content.replace(installed, scripts));
  }
  const { stdout, stderr } = spawnSync(
    'systemd-analyze',
    ['verify', '--man=no', service, timer],
    { encoding: 'utf8' },
  );
  assert.equal(stdout + stderr, '');
  const [, schedule] = readFileSync(timer, 'utf8').match(/^OnCalendar=(.*)$/m);
  const next = execFileSync(
    'systemd-analyze',
    ['calendar', '--iterations=3', schedule],
    { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } },
  );
  const times = [
    ...new Set(next.match(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?= UTC)/g)),
  ].map((time) => Date.parse(`${time}Z`));
  assert.equal(times.length, 3, next);
  assert.deepEqual([times[1] - times[0], times[2] - times[1]], [day, day]);
});

finish(`Look into the backup, which is not readable:
head -c 300 ${backup}
Look at the restored databases:
mysql --defaults-file=${work}/.my.cnf -e 'SHOW DATABASES; SELECT id, email FROM chosen.users'`);

async function fillDatabase() {
  await root.query('CREATE DATABASE app CHARACTER SET utf8mb4');
  await root.query('ALTER USER root@localhost IDENTIFIED BY ?', [password]);
  writeFileSync(
    path.join(work, '.my.cnf'),
    `[client]\nuser=root\npassword=${password}\nsocket=${socketPath}\n`,
    { mode: 0o600 },
  );
  migrate({
    PATH: process.env.PATH,
    NODE_ENV: 'production',
    DB_SOCKET: socketPath,
    DB_USER: 'root',
    DB_PASSWORD: password,
    DB_NAME: 'app',
  });
  for (const email of [text, 'second@example.test', 'third@example.test']) {
    await root.query('INSERT INTO app.users SET ?', {
      email,
      password_hash: 'not a real hash',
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
  assert.equal(found.users?.count, 3, `the accounts in ${database}`);
  return found;
}
