# nest-react-template

A small todo app: log in, add a todo, see your list, mark a todo done or not done, and delete it. Each user sees only their own todos. The page is React (`client/`) and the API is NestJS (`server/`).

Todos are stored in one MySQL table, so they are still there after a restart.

## Start a project

Make a repository from this template on GitHub ("Use this template"), clone it, and give it its own name before anything else:

```bash
npm run project:setup -- --name my-shop --api-port 3020 --page-port 5020
```

This sets the name of the app, the database (`my_shop`) and its user (`my_shop_app`), and the two ports; without a port option the port stays the same. It checks the values first and changes nothing when one is wrong. It works once, and then removes itself and this section. The names in `deploy/` stay `app`; [`deploy/README.md`](deploy/README.md) says what to fill in on the server.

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

3. Install the packages and create the tables:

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

In production, `HOST`, `PORT`, `APP_ORIGIN` (with `https`), `ACCESS_TOKEN_KEY`, `REGISTRATION_ENABLED` and the database settings are all required.

**Registration.** Anyone can create an account unless `REGISTRATION_ENABLED` is `false`; `POST /api/auth/register` then answers 403. Passwords have 12 to 128 characters and may not be on the list of common passwords in `server/src/auth/common-passwords.txt`, or consist mostly of the words in `server/src/auth/context-words.ts`, such as the name of the app.

**Login limits.** After 5 failed logins for one account, or 20 from one IP (an IPv6 /64 counts as one), every further failure adds a delay: 1 second, then 2, 4 and so on, up to 1 minute per account and 15 minutes per IP. During a delay, `POST /api/auth/login` answers 429 with the seconds to wait in `Retry-After`, also for the right password and for an unknown email. A login resets the count of the account; an hour without attempts resets both. An IP that logged in to the account in the last 30 days has its own count, so failures from elsewhere cannot keep its owner out. The counts are in memory: they work for one API process, and a restart clears them.

**Sessions.** A login ends after 7 days without use, and after 30 days at most. The API deletes ended sessions from the database every hour. `POST /api/auth/logout` ends the session of the cookie; `POST /api/auth/logout-all` ends all sessions of the user. Logging in or registering ends the session that this browser had before. Both need an access token, so refresh first if it has expired. An access token that was already given out keeps working until it expires.

**Login in the browser.** The page keeps the access token in memory only, never in `localStorage`, `sessionStorage` or a readable cookie. Each page load gets a new one through the session cookie, and so does a request that is answered with 401, which is then sent once more. Tabs take turns with a browser lock, so two of them never use the same session cookie. A refresh is sent with `keepalive`, so a reload in the middle of it does not lose the new cookie. Browsers offer that lock only over HTTPS and on this machine (`localhost`, `127.0.0.1`). API calls go through `send` in `client/src/lib/session.ts`, and pages that need a login go under `Authenticated` in `client/src/app/routes.ts`.

**Styling.** The page uses Tailwind and shadcn/ui, on Base UI. The components in `client/src/components/ui/` are copies that belong to this repo; add one with `npx shadcn@latest add <name>` in `client/`, preview it first with `--dry-run`, and keep only what a page uses. `field.tsx` has no `FieldSeparator`, so `separator` is not needed. The theme is in `client/src/app/global.css`. It is light only, so `dark:` classes do nothing. Its `--ring` is darker than the shadcn/ui default, so the focus is easy to see. Its `data-*` variants are copied from `shadcn/tailwind.css`, so the `shadcn` package is not needed. No component needs `tw-animate-css` yet; one with `animate-in` classes would. In the client, `@/` stands for `client/src/`.

**Logging out.** The "Log out" button ends the session on the server and tells all other tabs through a `BroadcastChannel`; they drop their access token and show the login page. A refresh that is still under way then no longer logs a tab in. If the server cannot be reached, the page says so and you stay logged in, because the session cookie would still work.

**Forms.** Forms use React Hook Form with a Zod schema. The schema must fit the generated API type (`satisfies z.ZodType<Schemas['LoginDto']>`), so a changed API fails the type check. The browser checks only simple rules; the server decides. `FormField` in `client/src/components/` links a label, hint and error to its input. `showServerError` in `client/src/lib/form-errors.ts` puts server details that start with a field name next to that field, with the name written as words,, and all others above the button. `client/src/lib/zod-config.ts` stops Zod from generating code, which the CSP blocks. It must stay the first import in `client/src/main.tsx`, because Zod reads the setting when a schema is made.

**Unsafe browser code.** In `client/`, ESLint refuses `dangerouslySetInnerHTML`, `innerHTML` and similar, `eval` and other code made from text, and `localStorage` and `sessionStorage` (tests may use these two). Pass every link made from user input through `safeUrl` in `client/src/lib/safe-url.ts`: it returns `null` unless the address is a full `http:`, `https:` or `mailto:` one, so `javascript:` and `data:` links are refused. React 19 also stops `javascript:` links in the page, but not other addresses, and ESLint does not check whether `safeUrl` is used.

**Changing the password.** The page is `/change-password`, linked from the todos. `POST /api/auth/change-password` needs an access token, the current password and a different new one. It ends all other sessions of the user and keeps the session of the cookie; without that cookie, it ends all of them. A wrong current password gives 403.

**A lost password.** Someone with access to the server can set a temporary password for an account. Run `npm run build` first if the server has not been built yet, then this in a terminal:

```bash
npm run user:set-password -- ann@example.com
```

It asks for the temporary password twice without showing it, applies the same rules as registration, and ends all sessions of the account. It refuses a password given as an argument, because that would stay in the shell history. It uses the same database settings as the API. An access token that was already given out keeps working for up to 10 minutes.

The temporary password works for 24 hours, also for your own account. After logging in with it, the user must choose another password first: the page shows only that form, and the API answers 403 to everything except changing the password, logging out and `refresh`. `login` and `refresh` say so with `mustChangePassword`. A route that must also work with a temporary password needs `@AllowTemporaryPassword()` from `server/src/auth/temporary-password.ts`. After 24 hours the login is refused; run the command again.

**Ending sessions from the server.** This logs out one account, or everybody with `--all`:

```bash
npm run user:end-sessions -- ann@example.com
```

Access tokens that were already given out keep working for up to 10 minutes. To stop those at once as well, replace `ACCESS_TOKEN_KEY` without keeping the old one, and restart the API.

On a server made with `deploy/`, run these two commands as the user `app`, with the API's settings:

```bash
cd /srv/app/current/server
sudo -u app node --env-file=/etc/app/api.env dist/users/set-password.command.js ann@example.com
sudo -u app node --env-file=/etc/app/api.env dist/users/end-sessions.command.js ann@example.com
```

**Login by default.** Every API route needs an access token unless it is marked with `@Public()` from `server/src/auth/public.ts`. The public routes are `register`, `login`, `refresh` and the health checks; an e2e test fails when another route answers without a login. `refresh` checks the session cookie instead.

**Requests from other sites.** Every `POST` under `/api/auth` must come from the page itself: `Origin` has to equal `APP_ORIGIN`, and the header `X-CSRF: 1` is required. Otherwise it answers 403 and changes nothing. A new route that reads or sets the session cookie needs `@SameOrigin()` from `server/src/auth/same-origin.ts`. Other routes ignore the cookie and accept only the access token. "Try it out" in the API documentation works for these routes only when the documentation is opened through the page, at <http://127.0.0.1:5000/api/docs>.

**Access tokens.** `register`, `login` and `refresh` return an access token that is valid for 10 minutes. Send it as `Authorization: Bearer <token>`; `GET /api/auth/me` answers with the logged-in user. `ACCESS_TOKEN_KEY` signs the tokens and is always required; make one with `openssl rand -base64 32`. To replace it, move the old key to `ACCESS_TOKEN_PREVIOUS_KEY`, set a new `ACCESS_TOKEN_KEY` and restart the API. Remove the old key after 10 minutes. If a key has leaked, do not keep it as the previous key: everyone then gets a new access token through their session.

**Connecting to MySQL.** Use the Unix socket (`DB_SOCKET`) when MySQL is on the same machine, and TCP with TLS (`DB_HOST`, `DB_PORT`, `DB_SSL_CA`) when it is not. The certificate and its host name are always checked. Plain TCP is refused in production and unreliable elsewhere: MySQL 8 only accepts such a login while it remembers an earlier one, so it fails with `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` after a MySQL restart.

## Run it

```bash
npm run dev
```

This one command starts both the API (port 3010) and the page (port 5000). Open <http://127.0.0.1:5000>; the page reaches the API through `/api`. The page asks you to log in or create an account first. Both listen on this machine only. Press Ctrl+C to stop both.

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

It applies any pending migration and deletes only the todos and accounts it creates, plus any expired sessions.

The browser tests use the built app the way a server runs it: behind Nginx with HTTPS and the strict security headers. They start a MySQL of their own, so they need no `.env.test`:

```bash
npx playwright install chromium
npm run build
npm run test:browser
```

Add `-- --headed` to watch them. A test also fails when the browser reports an error, such as a script that the Content-Security-Policy blocks. They run on Ubuntu, and use its Nginx and MySQL packages without installing them. Nginx allows 10 password requests a minute here too, so keep logins and registrations in new tests few.

## API

`npm run dev` serves the API documentation at <http://127.0.0.1:3010/api/docs>. It does not exist in production.

The client's types in `client/src/lib/api-schema.ts` are generated from the server's code. After changing an endpoint, run `npm run api:types` and commit the result; CI fails when it is out of date.

| Path                | Answer                                                             |
| ------------------- | ------------------------------------------------------------------ |
| `/api/health/live`  | 200 while the process runs                                         |
| `/api/health/ready` | 200 when MySQL answers too, otherwise 503                          |
| any error           | `{ "statusCode", "message" }`, plus `"details"` for invalid fields |

Every response has an `X-Request-Id` header; the log lines of that request carry the same ID.

## Deployment

[`deploy/README.md`](deploy/README.md) explains how to run the app on one Ubuntu server, with Nginx, PM2 and MySQL. After `npm run build`, each part can be tried on this machine, without a server and without changing anything on it: `node deploy/<part>/check.js`, for example `node deploy/nginx/check.js`. These scripts use the database of `.env.test` or a MySQL of their own.

## Security

The template aims at Level 2 of the OWASP security standard ASVS 5.0.0. [docs/security/asvs.md](docs/security/asvs.md) lists every requirement of Levels 1 and 2 with its result, the file that proves it, and the exceptions with their reasons. It is a self-assessment, not a certification.

[docs/security/decisions.md](docs/security/decisions.md) holds the rules behind it: input, limits, login, sessions, access, keys, connections, data, logs and updates. Change it together with the code.

To report a security problem, see [SECURITY.md](SECURITY.md). In a new project, turn on "Private vulnerability reporting" in the repository's settings on GitHub, or that link does not work.

**Automated checks.** `.github/workflows/security.yml` runs for every pull request, for every push to `main` and every Monday. You can also start it by hand in the "Actions" tab.

| Check                    | What it looks for                                                                  | Result                                                   |
| ------------------------ | ---------------------------------------------------------------------------------- | -------------------------------------------------------- |
| CodeQL                   | unsafe code in the app and the workflows                                           | in the "Security" tab; free for public repositories only |
| secret scan, by gitleaks | passwords and keys in all commits                                                  | the job fails                                            |
| OWASP ZAP baseline scan  | missing headers and similar mistakes in the production build, running behind Nginx | the job fails, and the report is added to the run        |

- **The secret scan found something?** If it is real, replace the secret first: it stays readable in the history. If it is not a secret, add an exception with a reason to `.gitleaks.toml`.
- **ZAP warns about something you accept?** Add a line with the reason to `e2e/zap-rules.tsv`.
- Dependabot does not update gitleaks and ZAP. Their versions and checksums are at the top of their jobs.

## Database changes

The server finds entities and migrations by file name: `*.entity.ts` anywhere in `server/src/`, and every file in `server/src/database/migrations/`. An entity that extends `AuditableEntity` gets `id`, `created_at`, `created_by`, `updated_at` and `updated_by`; its migration must create those columns.

`npm run db:migrate` applies pending migrations; run it again after pulling changes. `npm run db:revert` undoes the latest one. Undoing the first migration drops the `todos` table and every todo in it.

**Todos made before accounts existed are deleted.** The migration `add-user-to-todos` gives each todo a user, so it deletes every todo that is already in the table. Undoing it does not bring them back. Deleting a user deletes their todos too.
