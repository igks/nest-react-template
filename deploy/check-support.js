import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

export const repoRoot = fileURLToPath(new URL('..', import.meta.url));
export const work = mkdtempSync(path.join(tmpdir(), 'app-check-'));

const cleanups = [];
let failures = 0;

process.once('SIGINT', () => process.exit());
process.once('SIGTERM', () => process.exit());
process.once('exit', () => {
  cleanups.forEach((cleanup) => cleanup());
  rmSync(work, { recursive: true, force: true, maxRetries: 5 });
});

export function onExit(cleanup) {
  cleanups.push(cleanup);
}

export async function check(name, run) {
  try {
    await run();
    console.log(`✓ ${name}`);
  } catch (error) {
    failures++;
    console.log(`✗ ${name}\n  ${error.message.replaceAll('\n', '\n  ')}`);
  }
}

export function finish(whatToTry) {
  process.exitCode = failures ? 1 : 0;
  console.log(failures ? `\n${failures} failed` : '\nAll checks passed');
  if (process.argv.includes('--once')) {
    process.exit();
  }
  console.log(`\n${whatToTry}\nCtrl+C stops everything.`);
  setInterval(() => {}, 60_000);
}

export function needBuild(...folders) {
  for (const folder of folders) {
    if (!existsSync(path.join(repoRoot, folder))) {
      throw new Error(`${folder} is missing. Run "npm run build" first.`);
    }
  }
}

export function readTestEnv() {
  const file = path.join(repoRoot, '.env.test');
  if (existsSync(file)) {
    process.loadEnvFile(file);
  }
  if (!process.env.DB_NAME?.endsWith('_test')) {
    throw new Error('DB_NAME must end in "_test". See .env.test in README.md.');
  }
  return process.env;
}

export function unpackPackages(...packages) {
  const cache = path.join(repoRoot, 'node_modules/.cache', packages[0]);
  if (!existsSync(cache)) {
    console.log(`Unpacking Ubuntu's ${packages.join(' and ')} into ${cache}`);
    const download = mkdtempSync(path.join(work, 'download-'));
    const unpacked = mkdtempSync(path.join(work, 'unpacked-'));
    execFileSync('apt-get', ['download', ...packages], {
      cwd: download,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    for (const file of readdirSync(download)) {
      execFileSync('dpkg-deb', ['-x', path.join(download, file), unpacked]);
    }
    mkdirSync(path.dirname(cache), { recursive: true });
    const copy = `${cache}.${process.pid}`;
    execFileSync('cp', ['-r', unpacked, copy]);
    try {
      renameSync(copy, cache);
    } catch (error) {
      rmSync(copy, { recursive: true });
      if (!existsSync(cache)) {
        throw error;
      }
    }
  }
  return cache;
}

export function start(name, command, args, options) {
  const log = path.join(work, `${path.basename(command)}.log`);
  const output = openSync(log, 'w');
  const child = spawn(command, args, {
    ...options,
    stdio: ['ignore', output, output],
    detached: true,
  });
  child.once('exit', () => {
    console.error(`${readFileSync(log, 'utf8')}\n${name} stopped`);
    process.exit(1);
  });
  onExit(() => {
    if (child.exitCode === null && child.signalCode === null) {
      process.kill(-child.pid, 'SIGKILL');
    }
  });
  return child;
}

export function migrate(env, action = 'run') {
  execFileSync(
    'npx',
    ['typeorm', `migration:${action}`, '-d', 'dist/database/data-source.js'],
    { cwd: path.join(repoRoot, 'server'), env, stdio: 'pipe' },
  );
}

export function makeUploadFolder() {
  return mkdtempSync(path.join(work, 'uploads-'));
}

export function startApi(env) {
  const main = path.join(repoRoot, 'server/dist/main.js');
  start('The API', process.execPath, [main], { env });
}

export function startMysql(port) {
  const unpacked = unpackPackages('mysql-server-core-8.0');
  const binary = path.join(unpacked, 'usr/sbin/mysqld');
  const config = path.join(work, 'my.cnf');
  const socketPath = path.join(work, 'mysqld.sock');
  const appConfig = path.join(repoRoot, 'deploy/mysql/app.cnf');
  writeFileSync(
    config,
    `[mysqld]
basedir=${unpacked}/usr
datadir=${work}/data
socket=${socketPath}
pid-file=${work}/mysqld.pid
port=${port}
${readFileSync(appConfig, 'utf8')}`,
  );
  execFileSync(binary, [`--defaults-file=${config}`, '--initialize-insecure'], {
    stdio: 'pipe',
  });
  const { pid } = start('MySQL', binary, [`--defaults-file=${config}`]);
  return { pid, socketPath };
}

export async function createAccounts(socketPath) {
  const admin = await mysql.createConnection({
    socketPath,
    user: 'root',
    multipleStatements: true,
  });
  const file = path.join(repoRoot, 'deploy/mysql/accounts.sql');
  const [results] = await admin.query(readFileSync(file, 'utf8'));
  await admin.end();
  const generated = results
    .flat()
    .filter((row) => row['generated password'])
    .map((row) => [row.user, row['generated password']]);
  return Object.fromEntries(generated);
}

export function makeKeys(folder) {
  const home = path.join(work, folder);
  mkdirSync(home, { mode: 0o700 });
  onExit(() =>
    spawnSync('gpgconf', ['--homedir', home, '--kill', 'all'], {
      stdio: 'ignore',
    }),
  );
  gpg(
    home,
    ...['--batch', '--passphrase', '', '--quick-generate-key'],
    ...['app backup', 'default', 'default', 'never'],
  );
  return home;
}

export function gpg(home, ...args) {
  return execFileSync('gpg', ['--homedir', home, ...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

export function installPm2() {
  const guide = readFileSync(
    path.join(repoRoot, 'deploy/docs/prepare-server.md'),
    'utf8',
  );
  const version = guide.match(/pm2@(\d+\.\d+\.\d+)/)?.[1];
  assert.ok(version, 'deploy/docs/prepare-server.md names no PM2 version');
  const cache = path.join(repoRoot, `node_modules/.cache/pm2-${version}`);
  const folder = path.join(cache, 'node_modules/pm2');
  if (!existsSync(folder)) {
    console.log(`Installing PM2 ${version} into ${cache}`);
    mkdirSync(cache, { recursive: true });
    execFileSync(
      'npm',
      [
        ...['install', '--prefix', cache, '--ignore-scripts', '--no-audit'],
        ...['--no-fund', `pm2@${version}`],
      ],
      { cwd: cache, stdio: ['ignore', 'ignore', 'inherit'] },
    );
  }
  return folder;
}

export async function freePorts(count) {
  const servers = Array.from({ length: count }, () => net.createServer());
  const found = [];
  for (const each of servers) {
    each.listen(0, '127.0.0.1');
    await once(each, 'listening');
    found.push(each.address().port);
  }
  for (const each of servers) {
    each.close();
  }
  return found;
}

export async function until(attempt) {
  const end = Date.now() + 20_000;
  for (;;) {
    try {
      return await attempt();
    } catch (error) {
      if (Date.now() > end) {
        throw error;
      }
      await sleep(100);
    }
  }
}
