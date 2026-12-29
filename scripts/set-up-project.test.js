import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const script = 'scripts/set-up-project.js';
const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { cwd: repoRoot, encoding: 'utf8' },
)
  .split('\0')
  .filter((file) => file && !file.startsWith('.plan/'))
  .filter((file) => existsSync(path.join(repoRoot, file)));

let project;

beforeEach(() => {
  project = mkdtempSync(path.join(tmpdir(), 'set-up-project-'));
  for (const file of files) {
    cpSync(path.join(repoRoot, file), path.join(project, file));
  }
});

afterEach(() => rmSync(project, { recursive: true }));

const run = (...args) =>
  spawnSync(process.execPath, [script, ...args], {
    cwd: project,
    encoding: 'utf8',
  });

const read = (file) => readFileSync(path.join(project, file), 'utf8');

const contents = () =>
  files.map((file) =>
    existsSync(path.join(project, file)) ? read(file) : null,
  );

function filesWith(pattern) {
  return files.filter(
    (file) => existsSync(path.join(project, file)) && pattern.test(read(file)),
  );
}

test('sets the name, the database names and the ports', () => {
  const result = run(
    ...['--name', 'my-shop', '--api-port', '5000', '--page-port', '3010'],
  );

  assert.equal(result.stderr, '');
  assert.equal(result.status, 0);
  assert.deepEqual(filesWith(/nest.react.template/i), []);
  assert.equal(JSON.parse(read('package.json')).name, 'my-shop');
  const lock = JSON.parse(read('package-lock.json'));
  assert.deepEqual([lock.name, lock.packages[''].name], ['my-shop', 'my-shop']);
  const env = read('.env.example');
  assert.match(env, /^DB_USER=my_shop_app$/m);
  assert.match(env, /^DB_NAME=my_shop$/m);
  assert.match(env, /^#PORT=5000$/m);
  assert.match(env, /^#CLIENT_PORT=3010$/m);
  assert.match(env, /^#APP_ORIGIN=http:\/\/127\.0\.0\.1:3010$/m);
  assert.match(read('client/vite.config.ts'), /CLIENT_PORT \|\| 3010/);
  assert.match(read('client/vite.config.ts'), /env\.PORT \|\| 5000/);
  const config = read('server/src/config/app-config.ts');
  assert.match(config, /'5000'/);
  assert.match(config, /'http:\/\/127\.0\.0\.1:3010'/);
  assert.match(
    read('deploy/nginx/snippets/app-api-proxy.conf'),
    /127\.0\.0\.1:5000;/,
  );
  assert.match(read('server/src/auth/context-words.ts'), /'my-shop'/);
});

test('keeps the ports when none are given', () => {
  assert.equal(run('--name', 'my-shop').status, 0);
  assert.match(read('.env.example'), /^#PORT=3010$/m);
  assert.match(read('.env.example'), /^#CLIENT_PORT=5000$/m);
});

test('leaves no other place with an old port', () => {
  run('--name', 'my-shop', '--api-port', '3999', '--page-port', '5999');
  assert.deepEqual(filesWith(/\b3010\b/), []);
  assert.deepEqual(filesWith(/(127\.0\.0\.1:|port |\|\| )5000\b/), []);
});

test('removes itself, because it works once', () => {
  run('--name', 'my-shop');
  assert.deepEqual(filesWith(/project:setup|set-up-project/), []);
  const { scripts } = JSON.parse(read('package.json'));
  assert.equal(scripts['project:setup'], undefined);
  assert.equal(scripts.test, 'npm run test --workspaces');
  assert.doesNotMatch(read('README.md'), /project:setup/);
  assert.match(read('README.md'), /^# my-shop$/m);
});

for (const [name, ...args] of [
  ['no name'],
  ['an empty name', '--name', ''],
  ['capitals', '--name', 'MyShop'],
  ['a space', '--name', 'my shop'],
  ['an underscore', '--name', 'my_shop'],
  ['a quote', '--name', "my'shop"],
  ['a digit at the start', '--name', '1shop'],
  ['a dash at the end', '--name', 'shop-'],
  ['a name of 2 characters', '--name', 'ab'],
  ['a name of 29 characters', '--name', 'a'.repeat(29)],
  ['the name of a workspace', '--name', 'server'],
  ['the name of a system database', '--name', 'mysql'],
  ['a port that is not a number', '--name', 'shop', '--api-port', '30x0'],
  ['a port below 1024', '--name', 'shop', '--api-port', '80'],
  ['a port above 65535', '--name', 'shop', '--page-port', '65536'],
  ['one port for both', '--name', 'shop', '--api-port', '5000'],
  ['an unknown option', '--name', 'shop', '--port', '4000'],
  ['a loose word', 'shop'],
]) {
  test(`refuses ${name} and changes nothing`, () => {
    const before = contents();
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /npm run project:setup -- --name my-shop/);
    assert.deepEqual(contents(), before);
  });
}

test('changes nothing when a file is not as expected', () => {
  writeFileSync(path.join(project, 'client/vite.config.ts'), '');
  const before = contents();
  const result = run('--name', 'my-shop');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /client\/vite\.config\.ts/);
  assert.deepEqual(contents(), before);
});
