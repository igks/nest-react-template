# Plan: production-ready NestJS and React template

Created: 2026-12-27
Baseline: the first commit of this repo (imported from `test-todo-v1` at 94dbc3d, without its history)
Issue list: none
Replaces: `.plan/PLAN_production-template.md`

Run with the `execute-plan` skill: `execute .plan/PLAN_production-templateV2.md`. One task per run: the agent opens one PR of at most 30 files for each task; the owner tests and merges it, then the next task starts.

---

## 0. How to execute this plan

### 0.1 Before you start
- Read this plan and the files the phase names. Run `npm ci`.
- Do not start a phase while a decision it needs is OPEN in §3.
- Use current stable package versions; read the official docs of a security library before configuring it.

### 0.2 Status legend
Tasks: `[ ]` to do, `[~]` in progress, `[x]` done, `[!]` blocked, `[-]` skipped
Phases: NOT STARTED, IN PROGRESS, DONE

### 0.3 Working rules
- One task per run, one commit per task, one PR per task with at most 30 files. The owner reviews and merges.
- Tasks run in the order listed, one merged PR after the other.
- `OWNER` tasks are done by the owner. The agent prepares the commands but does not run them.

### 0.4 Phase gate

```bash
npm run lint
npm run format:check
npm run typecheck
npm run test
npm run build
npm run api:check
npm run test:e2e
```

Do not run `build` and `api:check` at the same time, because both write `server/dist`.

### 0.5 Self-review checklist
- [ ] Only files the task needs were changed.
- [ ] New behaviour has tests, including the refused and failing cases.
- [ ] No secret, token, password or personal domain in code, logs, fixtures or commits.
- [ ] Every new endpoint requires login unless it is explicitly marked public.
- [ ] Every query on user data is limited to the logged-in user.
- [ ] §11 is updated for each security control added.

### 0.6 Project rules
- Base branch: `main`
- Services the gate needs: MySQL, for `npm run test:e2e` only. Its settings are in `.env.test`. On the owner's machine `.env` uses the same `*_test` database, by the owner's decision.
- Extra checks: the browser tests, once P5-1 has added them
- Read-only files: every `.env*` file except `.env.example`
- Generated files: `client/src/lib/api-schema.ts`
- Skill install commands: none
- Allowed interface changes: new `register`, `login`, `refresh`, `logout`, `logout-all`, `me` and `change-password` under `/api/auth` (D-3, D-4, D-10); `/api/todos` requires login and returns only the user's own todos (§1, D-11); new `users` and `sessions` tables, and `user_id` in `todos` (D-11)

## 1. Goal and scope

**Goal:** a repo to start new web apps from: NestJS API, React SPA and MySQL in one repo, with login, security hardening, and deployment to one VPS without Docker. `todos` stays as the example feature and is easy to remove.

**Security target:** OWASP ASVS 5.0.0 Level 2 for the chapters that apply, with OWASP Top 10:2025 as a cross-check. This is a self-assessment, not a certification. Exceptions are written down, never silent.

**Out of scope:** Docker, Kubernetes, Redis, queues, microservices, more than one API process, social login, roles, email sending.

**Production layout**

```
Internet -> Nginx :443 (HTTPS, headers, rate limits, SPA files)
              /api/* -> NestJS 127.0.0.1:3010 (PM2)
                          -> MySQL 127.0.0.1:3306
```

SPA and API share one origin, so CORS stays off.

## 2. Status board

| # | Phase | Status | Depends on | Exit gate |
|---|-------|--------|------------|-----------|
| 1 | Template structure and CI | DONE | D-2 | gate and CI green |
| 2 | Production-ready server and security baseline | DONE | 1, D-8 | gate green; Exit line of §5 |
| 3 | Login | DONE | 2, D-11, D-17, D-18 | gate green; Exit line of §6 |
| 4 | VPS deployment | DONE | 3, D-9, D-14 | gate and deployment check scripts green; Exit line of §7 |
| 5 | Security verification and template docs | DONE | 4, D-13, D-15, D-16 | gate and browser tests green; Exit line of §8 |
| 6 | Owner: trial deployment and publishing | NOT STARTED | 5 | Exit line of §9 |

## 3. Decision log

| ID | Decision | Default | Status |
|----|----------|--------|--------|
| D-1 | Repo | New sibling repo `nest-react-template`; one repo with `client/` and `server/` | DECIDED 2026-12-27 |
| D-2 | Node version | Develop and test on Node 22, as installed on the owner's machine. Recommended for production: Node 26 LTS; see §15 | DECIDED 2026-12-27 |
| D-3 | Login method | Email and password | DECIDED 2026-12-27 |
| D-4 | Refresh token | In an `HttpOnly` cookie | DECIDED 2026-12-27 |
| D-5 | Access token storage | In memory only, never in `localStorage` or `sessionStorage`; see below | DECIDED 2026-12-27 |
| D-6 | Hosting | One VPS, no Docker. Node.js runs under PM2 | DECIDED 2026-12-27 |
| D-7 | Security standard | ASVS 5.0.0 Level 2 | DECIDED 2026-12-27 |
| D-8 | Databases | Develop and test on MySQL 8.0, as installed on the owner's machine. Recommended for production: MySQL 8.4 LTS; see §15. E2e uses its own `*_test` database and refuses any other name | DECIDED 2026-12-27 |
| D-9 | Reverse proxy | Nginx, with certbot for HTTPS certificates and rate limits at the proxy; example in §14 | DECIDED 2026-12-27 |
| D-10 | Registration | A new account is active at once, without approval. Public sign-up can be turned off with `REGISTRATION_ENABLED` | DECIDED 2026-12-27 |
| D-11 | Todos that exist before todos belong to a user (P3-6b) | The migration deletes them: they are example data, and nothing is in production | DECIDED 2026-12-27 |
| D-12 | Owner tasks that need a VPS or GitHub settings | In a last phase of their own, so they do not stop the other tasks | DECIDED 2026-12-27 |
| D-13 | Target of the OWASP ZAP scan | The production build behind Nginx, started in CI; no VPS needed | DECIDED 2026-12-27 |
| D-14 | Backups | Encrypted with a GPG public key; the private key is never on the server. Keep 14 daily backups. The off-server copy is optional, through `rclone` | DECIDED 2026-12-27 |
| D-15 | Security contact in `SECURITY.md` | GitHub private vulnerability reporting; no email address | DECIDED 2026-12-27 |
| D-16 | ASVS gaps | The agent fixes those within the scope in §1 and records the rest as exceptions with a reason; the owner reviews them in the PR | DECIDED 2026-12-27 |
| D-17 | Styling and UI components | Tailwind v4 with shadcn/ui; see below | DECIDED 2026-12-28 |
| D-18 | Forms | React Hook Form with Zod; see below | DECIDED 2026-12-28 |
| D-19 | Password set with `user:set-password` | Temporary: it works for 24 hours, and the user must replace it before anything else. The server enforces this. Added to P3-8, with a new column in `users` and `mustChangePassword` in the answer of `login`, `register` and `refresh` | DECIDED 2026-12-28 |

### D-5: access token storage
The access token lives in a JavaScript variable in `client/src/lib/access-token.ts` and is lost on reload. The owner first asked for `localStorage`, then chose memory on 2026-12-27: any script in the page can read `localStorage`, and OWASP advises against storing session identifiers there.

What follows from this:
- Each page load makes one refresh request through the cookie. Show a loading state until it finishes, so the login page does not flash.
- Each tab has its own token, so refreshes need a lock across tabs, and logout must reach the other tabs.
- Memory does not prevent XSS: a script can still act as the user while the page is open. The CSP and lint rules are still required.

### D-17: styling and UI components
The owner chose Tailwind v4 with shadcn/ui on 2026-12-28, before more pages are built. Tailwind compiles to one CSS file. shadcn/ui copies the source of its components into the repo, so we own and maintain those files.

Details, confirmed by the owner on 2026-12-28:
- Primitives: Base UI, the default of shadcn/ui since July 2026, instead of Radix. Do not mix the two.
- Base colour `neutral`, icons from `lucide`, system fonts, light theme only. The style and base colour cannot be changed later without adding the components again.
- Components go in `client/src/components/ui/`. Add only those a page uses.

What follows from this:
- The CSP in §14 blocks `<style>` tags added at runtime, and it is not weakened for a component. In Base UI, `ScrollArea`, `Select` and `PasswordField` add them. Using one of these needs `CSPProvider` with `disableStyleElements` and the matching rules in our own CSS.
- Check every component added later against that CSP before its PR.
- No CSS-in-JS library.

### D-18: forms
The owner chose React Hook Form with Zod on 2026-12-28, together with the `Field` components from D-17.

What follows from this:
- The server decides. The browser checks only simple rules, such as a required field or the length of a new password. The list of common passwords stays on the server.
- The login form requires a password but does not check its length, so a later change of the rules locks nobody out.
- Zod 4 tests whether it may generate code, which the CSP in §14 blocks and reports. Turn that off with `z.config({ jitless: true })` before the first schema is used.
- A form with one field and no rules of its own, such as the new todo, does not need the library.

---

## 4. Phase 1 — Template structure and CI

- [x] **P1-1 — Toolchain**
  - Do: allow Node 22.22.2 and newer in `engines`, so Node 26 is accepted too. Set `.nvmrc` to 22 and keep `@types/node` on 22, so newer-only APIs fail the type check. Resolve the 18 moderate `npm audit` findings in the Jest development packages without `--force`; if no fix exists, record them in the backlog.
  - Verify: gate passes; `npm audit --omit=dev` reports 0.
- [x] **P1-2 — Organise the client by feature**
  - Do: move the todo UI to `client/src/features/todos/` and split it into components; put the shared HTTP client in `client/src/lib/`. Add routing, an error boundary and a not-found page.
  - Verify: the existing client tests pass from their new location.
- [x] **P1-3 — Tidy the server**
  - Do: move `in-memory-todo-store.ts` to `server/test/support/` so it is not in the build. Add an ESLint rule that blocks imports between `client/` and `server/`.
  - Verify: `server/dist` has no in-memory store; a deliberate cross-import fails lint, then is removed.
- [x] **P1-4 — Add CI**
  - Do: GitHub Actions on every PR, with gate commands as parallel jobs on Node 22 and 26, least-privilege `permissions`, and actions pinned to commit SHAs. Add Dependabot for npm and actions, and an `npm audit --omit=dev` job.
  - Verify: CI is green on the phase PR.

## 5. Phase 2 — Production-ready server and security baseline

- [x] **P2-1 — OWNER: create the test database**
  - Do (owner): create `nest_react_template_test`, a user for it, and `.env.test`.
- [x] **P2-2 — Validated configuration**
  - Do: add `server/src/config/`, which checks every variable at startup (`NODE_ENV`, `HOST`, `PORT`, `DB_*`, `APP_ORIGIN`) and stops with the names, never values, of invalid ones. Read `.env` only outside production.
  - Do: read the Vite port and allowed hosts from local environment variables.
  - Do: fix the MySQL connection. Over TCP without TLS, `mysql2` refuses a `caching_sha2_password` login that MySQL has not cached (`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`), for example after a MySQL restart. Support a Unix socket through an optional setting, and TLS with a verified certificate for TCP. Do not set `allowPublicKeyRetrieval` or turn off certificate checks. Update `.env.example`; the owner updates `.env` and `.env.test`.
  - Verify: the app and `db:migrate` connect right after a MySQL restart, before any other login has filled the cache. The owner restarts MySQL, because that affects every database on this machine.
- [x] **P2-3 — Logs and errors**
  - Do: JSON logs with a request ID, and one error format for all endpoints. Remove passwords, tokens, cookies and `Authorization` from logs. Unexpected errors return a generic 500 and are logged in full on the server.
- [x] **P2-4 — HTTP hardening**
  - Do: Helmet, a small JSON body limit, request and header timeouts, rejection of unknown body fields, and a global rate limit. Trust proxy headers from loopback only, so clients cannot fake their IP. Keep CORS off.
- [x] **P2-5 — Health, shutdown and paging**
  - Do: `/api/health/live` (process up) and `/api/health/ready` (MySQL answers, 503 if not). Finish open requests on shutdown. Page `GET /api/todos` by cursor with a maximum size.
- [x] **P2-6 — API documentation**
  - Do: generate OpenAPI and the client's types from it; serve the docs page only outside production. CI fails if the generated types are out of date.
- [x] **P2-7 — Separate e2e database**
  - Do: point `test:e2e` to `.env.test` and refuse to run unless the database name ends in `_test`. Run it in CI on Node 22 with MySQL 8.0 and on Node 26 with MySQL 8.4, so the recommended upgrade stays tested.

**Exit:** the gate passes; tests cover a missing setting, an oversized body, an unknown field, a rate-limited client and a stopped database.

## 6. Phase 3 — Login

Tasks run in the order listed: P3-7a comes before P3-6a, because the todo page needs a login page before the API may require login. P3-7e, P3-7g and P3-7f come right after P3-7a, in that order, so later pages are built with the shared components and forms. An ID without a letter, such as P3-4 in §11, means all its parts.

Closed PR #3 (branch `phase/production-template/3-login`) holds an earlier version of this phase, closed because it was too big for one review. Use its code as `Ref:` for the matching task, but take only what the task asks for. Where it differs from a task here, the task wins. Keep the branch until this phase is done.

- [x] **P3-0 — OWNER: prepare the local database and settings**
  - Do (owner): remove what closed PR #3 left in the shared local database: drop `sessions`, `todos`, `users` and `migrations`, which are all empty or hold only the migration list, then run `npm run db:migrate`.
  - Do (owner): add `DB_SOCKET=/var/run/mysqld/mysqld.sock` to `.env` and `.env.test`, and remove `DB_HOST` and `DB_PORT`. The user, password and database name stay the same. Then restart MySQL.
  - Do (owner): add `ACCESS_TOKEN_KEY` to both files, for P3-3. Make the value with `openssl rand -base64 32`.
  - Files: none in the repo
  - Test: run `npm run dev` and add a todo; it is saved.
  - Verify: right after the MySQL restart, `npm run db:migrate` connects and has nothing to run, and `npm run test:e2e` passes on `main`.

- [x] **P3-1a — Register an account**
  - Do: `users` table with a unique normalised email and `created_at`. Hash with Argon2id, at least OWASP's minimum (19 MiB, 2 iterations, parallelism 1). Passwords are 12 to 128 characters, any character allowed, no composition rules.
  - Do: `register` under `/api/auth` creates the account. It does not log the user in yet; that comes with P3-2a.
  - Files: about 16; `server/src/users/` and `server/src/auth/` (new: entity, user store, password hashing, module, controller, service, DTO, specs), a migration, `database-options.ts`, `app.module.ts`, `server/test/auth.e2e-spec.ts`, `server/package.json`, `client/src/lib/api-schema.ts`
  - Test: run `npm run db:migrate`, then `POST /api/auth/register` with an email and a password of 12 characters; expect 201. Repeat it with the email in capitals and expect a refusal. Try 11 characters and expect 400. In MySQL the password column starts with `$argon2id$`.
  - Verify: e2e covers a new account, the same email in other letter case, and passwords of 11, 12, 128 and 129 characters; a unit test checks the Argon2id parameters.
- [x] **P3-1b — Refuse common passwords and closed registration**
  - Do: passwords are refused if on a common-password list.
  - Do: `REGISTRATION_ENABLED` turns public sign-up off (D-10).
  - Files: about 10; `server/src/auth/` (password list, password check, service, specs), `server/src/config/app-config.ts`, `config.spec.ts`, `.env.example`, `README.md`, `server/test/auth.e2e-spec.ts`
  - Test: register with a well-known password of at least 12 characters, such as `123456789012`; expect 400. Start the API with `REGISTRATION_ENABLED=false` and register with a good password; expect a refusal and no new row in `users`.
  - Verify: tests cover a listed password, an unlisted one, registration turned off, and an invalid value of the setting.
- [x] **P3-2a — Log in with a session cookie**
  - Do: `sessions` table. The refresh token is 256 random bits; store only its SHA-256 hash. 7 days idle, 30 days maximum.
  - Do: cookie `__Secure-refresh` with `HttpOnly; Secure; SameSite=Strict; Path=/api/auth`. Local development may use a different name without `Secure`.
  - Do: `login` gives the same answer, with similar timing, for a wrong password and an unknown email. `register` creates the account and logs the user in.
  - Do: log login and failure as security events.
  - Files: about 15; `server/src/sessions/` (new: entity, service, spec), a migration, `database-options.ts`, `server/src/auth/` (cookie, login DTO, controller, service, module, specs), `server/test/auth.e2e-spec.ts`, `client/src/lib/api-schema.ts`
  - Test: log in with curl and `-i`; expect a `Set-Cookie` with `HttpOnly`, `SameSite=Strict` and `Path=/api/auth`. A wrong password and an unknown email give the same status and body. The API log has one line for the login and one per failure, without email, password or cookie.
  - Verify: e2e covers login, both failures, the cookie attributes in development and production, and a stored hash that differs from the cookie value.
- [x] **P3-2b — Refresh the session with token rotation**
  - Do: `refresh` under `/api/auth`. Replace the refresh token on every use; reuse of an old one revokes the whole session.
  - Do: refuse a session that is past its idle or maximum time.
  - Do: log token reuse as a security event.
  - Files: about 9; `server/src/sessions/` (service, entity, spec), a migration for the replaced tokens, `database-options.ts`, `server/src/auth/` (controller, service), `server/test/auth.e2e-spec.ts`, `client/src/lib/api-schema.ts`
  - Test: log in with a curl cookie jar and keep a copy of it. `POST /api/auth/refresh` works and changes the cookie. Refresh with the copy: expect 401. Refresh with the newest cookie: also 401, because the session is revoked.
  - Verify: e2e covers rotation, reuse, two refreshes at once with the same token, the 7-day idle limit and the 30-day maximum.
- [x] **P3-3 — Access tokens**
  - Do: JWT valid for 10 minutes with a fixed algorithm and checked `iss`, `aud` and `exp`. The key comes from the environment, at least 256 bits, with support for a previous key during rotation. No personal data in the token.
  - Do: `register`, `login` and `refresh` return the token. `me` under `/api/auth` needs it and returns the logged-in user.
  - Do: the setting is `ACCESS_TOKEN_KEY`, a base64 value. P3-0 adds it to the owner's `.env` and `.env.test`.
  - Files: about 17; `server/src/auth/` (token service, login guard, current-user decorator, response types, controller, service, module, specs), `server/src/config/app-config.ts`, `config.spec.ts`, `server/package.json`, `.env.example`, `.github/workflows/ci.yml` (a random key for e2e), `README.md`, `server/test/auth.e2e-spec.ts`, `client/src/lib/api-schema.ts`
  - Test: log in and call `GET /api/auth/me` with `Authorization: Bearer <token>`; expect your account. Without the header, with one character changed, or after 10 minutes, expect 401. Start the API without the key; it stops and names the setting.
  - Verify: tests cover an expired, forged and `alg: none` token, a wrong `iss` and `aud`, a token signed with the previous key, a key that is too short, and a payload without personal data.
- [x] **P3-4a — Log out, here or everywhere**
  - Do: `logout` and `logout-all` under `/api/auth`. The first revokes this session, the second all sessions of the user; both clear the cookie.
  - Files: about 7; `server/src/auth/` (controller, service, spec), `server/src/sessions/` (service, spec), `server/test/auth.e2e-spec.ts`, `client/src/lib/api-schema.ts`
  - Test: log in twice with two cookie jars. `logout` with the first: its refresh gives 401, the second still works. Log in again and call `logout-all`: refresh gives 401 with both.
  - Verify: e2e covers both endpoints, and that another user's sessions stay valid.
- [x] **P3-4b — Change the password**
  - Do: `change-password` under `/api/auth`. Changing the password needs the current one and revokes all other sessions.
  - Do: log the password change as a security event.
  - Files: about 9; `server/src/auth/` (DTO, controller, service, spec), `server/src/users/` (user store), `server/src/sessions/` (service, spec), `server/test/auth.e2e-spec.ts`, `client/src/lib/api-schema.ts`
  - Test: log in twice, then change the password from the first session. The first still refreshes, the second gives 401. Login works only with the new password. A wrong current password is refused.
  - Verify: e2e covers the change, a wrong current password, a new password that breaks the rules, and the revoked sessions.
- [x] **P3-4c — Limit login attempts**
  - Do: limit attempts per IP and per account with growing delays, not a permanent lock that an attacker could trigger.
  - Files: about 8; `server/src/auth/` (login limits, spec, controller, service, module, HTTP spec), `server/test/auth.e2e-spec.ts`, `README.md`
  - Test: send wrong passwords for one account until you get 429, then wait the time it names and log in with the right password; expect success. An unknown email is limited in the same way.
  - Verify: tests with a fake clock cover the growing delay, its reset, the limit per IP, the limit per account from several IPs, and an unknown email.
- [x] **P3-5 — CSRF protection**
  - Do: API calls use the `Authorization` header, never the cookie, for access. On the cookie-based endpoints require `Origin` to equal `APP_ORIGIN` plus a custom header, on top of `SameSite=Strict`.
  - Files: about 6; `server/src/auth/` (origin guard, spec, controller, module), `server/test/auth.e2e-spec.ts`, `client/src/lib/api-schema.ts`
  - Test: call `POST /api/auth/refresh` with a valid cookie and the right `Origin` and custom header; expect success. Leave out either one, or use `Origin: https://evil.example`; expect 403 and a session that still works.
  - Verify: e2e covers a missing, wrong and `null` `Origin` and a missing custom header on every cookie-based endpoint, and a cookie alone that gives no access to `me`.
- [x] **P3-7a — Log in and register in the browser**
  - Do: login and register pages, protected routes, and the access token in memory only (D-5). Refresh on page load, with a loading state, and once on 401; use a browser lock so several tabs do not refresh together and trigger reuse detection.
  - Files: about 18; `client/src/features/auth/` (new: login page, register page, shared form, API calls, login state, protected route, CSS, tests), `client/src/lib/access-token.ts`, `client/src/lib/http.ts`, `http.test.ts`, `client/src/app/routes.ts`, `routes.test.tsx`, `client/src/main.tsx`, `README.md`
  - Test: run `npm run dev` and open the page; expect the login page. Register, add a todo and reload: you stay logged in and the login page does not flash. Open a second tab and reload both at once; both stay logged in. Browser storage in the developer tools is empty.
  - Verify: tests cover staying logged in after a reload, two tabs refreshing at once, one retry after 401, and no token in browser storage.
- [x] **P3-7e — Tailwind, shadcn/ui and the login pages**
  - Do: add Tailwind v4 through `@tailwindcss/vite`, and shadcn/ui with the choices in D-17. Read the current shadcn/ui docs for an existing Vite project first. Use the alias `@/*` for `client/src/*` in TypeScript and Vite; leave out `baseUrl`, which TypeScript 6 deprecates, unless the shadcn/ui command cannot work without it.
  - Do: add only button, input, label, field, checkbox, card and alert. Preview each with `--dry-run`, and read the copied source before keeping it. List every new package in the PR with its reason.
  - Do: rebuild the login and register pages, the loading and "cannot be reached" states, the not-found page and the error page with them, and remove `auth.css`. Texts, labels, roles, `autocomplete` and behaviour stay the same.
  - Do: keep `todos.css` and the rules it needs in `global.css` until P3-7f. The todo page may look plainer until then, but must stay usable.
  - Files: about 23; `client/package.json`, `package-lock.json`, `client/vite.config.ts`, `client/tsconfig.json`, `client/components.json` (new), `client/src/app/` (`global.css`, `ErrorPage.tsx`, `NotFoundPage.tsx`), `client/src/components/ui/` (new: seven components), `client/src/lib/utils.ts` (new, if shadcn/ui needs it), `client/src/features/auth/` (`CredentialsForm.tsx`, `LoginPage.tsx`, `RegisterPage.tsx`, `SessionGate.tsx`, `auth.css` removed), `README.md`
  - Test: run `npm run dev`. Log in with a wrong password; the message is clear. Register and log in using only the keyboard; the focus is always visible. Both pages work at 360 px wide and at 200% zoom.
  - Verify: the existing auth and route tests pass without weaker checks. The production build, served with the CSP from §14, shows no CSP error in the browser console on the login, register and not-found pages.
- [x] **P3-7g — Form handling**
  - Do: add `react-hook-form`, `zod` and `@hookform/resolvers`, following D-18. Read their current docs first.
  - Do: move the login and register forms to `useForm` with a Zod schema each. The schema's output must fit the generated `LoginDto` and `RegisterDto` types, so a changed API fails the type check.
  - Do: show an error next to its field, linked with `aria-describedby` and `aria-invalid`, and move the focus to the first invalid field. Server errors in `details` that start with a field name go to that field; all others go above the button.
  - Files: about 9; `client/package.json`, `package-lock.json`, `client/src/main.tsx`, `client/src/lib/` (form errors helper with its test), `client/src/features/auth/` (`CredentialsForm.tsx`, schemas, `auth.test.tsx`), `README.md`
  - Test: register with a wrong email, a short password and a common one such as `password1234`; each message is next to its field. Log in with a wrong password; the message is above the button. Click the button twice quickly; the Network tab shows one request.
  - Verify: tests cover an invalid field with its focus, a server error on a field, a server error without one, a short password on login, which is sent, and a double submit. The production build with the CSP from §14 shows no CSP error on both pages.
- [x] **P3-7f — Todo page with the shared components**
  - Do: rebuild the todo page with the components from P3-7e, and remove `todos.css` and the old rules in `global.css`. Behaviour stays the same.
  - Files: about 6; `client/src/features/todos/` (`TodosPage.tsx`, `NewTodoForm.tsx`, `TodoItem.tsx`, `todos.css` removed, `TodosPage.test.tsx` only if the markup requires it), `client/src/app/global.css`
  - Test: add a todo, mark it done and not done, and delete it, once with the mouse and once with only the keyboard. A very long title wraps inside the page at 360 px wide.
  - Verify: the todo tests pass without weaker checks. The production build with the CSP from §14 shows no CSP error on the todo page. The only CSS file left in `client/src/` is `global.css`.
- [x] **P3-6a — Require login everywhere**
  - Do: a global guard requires login on everything except routes marked `@Public()`.
  - Files: about 12; `server/src/auth/` (`@Public()`, guard, module, controller, spec), `server/src/health/health.controller.ts`, `server/src/openapi.ts`, a login helper in `server/test/support/`, `server/test/auth.e2e-spec.ts`, `todos.e2e-spec.ts` and `health.e2e-spec.ts`, `client/src/lib/api-schema.ts`
  - Test: `GET /api/todos` without a token gives 401; `/api/health/live` and `/api/health/ready` still answer. In the browser, log in and use the todos as before.
  - Verify: a test goes through all routes and fails if one outside a fixed public list answers without login.
- [x] **P3-6b — Give each user their own todos**
  - Do: add `user_id` to `todos` with a foreign key and limit every query to it. Another user's todo gives 404.
  - Do: the migration deletes todos that already exist (D-11). Say so in the PR and in `README.md`.
  - Files: about 13; `server/src/todos/` (entity, both store files, service, controller, HTTP spec), a migration, `database-options.ts`, `server/test/support/in-memory-todo-store.ts`, `server/test/todos.e2e-spec.ts`, `README.md`
  - Test: register two users in two browser profiles. Each sees only their own todos. With user A's token, `PATCH` and `DELETE` a todo of user B; expect 404, and B's todo is unchanged.
  - Verify: e2e covers user A trying to list, change and delete user B's todo, also with a cursor made from B's todo; the migration succeeds on a table with a todo, which is then gone, and on an empty one.
- [x] **P3-7b — Log out in all tabs**
  - Do: a logout button. Send logout to the other tabs with `BroadcastChannel`, so they drop their token and show the login page.
  - Files: about 8; `client/src/features/auth/` (logout button, channel, API calls, login state, tests), `client/src/features/todos/TodosPage.tsx`
  - Test: open the todos in two tabs and log out in one; both show the login page. Reload both; you stay logged out.
  - Verify: tests cover logout in one tab logging out the other, and a refresh that finishes after logout and must not log the tab in again.
- [x] **P3-7c — Change the password in the browser**
  - Do: a protected change-password page with a link to it. Build the form as in P3-7g; a wrong current password shows next to its field.
  - Files: about 8; `client/src/features/auth/` (page, API calls, test), `client/src/app/routes.ts`, `routes.test.tsx`, `client/src/features/todos/TodosPage.tsx`
  - Test: change your password while logged in with a second browser. A wrong current password shows a clear message. After the change you stay logged in, and the second browser has to log in with the new password after a reload.
  - Verify: tests cover success, a wrong current password, a refused new password, and the redirect to login when logged out.
- [x] **P3-7d — Block unsafe browser code**
  - Do: ESLint blocks `dangerouslySetInnerHTML`, `innerHTML`, `eval` and use of `localStorage` or `sessionStorage`. Extend the existing `client/**` rules: a later block that sets `no-restricted-syntax` replaces the ban on imports between `client/` and `server/`.
  - Do: links built from user input allow only `http:`, `https:` and `mailto:`, so `javascript:` URLs are refused.
  - Files: about 4; `eslint.config.js`, `client/src/lib/safe-url.ts` with its test, `README.md`
  - Test: add `localStorage.getItem('x')` to a client file and run `npm run lint`; expect an error. Do the same with an import from `server/`, then remove both lines.
  - Verify: each blocked form fails lint when added and is then removed; tests cover a refused `javascript:` URL, also with capitals, spaces and control characters.
- [x] **P3-8 — Account recovery command**
  - Do: `npm run user:set-password`, run on the server, prompts for a new password and revokes all sessions. It never takes the password as an argument.
  - Files: about 8; `server/src/users/` (command, spec), `server/src/auth/` or `server/src/sessions/` where shared code must move, `server/test/` (e2e), `package.json`, `server/package.json`, `README.md`
  - Test: run the command for your own account and type a new password; it is not shown on screen. Login works only with the new password, and a browser that was logged in has to log in again after a reload.
  - Verify: tests cover a changed password, revoked sessions, an unknown email, a password that breaks the rules, and a password given as an argument, which is refused.

**Exit:** e2e covers token rotation, reuse, expiry, logout, a wrong `Origin`, a forged or `alg: none` JWT, login limits, and user A trying to list, change and delete user B's todo.

## 7. Phase 4 — VPS deployment

All files go in `deploy/`, with placeholders for domain and app name.

Tasks run in the order listed: backups (P4-5a) come before releases (P4-4a), because a release makes a backup first. All of them are tested without the VPS; checks that need the real server or domain are in P6-1.

- [x] **P4-1a — Serve the app through Nginx with HTTPS**
  - Do: turn the example in §14 into files under `deploy/nginx/`: HTTPS with HTTP redirect, SPA fallback, `/api` proxy, long caching for hashed assets and none for `index.html`.
  - Do: headers for the SPA: HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and a CSP with `default-src 'self'`, no inline script, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'` and Trusted Types. Set `build.assetsInlineLimit: 0` in Vite, because the CSP blocks `data:` files.
  - Do: certificates through certbot, with a renewal hook that reloads Nginx.
  - Files: about 9; `deploy/nginx/` (three snippets, the HTTP and HTTPS files, a check script that runs its own Nginx on a free port with a self-signed certificate), `deploy/README.md`, `client/vite.config.ts`, `README.md`
  - Test: run the check script, open the address it prints and accept the certificate. Register, log in and add a todo; the browser console shows no CSP error. Reload on a path other than `/`; the page still opens.
  - Verify: `nginx -t` passes; every response, errors included, has the security headers once.
- [x] **P4-1b — Rate limits in Nginx**
  - Do: rate limits per client IP, strict on the password endpoints, on top of the API's own limits (P2-4, P3-4).
  - Files: about 5; `deploy/nginx/` (limits file, HTTPS file, API proxy snippet, check script), `deploy/README.md`
  - Test: with the check script running, send 10 login requests in a row; expect 429 as JSON with `Retry-After` after the first few. `GET /api/health/live` still answers.
  - Verify: requests over the limit get 429, also with changed letter case or a fake `X-Forwarded-For`; the 429 has the security headers once.
- [x] **P4-2 — PM2 for the API**
  - Do: `ecosystem.config.cjs` with one process in `fork` mode, because the rate limits are kept in memory. Set automatic restart with growing delays, a memory limit, and a `kill_timeout` long enough to finish open requests.
  - Do: install a pinned PM2 version and run it as the app's own user without a login shell, never as root. Start it at boot with the systemd unit from `pm2 startup`, plus `pm2 save`.
  - Do: harden that unit with a drop-in file (`NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`), with `PM2_HOME` outside `/home` and writable. Do not set `MemoryDenyWriteExecute`, which breaks Node.
  - Do: keep secrets in `/etc/<app>/api.env`, owned by root and readable by the app's group, loaded with Node's `--env-file`. Do not pass them through PM2, because `pm2 save` writes its environment to disk in plain text.
  - Files: about 5; `deploy/pm2/` (`ecosystem.config.cjs`, systemd drop-in, example `api.env` without values, check script), `deploy/README.md`
  - Test: run the check script, which uses its own `PM2_HOME` and a test env file. Kill the API process; it comes back by itself. Search the `dump.pm2` it names for the test password; expect no match.
  - Verify: the API returns after a crash; `dump.pm2` contains no secret; `systemd-analyze verify` accepts the unit with its drop-in. The reboot and the process user are checked in P6-1.
- [x] **P4-3 — MySQL accounts**
  - Do: SQL for an app user (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) and a separate migration user. MySQL listens on loopback only.
  - Files: about 4; `deploy/mysql/` (accounts SQL, MySQL config file, check script), `deploy/README.md`
  - Test: run the SQL on a throwaway MySQL. Migrate as the migration user and start the API as the app user; todos work. As the app user, `DROP TABLE todos` is refused.
  - Verify: the check script proves that the app user can read and write rows but not create, change or drop a table, and that MySQL listens on loopback only.
- [x] **P4-5a — Back up and restore the database**
  - Do: a script that makes a dump encrypted with a GPG public key (D-14), and a restore script that targets a new database by default. Document how to make the key pair and keep the private key off the server.
  - Files: about 4; `deploy/backup/` (backup script, restore script, check script), `deploy/README.md`
  - Test: back up a test database with a few todos, then restore it. The todos are in a new database and the original is unchanged. Opening the backup file shows no readable text.
  - Verify: restore a dump into an empty test database and compare row counts; a wrong key and a damaged file fail with a clear message.
- [x] **P4-4a — Release script with automatic switch-back**
  - Do: each release goes in its own folder with a `current` symlink: install with `npm ci --omit=dev`, back up, migrate, switch, restart through PM2, check `/api/health/ready`, and switch back if it fails. `npm run db:migrate` calls `nest build`, a development package, so the release runs the migrations from the built files.
  - Do: document that migrations must work with the previous release, because rollback does not undo them.
  - Files: about 6; `deploy/release/` (release script, shared functions, check script), `deploy/pm2/ecosystem.config.cjs`, `deploy/README.md`, `README.md`
  - Test: run the check script, which releases into a scratch folder with its own PM2. After a good release, `current` points to it and the API answers. Then it releases a version that cannot start: `current` points to the first one again, which still answers.
  - Verify: after a release and an automatic switch-back, the running process uses the expected release folder, because PM2 can keep the old path behind the symlink.
- [x] **P4-4b — Rollback command and release clean-up**
  - Do: a script that rolls back to an earlier release. Keep the last 5 releases.
  - Files: about 5; `deploy/release/` (rollback script, release script, shared functions, check script), `deploy/README.md`
  - Test: in a scratch folder, make 6 releases; the oldest folder is gone. Roll back; the API answers from the release before.
  - Verify: after a rollback, the running process uses the expected release folder; the clean-up never removes the release in use.
- [x] **P4-5b — Daily backups**
  - Do: run the encrypted dump daily through a systemd timer. Keep 14 daily backups, and make an optional off-server copy with `rclone` (D-14).
  - Files: about 5; `deploy/backup/` (service, timer, backup script, check script), `deploy/README.md`
  - Test: run the backup script with a short retention in a scratch folder that holds old and new backups; only the expired ones are removed. `systemd-analyze calendar` with the timer's schedule shows the next run.
  - Verify: tests cover retention, a failed dump that removes no old backup, and a failed off-server copy that is reported; `systemd-analyze verify` accepts both units.
- [x] **P4-6 — Server hardening guide**
  - Do: SSH keys only and no root login, firewall open on 22, 80 and 443 only, automatic security updates, fail2ban, time sync, log rotation (including PM2's log files), and an uptime check on `/api/health/ready`.
  - Files: about 5; `deploy/server-hardening.md`, `deploy/server/` (SSH, fail2ban and log rotation files), `deploy/README.md`
  - Test: read the guide as if setting up a new server. Every step has its command, a way to check it and a way back, and SSH keys are tested before password login is turned off.
  - Verify: `sshd -t`, `fail2ban-client -t` and `logrotate -d` accept the example files. fail2ban is not installed on this machine and there is no container tool: check its file in a scratch folder with the unpacked Ubuntu package (`apt-get download`, `dpkg -x`), without installing it.
**Exit:** every check script in `deploy/` passes; they cover a deploy, a failed deploy with automatic switch-back, a rollback, and a backup that is restored.

## 8. Phase 5 — Security verification and template docs

- [x] **P5-1 — Browser tests**
  - Do: Playwright for register, login, reload, todo use and logout, run against the production build behind Nginx so a CSP violation fails the test.
  - Files: about 10; `e2e/` (new: Playwright config, script that starts the production build behind Nginx, login tests, todo tests, CSP check), `package.json`, `eslint.config.js`, `.gitignore`, `.github/workflows/ci.yml`, `README.md`
  - Test: run the browser tests and watch them with Playwright's `--headed` option; all pass. Add an inline script to `client/index.html` and run them again; they fail on the CSP. Undo it.
  - Verify: the tests pass locally and in CI; a deliberate CSP violation fails them, then is removed.
- [x] **P5-2a — ASVS self-assessment**
  - Do: `docs/security/asvs.md` lists every Level 1 and 2 requirement as met (with file or test), not applicable, or exception with reason. Mark the ones that are not met as a gap.
  - Files: about 2; `docs/security/asvs.md`, `README.md`
  - Test: pick five requirements marked as met and open the file or test they name; it proves the claim. Read every gap and every exception.
  - Verify: a comparison with the official ASVS 5.0.0 list shows that no Level 1 or 2 requirement is missing or listed twice, and that every named file exists.
- [x] **P5-2b — Close the ASVS gaps: documents, Nginx and systemd**
  - Do: fix the gaps outside chapters V6 and V7 and V16.3.1 that fit the scope in §1; record the rest as exceptions with a reason (D-16).
  - Files: about 10; `docs/security/`, `deploy/nginx/`, `deploy/pm2/`, `README.md`, `deploy/README.md`
  - Test: read `docs/security/decisions.md` and decide if it fits. Run `node deploy/nginx/check.js --once` and `node deploy/pm2/check.js --once`.
  - Verify: `asvs.md` has no open gap except those of P5-2c; every fix has a test.
- [x] **P5-2c — Close the ASVS gaps: login, sessions and their log**
  - Do: fix the gaps of chapters V6 and V7 and V16.3.1 that fit the scope in §1; record the rest as exceptions with a reason (D-16).
  - Files: about 18; `server/src/auth/`, `server/src/sessions/`, `server/src/users/`, `client/src/features/auth/`, their tests, `docs/security/`, `README.md`, and §11 of this plan
  - Test: for each fixed gap, follow the file named next to it in `asvs.md`. For each exception, decide if you accept the reason.
  - Verify: `asvs.md` has no open gap; every fix has a test.
- [x] **P5-3 — Automated security checks**
  - Do: add CodeQL, secret scanning and an OWASP ZAP baseline scan of the production build behind Nginx, started in CI with the script from P5-1 (D-13). Add `SECURITY.md`, which points to GitHub private vulnerability reporting (D-15).
  - Files: about 6; `.github/workflows/` (CodeQL, secret scan, ZAP), the ZAP rules file, `SECURITY.md`, `README.md`
  - Test: open the Actions tab; the CodeQL and secret scan ran on this PR. Start the ZAP scan by hand and read its report. `SECURITY.md` says how to report a problem.
  - Verify: all three run green; the secret scanner, run locally on a scratch commit with a fake secret, reports it. That commit is never pushed.
- [x] **P5-4a — Script to start a project**
  - Do: a script that sets the app name, database names and ports.
  - Files: about 4; `scripts/` (the script and its test), `package.json`, `README.md`. In a new project it changes the files that hold these values: `package.json`, `package-lock.json`, `.env.example`, `README.md`, `client/vite.config.ts`, `server/src/config/app-config.ts`, `config.spec.ts` and the placeholders in `deploy/`
  - Test: copy the repo to a scratch folder and run the script with a new name and ports. A search for `nest-react-template` and `nest_react_template` finds nothing outside `.plan/`, and `npm run dev` uses the new ports.
  - Verify: in a scratch copy, the gate passes after the rename; an invalid name or port is refused before any file changes.
- [x] **P5-4b — Template guide**
  - Do: instructions to remove `todos`, add a feature and rotate secrets. Rewrite `README.md`, including the version and upgrade guide from §15, and add `CLAUDE.md`.
  - Files: about 6; `README.md`, `CLAUDE.md`, `docs/` (remove `todos`, add a feature, rotate secrets, versions and upgrades)
  - Test: follow the guide in a scratch folder without other help: start a project, remove `todos` and start the app. Login still works.
  - Verify: create a project from the template in a scratch folder, rename it, remove `todos`, and pass the gate.
**Exit:** the browser tests and all three security scans are green; `asvs.md` has no open gap; a project made from the template without `todos` passes the gate.

## 9. Phase 6 — Owner: trial deployment and publishing

The agent loop stops here and reports `BLOCKED`, because both tasks need the owner.

- [ ] **P6-1 — OWNER: trial deployment**
  - Do (owner): provide a VPS and domain. The agent changes the server only with the owner's explicit approval.
  - Files: about 5; only fixes in `deploy/` that the trial shows to be needed
  - Test: open the domain, register and use the todos. Reboot the VPS; the app comes back by itself.
  - Verify: `certbot renew --dry-run` passes; the API returns after a reboot; the process does not run as root; every step of the Exit line below is noted in §13.
- [ ] **P6-2 — OWNER: publish**
  - Do (owner): turn on "Template repository", branch protection and required CI checks on GitHub.
  - Files: none; settings on GitHub only
  - Test: the repo page shows "Use this template", and a test PR cannot be merged while a check is red.
  - Verify: `gh api` shows `is_template: true` and the required checks on `main`.

**Exit:** deploy, failed deploy with automatic switch-back, server reboot and restore are each tried once on the VPS and noted in §13; the repo is a template with required checks on `main`.

## 10. Guardrails

- Never commit, print or change `.env*` other than the example files.
- Never write our own cryptography, password hashing or JWT parsing.
- Schema changes go through migrations only.
- Security controls are not switched off to make a test pass.
- Do not touch `test-todo-v1` or its database.

### What the template cannot provide

Each new project still needs its own secrets, domain, monitoring alerts, off-server backup location, regular restore test, dependency updates and, for sensitive data, an independent penetration test.

## 11. Traceability

| OWASP Top 10:2025 | Tasks |
|---|---|
| A01 Broken Access Control | P3-5, P3-6 |
| A02 Security Misconfiguration | P2-2, P2-4, P4-1, P4-2, P4-6, P5-1, P5-2b |
| A03 Software Supply Chain Failures | P1-1, P1-4, P5-3 |
| A04 Cryptographic Failures | P2-2, P3-1, P3-2, P3-3, P4-1, P4-5 |
| A05 Injection | P2-4, P3-7, P4-1; TypeORM parameters |
| A06 Insecure Design | §3, P2-4, P3-4, P4-1, P5-2 |
| A07 Authentication Failures | P3-1 to P3-4, P4-1, P5-2c |
| A08 Software or Data Integrity Failures | P1-4, P4-4 |
| A09 Security Logging and Alerting Failures | P2-3, P3-2, P3-4, P4-6, P5-2c |
| A10 Mishandling of Exceptional Conditions | P2-3, P2-5 |

**Known exceptions so far**
- No second login factor (ASVS Level 2 expects one): backlog.
- Registration reveals whether an email is in use until email verification exists. Rate limits reduce this; `REGISTRATION_ENABLED=false` removes it.
- MySQL 8.0 no longer gets fixes from Oracle, and Node 22 support ends 2027-04-30. Fine for local development; production should use the versions in §15.
- A stolen access token stays valid for up to 10 minutes after logout.
- From the ASVS self-assessment (P5-2), with the reasons in `docs/security/asvs.md`: the cookie prefix `__Secure-` instead of `__Host-`; no list of sessions for users; plain HTTP between Nginx and the API inside the server; a fixed MySQL password; no key vault; logs that stay on the server, where the API's own user can change them.

## 12. Backlog

| Item | Why deferred |
|------|--------------|
| Email verification and self-service password reset | Needs an email provider |
| Second factor (TOTP or passkeys) | After basic login works; needed for full ASVS Level 2 |
| Roles, admin pages and admin approval of new accounts | Depends on each project |
| Shared rate-limit store | Needed only with more than one API process |
| Error tracking service | Optional per project |
| Remove the `overrides` for `glob` and `minimatch` in `package.json` | They replace vulnerable versions used by Jest; drop them once Jest itself depends on patched ones |
| Remove the `overrides` for `openapi-typescript` in `package.json` | Version 7.13 lists only TypeScript 5 as supported, but works with 6 |

## 13. Progress log

| Date | Phase | Task | Note |
|------|-------|------|------|
| 2026-12-27 | none | none | Repo imported and renamed; personal dev domain removed. Gate green. Plan created. |
| 2026-12-27 | none | none | D-5 decided by the owner: access token in memory. P3-7 extended with logout across tabs, URL checks and tests. |
| 2026-12-27 | none | none | D-9 decided by the owner: Nginx instead of Caddy. Example config with strict headers and rate limits added in §10. |
| 2026-12-27 | none | none | Decided by the owner: D-2 and D-8 stay on this machine's Node 22 and MySQL 8.0, with LTS recommendations and upgrade steps in §11; D-6 uses PM2; D-7 approved; D-10 is normal registration without approval. |
| 2026-12-27 | 1 | P1-1 | `npm audit` reports 0 for all packages: `overrides` move Jest to patched `glob` 14 and `minimatch` 11. Tests and coverage still pass. |
| 2026-12-27 | 1 | P1-2 | Todo UI in `client/src/features/todos/`, HTTP client in `client/src/lib/`, routes with error and not-found pages in `client/src/app/` (React Router 8). The 11 existing client tests pass from their new location. |
| 2026-12-27 | 1 | P1-3 | In-memory store moved to `server/test/support/` and absent from `server/dist`. ESLint refuses static and dynamic imports between `client/` and `server/`; checked with deliberate imports in both directions, then removed. |
| 2026-12-27 | 1 | P1-4 | Workflow and Dependabot files written; the gate passes locally on Node 22 and 26. Blocked: the GitHub token on this machine has no `workflow` scope, so the commit cannot be pushed and CI has not run yet. |
| 2026-12-27 | 1 | P1-4 | Unblocked: the token now has `workflow` scope. CI is green on PR #1: the five gate commands on Node 22 and 26, and the production audit. |
| 2026-12-27 | 1 | P1-2 | Owner's review comment on PR #1: `send` in `client/src/lib/http.ts` now accepts only the HTTP methods the client uses. |
| 2026-12-27 | 1 | none | Phase 1 approved by owner: PR #1 is merged. |
| 2026-12-27 | 2 | P2-1 | Blocked, waiting for the owner: `.env.test` does not exist in the repo root, so the e2e part of the Phase 2 gate cannot run. No other Phase 2 task was started. |
| 2026-12-27 | 2 | P2-1 | Unblocked: the owner created the database, its user and `.env.test`. The user can access only `nest_react_template_test`; migrations and the 14 existing e2e tests pass on MySQL 8.0.46. Fix planned in P2-2: `mysql2` refuses the first `caching_sha2_password` login over TCP without TLS (`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`) until MySQL has cached the login, so it can return after a MySQL restart. |
| 2026-12-27 | 2 | P2-2 | Settings in `server/src/config/`; `.env` in development, `.env.test` in tests, no file in production. MySQL through a socket or TLS with a checked certificate; plain TCP is refused in production. Checked on a throwaway MySQL 8.0.46, restarted before each attempt: migrations and the app connect through the socket and TLS; a wrong CA, a wrong host name and an uncached plain TCP login are refused. For the owner: `.env` and `.env.test` still use plain TCP, so replace `DB_HOST` and `DB_PORT` with `DB_SOCKET=/var/run/mysqld/mysqld.sock`, or logins fail after the next MySQL restart. |
| 2026-12-27 | 2 | P2-3 | JSON logs with pino. The request line holds only method, path, IP, status and duration; the query string, headers and body are never logged, and secret-looking fields in other logged objects are removed. Each request gets a server-made ID, returned as `X-Request-Id`. Errors are `{ statusCode, message, details? }`, also for unknown paths and malformed JSON. |
| 2026-12-27 | 2 | P2-4 | Helmet with a CSP that allows nothing, JSON bodies up to 16 KB and no other body type, 10 s for headers and 30 s for a whole request, unknown fields refused, 300 requests per minute per client IP (IPv6 per /64). `X-Forwarded-For` counts only from loopback. CORS is off. Node checks timeouts every 30 s, so a slow client can last up to 30 s longer; Nginx is stricter. |
| 2026-12-27 | 2 | P2-5 | `/api/health/live` and `/api/health/ready` replace `/api/health`; the MySQL check gives up after 2 s. Tests cover a stopped database (through a proxy, so the real one keeps running) and a request that finishes during shutdown. `GET /api/todos` returns `{ items, nextCursor }`, 50 by default and 100 at most, with a new index; the page has a "Load more" button. |
| 2026-12-27 | 2 | P2-6 | `npm run api:types` writes `client/src/lib/api-schema.ts` from the server's OpenAPI document; `api:check` fails in CI when it is out of date (checked with a deliberate edit). Docs page at `/api/docs`, absent in production. An `overrides` entry lets `openapi-typescript` 7 use TypeScript 6, which it does not list yet. |
| 2026-12-27 | 2 | P2-7 | E2e reads only `.env.test` and refuses a database whose name does not end in `_test`. CI runs it on Node 22 with MySQL 8.0.46 and Node 26 with MySQL 8.4.13. |
| 2026-12-27 | 2 | none | All tasks done, PR #2 open, CI green. Docs page and paging also checked in Firefox. Left for the owner: switch `.env` and `.env.test` to `DB_SOCKET`, then restart MySQL and confirm the app and `db:migrate` connect (the P2-2 check on the real server). |
| 2026-12-27 | 3 to 5 | none | Open tasks resized to one small PR each (at most 20 files), with Files, Test and Verify lines. Split by behaviour: P3-1, P3-2, P3-4, P3-6, P3-7, P4-1, P4-4, P4-5, P5-2, P5-4. Lines of P3-4 moved to the task that needs them (register, login, refresh, `me`, security events). P3-7a runs before P3-6a and P4-5a before P4-4a, so no task depends on a later one. Checks that need the VPS moved to P4-7. Scope and decisions unchanged. |
| 2026-12-27 | 2 | none | Phase 2 approved by the owner: PR #2 is merged. Decided by the owner: the socket is the default, also locally. The switch to `DB_SOCKET` and the check after a MySQL restart are still open and moved to P3-0. |
| 2026-12-27 | 3 | none | PR #3 with the whole phase was closed without a merge, because it was too big to review. Its three migrations are still applied to the shared local database, where `users`, `sessions` and `todos` are empty. |
| 2026-12-27 | none | none | Plan aligned with the `create-plan` and `execute-plan` skills: one PR per task, no IN REVIEW status, project rules in §0.6. Added P3-0 for the owner and D-11 (open). Sections renumbered; in older rows §7 is now §11, §9 is §13, §10 is §14 and §11 is §15. |
| 2026-12-27 | none | none | Decided by the owner, so the open tasks can run unattended: D-11 to D-16. P4-7 is now P6-1 and P5-5 is now P6-2, in a new last phase. P4-6 and P5-3 can be verified without a container tool and without pushing a fake secret. |
| 2026-12-27 | 3 | P3-0 | The tables of closed PR #3 were empty and are dropped; `db:migrate` recreated `todos`, and the 16 e2e tests pass through the socket. `DB_SOCKET` and `ACCESS_TOKEN_KEY` are set in both env files. After the owner restarted MySQL, `db:migrate` connects with nothing to run and the whole gate passes. Private vulnerability reporting is on (D-15). |
| 2026-12-27 | 3 | P3-1a | `POST /api/auth/register` creates an account and answers 201 without a body; an email in use gives 409. New `users` table with a case-insensitive unique email (stored trimmed and in lower case; accents count). Passwords of 12 to 128 characters are hashed with Argon2id (19 MiB, 2 iterations, parallelism 1) by `@node-rs/argon2`. Tests added: 3 unit, 17 e2e. Totals: 113 unit (93 server, 20 client), 33 e2e. |
| 2026-12-27 | 3 | P3-1a | Owner's review comments on PR #5: entities and migrations are found by file name, and `users` and `todos` extend a new `AuditableEntity` (`id`, `created_at`, `created_by`, `updated_at`, `updated_by`) through a new migration. `created_by` and `updated_by` stay empty until requests have a logged-in user (P3-3). The todo API is unchanged. Argon2id stays, as the task asks. Tests added: 2 e2e. Totals: 113 unit, 35 e2e. |
| 2026-12-27 | 3 | P3-1b | Registration refuses the 9,998 passwords in `server/src/auth/common-passwords.txt` (from SecLists, 12 or more characters, any letter case) with 400. `REGISTRATION_ENABLED=false` turns sign-up off with 403; the setting is `true` or `false`, required in production and `true` by default elsewhere. Tests added: 11 unit, 3 e2e. Totals: 124 unit (104 server, 20 client), 38 e2e. |
| 2026-12-27 | 3 | P3-2a | `POST /api/auth/login` answers 200 without a body and sets the session cookie; `register` now does the same with 201. New `sessions` table with the SHA-256 hash of a 256-bit token and an expiry of 7 idle days, 30 days at most. The cookie is `__Secure-refresh` when `APP_ORIGIN` is https, otherwise `refresh` without `Secure`. A wrong password and an unknown email both give 401 after one Argon2id check. Logins and failures are logged as security events with the user's ID only. Tests added: 6 unit, 14 e2e. Totals: 130 unit (110 server, 20 client), 52 e2e. |
| 2026-12-27 | 3 | P3-2a | Owner's review comments on PR #7: new `UnitOfWork` in `server/src/database/`, so `register` saves the account and its session together or not at all; services get their repositories from it. The password is hashed before the transaction starts. Results are awaited before they are passed to a function. `client/src/lib/api-schema.ts` is unchanged, because it is generated. Tests added: 4 e2e. Totals: 130 unit, 56 e2e. |
| 2026-12-27 | 3 | P3-2a | Owner's second review of PR #7: `UsersService` and `SessionsService` have their own injected repository again. They use it when they run alone, and the transaction's repository inside `UnitOfWork.run`. Commit and rollback stay with TypeORM's `transaction`; the SQL of a registration shows one `START TRANSACTION` with `COMMIT`, or `ROLLBACK` when the session fails. Tests added: 2 e2e. Totals: 130 unit, 58 e2e. |
| 2026-12-27 | 3 | P3-2b | `POST /api/auth/refresh` answers 200 without a body and replaces the session cookie. New `replaced_tokens` table with the hashes of used tokens; using one again deletes the session and logs `refresh token reused` with the user's ID. A session past 7 idle days or 30 days in total gives 401, as does a missing or unknown cookie. Two refreshes at once with one token count as reuse: one succeeds, then the session ends. New dependency `cookie`, to read the cookie. Tests added: 10 e2e. Totals: 130 unit, 68 e2e. |
| 2026-12-27 | 3 | P3-2b | Owner's review comment on PR #8: the API deletes expired sessions every hour, and their replaced tokens go with them. A failed cleanup is logged and tried again an hour later; shutdown waits for one that is running. New index on `sessions.expires_at`. Tests added: 3 unit, 1 e2e. Totals: 133 unit, 69 e2e. |
| 2026-12-27 | 3 | P3-2b | Owner's second review of PR #8: the cleanup is a cron job of the new dependency `@nestjs/schedule` instead of a timer of our own, and runs at the start of every hour. The library logs a failure, skips a run while one is still busy, and waits for it on shutdown. The e2e test runs the registered job. Tests added: 1 unit. Totals: 134 unit, 69 e2e. |
| 2026-12-27 | 3 | P3-3 | `register`, `login` and `refresh` return `{ accessToken }`, an HS256 JWT valid for 10 minutes, made and checked by the new dependency `jose`. Its only personal reference is the user's ID; `iss` and `aud` are `APP_ORIGIN`. `GET /api/auth/me` needs it and returns `id`, `email` and `createdAt`; every refusal is the same 401. `ACCESS_TOKEN_KEY` is required everywhere, at least 32 bytes in base64; `ACCESS_TOKEN_PREVIOUS_KEY` is optional and only checks tokens. CI makes a random key for e2e. Tests added: 22 unit, 5 e2e. Totals: 156 unit (136 server, 20 client), 74 e2e. |
| 2026-12-27 | 3 | P3-4a | `POST /api/auth/logout` ends the session of the cookie and always answers 204, also without a valid session; `POST /api/auth/logout-all` needs an access token and ends all sessions of the user. Both clear the cookie. Logging out with a token that was already replaced also ends its session and is logged as `refresh token reused`. Tests added: 6 e2e. Totals: 156 unit (136 server, 20 client), 80 e2e. |
| 2026-12-27 | 3 | P3-4b | `POST /api/auth/change-password` needs an access token, the current password and a new one that follows the registration rules, and answers 204. It saves the password and ends all other sessions in one transaction. The session of the cookie stays; without a cookie of this user, all sessions end. A wrong current password gives 403. Changes and failures are logged as security events with the user's ID only. `updated_by` is set on the user. Tests added: 13 e2e. Totals: 156 unit (136 server, 20 client), 93 e2e. |
| 2026-12-27 | 3 | P3-4b | Owner's review comment on PR #11: `LoginGuard` is now global, so every route needs an access token unless it is marked `@Public()`. A new `RefreshGuard`, used only on `refresh`, requires the session cookie. This brings the guard and the route test of P3-6a forward; left for P3-6a is to remove `@Public()` from the todos, which stay open until the page can log in (P3-7a). Tests added: 2 e2e. Totals: 156 unit (136 server, 20 client), 95 e2e. |
| 2026-12-27 | 3 | P3-4b | Owner's review comments on PR #11: `POST /api/auth/logout` now needs an access token too, like `logout-all`; without one it gives 401 and the session stays. This replaces "always answers 204, also without a valid session" in the P3-4a row. With an expired access token, the browser refreshes first and then logs out (P3-7a, P3-7b). Tests added: 1 e2e. Totals: 156 unit (136 server, 20 client), 96 e2e. |
| 2026-12-28 | 3 | P3-4c | `POST /api/auth/login` answers 429 with `Retry-After` while a delay runs. Delays start after 5 failures per account (up to 1 minute) or 20 per IP (up to 15 minutes; an IPv6 /64 counts as one) and double each time. A login resets the account, an hour without attempts resets both. An IP that logged in to the account before has its own count, so strangers cannot keep the owner out. Refused attempts are logged as `login limited`. Counts are in memory, for one API process. `change-password` and `register` are not limited here. Tests added: 15 unit, 4 e2e. Totals: 171 unit (151 server, 20 client), 100 e2e. |
| 2026-12-28 | 3 | P3-5 | Every `POST` under `/api/auth` needs `Origin` equal to `APP_ORIGIN` and the header `X-CSRF: 1`, through `@SameOrigin()` in `server/src/auth/same-origin.ts`; otherwise it answers 403 and changes nothing. That includes `register` and `login`, which set the cookie. The header is in the OpenAPI document and the client's types. A test fails if a new route under `/api/auth` that changes something is not in the tested list. The e2e tests are in their own file, `csrf.e2e-spec.ts`, because together with `auth.e2e-spec.ts` they pass the 300 requests per minute of one app. Tests added: 11 unit, 32 e2e. Totals: 182 unit (162 server, 20 client), 132 e2e. |
| 2026-12-28 | 3 | P3-7a | Pages `/login` and `/register`; `/` needs a login and sends you to `/login` without one. The access token is kept in memory only (`client/src/lib/access-token.ts`). `client/src/lib/session.ts` refreshes on page load, with a loading state, and once after a 401, then sends the request again; a browser lock makes tabs refresh in turn. The refresh uses `keepalive`: without it, a second reload during a refresh could lose the new cookie and end the session as token reuse (7 of 20 tries in Firefox with a 40 ms slower answer, 0 of 20 with it). If the server cannot be reached on page load, the page offers to try again. Also checked in Firefox against the real API: registration, reloads, two tabs reloading at once and empty browser storage. The todos API itself stays open until P3-6a. Tests added: 17 unit. Totals: 199 unit (162 server, 37 client), 132 e2e. |
| 2026-12-28 | 3 | none | D-17 decided by the owner: Tailwind v4 with shadcn/ui. New tasks P3-7e (setup and login pages) and P3-7f (todo page), placed before P3-6a. P3-7b and P3-7c use the shared components instead of their own CSS files. |
| 2026-12-28 | 3 | none | D-18 decided by the owner: React Hook Form with Zod. New task P3-7g, between P3-7e and P3-7f; P3-7c builds its form the same way. |
| 2026-12-28 | 3 | P3-7e | Tailwind v4 and seven shadcn/ui components on Base UI; login, register, loading, unreachable, not-found and error pages rebuilt on a shared `PageCard`; `auth.css` removed. `FieldSeparator` is left out, so `separator` is not needed; the variants of `shadcn/tailwind.css` are copied, so the `shadcn` package is not. The ban on imports from `server/` also covers `@/`. The production build with the CSP from §14, in Chrome 159 with a stubbed API, shows no CSP error on login, register and not-found. No tests added or changed. Totals: 199 unit (162 server, 37 client), 132 e2e. |
| 2026-12-28 | 3 | P3-7g | Login and register use React Hook Form with a Zod schema each (`client/src/features/auth/schemas.ts`), which must fit the generated `LoginDto` and `RegisterDto`; checked with a changed type, which fails the type check. New `FormField` links label, hint and error to the input; `showServerError` in `client/src/lib/form-errors.ts` puts server details next to their field and all others above the button. Login checks only that both fields are filled in. A new password is counted in characters, so an emoji is one. Zod's code generation is off (`client/src/lib/zod-config.ts`, first import in `main.tsx`): the production build with the CSP from §14, in Chrome 159 with a stubbed API, shows no CSP error on both pages, and shows one without that setting. Tests added: 14 unit. Totals: 213 unit (162 server, 51 client), 132 e2e. |
| 2026-12-28 | 3 | P3-7f | The todo page uses the shared card, field, checkbox, button and alert; `todos.css` and the old rules in `global.css` are gone, so `global.css` is the only CSS file in `client/src/`. The page is as wide as the login page (28rem, was 36rem). The production build with the CSP from §14, in Chrome 159 with a stubbed API, shows no CSP error while adding, ticking and deleting with the mouse and with only the keyboard, and a title of 185 characters wraps at 360 px. Tests added: 1 unit, which also passes on the old page. Totals: 214 unit (162 server, 52 client), 132 e2e. The timing test in `password-hasher.spec.ts` failed once (ratio 2.02, limit 2) while browsers and e2e ran at the same time, and passed in 4 runs after that. |
| 2026-12-28 | 3 | P3-6a | The todos need an access token like every other route; without one all four requests give 401 and change nothing. The public routes are now `register`, `login`, `refresh` and the two health checks. The global guard, `@Public()` and the test over all routes came with P3-4b, so this task only closes the todos. That test reads the routes from the OpenAPI document. New `loginHeaders` helper for e2e tests; the stopped-database test logs in to reach its 500. Tests added: 1 e2e. Totals: 214 unit (162 server, 52 client), 133 e2e. |
| 2026-12-28 | 3 | P3-6b | `todos` has `user_id` with a foreign key; deleting a user deletes their todos. Every query is limited to the logged-in user, and another user's todo gives 404. The index for paging now starts with `user_id`. `created_by` and `updated_by` are set on todos. The migration deletes all existing todos (D-11); `README.md` says so. It has run on the test database only. Its test runs on a scratch copy of the table, so other rows stay. Tests added: 1 unit, 5 e2e. Totals: 215 unit (163 server, 52 client), 138 e2e. |
| 2026-12-28 | 3 | P3-7b | The todo page has a "Log out" button. `logOut` in `client/src/lib/session.ts` waits for the browser lock, ends the session, and tells the other tabs through a `BroadcastChannel`; they drop their token and show the login page. A refresh that finishes after a logout discards its token; the test for this fails without that check. With an expired token it refreshes first. If the server cannot be reached, the page says so and stays logged in. Also checked with two tabs of the production build in Chrome 159 with a stubbed API: no CSP error. Tests added: 6 unit. Totals: 221 unit (163 server, 58 client), 138 e2e. The timing test in `password-hasher.spec.ts` failed a second time while the other gate commands ran next to it (first time: P3-7f), and passed alone. |
| 2026-12-28 | 3 | P3-7c | New page `/change-password`, which needs a login and is linked from the todos. A wrong current password (403) and a refused new one show next to their field; afterwards you stay logged in. `changePassword` in `client/src/lib/session.ts` holds the browser lock: if another tab replaced the session cookie meanwhile, the server would end this session too. It shares the retry after a 401 with `logOut`. `showServerError` writes field names as words ("The new password"). Also checked on the production build in Chrome 159 with a stubbed API: no CSP error. Tests added: 10 unit. Totals: 231 unit (163 server, 68 client), 138 e2e. |
| 2026-12-28 | 3 | P3-7d | In `client/`, ESLint refuses `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, `new Function`, code as text in timers, and `localStorage` and `sessionStorage`, also through `window` and by destructuring. Tests may use the last two, to check that they stay empty. The ban on imports between `client/` and `server/` still works in both directions. Each form was added, failed lint and was removed. New `safeUrl` in `client/src/lib/safe-url.ts` allows only full `http:`, `https:` and `mailto:` addresses; no page has links from user input yet. Tests added: 23 unit. Totals: 254 unit (163 server, 91 client), 138 e2e. |
| 2026-12-28 | 3 | P3-8 | `npm run user:set-password -- <email>` asks twice for a password without showing it, applies the registration rules, then saves it and ends all sessions of the account in one transaction. It refuses a password as an argument, needs a terminal, and runs the built server (`dist`). Added at the owner's request during the review (D-19): the password is temporary. It works for 24 hours (`users.temporary_password_expires_at`), and the access token then carries a mark with which the global guard refuses everything except changing the password and logging out; new routes are refused too. The page shows only the form to change it. `change-password` now refuses the current password as the new one, for everybody. For the Exit line, e2e now also refuses an `alg: none` token. Checked with the real command, API and page against the test database. The page's session statuses are constants in `client/src/lib/session-status.ts`, at the owner's request. Tests added: 9 unit, 16 e2e. Totals: 263 unit (167 server, 96 client), 154 e2e. |
| 2026-12-28 | 4 | P4-1a | The §14 example as files in `deploy/nginx/`, without the rate limits (P4-1b), and `deploy/README.md` with the setup and certbot steps. Two differences from §14: the default HTTPS server also includes the security headers, because it answers requests without a `Host`, and the renewal hook runs `nginx -t` before the reload. The redirect from HTTP has no security headers: browsers ignore HSTS there. `deploy/nginx/check.js` starts Nginx, the built API and the test database, checks the answers and then stays open for a browser; without an installed Nginx it unpacks Ubuntu's package. ESLint now knows `deploy/` as Node code. certbot itself is checked in P6-1. Checks added: 27 in the check script. Totals unchanged: 263 unit, 154 e2e. |
| 2026-12-28 | 4 | P4-1b | The limits of §14: 10 a minute for `login`, `register` and `change-password` together, 10 a second for `/api/`, 50 a second for the page, 50 open connections. Two differences from §14: the key for an IPv6 /64 leaves out zeros at its end, because Nginx writes such an address in two ways and one user then had several counts; and limited requests are logged as errors, because Ubuntu's Nginx does not write warnings. Checks added: 13 in `deploy/nginx/check.js`, 40 in total. Totals unchanged: 263 unit, 154 e2e. |
| 2026-12-28 | 4 | P4-2 | `deploy/pm2/` with the PM2 file (one process in `fork` mode, restarts after 0.1 s up to 15 s without giving up, 512 MB, 35 s to stop), an example `api.env`, the systemd drop-in and a check script; the setup in `deploy/README.md`; PM2 pinned to 7.1.4. Beyond the task: `filter_env` keeps the shell's variables out of `dump.pm2`, `pmx: false` and `PM2_DISABLE_VERSION_CHECK` turn off PM2's own measurements and its contact with pm2.io, and `LimitCORE=0` prevents memory dumps, which could hold secrets. `npm audit` reports a moderate problem in PM2's `semver` (slow parsing of crafted version ranges); PM2 has no fixed version yet, and the API does not use it. The systemd limits are checked by `systemd-analyze` only; the running service, the reboot and the process user are checked in P6-1. The helpers of the check scripts moved to `deploy/check-support.js`. Checks added: 7 in `deploy/pm2/check.js`; Nginx 40, unchanged. Totals unchanged: 263 unit, 154 e2e. |
| 2026-12-28 | 4 | P4-3 | `deploy/mysql/` with the accounts, the MySQL settings and a check script, and the setup in `deploy/README.md`. The app user can only read and write rows; `app_migration` can also create, change and drop tables. MySQL makes both passwords itself, so none is in a file or in the shell history. The X Protocol, a second port that the app does not use, is off. The check script runs Ubuntu's MySQL package unpacked in a temporary folder, because AppArmor allows the installed MySQL only its own folders. How the release script uses the migration account follows in P4-4a. Checks added: 16 in `deploy/mysql/check.js`; Nginx 40 and PM2 7, unchanged. Totals unchanged: 263 unit, 154 e2e. |
| 2026-12-28 | 4 | P4-5a | `backup.sh` sends `mysqldump` straight into GPG, so no readable copy is on the disk, and an unfinished backup never gets a name. `restore.sh` reads the whole backup before it makes a new database; it refuses a damaged or cut-off file, a wrong key and an existing database. It also takes a readable dump, for a restore on the server without the private key there. The steps for the keys and both kinds of restore are in `deploy/README.md`. Checks added: 17 in `deploy/backup/check.js`. |
| 2026-12-28 | 4 | none | Decided by the owner: finish all of phase 4 without a review after each task, and commit nothing until the owner has reviewed all of it. |
| 2026-12-28 | 4 | P4-4a | `package.sh` builds the archive on your computer; `release.sh` installs it in its own folder, makes a backup, migrates from the built files, switches `current` and restarts the API. It waits until the API answers from the new folder, and otherwise switches back; also when it is interrupted. Before the switch the running API is not touched. PM2 follows the symlink: the checks read the folder of the running process. Migrations run as a separate system user, so the API's user never sees their password. The PM2 file needed no change. Checks added: 14 in `deploy/release/check.js`. |
| 2026-12-28 | 4 | P4-4b | `rollback.sh` goes to the release before, or to a named one, and switches back when that one does not start. Each release removes all but the last 5, never the one in use. Checks added: 6 in `deploy/release/check.js`, 20 in total. |
| 2026-12-28 | 4 | P4-5b | A systemd service and timer make a backup every night. `backup.sh` then removes backups older than 14 days, also those made by releases, and copies the new one with `rclone` when `BACKUP_REMOTE` is set. A failed backup removes nothing; a failed copy makes the service fail and keeps the local file. Retention counts days, not files, so that several releases on one day do not push out older daily backups. Checks added: 5 in `deploy/backup/check.js`, 22 in total; the copy is checked with the real `rclone` and a local folder. |
| 2026-12-28 | 4 | P4-6 | `deploy/server-hardening.md` with eight steps, each with its commands, a check and a way back; SSH keys are tested before password login is turned off. `deploy/server/` has the SSH, fail2ban and log rotation files, and a check script, so that the Exit line covers them too. The SSH file sorts first, because providers often add one that allows passwords; the check includes such a file. The steps on a real server are checked in P6-1. Checks added: 3 in `deploy/server/check.js`. Phase 4 in total: 108 checks in six scripts. Totals unchanged: 263 unit, 154 e2e. |
| 2026-12-28 | 5 | none | Decided by the owner: finish all of phase 5 without a review after each task, and commit nothing until the owner has reviewed all of it. |
| 2026-12-28 | 5 | P5-1 | `npm run test:browser` runs Playwright against the built app behind Nginx, with the MySQL accounts of `deploy/mysql/`; `e2e/serve.js` starts it all and needs no `.env.test`. A test also fails on any browser error; with an inline script in `client/index.html`, 4 of the 5 tests failed on the CSP. The Nginx starter moved from its check script to `deploy/nginx/start.js`. Fixed: the check scripts of phase 4 left an Nginx worker running, because only its main process was stopped. New development package `@playwright/test`, new CI job `browser`; the job itself runs for the first time after a push. Tests added: 5 browser. |
| 2026-12-28 | 5 | P5-2a | `docs/security/asvs.md` lists all 253 requirements of ASVS 5.0.0 Levels 1 and 2: 128 met, 84 not applicable, 10 exceptions and 31 gaps, most of them decisions that are not written down. A script compared it with the official list: none missing, none twice, and every named file exists. Tests added: none, documents only. |
| 2026-12-28 | 5 | P5-2b | P5-2b split: closing the 31 gaps takes more than the 20 files that the task allows. Split by ASVS chapter: documents, Nginx and systemd stay in P5-2b; login, sessions and their log are P5-2c. |
| 2026-12-28 | 5 | P5-2b | 21 gaps closed. New `docs/security/decisions.md`: input, limits, access, keys, connections, data, logs and updates. Over plain HTTP, `/api` answers 403 instead of a redirect. The page and its files name their charset. systemd lets PM2 and the API reach this server only; only P6-1 can show that on a real server. Checks added: Nginx 7, and one more test in PM2's systemd check. 10 gaps are left for P5-2c. |
| 2026-12-28 | 5 | P5-2c | The last 10 gaps closed; `asvs.md` now has 159 met, 84 not applicable, 10 exceptions, no gap. New passwords that are mostly the app's name or words like "password" are refused. A login or registration ends the session that the browser had before. Registration, logout and logout everywhere are logged. `npm run user:end-sessions` ends the sessions of one account or all. The page to change the password always has a logout button. Login and session rules are in `docs/security/decisions.md`. Tests added: 10 unit, 11 e2e, 1 client; one e2e test now also expects the logout line. |
| 2026-12-28 | 5 | P5-3 | `security.yml` runs CodeQL, gitleaks and the ZAP baseline scan for every pull request, every push to `main`, every Monday and by hand. All three also ran on this machine: gitleaks finds nothing in the history except one common test password, now an exception, and reports a fake key in a throwaway clone that was never pushed; ZAP only has 5 notes that `e2e/zap-rules.tsv` accepts with a reason; CodeQL had one false alarm in the login guard, which was rewritten without changing what it does. `SECURITY.md` points to GitHub's private reporting, which the owner must turn on. The workflow itself runs for the first time after a push. Tests added: none; the scans are the tests. |
| 2026-12-28 | 5 | P5-4a | `npm run project:setup -- --name my-shop --api-port 3020 --page-port 5020` sets the name, the database names and the ports, also the API's port in `deploy/`. It checks everything first, works once, and then removes itself. The names `app` in `deploy/` stay, because they are the same for every server and `deploy/README.md` explains them. In a scratch copy the gate passes after the rename and nothing holds the old name. Tests that used the template's name now follow the app's name. Tests added: 23 for the script, part of `npm test`. |
| 2026-12-28 | 5 | P5-4b | Guides in `docs/`: how it works (moved out of `README.md`), add a feature, remove `todos`, replace secrets, versions and upgrades; a shorter `README.md` and a new `CLAUDE.md`. Tests that only used `todos` as an example no longer need it, so removing the feature does not break them. In a scratch copy, renamed with the script and stripped with the commands taken from the guide itself, the gate, the browser tests and the Nginx, MySQL, backup, PM2 and server checks pass, also on a new database. Fixed on the way: two checks that unpacked MySQL at the same time got in each other's way. Tests added: none; existing ones changed. |
| 2026-12-28 | 5 | none | Asked for by the owner during the review of phase 5: the hook `useBoolean` in `client/src/hooks/`, used for the four true/false states of the page. Tests added: 5 client. |
| 2026-12-28 | 5 | none | Asked for by the owner: `deploy/README.md` split into `prepare-server.md` (once per server), `deploy-app.md` (first deployment, releases, daily use), `backups.md` and `reference.md`; the README is an index. New: notes for a server that also runs other apps, and `simple-deploy.md`, a short way for a test server with the owner's own user and PM2. |
| 2026-12-28 | 5 | none | Asked for by the owner: in development, `localhost` and `127.0.0.1` lead to the one that `APP_ORIGIN` names, because registering on the other one gave 403. The dev server does this (`client/dev-origin.ts`); production and the check of `Origin` are unchanged. Tests added: 8 client. |

## 14. Nginx example (P4-1)

Example for review; P4-1 turns it into files under `deploy/nginx/`. `example.com` and `/srv/app` are placeholders. It works on the Nginx 1.24 that Ubuntu 24.04 ships.

**`/etc/nginx/snippets/app-hardening.conf`** (included in every `server`, because Nginx takes some TLS and timeout settings from the default one)

```nginx
server_tokens off;

# Drop slow clients (slowloris) and oversized requests.
client_header_timeout 10s;
client_body_timeout 10s;
send_timeout 10s;
keepalive_timeout 30s;
large_client_header_buffers 4 8k;
client_max_body_size 64k; # keep at or above the API's JSON limit (P2-4)

ssl_protocols TLSv1.2 TLSv1.3;
ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305;
ssl_session_cache shared:app_tls:10m;
ssl_session_timeout 1d;
ssl_session_tickets off;
```

**`/etc/nginx/snippets/app-security-headers.conf`**

```nginx
# A location with its own add_header inherits none from its parent,
# so every such location must include this file.
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header Content-Security-Policy "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; require-trusted-types-for 'script'; trusted-types 'none'" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), geolocation=(), microphone=(), payment=(), usb=()" always;
add_header Cross-Origin-Opener-Policy "same-origin" always;
add_header Cross-Origin-Resource-Policy "same-origin" always;
```

**`/etc/nginx/snippets/app-api-proxy.conf`**

```nginx
proxy_pass http://127.0.0.1:3010;
proxy_http_version 1.1;
proxy_set_header Host $host;
# Overwrite, never append: a client must not be able to fake its IP.
proxy_set_header X-Forwarded-For $remote_addr;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header X-Forwarded-Host "";
proxy_set_header Forwarded "";
proxy_connect_timeout 5s;
proxy_read_timeout 30s;

# Nginx owns these headers; drop Helmet's copies so none is sent twice.
proxy_hide_header Strict-Transport-Security;
proxy_hide_header Content-Security-Policy;
proxy_hide_header X-Content-Type-Options;
proxy_hide_header Referrer-Policy;
proxy_hide_header Permissions-Policy;
proxy_hide_header Cross-Origin-Opener-Policy;
proxy_hide_header Cross-Origin-Resource-Policy;
proxy_hide_header Cache-Control;
proxy_hide_header X-Powered-By;
include snippets/app-security-headers.conf;
add_header Cache-Control "no-store" always;

# Only errors made by Nginx itself; API error responses pass through.
error_page 429 @api_limited;
error_page 502 504 =503 @api_down;
```

**`/etc/nginx/conf.d/app-00-limits.conf`**

```nginx
# One key per IPv4 address or IPv6 /64, since one IPv6 user owns a whole /64.
map $remote_addr $limit_key {
    default $binary_remote_addr;
    "~^(?<net64>[0-9a-f]+:[0-9a-f]+:[0-9a-f]+:[0-9a-f]+):" $net64;
    "~^(?<netshort>[0-9a-f:]+?)::" $netshort;
}

limit_req_zone $limit_key zone=app_static:10m rate=50r/s;
limit_req_zone $limit_key zone=app_api:10m rate=10r/s;
limit_req_zone $limit_key zone=app_auth:10m rate=10r/m;
limit_conn_zone $limit_key zone=app_conn:10m;

limit_req_status 429;
limit_conn_status 429;
limit_req_log_level warn;
```

**`/etc/nginx/conf.d/app-10-http.conf`**

```nginx
# Unknown host names and direct IP access: close without an answer.
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;
    include snippets/app-hardening.conf;
    return 444;
}

server {
    listen 80;
    listen [::]:80;
    server_name example.com;
    include snippets/app-hardening.conf;

    location ^~ /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }
    location / {
        return 301 https://example.com$request_uri;
    }
}
```

**`/etc/nginx/conf.d/app-20-https.conf`**

```nginx
server {
    listen 443 ssl http2 default_server;
    listen [::]:443 ssl http2 default_server;
    server_name _;
    include snippets/app-hardening.conf;
    ssl_reject_handshake on;
    return 444;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name example.com;
    include snippets/app-hardening.conf;
    include snippets/app-security-headers.conf;

    ssl_certificate /etc/letsencrypt/live/example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;

    root /srv/app/current/client/dist;
    limit_conn app_conn 50; # with HTTP/2, each open request counts

    # Password endpoints. "~*" because Express ignores case in paths, so
    # /api/auth/LOGIN would otherwise avoid the strict limit.
    location ~* ^/api/auth/(login|register|change-password)/?$ {
        limit_req zone=app_auth burst=5 nodelay;
        limit_req zone=app_api burst=20 nodelay;
        include snippets/app-api-proxy.conf;
    }

    location /api/ {
        limit_req zone=app_api burst=20 nodelay;
        include snippets/app-api-proxy.conf;
    }

    # Hidden files such as .env or .git, if one is ever deployed by mistake.
    location ~ /\.(?!well-known/) {
        return 404;
    }

    location /assets/ {
        limit_req zone=app_static burst=100 nodelay;
        include snippets/app-security-headers.conf;
        add_header Cache-Control "public, max-age=31536000, immutable";
        gzip on;
        gzip_types text/css text/javascript application/javascript image/svg+xml;
        try_files $uri =404;
    }

    location / {
        limit_req zone=app_static burst=100 nodelay;
        include snippets/app-security-headers.conf;
        add_header Cache-Control "no-cache" always;
        try_files $uri /index.html;
    }

    # Match the API's error format from P2-3.
    location @api_limited {
        include snippets/app-security-headers.conf;
        add_header Cache-Control "no-store" always;
        add_header Retry-After "10" always;
        default_type application/json;
        return 429 '{"statusCode":429,"message":"Too many requests"}';
    }
    location @api_down {
        include snippets/app-security-headers.conf;
        add_header Cache-Control "no-store" always;
        default_type application/json;
        return 503 '{"statusCode":503,"message":"Service unavailable"}';
    }
}
```

### Limits

| Path | Rate per client | Burst |
|------|-----------------|-------|
| `login`, `register`, `change-password` | 10 per minute, shared by all three | 5 |
| Everything else in `/api/`, including `refresh` | 10 per second | 20 |
| SPA files | 50 per second | 100 |
| Open connections or requests | 50 at a time | none |

These are starting values; people behind one office or mobile IP share them. Nginx cannot see which account is being attacked, so the per-account limits in P3-4 are still required. Rate limits do not stop a large DDoS.

### Setup notes
- Remove `/etc/nginx/sites-enabled/default`, which also claims port 80 as the default server.
- First certificate: install everything except `app-20-https.conf`, reload, run `certbot certonly --webroot -w /var/www/certbot -d example.com --deploy-hook "systemctl reload nginx"`, then add that file. Certbot saves the hook for renewals. Check with `certbot renew --dry-run`.
- Always run `nginx -t` before a reload.
- HSTS makes browsers refuse plain HTTP for the domain and all its subdomains for a year. Use `max-age=300` until the trial deployment works.
- The CSP blocks `data:` images and fonts, so set `build.assetsInlineLimit: 0` in Vite.
- Behind a CDN, every visitor would share the CDN's IP. Configure `set_real_ip_from` and `real_ip_header` first.

## 15. Versions and upgrades (D-2, D-8)

Checked on 2026-12-27.

| | This machine | Recommended for production | Newest LTS |
|---|---|---|---|
| Node.js | 22.23.4, supported until 2027-04-30 | 26 LTS, until 2029-04-30 | 26 |
| MySQL | 8.0.46, support ended 2026-04-30 | 8.4 LTS, until 2032-04-30 | 9.7, until 2034-04-30 |

- Node 24 also works, but has been in maintenance since 2026-10-20 and ends 2028-04-30.
- MySQL 8.4 is recommended over 9.7 because 8.0 can be upgraded to it directly. Going to 9.7 means 8.0 to 8.4 first, then 8.4 to 9.7; an LTS series cannot be skipped.

### Node.js: new setup or upgrade to 26 (Ubuntu, NodeSource)

```bash
curl -fsSL https://deb.nodesource.com/setup_26.x -o nodesource_setup.sh
less nodesource_setup.sh   # read it before running it as root
sudo -E bash nodesource_setup.sh
sudo apt-get install -y nodejs
node -v
npm ci                     # in the project; reinstalls native modules
```

Then run the phase gate. On a server, also restart the PM2 service, because its running process still uses the old version. To go back, run the same steps with `setup_22.x` and `sudo apt-get install -y --allow-downgrades 'nodejs=22.*'`.

### MySQL 8.4: new server (Ubuntu 24.04)

1. Download the `mysql-apt-config` package from <https://dev.mysql.com/downloads/repo/apt/>.
2. Install it and choose `mysql-8.4-lts` in the dialog:

```bash
sudo dpkg -i mysql-apt-config_*_all.deb
sudo apt-get update
sudo apt-get install mysql-server
mysql --version
```

### MySQL: upgrade from 8.0 to 8.4

This upgrades the whole MySQL server, so it affects **every** database on it, including the one of `test-todo-v1` on this machine. There is no in-place way back: returning to 8.0 means loading the dump into a new 8.0 server.

1. Back up everything, and test that the dump can be restored:

```bash
(umask 077; sudo mysqldump --all-databases --routines --events --triggers --single-transaction > mysql-8.0-backup.sql)
```

2. Add the APT repository as above, choose `mysql-8.4-lts`, and run `sudo apt-get update`. Do not install the server yet.
3. Run Oracle's upgrade checker with a MySQL admin account, and fix every error it reports:

```bash
sudo apt-get install mysql-shell
mysqlsh -- util check-for-server-upgrade { --user=<admin> --host=localhost --port=3306 } --target-version=8.4.13 --config-path=/etc/mysql/my.cnf
```

4. Find accounts that use `mysql_native_password`, which 8.4 turns off by default. Move them to `caching_sha2_password`, or they can no longer log in:

```sql
SELECT user, host FROM mysql.user WHERE plugin = 'mysql_native_password';
ALTER USER '<user>'@'<host>' IDENTIFIED WITH caching_sha2_password BY '<new password>';
```

5. Stop the apps, then upgrade. Do not purge the old Ubuntu packages first; that can break the new server.

```bash
sudo apt-get install mysql-server
sudo mysql -e "SELECT VERSION();"
```

6. Start the apps, then run the migrations check and `npm run test:e2e`.
