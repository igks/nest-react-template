import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { check, gpg, makeUploadFolder, work } from '../check-support.js';

const day = 24 * 60 * 60 * 1000;

export async function checkFiles(options) {
  const { run, backups, keys, otherKeys, remote, withRclone } = options;
  const uploads = makeUploadFolder();
  for (const size of [1, 5000, 3_000_000]) {
    writeFileSync(path.join(uploads, randomUUID()), randomBytes(size), {
      mode: 0o600,
    });
  }
  const before = contents(uploads);
  writeFileSync(path.join(uploads, `${randomUUID()}.part`), 'unfinished');
  const backUp = (env) =>
    run({ script: 'backup-files.sh', env: { UPLOAD_DIR: uploads, ...env } });
  const saved = () =>
    readdirSync(backups).filter((name) => name.startsWith('app-files-'));
  let backup;

  await check('a backup of the files is one encrypted file', () => {
    const { status, output } = backUp();
    assert.equal(status, 0, output);
    const [name, ...others] = saved();
    assert.deepEqual(others, []);
    assert.match(name, /^app-files-\d{8}T\d{6}Z\.tar\.gpg$/);
    backup = path.join(backups, name);
    assert.match(output, new RegExp(backup));
    assert.ok(!readFileSync(backup).includes(Object.keys(before)[0]));
    assert.equal(statSync(backup).mode & 0o777, 0o600);
  });

  await check('a restore makes a new folder with the same files', () => {
    const folder = path.join(work, 'restored');
    const { status, output } = run('restore-files.sh', backup, folder);
    assert.equal(status, 0, output);
    assert.deepEqual(contents(folder), before);
    assert.equal(statSync(folder).mode & 0o777, 0o700);
  });

  const dump = path.join(work, 'files.tar');
  await check('readable files can be restored too', () => {
    gpg(keys, '--output', dump, '--decrypt', backup);
    const folder = path.join(work, 'readable-files');
    const { status, output } = run('restore-files.sh', dump, folder);
    assert.equal(status, 0, output);
    assert.deepEqual(contents(folder), before);
  });

  const files = {
    damaged: 'damaged.tar.gpg',
    cut: 'cut.tar.gpg',
    cutDump: 'cut.tar',
    link: 'link.tar',
    path: 'path.tar',
  };
  for (const key of Object.keys(files)) {
    files[key] = path.join(work, files[key]);
  }
  const bytes = readFileSync(backup);
  writeFileSync(files.cut, bytes.subarray(0, bytes.length - 100));
  bytes[bytes.length - 100] ^= 1;
  writeFileSync(files.damaged, bytes);
  writeFileSync(files.cutDump, readFileSync(dump).subarray(0, 1_000_000));
  const crafted = path.join(work, 'crafted');
  mkdirSync(crafted);
  const link = randomUUID();
  symlinkSync('/etc/passwd', path.join(crafted, link));
  writeFileSync(path.join(crafted, 'notes.txt'), 'x');
  const tar = (file, name) =>
    execFileSync('tar', ['-cf', file, '-C', crafted, `./${name}`]);
  tar(files.link, link);
  tar(files.path, 'notes.txt');

  const target = path.join(work, 'refused');
  for (const [name, args, message, env] of [
    ['an existing folder', [backup, uploads], /already exists/],
    [
      'the wrong key',
      [backup, target],
      /private key/,
      { GNUPGHOME: otherKeys },
    ],
    ['a damaged backup', [files.damaged, target], /damaged/],
    ['a backup that is cut off', [files.cut, target], /damaged/],
    ['readable files that are cut off', [files.cutDump, target], /damaged/],
    ['a link', [files.link, target], /something else/],
    ['another file name', [files.path, target], /something else/],
    ['a missing file', [path.join(work, 'missing'), target], /not found/],
    ['no folder', [backup], /Usage/],
  ]) {
    await check(`a restore of files refuses ${name}`, () => {
      const existing = readdirSync(work);
      const script = { script: 'restore-files.sh', env };
      const { status, output } = run(script, ...args);
      assert.notEqual(status, 0);
      assert.match(output, message);
      assert.deepEqual(readdirSync(work), existing);
    });
  }

  const fakes = path.join(work, 'fake-programs');
  mkdirSync(fakes);
  const freeSpace = (bytes) => {
    const program = path.join(fakes, 'df');
    writeFileSync(program, `#!/bin/sh\necho Avail\necho ${bytes}\n`);
    chmodSync(program, 0o755);
    return { PATH: `${fakes}:${process.env.PATH}` };
  };
  const gigabyte = 1024 ** 3;
  const old = ['app-files-4-days.tar.gpg', 'app-files-6-days.tar.gpg'];
  const database = 'app-6-days.sql.gpg';
  for (const name of [...old, database]) {
    const file = path.join(backups, name);
    const time = new Date(Date.now() - Number(name.match(/\d+/)[0]) * day);
    writeFileSync(file, 'old');
    utimesSync(file, time, time);
  }
  for (const [name, env, message] of [
    ['less than 1 GB would stay free', freeSpace(gigabyte), /space/],
    ['the folder is missing', { UPLOAD_DIR: '/missing' }, /UPLOAD_DIR/],
    ['the key is missing', { BACKUP_KEY: '/missing.asc' }, /not found/],
  ]) {
    await check(`a backup of files fails clearly when ${name}`, () => {
      const existing = readdirSync(backups);
      const { status, output } = backUp(env);
      assert.notEqual(status, 0);
      assert.match(output, message);
      assert.deepEqual(readdirSync(backups), existing);
    });
  }

  await check('files are kept for 5 days, and databases longer', async () => {
    await sleep(1000);
    const { status, output } = backUp(freeSpace(gigabyte + 4_000_000));
    assert.equal(status, 0, output);
    const names = readdirSync(backups);
    assert.ok(names.includes(old[0]));
    assert.ok(!names.includes(old[1]));
    assert.ok(names.includes(database));
  });

  await check('KEEP_FILES_DAYS sets another number', async () => {
    await sleep(1000);
    assert.equal(backUp({ KEEP_FILES_DAYS: '3' }).status, 0);
    assert.ok(!readdirSync(backups).includes(old[0]));
  });

  await check('a backup of the database leaves the files alone', async () => {
    await sleep(1000);
    const existing = saved();
    assert.equal(run('backup.sh').status, 0);
    assert.deepEqual(saved(), existing);
  });

  await check('files can be copied to another place too', async () => {
    await sleep(1000);
    const { status, output } = backUp({ ...withRclone, BACKUP_REMOTE: remote });
    assert.equal(status, 0, output);
    const name = saved().at(-1);
    assert.deepEqual(
      readFileSync(path.join(remote, name)),
      readFileSync(path.join(backups, name)),
    );
  });
}

function contents(folder) {
  return Object.fromEntries(
    readdirSync(folder).map((name) => {
      const file = path.join(folder, name);
      const content = readFileSync(file, 'base64');
      return [name, [statSync(file).mode & 0o777, content]];
    }),
  );
}
