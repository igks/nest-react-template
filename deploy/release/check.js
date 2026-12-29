import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import mysql from 'mysql2/promise';
import {
  check,
  createAccounts,
  finish,
  freePorts,
  gpg,
  installPm2,
  makeKeys,
  makeUploadFolder,
  needBuild,
  onExit,
  repoRoot,
  startMysql,
  until,
  work,
} from '../check-support.js';

const scripts = path.join(repoRoot, 'deploy/release');
const app = path.join(work, 'srv');
const releases = path.join(app, 'releases');
const config = path.join(work, 'etc');
const backups = path.join(work, 'backups');
const pm2Home = path.join(work, 'home/.pm2');

needBuild('client/dist', 'server/dist');
const [databasePort, port] = await freePorts(2);
const health = `http://127.0.0.1:${port}/api/health/ready`;
const pm2Folder = installPm2();
const { socketPath } = startMysql(databasePort);
const root = await until(() =>
  mysql.createConnection({ socketPath, user: 'root' }),
);
onExit(() => root.destroy());
const passwords = await createAccounts(socketPath);
const env = prepareServer();
onExit(() => pm2('kill'));

const good = makeArchive('good');
const broken = makeArchive('broken', (folder) =>
  writeFileSync(path.join(folder, 'server/dist/main.js'), 'throw new Error();'),
);
const silent = makeArchive('silent', (folder) =>
  writeFileSync(
    path.join(folder, 'server/dist/main.js'),
    'setInterval(() => {}, 1000);',
  ),
);

await check('a failed first release leaves nothing behind', async () => {
  const { status, output } = run('release.sh', broken);
  assert.notEqual(status, 0);
  assert.match(output, /did not start/);
  assert.ok(!existsSync(path.join(app, 'current')));
  assert.deepEqual(readdirSync(releases), []);
  await assert.rejects(fetch(health));
});

let first;
await check('the first release runs', async () => {
  const { status, output } = run('release.sh', good);
  assert.equal(status, 0, output);
  first = current();
  await runs(first);
  const [tables] = await root.query('SHOW TABLES FROM app');
  assert.ok(tables.length >= 5);
});

await check('the app cannot change a release, but can read it', () => {
  const folder = path.join(releases, first);
  for (const file of ['', 'server/dist/main.js', 'client/dist/index.html']) {
    const { mode } = statSync(path.join(folder, file));
    assert.equal(mode & 0o022, 0, file);
    assert.equal(mode & 0o004, 0o004, file);
  }
  const packages = readdirSync(path.join(folder, 'node_modules'));
  assert.ok(packages.includes('typeorm'));
  assert.ok(!packages.includes('jest') && !packages.includes('react'));
});

let second;
await check('the next release replaces it, after a backup', async () => {
  const before = readdirSync(backups).length;
  const { status, output } = run('release.sh', good);
  assert.equal(status, 0, output);
  second = current();
  assert.notEqual(second, first);
  await runs(second);
  assert.equal(readdirSync(backups).length, before + 1);
});

for (const [name, archive] of [
  ['cannot start', broken],
  ['starts but never answers', silent],
]) {
  await check(`a release that ${name} is switched back`, async () => {
    const { status, output } = run('release.sh', archive);
    assert.notEqual(status, 0);
    assert.match(output, /did not start/);
    assert.match(output, new RegExp(`${second} runs again`));
    await unchanged();
  });
}

await check('a release that is interrupted is switched back', async () => {
  const child = spawn(path.join(scripts, 'release.sh'), [silent], {
    env: { ...env, READY_SECONDS: '60' },
    stdio: 'ignore',
  });
  await until(() => assert.notEqual(current(), second));
  await sleep(500);
  const exit = once(child, 'exit');
  child.kill('SIGTERM');
  const [status] = await exit;
  assert.notEqual(status, 0);
  await unchanged();
});

const badMigration = makeArchive('bad-migration', (folder) =>
  writeFileSync(
    path.join(folder, 'server/dist/database/migrations/9999999999999-bad.js'),
    `export class Bad9999999999999 {
  up(queryRunner) { return queryRunner.query('WRONG'); }
  down() {}
}`,
  ),
);
const incomplete = makeArchive('incomplete', (folder) =>
  execFileSync('rm', ['-r', path.join(folder, 'client')]),
);
const notAnArchive = path.join(work, 'text.tar.gz');
writeFileSync(notAnArchive, 'text');
for (const [name, archive, message, more] of [
  ['the backup fails', good, /not found/, { BACKUP_KEY: '/missing.asc' }],
  ['a migration fails', badMigration, /migration/],
  ['the archive is incomplete', incomplete, /client\/dist\/index\.html/],
  ['the archive is damaged', notAnArchive, /archive/],
  ['the archive is missing', path.join(work, 'missing'), /not found/],
]) {
  await check(`nothing is touched when ${name}`, async () => {
    const pid = apiPid();
    const { status, output } = run('release.sh', archive, more);
    assert.notEqual(status, 0);
    assert.match(output, message);
    await unchanged();
    assert.equal(apiPid(), pid, 'the API was restarted');
  });
}

await check('two releases at once are refused', async () => {
  const lock = spawn('flock', [path.join(app, '.lock'), 'sleep', '30'], {
    detached: true,
    stdio: 'ignore',
  });
  await sleep(300);
  const { status, output } = run('release.sh', good);
  process.kill(-lock.pid);
  assert.notEqual(status, 0);
  assert.match(output, /already running/);
  await unchanged();
});

await check('the migration password stays with the release script', () => {
  for (const file of [
    path.join(pm2Home, 'dump.pm2'),
    `/proc/${apiPid()}/environ`,
  ]) {
    const content = readFileSync(file, 'utf8');
    for (const password of Object.values(passwords)) {
      assert.ok(!content.includes(password), file);
    }
  }
});

const old = ['20200101T000000Z', '20200102T000000Z', '20200103T000000Z'];
let third;
await check('the 6th release removes the oldest one', async () => {
  old.forEach((name) => mkdirSync(path.join(releases, name)));
  const { status, output } = run('release.sh', good);
  assert.equal(status, 0, output);
  third = current();
  await runs(third);
  assert.deepEqual(readdirSync(releases).toSorted(), [
    ...old.slice(1),
    first,
    second,
    third,
  ]);
});

await check('a rollback goes to the release before', async () => {
  const { status, output } = run('rollback.sh');
  assert.equal(status, 0, output);
  await runs(second);
});

await check('the clean-up keeps the release in use', () => {
  const cleanUp = `source ${scripts}/common.sh; clean_up`;
  execFileSync('bash', ['-c', cleanUp], {
    env: { ...env, KEEP_RELEASES: '1' },
  });
  assert.deepEqual(readdirSync(releases).toSorted(), [second, third]);
});

await check('a rollback can name the release', async () => {
  const { status, output } = run('rollback.sh', third);
  assert.equal(status, 0, output);
  await runs(third);
});

await check('a rollback to a broken release is switched back', async () => {
  mkdirSync(path.join(releases, old[0]));
  const { status, output } = run('rollback.sh', old[0]);
  assert.notEqual(status, 0);
  assert.match(output, new RegExp(`${third} runs again`));
  await runs(third);
});

await check('a rollback refuses a release that is not there', async () => {
  for (const name of [old[1], '../..', '.', third]) {
    const pid = apiPid();
    const { status, output } = run('rollback.sh', name);
    assert.notEqual(status, 0, name);
    assert.match(output, new RegExp(`Releases:[^]*${second}`));
    assert.equal(apiPid(), pid);
  }
});

finish(`The API runs on ${health}
The releases are in ${releases}
The one in use: readlink ${app}/current
Go back one release:
${Object.entries(env)
  .map(([name, value]) => `${name}='${value}'`)
  .join(' ')} ${path.join(scripts, 'rollback.sh')}`);

function prepareServer() {
  const home = path.join(work, 'home');
  for (const folder of [app, config, home, path.join(work, 'archives')]) {
    mkdirSync(folder, { recursive: true });
  }
  const key = path.join(config, 'backup-key.asc');
  writeFileSync(
    key,
    gpg(makeKeys('gnupg'), '--armor', '--export', 'app backup'),
  );
  writeFileSync(
    path.join(home, '.my.cnf'),
    `[client]\nuser=root\nsocket=${socketPath}\n`,
  );
  writeEnv('api.env', {
    ...databaseSettings('app'),
    HOST: '127.0.0.1',
    PORT: port,
    APP_ORIGIN: 'https://app.localhost',
    REGISTRATION_ENABLED: 'true',
    MAIL_ENABLED: 'false',
    EMAIL_VERIFICATION_ENABLED: 'false',
    UPLOAD_DIR: makeUploadFolder(),
    ACCESS_TOKEN_KEY: randomBytes(32).toString('base64'),
  });
  writeEnv('migration.env', databaseSettings('app_migration'));
  const ecosystem = readFileSync(
    path.join(repoRoot, 'deploy/pm2/ecosystem.config.cjs'),
    'utf8',
  );
  writeFileSync(
    path.join(config, 'ecosystem.config.cjs'),
    ecosystem.replaceAll('/srv/app', app).replaceAll('/etc/app', config),
  );
  return {
    PATH: `${path.join(pm2Folder, '../.bin')}:${process.env.PATH}`,
    HOME: home,
    npm_config_cache: execFileSync('npm', ['config', 'get', 'cache'], {
      encoding: 'utf8',
    }).trim(),
    APP_DIR: app,
    CONFIG_DIR: config,
    PM2_HOME: pm2Home,
    BACKUP_DIR: backups,
    HEALTH_URL: health,
    READY_SECONDS: '6',
  };
}

function databaseSettings(user) {
  return {
    NODE_ENV: 'production',
    DB_SOCKET: socketPath,
    DB_USER: user,
    DB_PASSWORD: passwords[user],
    DB_NAME: 'app',
  };
}

function writeEnv(name, values) {
  const lines = Object.entries(values).map(
    ([key, value]) => `${key}='${value}'\n`,
  );
  writeFileSync(path.join(config, name), lines.join(''), { mode: 0o600 });
}

function makeArchive(name, change = () => {}) {
  const folder = path.join(work, 'archives', name);
  const archive = `${folder}.tar.gz`;
  for (const file of [
    'package.json',
    'package-lock.json',
    'server/package.json',
    'server/dist',
    'client/package.json',
    'client/dist',
    'deploy/backup',
    'deploy/release',
  ]) {
    cpSync(path.join(repoRoot, file), path.join(folder, file), {
      recursive: true,
    });
  }
  change(folder);
  execFileSync('tar', ['-czf', archive, '-C', folder, '.']);
  return archive;
}

function run(script, argument, more = {}) {
  const { status, stdout, stderr } = spawnSync(
    path.join(scripts, script),
    argument ? [argument] : [],
    { cwd: work, encoding: 'utf8', env: { ...env, ...more } },
  );
  return { status, output: stdout + stderr };
}

function current() {
  return path.basename(readlinkSync(path.join(app, 'current')));
}

function pm2(...args) {
  return execFileSync('pm2', args, {
    cwd: work,
    encoding: 'utf8',
    env: { ...env, PM2_DISABLE_VERSION_CHECK: 'true' },
  });
}

function apiPid() {
  return Number(pm2('pid', 'app-api').trim());
}

async function runs(release) {
  assert.equal(current(), release);
  assert.equal((await fetch(health)).status, 200);
  assert.equal(
    readlinkSync(`/proc/${apiPid()}/cwd`),
    path.join(releases, release, 'server'),
  );
}

async function unchanged() {
  await runs(second);
  assert.deepEqual(readdirSync(releases).toSorted(), [first, second]);
}
