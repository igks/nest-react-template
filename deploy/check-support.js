import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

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
    const download = path.join(work, 'download');
    const unpacked = path.join(work, 'unpacked');
    mkdirSync(download);
    execFileSync('apt-get', ['download', ...packages], {
      cwd: download,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    for (const file of readdirSync(download)) {
      execFileSync('dpkg-deb', ['-x', path.join(download, file), unpacked]);
    }
    mkdirSync(path.dirname(cache), { recursive: true });
    execFileSync('cp', ['-r', unpacked, `${cache}.new`]);
    renameSync(`${cache}.new`, cache);
  }
  return cache;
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
