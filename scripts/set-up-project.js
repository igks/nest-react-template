import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const usage = `Usage:
npm run project:setup -- --name my-shop [--api-port 3010] [--page-port 5000]`;

const old = {
  name: 'nest-react-template',
  database: 'nest_react_template',
  apiPort: '3010',
  pagePort: '5000',
};
const ownFiles = [
  'remove-feature.test.js',
  'set-up-project.js',
  'set-up-project.test.js',
];
const reservedNames = ['server', 'client', 'mysql', 'sys', 'test'];

try {
  const next = readOptions();
  const changes = prepareChanges(next);
  for (const [file, content] of changes) {
    writeFileSync(file, content);
  }
  for (const name of ownFiles) {
    rmSync(`scripts/${name}`, { force: true });
  }
  console.log(`This project is now called ${next.name}, with the database ${next.database}.
The API uses port ${next.apiPort} and the page port ${next.pagePort}.
Look at the changes with "git diff", then follow "First-time setup" in README.md.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

function readOptions() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        name: { type: 'string' },
        'api-port': { type: 'string', default: old.apiPort },
        'page-port': { type: 'string', default: old.pagePort },
      },
    }));
  } catch (error) {
    throw new Error(`${error.message}\n\n${usage}`, { cause: error });
  }
  const { name = '', 'api-port': apiPort, 'page-port': pagePort } = values;
  if (
    !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name) ||
    name.length < 3 ||
    name.length > 28 ||
    reservedNames.includes(name)
  ) {
    throw new Error(
      `The name needs 3 to 28 lowercase letters, digits and single dashes, starting with a letter. These are not possible: ${reservedNames.join(', ')}.\n\n${usage}`,
    );
  }
  for (const port of [apiPort, pagePort]) {
    if (!/^[1-9]\d{3,4}$/.test(port) || port < 1024 || port > 65535) {
      throw new Error(`A port is a number from 1024 to 65535.\n\n${usage}`);
    }
  }
  if (apiPort === pagePort) {
    throw new Error(`The API and the page need different ports.\n\n${usage}`);
  }
  return { name, database: name.replaceAll('-', '_'), apiPort, pagePort };
}

function prepareChanges(next) {
  const files = {
    'package.json': ['name'],
    'package-lock.json': ['name'],
    '.env.example': ['database', 'apiPort', 'pagePort'],
    'README.md': ['name', 'database', 'apiPort', 'pagePort'],
    'client/vite.config.ts': ['apiPort', 'pagePort'],
    'server/src/auth/context-words.ts': ['name'],
    'server/src/config/app-config.ts': ['apiPort', 'pagePort'],
    'server/src/config/config.spec.ts': ['apiPort', 'pagePort'],
    'deploy/README.md': ['apiPort'],
    'deploy/docs/deploy-app.md': ['apiPort'],
    'deploy/docs/reference.md': ['apiPort'],
    'deploy/docs/simple-deploy.md': ['apiPort'],
    'deploy/docs/server-hardening.md': ['apiPort'],
    'deploy/nginx/start.js': ['apiPort'],
    'deploy/nginx/snippets/app-api-proxy.conf': ['apiPort'],
    'deploy/pm2/api.env.example': ['apiPort'],
    'deploy/release/common.sh': ['apiPort'],
    'docs/how-it-works.md': ['apiPort', 'pagePort'],
    'docs/security/decisions.md': ['apiPort'],
  };
  const removals = {
    'package.json': [
      '    "project:setup": "node scripts/set-up-project.js",\n',
      'node --test \\"scripts/*.test.js\\" && ',
    ],
    'README.md': [/^## Start a project\n[^]*?(?=^## )/m],
  };
  return Object.entries(files).map(([file, keys]) => {
    let content = readFileSync(file, 'utf8');
    for (const part of removals[file] ?? []) {
      content = remove(file, content, part);
    }
    const oldValues = keys.map((key) => old[key]);
    for (const value of oldValues) {
      if (!content.includes(value)) {
        throw unexpected(file, value);
      }
    }
    const pattern = new RegExp(`(?<!\\d)(${oldValues.join('|')})(?!\\d)`, 'g');
    const change = (value) => next[keys[oldValues.indexOf(value)]];
    return [file, content.replace(pattern, change)];
  });
}

function remove(file, content, part) {
  const changed = content.replace(part, '');
  if (changed === content) {
    throw unexpected(file, part);
  }
  return changed;
}

function unexpected(file, part) {
  return new Error(
    `Nothing was changed: ${file} does not contain ${part}. Was this project set up before?`,
  );
}
