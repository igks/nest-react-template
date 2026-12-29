# How it works

What the parts of this template do, and where to change them. The security rules and their reasons are in [security/decisions.md](security/decisions.md).

## Login and accounts

### Registration

Anyone can create an account unless `REGISTRATION_ENABLED` is `false`; `POST /api/auth/register` then answers 403. Passwords have 12 to 128 characters and may not be on the list of common passwords in `server/src/auth/common-passwords.txt`, or consist mostly of the words in `server/src/auth/context-words.ts`, such as the name of the app.

With `EMAIL_VERIFICATION_ENABLED=true`, `POST /api/auth/registration-link` with an email sends a link to that address and always answers 202. The link works for 10 minutes, and the database has only the hash of its token. If the email has an account already, the mail says so and has no link to register. `POST /api/auth/register` then takes the `token` of the link next to the email and the password, creates the account and logs in. A link works once, and only for the email it was sent to; using it ends the other links of that email. A missing, used, expired or unknown link, or one for another email, gives 400, always with the same message. A refused password does not use up the link.

`/register` first asks `GET /api/auth/registration`, which answers `link`, `password` or `closed`. With `link` the page has only a field for the email, and then says the same for every email, with "Send again" as on the page of the password reset. With `password` it asks for the email and the password at once, and nobody checks the address.

The link opens `/complete-registration`. Like the page of a [reset link](#a-reset-link-by-email), it takes the token and the email out of the address and the history at once, and sends nothing until the user submits. Afterwards the user is logged in. If somebody else was logged in in this browser, their other tabs show the login page, so no tab mixes two accounts.

The setting needs `MAIL_ENABLED=true`; without it, the API does not start. With it off, `POST /api/auth/register` ignores a `token`, and answers 409 for an email that has an account. Turning it on later does not check the accounts that exist already.

### Login limits

After 5 failed logins for one account, or 20 from one IP (an IPv6 /64 counts as one), every further failure adds a delay: 1 second, then 2, 4 and so on, up to 1 minute per account and 15 minutes per IP. During a delay, `POST /api/auth/login` answers 429 with the seconds to wait in `Retry-After`, also for the right password and for an unknown email. A login resets the count of the account; an hour without attempts resets both. An IP that logged in to the account in the last 30 days has its own count, so failures from elsewhere cannot keep its owner out. The counts are in memory: they work for one API process, and a restart clears them.

### Sessions

A login ends after 7 days without use, and after 30 days at most. The API deletes ended sessions from the database every hour. `POST /api/auth/logout` ends the session of the cookie; `POST /api/auth/logout-all` ends all sessions of the user. Logging in or registering ends the session that this browser had before. Both need an access token, so refresh first if it has expired. An access token that was already given out keeps working until it expires.

### Access tokens

`register`, `login` and `refresh` return an access token that is valid for 10 minutes. Send it as `Authorization: Bearer <token>`; `GET /api/auth/me` answers with the logged-in user. `ACCESS_TOKEN_KEY` signs the tokens and is always required; make one with `openssl rand -base64 32`. To replace it, move the old key to `ACCESS_TOKEN_PREVIOUS_KEY`, set a new `ACCESS_TOKEN_KEY` and restart the API. Remove the old key after 10 minutes. If a key has leaked, do not keep it as the previous key: everyone then gets a new access token through their session.

### Login by default

Every API route needs an access token unless it is marked with `@Public()` from `server/src/auth/public.ts`. The public routes are `register`, `login`, `refresh`, `forgot-password`, `reset-password`, `registration`, `registration-link` and the health checks; an e2e test fails when another route answers without a login. `refresh` checks the session cookie instead.

### Requests from other sites

Every `POST` under `/api/auth` must come from the page itself: `Origin` has to equal `APP_ORIGIN`, and the header `X-CSRF: 1` is required. Otherwise it answers 403 and changes nothing. A new route that reads or sets the session cookie needs `@SameOrigin()` from `server/src/auth/same-origin.ts`. Other routes ignore the cookie and accept only the access token. "Try it out" in the API documentation works for these routes only when the documentation is opened through the page, at <http://127.0.0.1:5000/api/docs>.

### Changing the password

The page is `/change-password`, linked from the start page. `POST /api/auth/change-password` needs an access token, the current password and a different new one. It ends all other sessions of the user and keeps the session of the cookie; without that cookie, it ends all of them. It also ends the open reset links of the user. A wrong current password gives 403.

### A reset link by email

With `MAIL_ENABLED=true`, `POST /api/auth/forgot-password` with an email always answers 202, before the API looks for an account. If there is one, it gets a mail with a link right away. The link works for 10 minutes. Its token comes after `#`, so the browser never sends it to a server as part of an address; the database has only its SHA-256 hash. With mail turned off, the answer is 403.

When the mail service fails, the API tries again after 2, 4, 8 and 16 seconds and stops within a minute. The answer cannot say so, because that would show that the account exists; the log has `mail given up`. The limits are in `server/src/auth/link-limits.ts`: 3 mails an hour per account and 80 a day for the whole app, both without telling the user, and 20 requests an hour per IP, then 429. They are in memory, like the login limits. With email verification on, the 80 become 40, and registration has 40 of its own. That fits the free plan of Resend, which sends 100 mails a day; raise the numbers together with your plan.

Both kinds of link share `server/src/auth/link-requests.ts`: it answers first, then counts, sends and logs.

The page is `/forgot-password`, linked from the login page. After a request it says the same for every email. "Send again" can be used after 60 seconds, when the API has stopped trying, and at most twice, because an account gets 3 mails an hour. With mail turned off the link is still there, and the page shows the message of the 403.

`POST /api/auth/reset-password` takes the token and a new password. In one transaction it sets the password, uses up the link, ends the other links of the account and ends all its sessions. Then the user gets a mail that the password was changed, and has to log in. A used, expired or unknown link gives 400, always with the same message; a refused password does not use up the link.

The link opens `/reset-password`. The page keeps the token in memory and takes it out of the address and the history at once. It sends nothing until the user saves, because mail scanners open links too. Afterwards every tab of this browser shows the login page. This page is under neither `Authenticated` nor `Unauthenticated`, so the link also works in a browser that is logged in.

`server/src/mail/resend-api.ts` is the only file that knows Resend. On a server, the mails go there through Nginx. [`deploy/docs/mail.md`](../deploy/docs/mail.md) says how to turn mail on, what to look for in the logs, and how to use another mail service.

### A lost password

Someone with access to the server can set a temporary password for an account. Run `npm run build` first if the server has not been built yet, then this in a terminal:

```bash
npm run user:set-password -- ann@example.com
```

It asks for the temporary password twice without showing it, applies the same rules as registration, and ends all sessions and open reset links of the account. It refuses a password given as an argument, because that would stay in the shell history. It uses the same database settings as the API. An access token that was already given out keeps working for up to 10 minutes.

The temporary password works for 24 hours, also for your own account. After logging in with it, the user must choose another password first: the page shows only that form, and the API answers 403 to everything except changing the password, logging out and `refresh`. `login` and `refresh` say so with `mustChangePassword`. A route that must also work with a temporary password needs `@AllowTemporaryPassword()` from `server/src/auth/temporary-password.ts`. After 24 hours the login is refused; run the command again.

### Ending sessions from the server

This logs out one account, or everybody with `--all`, and ends their open reset links:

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

### Connecting to MySQL

Use the Unix socket (`DB_SOCKET`) when MySQL is on the same machine, and TCP with TLS (`DB_HOST`, `DB_PORT`, `DB_SSL_CA`) when it is not. The certificate and its host name are always checked. Plain TCP is refused in production and unreliable elsewhere: MySQL 8 only accepts such a login while it remembers an earlier one, so it fails with `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` after a MySQL restart.

## The page

### Login in the browser

The page keeps the access token in memory only, never in `localStorage`, `sessionStorage` or a readable cookie. Each page load gets a new one through the session cookie, and so does a request that is answered with 401, which is then sent once more. Tabs take turns with a browser lock, so two of them never use the same session cookie. A refresh is sent with `keepalive`, so a reload in the middle of it does not lose the new cookie. Browsers offer that lock only over HTTPS and on this machine (`localhost`, `127.0.0.1`). API calls go through `send` in `client/src/lib/session.ts`, and pages that need a login go under `Authenticated` in `client/src/app/routes.ts`.

### Logging out

The "Log out" button ends the session on the server and tells all other tabs through a `BroadcastChannel`; they drop their access token and show the login page. A refresh that is still under way then no longer logs a tab in. If the server cannot be reached, the page says so and you stay logged in, because the session cookie would still work.

### Forms

Forms use React Hook Form with a Zod schema. The schema must fit the generated API type (`satisfies z.ZodType<Schemas['LoginDto']>`), so a changed API fails the type check. The browser checks only simple rules; the server decides. `FormField` in `client/src/components/` links a label, hint and error to its input. `showServerError` in `client/src/lib/form-errors.ts` puts server details that start with a field name next to that field, with the name written as words, and all others above the button. `client/src/lib/zod-config.ts` stops Zod from generating code, which the CSP blocks. It must stay the first import in `client/src/main.tsx`, because Zod reads the setting when a schema is made.

### The page for files

`/files`, linked from the start page, lists the files of the user and has the field for a new one. It checks the size and the extension before it sends anything; the server decides. A download goes through `send` too, because a link cannot carry the access token. The page then hands the file to the browser as a `blob:` address, which needs no change of the Content-Security-Policy.

### Styling

The page uses Tailwind and shadcn/ui, on Base UI. The components in `client/src/components/ui/` are copies that belong to this repo; add one with `npx shadcn@latest add <name>` in `client/`, preview it first with `--dry-run`, and keep only what a page uses. `field.tsx` has no `FieldSeparator`, so `separator` is not needed. The theme is in `client/src/app/global.css`. It is light only, so `dark:` classes do nothing. Its `--ring` is darker than the shadcn/ui default, so the focus is easy to see. Its `data-*` variants are copied from `shadcn/tailwind.css`, so the `shadcn` package is not needed. No component needs `tw-animate-css` yet; one with `animate-in` classes would. In the client, `@/` stands for `client/src/`.

### Unsafe browser code

In `client/`, ESLint refuses `dangerouslySetInnerHTML`, `innerHTML` and similar, `eval` and other code made from text, and `localStorage` and `sessionStorage` (tests may use these two). Pass every link made from user input through `safeUrl` in `client/src/lib/safe-url.ts`: it returns `null` unless the address is a full `http:`, `https:` or `mailto:` one, so `javascript:` and `data:` links are refused. React 19 also stops `javascript:` links in the page, but not other addresses, and ESLint does not check whether `safeUrl` is used.

## The API

`npm run dev` serves the API documentation at <http://127.0.0.1:3010/api/docs>. It does not exist in production.

The client's types in `client/src/lib/api-schema.ts` are generated from the server's code. After changing an endpoint, run `npm run api:types` and commit the result; CI fails when it is out of date.

| Path                | Answer                                                             |
| ------------------- | ------------------------------------------------------------------ |
| `/api/health/live`  | 200 while the process runs                                         |
| `/api/health/ready` | 200 when MySQL answers too, otherwise 503                          |
| any error           | `{ "statusCode", "message" }`, plus `"details"` for invalid fields |

Every response has an `X-Request-Id` header; the log lines of that request carry the same ID.

### Files

| Route                         | What it does                                                              |
| ----------------------------- | ------------------------------------------------------------------------- |
| `POST /api/files`             | takes one file as `multipart/form-data`, in the field `file`              |
| `GET /api/files`              | the own files in pages, the newest first, with `usedBytes` and `maxBytes` |
| `GET /api/files/{id}/content` | the file, always as a download                                            |
| `DELETE /api/files/{id}`      | deletes it for good                                                       |

The files are in `UPLOAD_DIR` under random names; the table `files` has their name, type, size and user. In development that is `uploads/`, in tests `uploads-test/`, and git ignores both. An upload is written as `<random name>.part`, then checked, and only then gets its row and its final name. The row of the user is locked meanwhile, so several uploads at once cannot pass the limit together. An upload is refused with 409 when the user has no space left, 413 when it is too large, 415 for another type, and 507 when the disk is nearly full.

The limits are in `server/src/files/file-limits.ts`, the types in `server/src/files/file-types.ts`; the page has its own copy of both in `client/src/features/files/rules.ts`. Why it works this way is in [security/decisions.md](security/decisions.md#files).

## The database

The server finds entities and migrations by file name: `*.entity.ts` anywhere in `server/src/`, and every file in `server/src/database/migrations/`. An entity that extends `AuditableEntity` gets `id`, `created_at`, `created_by`, `updated_at` and `updated_by`; its migration must create those columns.

`npm run db:migrate` applies pending migrations; run it again after pulling changes. `npm run db:revert` undoes the latest one. Undoing the first migration drops the `todos` table and every todo in it.

**Todos made before accounts existed are deleted.** The migration `add-user-to-todos` gives each todo a user, so it deletes every todo that is already in the table. Undoing it does not bring them back. Deleting a user deletes their todos too.
