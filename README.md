# nest-react-template

A starting point for web apps on one server: a NestJS API, a React page and MySQL in one repository, with accounts, hardened settings, tests and scripts for deployment. A small todo app shows how a feature is built. Users can also upload files and get them back. Every user sees only their own data.

| Folder    | What is in it                                       |
| --------- | --------------------------------------------------- |
| `server/` | the API, with NestJS and TypeORM                    |
| `client/` | the page, with React, Vite and Tailwind             |
| `e2e/`    | browser tests of the built app behind Nginx         |
| `deploy/` | everything for one Ubuntu server, and checks for it |
| `docs/`   | the guides below                                    |

| Guide                                            | When you need it                              |
| ------------------------------------------------ | --------------------------------------------- |
| [How it works](docs/how-it-works.md)             | login, sessions, forms, styling, the database |
| [Add a feature](docs/add-a-feature.md)           | your first own table, route and page          |
| [Remove a feature](docs/remove-a-feature.md)     | to take out a part that you do not need       |
| [Deployment](deploy/README.md)                   | a server, releases, backups                   |
| [Replace secrets](docs/rotate-secrets.md)        | once a year, and after a leak                 |
| [Versions and upgrades](docs/versions.md)        | Node.js and MySQL                             |
| [Security decisions](docs/security/decisions.md) | the rules this template follows               |
| [ASVS self-assessment](docs/security/asvs.md)    | what is covered, and what is not              |

## Start a project

Make a repository from this template on GitHub ("Use this template"), clone it, and give it its own name before anything else:

```bash
npm run project:setup -- --name my-shop --api-port 3020 --page-port 5020
```

This sets the name of the app, the database (`my_shop`) and its user (`my_shop_app`), and the two ports; without a port option the port stays the same. It checks the values first and changes nothing when one is wrong. It works once, and then removes itself and this section. The names in `deploy/` stay `app`; [`deploy/README.md`](deploy/README.md) says what to fill in on the server.

Do you not need every feature? One command [takes one out](docs/remove-a-feature.md).

## Requirements

- Node.js 22.22.2 or newer. Development uses Node 22 (`.nvmrc`); Node 26 works too.
- npm
- MySQL 8.0 on this machine (8.0.13 or newer); 8.4 for production, see [versions and upgrades](docs/versions.md)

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

## Run it

```bash
npm run dev
```

This one command starts both the API (port 3010) and the page (port 5000). Open <http://127.0.0.1:5000>; the page reaches the API through `/api`. The page asks you to log in or create an account first. The API documentation is at <http://127.0.0.1:3010/api/docs>. `http://localhost:5000` sends you to that address, because the API accepts logins only from the one in `APP_ORIGIN`. Both listen on this machine only. Press Ctrl+C to stop both.

## Configuration

Settings come from environment variables. `NODE_ENV` decides which file is read as well; real environment variables win over the file.

| `NODE_ENV`    | File        | Set by                                                           |
| ------------- | ----------- | ---------------------------------------------------------------- |
| `development` | `.env`      | `npm run dev`, and `npm run db:migrate` unless it is set already |
| `test`        | `.env.test` | the test runner                                                  |
| `production`  | none        | you                                                              |

In production, `HOST`, `PORT`, `APP_ORIGIN` (with `https`), `ACCESS_TOKEN_KEY`, `REGISTRATION_ENABLED`, `MAIL_ENABLED`, `EMAIL_VERIFICATION_ENABLED`, `UPLOAD_DIR` and the database settings are all required.

With `MAIL_ENABLED=true`, the API sends mail through [Resend](https://resend.com). `npm run mail:catch` takes the place of Resend on your own computer: it shows each mail in the terminal and sends nothing. With `-- --fail` it refuses every mail, to try what happens then. `.env.example` has the settings for both, and [`deploy/docs/mail.md`](deploy/docs/mail.md) the steps for a server.

With `EMAIL_VERIFICATION_ENABLED=true` as well, a new account needs a link by email. It needs `MAIL_ENABLED=true`, or the API does not start. With mail on and this off, only the password reset sends mails.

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

It applies any pending migration and deletes only what it creates, plus any expired sessions.

The browser tests use the built app the way a server runs it: behind Nginx with HTTPS and the strict security headers. They start a MySQL of their own, so they need no `.env.test`, and a stand-in for Resend, so no mail leaves this computer:

```bash
npx playwright install chromium
npm run build
npm run test:browser
```

Add `-- --headed` to watch them. A test also fails when the browser reports an error, such as a script that the Content-Security-Policy blocks. They run on Ubuntu, and use its Nginx and MySQL packages without installing them. Nginx allows 10 password requests a minute here too. `press` in `e2e/test.js` waits when they are used up, so keep logins and registrations in new tests few; a registration needs two, one for the link and one for the account. The ports are 5443, and 5444 for the caught mails and the logs; `E2E_PORT` changes the first, and the second is always one higher.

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

## Deployment

[`deploy/README.md`](deploy/README.md) is the start for running the app on one Ubuntu server, with Nginx, PM2 and MySQL. If the server is ready, [`deploy/docs/deploy-app.md`](deploy/docs/deploy-app.md) is all you need. After `npm run build`, each part can be tried on this machine, without a server and without changing anything on it: `node deploy/<part>/check.js`, for example `node deploy/nginx/check.js`. `npm run deploy:check` builds the app and runs them all. These scripts use the database of `.env.test` or a MySQL of their own.
