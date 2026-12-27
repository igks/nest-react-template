# nest-react-template

A small todo app for one person: add a todo, see the list, mark a todo done or not done, and delete it. The page is React (`client/`) and the API is NestJS (`server/`).

Todos are stored in one MySQL table, so they are still there after a restart.

## Requirements

- Node.js 22.22.2 or newer. Development uses Node 22 (`.nvmrc`); Node 26 works too.
- npm
- MySQL 8.0 on this machine (8.0.13 or newer)

## First-time setup

1. In a MySQL 8.0 admin session, run this with your own password in place of the placeholder:

   ```sql
   CREATE DATABASE nest_react_template CHARACTER SET utf8mb4;
   CREATE USER 'nest_react_template_app'@'localhost' IDENTIFIED BY '<your-password>';
   GRANT ALL PRIVILEGES ON nest_react_template.* TO 'nest_react_template_app'@'localhost';
   ```

2. Create `.env` in the repo root and make it readable only by you:

   ```bash
   cp .env.example .env
   chmod 600 .env
   ```

   It needs exactly these variables:

   | Variable      | What to put in it                        |
   | ------------- | ---------------------------------------- |
   | `DB_HOST`     | host of the MySQL server on this machine |
   | `DB_PORT`     | port of that MySQL server                |
   | `DB_USER`     | the MySQL user created above             |
   | `DB_PASSWORD` | the password you chose                   |
   | `DB_NAME`     | the database created above               |

3. Check the file. This prints nothing when all variables are set, and otherwise lists only the names of the missing ones:

   ```bash
   node --env-file=.env -e "const m=['DB_HOST','DB_PORT','DB_USER','DB_PASSWORD','DB_NAME'].filter(k=>!process.env[k]);if(m.length){console.error('Missing: '+m.join(', '));process.exit(1)}"
   ```

4. Install the packages and create the table:

   ```bash
   npm ci
   npm run db:migrate
   ```

`.env` is ignored by git. Never commit it.

## Run it

```bash
npm run dev
```

This one command starts both the API (port 3010) and the page (port 5000). Open <http://127.0.0.1:5000>; the page reaches the API through `/api`. Both listen on this machine only, because there is no login. Press Ctrl+C to stop both.

## Checks

```bash
npm run lint
npm run format:check
npm run typecheck
npm run test
npm run build
```

These need neither MySQL nor `.env`. `npm run format` fixes formatting.

To test the API against MySQL, finish the first-time setup and run:

```bash
npm run test:e2e
```

It uses the database in `.env`, applies any pending migration, and deletes only the todos it creates.

## Database changes

`npm run db:migrate` applies pending migrations; run it again after pulling changes. `npm run db:revert` undoes the latest one. Undoing the first migration drops the `todos` table and every todo in it.
