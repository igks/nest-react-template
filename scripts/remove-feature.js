import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const usage = `Usage:
npm run feature:remove -- files
npm run feature:remove -- todos
npm run feature:remove -- files todos

Add --in-use when a database with real data exists.`;

const migrations = 'server/src/database/migrations';
const todosPage = 'client/src/features/todos/TodosPage.tsx';
const filesFolder = 'client/src/features/files';
const homePage = 'client/src/features/home/HomePage.tsx';
const guide = 'docs/remove-a-feature.md';
const checkScripts = ['mysql', 'nginx', 'pm2', 'release'].map(
  (part) => `deploy/${part}/check.js`,
);

const cut = (part) => (text) => text.replace(part, '');
const swap = (from, to) => (text) => text.replaceAll(from, () => to);
const cutLines = (pattern) => (text) =>
  text
    .split('\n')
    .filter((line) => !pattern.test(line))
    .join('\n');
const cutBlocks = (name) =>
  cut(new RegExp(`^( +)${name}: \\{\\n[^]*?^\\1\\};\\n`, 'gm'));
const optional = (edit) => Object.assign(edit, { optional: true });

function cutSection(heading) {
  const { length } = heading.match(/^#+/)[0];
  return (text) => {
    const start = text.indexOf(`${heading}\n`);
    if (start === -1) {
      return text;
    }
    const next = new RegExp(`^#{1,${length}} `, 'm');
    const rest = text.slice(start + heading.length);
    const end = rest.search(next);
    return end === -1
      ? `${text.slice(0, start).trimEnd()}\n`
      : text.slice(0, start) + rest.slice(end);
  };
}

function editJson(change) {
  return (text) => {
    const content = JSON.parse(text);
    change(content);
    return `${JSON.stringify(content, null, 2)}\n`;
  };
}

function cutPackages(server) {
  delete server.dependencies['file-type'];
  delete server.devDependencies['@types/multer'];
}

const features = {
  files: {
    folders: ['server/src/files', 'client/src/features/files'],
    files: [
      'deploy/backup/backup-files.sh',
      'deploy/backup/check-files.js',
      'deploy/backup/restore-files.sh',
      'deploy/backup/systemd/app-backup-files.service',
      'deploy/nginx/check-files.js',
      'deploy/nginx/conf.d/app-05-files.conf',
      'deploy/nginx/snippets/app-files.conf',
      'e2e/files.spec.js',
      'server/src/config/upload-config.spec.ts',
      'server/src/config/upload-config.ts',
      'server/test/files.e2e-spec.ts',
      'server/test/support/sample-files.ts',
    ],
    migrations: ['create-files'],
    table: 'files',
    leftOnServer:
      'The uploaded files themselves are still in UPLOAD_DIR. On a server, take app-files.conf and app-05-files.conf out of Nginx, and app-backup-files.service out of systemd.',
    edits: ({ project }) => ({
      '.env.example': [
        cut(/\n# Where uploaded files are stored\.[^]*?#UPLOAD_DIR=.*\n/),
      ],
      '.gitignore': [cutLines(/^\/uploads(-test)?\/$/)],
      'package-lock.json': [
        editJson(({ packages }) => {
          cutPackages(packages.server);
          delete packages['node_modules/@types/multer'];
        }),
      ],
      'server/package.json': [editJson(cutPackages)],
      'server/src/app.module.ts': [cutLines(/FilesModule/)],
      'server/src/config/app-config.ts': [cutLines(/uploadDir/i)],
      'server/src/config/config.spec.ts': [cutLines(/UPLOAD_DIR|uploadDir/)],
      'server/src/users/users.service.ts': [
        cut(/ {2}async lock\([^]*?\n {2}\}\n\n/),
      ],
      'client/src/app/routes.ts': [cutLines(/FilesPage/)],
      [startPage(project)]: [cut(/ *<Link to="\/files"[^]*?<\/Link>\n/)],
      'client/src/lib/api-schema.ts': [
        cutBlocks('"/api/files[^"]*"'),
        cutBlocks('(?:StoredFile|FilePage)'),
        cutBlocks('FilesController_\\w+'),
      ],
      'deploy/check-support.js': [
        cut(/export function makeUploadFolder[^]*?\n\}\n\n/),
      ],
      ...Object.fromEntries(
        [...checkScripts, 'e2e/serve.js'].map((file) => [
          file,
          [cutLines(/makeUploadFolder/)],
        ]),
      ),
      'deploy/nginx/check.js': [
        cutLines(/makeUploadFolder|check-files\.js/),
        cut(/ {2}await checkFiles\([^]*?\n {2}\}\);\n/),
      ],
      'deploy/nginx/conf.d/app-20-https.conf': [
        cut('    include snippets/app-files.conf;\n\n'),
      ],
      'deploy/backup/check.js': [
        cutLines(/check-files\.js/),
        cut(/^await checkFiles\([^]*?\);\n\n/m),
      ],
      'deploy/backup/systemd/app-backup.service': [
        cutLines(/app-backup-files/),
      ],
      'deploy/pm2/api.env.example': [
        cut(/\n# Where uploaded files are stored\.[^]*?UPLOAD_DIR=.*\n/),
      ],
      'e2e/test.js': [swap('401|415|429', '401|429')],
      'README.md': [
        cut(' Users can also upload files and get them back.'),
        cut(', `UPLOAD_DIR`'),
      ],
      'deploy/README.md': [
        swap(
          'daily backups of the database and the files, and how to restore them',
          'daily backups, and how to restore one',
        ),
      ],
      'deploy/docs/backups.md': [
        cutSection('## Uploaded files'),
        cut(' -u app-backup-files.service'),
        swap('## Restore the database', '## Restore'),
      ],
      'deploy/docs/deploy-app.md': [
        cutLines(/^sudo install .*\/uploads$/),
        cut(/^`UPLOAD_DIR` is the folder.*\n\n/m),
        cut(/^\*\*Does it have no `UPLOAD_DIR` yet\?\*\*.*\n\n/m),
        cutSection('## Add files to a server that runs already'),
        cut(/ `sudo du -sh [^]*?FROM files [^]*?```/),
      ],
      'deploy/docs/reference.md': [
        cutLines(
          /^\| (`(snippets\/app-files|conf\.d\/app-05-files|backup\/(backup|restore)-files)|(open )?uploads and downloads)/,
        ),
        cut(
          '; those for files are in `app-05-files.conf` and `app-files.conf`',
        ),
        cut(/^A body may have 64 KB, and 11 MB.*\n\n/m),
        cut(/^A backup of the files is a script of its own.*\n\n/m),
        cutLines(/^- `UPLOAD_DIR` in/),
      ],
      'deploy/docs/simple-deploy.md': [
        cutLines(/^mkdir -m 700 uploads$|^\| `UPLOAD_DIR`/),
        cut(
          /^If it has no `UPLOAD_DIR` yet[^]*?copy `\/srv\/app\/uploads`.*\n\n/m,
        ),
      ],
      'docs/add-a-feature.md': [cutSection('### A feature with files')],
      'docs/how-it-works.md': [
        cutSection('### The page for files'),
        cutSection('### Files'),
      ],
      'docs/security/decisions.md': [
        cutSection('## Files'),
        cutLines(
          /^\| (file|name of a file|size of an upload|files per user|files in total|uploads and downloads|files|file: .*?|personal +\| files and their names) +\|/,
        ),
        swap(
          'a short query with an index, or a file that is read or written in small parts.',
          'a short query with an index.',
        ),
      ],
      'docs/security/asvs.md': [
        cutLines(/^- \*\*V5\.4\.3 /),
        resetUploadRows,
        countResults,
      ],
      [guide]: [cutLines(/^\| `files`/), cutSection('### By hand: the files')],
    }),
  },
  todos: {
    folders: ['server/src/todos', 'client/src/features/todos'],
    files: [
      'e2e/todos.spec.js',
      'server/test/support/in-memory-todo-store.ts',
      'server/test/todos-migration.e2e-spec.ts',
      'server/test/todos.e2e-spec.ts',
    ],
    migrations: ['create-todos', 'index-todos-for-paging', 'add-user-to-todos'],
    table: 'todos',
    leftOnServer:
      'docs/add-a-feature.md and some rows of docs/security/asvs.md still name files of the todos as examples. Name the matching files of your own feature there.',
    edits: ({ inUse }) => ({
      'server/src/app.module.ts': [cutLines(/TodosModule/)],
      'server/src/auth/context-words.ts': [cutLines(/^ *'todo',$/)],
      'server/test/registration-link.e2e-spec.ts': [
        swap('ann+todos', 'ann+app'),
      ],
      'client/index.html': [swap('<title>Todos<', '<title>Home<')],
      'client/src/app/routes.ts': [
        swap('features/todos/TodosPage', 'features/home/HomePage'),
        swap('TodosPage', 'HomePage'),
      ],
      'client/src/app/routes.test.tsx': [
        swap('features/todos/TodosPage', 'features/home/HomePage'),
        swap('TodosPage', 'HomePage'),
        swap('<h1>Todos', '<h1>Home'),
        swap("'Todos'", "'Home'"),
        swap('shows the todos on', 'shows the home page on'),
      ],
      'client/src/features/auth/ChangePasswordPage.tsx': [
        swap('Back to the todos', 'Back to the start page'),
      ],
      'client/src/features/auth/auth.test.tsx': [
        swap("heading: 'Todos'", "heading: 'Home'"),
        swap('No todos yet.', 'You are logged in.'),
      ],
      'client/src/features/auth/password-reset.test.tsx': [
        swap("heading('Todos')", "heading('Home')"),
        swap('No todos yet.', 'You are logged in.'),
      ],
      'client/src/features/auth/registration.test.tsx': [
        swap('ann+todos', 'ann+app'),
        swap('No todos yet.', 'You are logged in.'),
      ],
      'client/src/lib/http.test.ts': [swap('/todos', '/notes')],
      'client/src/lib/api-schema.ts': [
        cutBlocks('"/api/todos[^"]*"'),
        cutBlocks('(?:Todo|TodoPage|CreateTodoDto|UpdateTodoDto)'),
        cutBlocks('TodosController_\\w+'),
      ],
      'e2e/test.js': [swap("name: 'Todos'", "name: 'Home'")],
      ...(!inUse && {
        [migration('add-audit-columns')]: [
          swap("['users', 'todos']", "['users']"),
          swap("['todos', 'users']", "['users']"),
        ],
      }),
      'README.md': [cut(' A small todo app shows how a feature is built.')],
      'docs/add-a-feature.md': [
        swap(
          '`todos` is the model: copy the shape of its files, and [remove it later](remove-a-feature.md).',
          '`todos`, the example that came with the template, is the model. `git log -- server/src/todos` finds its files.',
        ),
      ],
      'docs/how-it-works.md': [
        cut(
          ' Undoing the first migration drops the `todos` table and every todo in it.',
        ),
        cut(/\n\*\*Todos made before accounts existed are deleted\.\*\*.*\n/),
      ],
      'docs/security/decisions.md': [
        cutLines(/^\| (title of a todo|`done`|todos|todo: .*?) +\|/),
        swap('| todos per user, users in total', '| users in total'),
        swap('emails, todos, the times', 'emails, the times'),
        swap('no password and no todos', 'and no password'),
        swap('Accounts and todos stay', 'Accounts stay'),
        swap('their todos and sessions', 'their data and sessions'),
      ],
      [guide]: [cutLines(/^\| `todos`/), cutSection('### By hand: the todos')],
    }),
  },
};

function readOptions() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: { 'in-use': { type: 'boolean', default: false } },
    });
  } catch (error) {
    throw new Error(`${error.message}\n\n${usage}`, { cause: error });
  }
  const names = [...new Set(parsed.positionals)];
  if (
    names.length === 0 ||
    names.some((name) => !Object.hasOwn(features, name))
  ) {
    throw new Error(usage);
  }
  for (const name of names) {
    if (!existsSync(features[name].folders[0])) {
      throw new Error(`The feature ${name} was removed already.`);
    }
  }
  const changes = spawnSync('git', ['status', '--porcelain'], {
    encoding: 'utf8',
  });
  if (changes.status !== 0 || changes.stdout !== '') {
    throw new Error(
      'Nothing was changed. Commit your work first, so that "git diff" shows only what this command does and you can go back.',
    );
  }
  return { names, inUse: parsed.values['in-use'] };
}

class Project {
  changed = new Map();
  removed = new Set();
  notes = new Set();

  has(file) {
    const isRemoved = [...this.removed].some(
      (each) => file === each || file.startsWith(`${each}/`),
    );
    return this.changed.has(file) || (existsSync(file) && !isRemoved);
  }

  edit(file, edits) {
    const isGuide = file.endsWith('.md');
    if (!this.has(file)) {
      if (isGuide) {
        this.notes.add(file);
        return;
      }
      throw unexpected(file);
    }
    let text = this.changed.get(file) ?? readFileSync(file, 'utf8');
    for (const edit of edits) {
      const next = edit(text);
      if (next === text && !edit.optional) {
        if (!isGuide) {
          throw unexpected(file);
        }
        this.notes.add(file);
      }
      text = next;
    }
    this.changed.set(file, text);
  }

  write(file, text) {
    this.changed.set(file, text);
  }

  remove(file) {
    for (const each of this.changed.keys()) {
      if (each === file || each.startsWith(`${file}/`)) {
        this.changed.delete(each);
      }
    }
    this.removed.add(file);
  }

  save() {
    for (const file of this.removed) {
      rmSync(file, { recursive: true, force: true });
    }
    for (const [file, text] of this.changed) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, text);
    }
    if (existsSync('scripts') && readdirSync('scripts').length === 0) {
      rmdirSync('scripts');
    }
  }
}

function remove(project, name, inUse) {
  const feature = features[name];
  if (name === 'todos') {
    project.write(homePage, makeHomePage(project.has(filesFolder)));
  }
  for (const file of feature.files) {
    if (!existsSync(file)) {
      throw unexpected(file);
    }
    project.remove(file);
  }
  feature.folders.forEach((folder) => project.remove(folder));
  if (!inUse) {
    feature.migrations.forEach((part) => project.remove(migration(part)));
  }
  for (const [file, edits] of Object.entries(
    feature.edits({ project, inUse }),
  )) {
    project.edit(file, edits);
  }
}

function removeThisCommand(project) {
  project.remove(guide);
  for (const name of ['remove-feature.js', 'remove-feature.test.js']) {
    project.remove(`scripts/${name}`);
  }
  project.edit('package.json', [cutLines(/^ {4}"feature:remove"/)]);
  project.edit('docs/add-a-feature.md', [
    cutSection('## 5. Make it removable'),
  ]);
  project.edit('README.md', [
    cutLines(/remove-a-feature\.md\) +\|/),
    optional(cut(/\nDo you not need every feature.*\n/)),
  ]);
}

function report({ changed, notes }, names, inUse) {
  const written = [...changed.keys()];
  const prettier = 'node_modules/.bin/prettier';
  const formatted =
    existsSync(prettier) &&
    spawnSync(prettier, ['--write', '--ignore-unknown', ...written]).status ===
      0;
  const tables = names.map((name) => features[name].table);
  const lines = [
    `Removed: ${names.join(' and ')}. Look at the changes with "git diff".`,
    ...names.map((name) => features[name].leftOnServer),
    ...(notes.size > 0
      ? [
          `These guides were changed before, so look at them yourself: ${[...notes].join(', ')}`,
        ]
      : []),
    inUse
      ? `The tables are still there, because the release before still needs them. When you no longer want to go back to it, add a migration for the next one with: ${tables.map((table) => `DROP TABLE \`${table}\``).join('; ')}`
      : `Databases that were migrated before still have the tables. ${guide} says how to make them again; see it in "git show HEAD:${guide}" if it is gone.`,
    `Now run "npm install"${formatted ? '' : ', "npm run format"'} and the checks in README.md.`,
  ];
  console.log(lines.map((line) => `- ${line}`).join('\n'));
}

function startPage(project) {
  return project.has(homePage) ? homePage : todosPage;
}

function migration(part) {
  const names = existsSync(migrations) ? readdirSync(migrations) : [];
  const name = names.find((each) => each.replace(/^\d+-/, '') === `${part}.ts`);
  if (!name) {
    throw unexpected(`${migrations}/*-${part}.ts`);
  }
  return `${migrations}/${name}`;
}

function resetUploadRows(text) {
  const rows = {
    'V1.3.4': 'No uploads',
    'V5.1.1': 'No uploads',
    'V5.2.1': 'No uploads; bodies are limited to 16 KB',
    'V5.2.2': 'No uploads',
    'V5.2.3': 'No uploads',
    'V5.3.1': 'No uploads',
    'V5.3.2': 'No file path comes from input',
    'V5.4.1': 'No downloads',
    'V5.4.2': 'No downloads',
    'V5.4.3': 'No uploads',
  };
  let changed = text.replace(
    /The API sends JSON with `nosniff` and a CSP, and files only as a download with a fixed type\./,
    'The API sends JSON only, with `nosniff` and a CSP; there are no uploads.',
  );
  for (const [id, reason] of Object.entries(rows)) {
    changed = changed.replace(
      new RegExp(
        `^(\\| ${id.replaceAll('.', '\\.')} +\\|[^|]*\\|[^|]*\\|).*$`,
        'm',
      ),
      (_row, start) => `${start} Not applicable | ${reason} |`,
    );
  }
  return changed;
}

function countResults(text) {
  const count = (result) =>
    text.match(
      new RegExp(`^\\| V[\\d.]+ +\\|[^|]*\\|[^|]*\\| ${result} +\\|`, 'gm'),
    )?.length ?? 0;
  return text
    .replace(/^(\| Met +\|) \d+/m, `$1 ${count('Met')}`)
    .replace(/^(\| Not applicable +\|) \d+/m, `$1 ${count('Not applicable')}`)
    .replace(
      /^(\| Exception, with the reason +\|) \d+/m,
      `$1 ${count('\\*\\*Exception\\*\\*')}`,
    );
}

function makeHomePage(withFiles) {
  const filesLink = `          <Link to="/files" className="underline underline-offset-4">
            Files
          </Link>
`;
  return `import { useState } from 'react';
import { Link } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { LogoutButton } from '../auth/LogoutButton';

export function HomePage() {
  const [error, setError] = useState<string | null>(null);

  return (
    <PageCard title="Home" action={<LogoutButton onFailure={setError} />}>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <p>You are logged in.</p>
${withFiles ? filesLink.replaceAll(/^ {4}/gm, '') : ''}      <Link to="/change-password" className="underline underline-offset-4">
        Change password
      </Link>
    </PageCard>
  );
}
`;
}

function unexpected(file) {
  return new Error(
    `Nothing was changed: ${file} is missing or not as this command expects it. Undo your change there first, or take the feature out by hand.`,
  );
}

try {
  const { names, inUse } = readOptions();
  const project = new Project();
  for (const name of names) {
    remove(project, name, inUse);
  }
  if (
    Object.values(features).every(({ folders }) => !project.has(folders[0]))
  ) {
    removeThisCommand(project);
  }
  project.save();
  report(project, names, inUse);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
