import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import { userInfo } from 'node:os';
import path from 'node:path';
import { json } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  check,
  finish,
  freePorts,
  needBuild,
  onExit,
  readTestEnv,
  repoRoot,
  until,
  work,
} from '../check-support.js';

const configs = path.join(repoRoot, 'deploy/pm2');
const pm2Home = path.join(work, '.pm2');
const envFile = path.join(work, 'api.env');
const ecosystem = path.join(work, 'ecosystem.config.cjs');
const dump = path.join(pm2Home, 'dump.pm2');
const shellSecret = randomBytes(16).toString('hex');

needBuild('server/dist');
const testEnv = { ...readTestEnv() };
const [port] = await freePorts(1);
const settings = apiSettings();
const pm2Folder = installPm2();
writeConfigs();

onExit(() => pm2('kill'));
pm2('start', ecosystem);
await until(isReady).catch((error) => {
  console.error(pm2('logs', '--nostream', '--lines', '10'));
  throw error;
});

await check('PM2 runs one process, in fork mode', () => {
  const list = processes();
  assert.equal(list.length, 1);
  const {
    exec_mode: mode,
    instances,
    max_memory_restart: memory,
  } = list[0].pm2_env;
  assert.deepEqual([mode, instances], ['fork_mode', 1]);
  assert.equal(memory, 512 * 1024 * 1024);
});

await check('PM2 saves no secret and passes none on', () => {
  pm2('save');
  const { pid } = processes()[0];
  for (const file of [
    dump,
    `/proc/${pid}/environ`,
    `/proc/${pid}/cmdline`,
    path.join(pm2Home, 'pm2.log'),
  ]) {
    const content = readFileSync(file, 'utf8');
    assert.notEqual(content, '');
    const secrets = {
      DB_PASSWORD: settings.DB_PASSWORD,
      ACCESS_TOKEN_KEY: settings.ACCESS_TOKEN_KEY,
      'a secret of the shell': shellSecret,
    };
    for (const [name, value] of Object.entries(secrets)) {
      assert.ok(value && !content.includes(value), `${name} is in ${file}`);
    }
  }
});

await check('the API comes back after a crash', async () => {
  const { pid } = processes()[0];
  process.kill(pid, 'SIGKILL');
  await until(async () => {
    await isReady();
    assert.notEqual(processes()[0].pid, pid);
  });
});

await check('a restart lets an open request finish', async () => {
  const body = '{"email":"nobody@example.test","password":"not a password"}';
  const request = http.request({
    port,
    host: '127.0.0.1',
    path: '/api/auth/login',
    method: 'POST',
    headers: {
      Origin: settings.APP_ORIGIN,
      'X-CSRF': '1',
      'Content-Type': 'application/json',
      'Content-Length': body.length,
    },
  });
  const answer = new Promise((resolve, reject) => {
    request.once('response', resolve).once('error', reject);
  });
  answer.catch(() => {});
  request.write(body.slice(0, 10));
  await sleep(300);
  const { pid } = processes()[0];
  const restart = pm2InBackground('restart', 'app-api');
  await sleep(2500);
  process.kill(pid, 0);
  request.end(body.slice(10));
  assert.equal((await answer).statusCode, 401);
  await restart;
  await until(isReady);
  assert.notEqual(processes()[0].pid, pid);
});

await check('the API comes back when PM2 starts at boot', async () => {
  pm2('kill');
  await assert.rejects(isReady());
  pm2('resurrect');
  await until(isReady);
});

await check('failed starts are tried again, with growing delays', async () => {
  writeEnv({ ...settings, ACCESS_TOKEN_KEY: 'short' });
  const log = path.join(pm2Home, 'pm2.log');
  const before = readFileSync(log, 'utf8').length;
  pm2('restart', 'app-api');
  const delays = await until(() => {
    const lines = readFileSync(log, 'utf8').slice(before);
    const found = [...lines.matchAll(/will restart in (\d+)ms/g)];
    assert.ok(found.length >= 8, 'not tried 8 times');
    return found.map(([, delay]) => Number(delay));
  });
  assert.deepEqual(
    delays,
    delays.toSorted((a, b) => a - b),
  );
  assert.ok(delays.at(-1) > 10 * delays[0], String(delays));
  writeEnv(settings);
  await until(isReady);
});

await check('systemd accepts the unit with its drop-in', () => {
  const unit = path.join(work, 'pm2-app.service');
  const template = path.join(
    pm2Folder,
    'lib/templates/init-scripts/systemd.tpl',
  );
  const values = {
    '%USER%': userInfo().username,
    '%NODE_PATH%': path.dirname(process.execPath),
    '%HOME_PATH%': '/var/lib/app/.pm2',
    '%PM2_PATH%': path.join(pm2Folder, 'bin/pm2'),
  };
  let content = readFileSync(template, 'utf8');
  for (const [name, value] of Object.entries(values)) {
    content = content.replaceAll(name, value);
  }
  writeFileSync(unit, content);
  const dropIn = `${unit}.d`;
  cpSync(path.join(configs, 'pm2-app.service.d'), dropIn, { recursive: true });
  assert.equal(verifyUnit(unit), '');

  writeFileSync(path.join(dropIn, 'wrong.conf'), '[Service]\nWrong=yes\n');
  assert.match(verifyUnit(unit), /wrong\.conf/, 'the drop-in is not read');
});

finish(`The API runs on http://127.0.0.1:${port}/api/health/ready
Kill it, and it comes back: kill -9 ${processes()[0].pid}
PM2 saved this file, without secrets: ${dump}`);

function apiSettings() {
  const example = readFileSync(path.join(configs, 'api.env.example'), 'utf8');
  const names = [...example.matchAll(/^([A-Z_]+)=(.*)$/gm)];
  const values = {
    ...testEnv,
    PORT: String(port),
    APP_ORIGIN: 'https://app.localhost',
    REGISTRATION_ENABLED: 'true',
    ACCESS_TOKEN_KEY: randomBytes(32).toString('base64'),
  };
  delete values.NODE_ENV;
  delete values.HOST;
  return Object.fromEntries(
    names.map(([, name, value]) => [name, values[name] ?? value]),
  );
}

function writeEnv(values) {
  const lines = Object.entries(values).map(
    ([name, value]) => `${name}='${value}'\n`,
  );
  writeFileSync(envFile, lines.join(''), { mode: 0o600 });
}

function writeConfigs() {
  writeEnv(settings);
  let config = readFileSync(path.join(configs, 'ecosystem.config.cjs'), 'utf8');
  for (const [from, to] of [
    ['/srv/app/current/', repoRoot],
    ['/etc/app/api.env', envFile],
  ]) {
    assert.ok(config.includes(from), `${from} is not in the PM2 file`);
    config = config.replaceAll(from, to);
  }
  writeFileSync(ecosystem, config);
}

function installPm2() {
  const readme = readFileSync(path.join(repoRoot, 'deploy/README.md'), 'utf8');
  const version = readme.match(/pm2@(\d+\.\d+\.\d+)/)?.[1];
  assert.ok(version, 'deploy/README.md names no PM2 version');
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

function pm2Command(args) {
  return [
    process.execPath,
    [path.join(pm2Folder, 'bin/pm2'), ...args],
    {
      cwd: work,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        HOME: work,
        PM2_HOME: pm2Home,
        PM2_DISABLE_VERSION_CHECK: 'true',
        SHELL_SECRET: shellSecret,
      },
    },
  ];
}

function pm2(...args) {
  return execFileSync(...pm2Command(args));
}

function pm2InBackground(...args) {
  const [command, commandArgs, options] = pm2Command(args);
  const child = spawn(command, commandArgs, { ...options, stdio: 'ignore' });
  return once(child, 'exit');
}

function processes() {
  const output = pm2('jlist');
  return JSON.parse(output.slice(output.indexOf('[{')));
}

async function isReady() {
  const response = await new Promise((resolve, reject) => {
    http
      .get(`http://127.0.0.1:${port}/api/health/ready`, resolve)
      .once('error', reject);
  });
  assert.deepEqual(
    [response.statusCode, await json(response)],
    [200, { status: 'ok' }],
  );
}

function verifyUnit(unit) {
  const { stderr, stdout } = spawnSync(
    'systemd-analyze',
    ['verify', '--man=no', unit],
    { encoding: 'utf8' },
  );
  return stdout + stderr;
}
