import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';
import {
  check,
  finish,
  repoRoot,
  unpackPackages,
  work,
} from '../check-support.js';

const configs = path.join(repoRoot, 'deploy/server');

await check('SSH only accepts keys, and no root login', () => {
  const unpacked = unpackPackages('openssh-server');
  const folder = path.join(work, 'sshd_config.d');
  const main = path.join(work, 'sshd_config');
  const key = path.join(work, 'host_key');
  mkdirSync(folder);
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key]);
  const original = readFileSync(
    path.join(unpacked, 'usr/share/openssh/sshd_config'),
    'utf8',
  );
  assert.ok(original.includes('/etc/ssh/sshd_config.d'));
  writeFileSync(
    main,
    `${original.replace('/etc/ssh/sshd_config.d', folder)}\nHostKey ${key}\n`,
  );
  writeFileSync(
    path.join(folder, '50-cloud-init.conf'),
    'PasswordAuthentication yes\nPermitRootLogin yes\n',
  );
  cpSync(path.join(configs, 'sshd.conf'), path.join(folder, '00-app.conf'));

  const sshd = path.join(unpacked, 'usr/sbin/sshd');
  assert.equal(run(sshd, ['-t', '-f', main]), '');
  const settings = run(sshd, ['-T', '-f', main]).split('\n');
  for (const setting of [
    'permitrootlogin no',
    'passwordauthentication no',
    'kbdinteractiveauthentication no',
    'pubkeyauthentication yes',
    'authenticationmethods publickey',
    'x11forwarding no',
  ]) {
    assert.ok(settings.includes(setting), `not set: ${setting}`);
  }
});

await check('fail2ban blocks repeated failed SSH logins', () => {
  const unpacked = unpackPackages('fail2ban', 'python3-pyasyncore');
  const folder = path.join(work, 'fail2ban');
  cpSync(path.join(unpacked, 'etc/fail2ban'), folder, { recursive: true });
  cpSync(
    path.join(configs, 'fail2ban.local'),
    path.join(folder, 'jail.d/app.local'),
  );
  const client = path.join(unpacked, 'usr/bin/fail2ban-client');
  const env = {
    ...process.env,
    PYTHONPATH: path.join(unpacked, 'usr/lib/python3/dist-packages'),
    PYTHONDONTWRITEBYTECODE: '1',
  };
  assert.match(
    run('python3', [client, '-c', folder, '-t'], env),
    /configuration test is successful/,
  );
  const settings = run('python3', [client, '-c', folder, '-d'], env);
  for (const [name, value] of [
    ['maxretry', '5'],
    ['findtime', "'10m'"],
    ['bantime', "'1h'"],
    ['bantime.increment', 'True'],
  ]) {
    assert.ok(
      settings.includes(`['set', 'sshd', '${name}', ${value}]`),
      `not set: ${name} ${value}`,
    );
  }
  assert.ok(settings.includes("['start', 'sshd']"));
});

await check('logrotate keeps 14 days of the logs of PM2', () => {
  const home = path.join(work, 'home');
  const logs = path.join(home, '.pm2/logs');
  mkdirSync(logs, { recursive: true });
  const { username, gid } = userInfo();
  const group = execFileSync('id', ['-gn', String(username)], {
    encoding: 'utf8',
  }).trim();
  assert.ok(gid > 0);
  const original = readFileSync(path.join(configs, 'logrotate.conf'), 'utf8');
  assert.match(original, /su app app/);
  const file = path.join(work, 'logrotate.conf');
  writeFileSync(
    file,
    original
      .replaceAll('/var/lib/app', home)
      .replace('su app app', `su ${username} ${group}`),
    { mode: 0o644 },
  );
  const logrotate = '/usr/sbin/logrotate';
  assert.doesNotMatch(run(logrotate, ['-d', file]), /error/i);

  const apiLog = path.join(logs, 'app-api-out-0.log');
  const pm2Log = path.join(home, '.pm2/pm2.log');
  const state = path.join(work, 'logrotate.state');
  for (let day = 1; day <= 16; day++) {
    appendFileSync(apiLog, `day ${day}\n`);
    appendFileSync(pm2Log, `day ${day}\n`);
    run(logrotate, ['-f', '-s', state, file]);
  }
  assert.equal(readFileSync(apiLog, 'utf8'), '');
  assert.equal(readdirSync(logs).length, 15);
  assert.equal(
    readFileSync(path.join(logs, 'app-api-out-0.log.1'), 'utf8'),
    'day 16\n',
  );
  assert.equal(readdirSync(path.join(home, '.pm2')).length, 16);
});

finish(
  'There is nothing to open here; the guide is deploy/docs/server-hardening.md.',
);

function run(command, args, env = process.env) {
  const { status, stdout, stderr, error } = spawnSync(command, args, {
    encoding: 'utf8',
    env,
  });
  assert.ifError(error);
  assert.equal(status, 0, stdout + stderr);
  return stdout + stderr;
}
