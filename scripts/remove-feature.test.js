import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const list = (folder, ...args) =>
  execFileSync('git', ['ls-files', '-z', ...args], {
    cwd: folder,
    encoding: 'utf8',
  })
    .split('\0')
    .filter((file) => file && existsSync(path.join(folder, file)));
const files = list(
  repoRoot,
  ...['--cached', '--others', '--exclude-standard'],
).filter((file) => !file.startsWith('.plan/'));

const traces = {
  files:
    /upload(?!-artifact)|multer|FilesPage|FileEntity|app-files|-files\.|checkFiles|api\/files|src\/files|page "Files"|remove -- files/i,
  todos: /\btodos?(?!re|")|Todos?[A-Z]/,
};
const ignored = {
  files: /common-passwords|gitleaksignore|^scripts\/|asvs\.md|package-lock/,
  todos:
    /common-passwords|zap-rules|^scripts\/|asvs\.md|add-a-feature\.md|add-audit-columns/,
};

function makeProject(context) {
  const project = mkdtempSync(path.join(tmpdir(), 'remove-feature-'));
  for (const file of files) {
    cpSync(path.join(repoRoot, file), path.join(project, file));
  }
  for (const folder of ['.', 'client', 'server']) {
    const modules = path.join(repoRoot, folder, 'node_modules');
    if (existsSync(modules)) {
      symlinkSync(modules, path.join(project, folder, 'node_modules'));
    }
  }
  writeFileSync(path.join(project, '.git-ignored'), 'node_modules\n');
  git('init', '--quiet');
  git('config', 'core.excludesFile', path.join(project, '.git-ignored'));
  context.after(() => rmSync(project, { recursive: true }));
  commit();
  return {
    project,
    ...{ git, commit, run, read, changes, contents },
    ...{ withTraces, typeCheck, isFormatted },
  };

  function git(...args) {
    execFileSync('git', args, { cwd: project, stdio: 'pipe' });
  }

  function commit() {
    git('add', '--all');
    const author = [
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.test',
    ];
    git(...author, 'commit', '--quiet', '--no-verify', '--message', 'test');
  }

  function run(...args) {
    return spawnSync(process.execPath, ['scripts/remove-feature.js', ...args], {
      cwd: project,
      encoding: 'utf8',
    });
  }
  function read(file) {
    return readFileSync(path.join(project, file), 'utf8');
  }

  function changes() {
    return execFileSync('git', ['status', '--porcelain'], {
      cwd: project,
      encoding: 'utf8',
    });
  }

  function withTraces(feature) {
    return list(project, '--cached', '--others', '--exclude-standard')
      .filter((file) => !ignored[feature].test(file))
      .filter(
        (file) =>
          traces[feature].test(file) || traces[feature].test(read(file)),
      )
      .toSorted();
  }

  async function typeCheck() {
    const checks = ['client', 'server'].map(async (folder) => {
      const tsc = path.join(repoRoot, 'node_modules/.bin/tsc');
      const child = spawn(tsc, ['--noEmit'], {
        cwd: path.join(project, folder),
      });
      let output = '';
      child.stdout.on('data', (data) => (output += data));
      const [status] = await once(child, 'close');
      assert.equal(status, 0, output);
    });
    await Promise.all(checks);
  }

  function isFormatted() {
    const prettier = path.join(repoRoot, 'node_modules/.bin/prettier');
    const changed = list(
      project,
      '--modified',
      '--others',
      '--exclude-standard',
    );
    const { status, stderr } = spawnSync(
      prettier,
      ['--check', '--ignore-unknown', ...changed],
      { cwd: project, encoding: 'utf8' },
    );
    assert.equal(status, 0, stderr);
  }

  function contents() {
    return Object.fromEntries(
      list(project, '--cached', '--others', '--exclude-standard')
        .toSorted()
        .map((file) => [file, read(file)]),
    );
  }
}

describe('feature:remove', { concurrency: 4 }, () => {
  test('removes the files and leaves the todos', async (context) => {
    const { run, read, withTraces, typeCheck, isFormatted } =
      makeProject(context);
    const result = run('files');
    assert.equal(result.stderr, '');
    assert.equal(result.status, 0);
    assert.deepEqual(withTraces('files'), ['docs/remove-a-feature.md']);
    assert.match(read('client/src/app/routes.ts'), /TodosPage/);
    const asvs = read('docs/security/asvs.md');
    assert.doesNotMatch(asvs, /src\/files|V5\.4\.3 Virus|part Files/);
    assert.match(asvs, /Not applicable +\| 77 /);
    assert.doesNotMatch(read('docs/remove-a-feature.md'), /upload-config/);
    const lock = JSON.parse(read('package-lock.json'));
    assert.equal(lock.packages['node_modules/@types/multer'], undefined);
    assert.equal(lock.packages.server.dependencies['file-type'], undefined);
    isFormatted();
    await typeCheck();
  });

  test('removes the todos and leaves the files', async (context) => {
    const { run, read, withTraces, typeCheck, isFormatted } =
      makeProject(context);
    const result = run('todos');
    assert.equal(result.stderr, '');
    assert.equal(result.status, 0);
    assert.deepEqual(withTraces('todos'), ['docs/remove-a-feature.md']);
    assert.doesNotMatch(read('docs/remove-a-feature.md'), /HomePage/);
    assert.match(read('client/src/features/home/HomePage.tsx'), /to="\/files"/);
    assert.doesNotMatch(
      read('server/src/database/migrations/1798340400000-add-audit-columns.ts'),
      /todos/,
    );
    isFormatted();
    await typeCheck();
  });

  test('removes both, and then itself', async (context) => {
    const {
      withTraces,
      project,
      git,
      commit,
      run,
      read,
      contents,
      typeCheck,
      isFormatted,
    } = makeProject(context);
    const result = run('files', 'todos');
    assert.equal(result.stderr, '');
    assert.equal(result.status, 0);
    const together = contents();
    assert.deepEqual([...withTraces('files'), ...withTraces('todos')], []);
    assert.ok(!existsSync(path.join(project, 'scripts/remove-feature.js')));
    assert.ok(!existsSync(path.join(project, 'docs/remove-a-feature.md')));
    assert.doesNotMatch(
      ['README.md', 'package.json', 'docs/add-a-feature.md'].map(read).join(),
      /feature:remove|remove-a-feature/,
    );
    isFormatted();
    await typeCheck();

    git('checkout', '--quiet', '.');
    git('clean', '--quiet', '--force', '-d');
    assert.equal(run('todos').status, 0);
    commit();
    assert.equal(run('files').status, 0);
    assert.deepEqual(contents(), together);
  });

  test('works after the project got its own name', (context) => {
    const { project, commit, run } = makeProject(context);
    const setUp = ['scripts/set-up-project.js', '--name', 'my-shop'];
    execFileSync(process.execPath, setUp, { cwd: project });
    commit();
    const result = run('files', 'todos');
    assert.equal(result.stderr, '');
    assert.equal(result.status, 0);
    assert.ok(!existsSync(path.join(project, 'scripts')));
  });

  test('leaves the migrations of an app that is in use', (context) => {
    const { project, run, read } = makeProject(context);
    const folder = 'server/src/database/migrations';
    const before = readdirSync(path.join(project, folder));
    const result = run('files', 'todos', '--in-use');
    assert.equal(result.status, 0);
    assert.deepEqual(readdirSync(path.join(project, folder)), before);
    assert.match(read(`${folder}/1798340400000-add-audit-columns.ts`), /todos/);
    assert.match(result.stdout, /DROP TABLE `files`/);
    assert.match(result.stdout, /DROP TABLE `todos`/);
  });

  for (const [name, ...args] of [
    ['no feature'],
    ['an unknown feature', 'auth'],
    ['an unknown option', 'files', '--force'],
  ]) {
    test(`refuses ${name} and changes nothing`, (context) => {
      const { run, changes } = makeProject(context);
      const result = run(...args);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /npm run feature:remove -- files/);
      assert.equal(changes(), '');
    });
  }

  test('refuses a feature that is gone already', (context) => {
    const { commit, run, changes } = makeProject(context);
    assert.equal(run('files').status, 0);
    commit();
    const result = run('files');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /files .*removed already/);
    assert.equal(changes(), '');
  });

  test('refuses when there is work that is not committed', (context) => {
    const { project, run, changes } = makeProject(context);
    writeFileSync(path.join(project, 'notes.txt'), 'x');
    const before = changes();
    const result = run('files');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Commit your work first/);
    assert.equal(changes(), before);
  });

  test('changes nothing when the code is not as expected', (context) => {
    const { project, commit, run, changes } = makeProject(context);
    writeFileSync(path.join(project, 'client/src/app/routes.ts'), '');
    commit();
    const result = run('files');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /client\/src\/app\/routes\.ts/);
    assert.equal(changes(), '');
  });

  test('goes on when only a guide was changed, and says so', (context) => {
    const { project, commit, run, read } = makeProject(context);
    writeFileSync(path.join(project, 'docs/how-it-works.md'), 'My own text\n');
    commit();
    const result = run('files');
    assert.equal(result.status, 0);
    assert.equal(read('docs/how-it-works.md'), 'My own text\n');
    assert.match(result.stdout, /docs\/how-it-works\.md/);
  });
});
