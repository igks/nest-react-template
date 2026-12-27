# nest-react-template

A small todo app: create an account, then add a todo, see your list, mark a todo done or not done, and delete it. Each user sees only their own todos. The page is React (`client/`) and the API is NestJS (`server/`).

Everything is stored in MySQL, so it is still there after a restart.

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

   Fill in the values. `.env.example` explains each one. The API checks them at startup and stops with the names, never the values, of the ones that are missing or invalid.

3. Install the packages and create the table:

   ```bash
   npm ci
   npm run db:migrate
   ```

`.env` is ignored by git. Never commit it.

## Configuration

Settings come from environment variables. `NODE_ENV` decides which file is read as well; real environment variables win over the file.

| `NODE_ENV`    | File        | Set by                                                           |
| ------------- | ----------- | ---------------------------------------------------------------- |
| `development` | `.env`      | `npm run dev`, and `npm run db:migrate` unless it is set already |
| `test`        | `.env.test` | the test runner                                                  |
| `production`  | none        | you                                                              |

In production, `HOST`, `PORT`, `APP_ORIGIN` (with `https`), `ACCESS_TOKEN_KEY`, `REGISTRATION_ENABLED` (`true` or `false`) and the database settings are all required.

**Access token key.** Create one with `openssl rand -base64 32`, and use a different one for each installation. To replace it without logging anyone out, move the old value to `ACCESS_TOKEN_PREVIOUS_KEY`, set the new one and restart; remove the old one after 10 minutes. If a key may have leaked, do not keep it as the previous key.

**Connecting to MySQL.** Use the Unix socket (`DB_SOCKET`) when MySQL is on the same machine, and TCP with TLS (`DB_HOST`, `DB_PORT`, `DB_SSL_CA`) when it is not. The certificate and its host name are always checked. Plain TCP is refused in production and unreliable elsewhere: MySQL 8 only accepts such a login while it remembers an earlier one, so it fails with `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` after a MySQL restart.

## Run it

```bash
npm run dev
```

This one command starts both the API (port 3010) and the page (port 5000). Open <http://127.0.0.1:5000>; the page reaches the API through `/api`. Both listen on this machine only. Press Ctrl+C to stop both.

## Accounts

Anyone can create an account unless `REGISTRATION_ENABLED` is `false`. A session ends after 7 days without use, and after 30 days in any case. Changing the password ends all other sessions.

There is no "forgot password" email. To set a new password for someone, run this on the server after `npm run build`:

```bash
npm run user:set-password
```

It asks for the email and the new password, and logs the account out everywhere. It takes no arguments, so a password never ends up in the shell history or the process list.

## Checks

```bash
npm run lint
npm run format:check
npm run typecheck
npm run test
npm run build
npm run api:check
```

These need neither MySQL nor `.env`. `npm run format` fixes formatting. `api:check` rebuilds the server, so do not run it at the same time as `build`.

To test the API against MySQL, create `.env.test` in the same way as `.env`. Its database name must end in `_test`, or the tests refuse to run. Then:

```bash
npm run test:e2e
```

It applies any pending migration and deletes only the users and todos it creates.

## API

`npm run dev` serves the API documentation at <http://127.0.0.1:3010/api/docs>. It does not exist in production.

The client's types in `client/src/lib/api-schema.ts` are generated from the server's code. After changing an endpoint, run `npm run api:types` and commit the result; CI fails when it is out of date.

| Path                | Answer                                                             |
| ------------------- | ------------------------------------------------------------------ |
| `/api/health/live`  | 200 while the process runs                                         |
| `/api/health/ready` | 200 when MySQL answers too, otherwise 503                          |
| any error           | `{ "statusCode", "message" }`, plus `"details"` for invalid fields |

Every endpoint needs an access token (`Authorization: Bearer ...`), except the ones marked `@Public(true)`: health, `register`, `login`, `refresh` and `logout`.

Requests other than `GET` to `/api/auth` must come from the page itself: `Origin` has to equal `APP_ORIGIN`, and the header `X-CSRF: 1` is required. So the "Try it out" button of the API documentation cannot log in.

Every response has an `X-Request-Id` header; the log lines of that request carry the same ID.

## Database changes

`npm run db:migrate` applies pending migrations; run it again after pulling changes. `npm run db:revert` undoes the latest one. Undoing a migration that created a table drops that table with everything in it.

Todos from before there were users have no owner. The migration that adds the owner stops when it finds any, so delete them first.
