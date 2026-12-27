# Plan: production-ready NestJS and React template

Created: 2026-12-27
Baseline: the first commit of this repo (imported from `test-todo-v1` at 94dbc3d, without its history)

One phase per run, one commit per task, one PR per phase. The owner reviews and merges.

---

## 0. How to execute this plan

### 0.1 Before you start
- Read this plan and the files the phase names. Run `npm ci`.
- Do not start a phase while a decision it needs is OPEN in §3.
- Use current stable package versions; read the official docs of a security library before configuring it.

### 0.2 Status legend
Tasks: `[ ]` to do, `[~]` in progress, `[x]` done, `[!]` blocked, `[-]` skipped
Phases: NOT STARTED, IN PROGRESS, IN REVIEW, DONE

### 0.3 Phase gate
These need neither MySQL nor `.env`. They are independent, so run them at the same time.

```bash
npm run lint
npm run format:check
npm run typecheck
npm run test
npm run build
```

From Phase 2 also: `npm run test:e2e`, against the separate test database (D-8), and `npm run api:check`. The last one rebuilds `server/dist`, so do not run it at the same time as `npm run build`.

### 0.4 Self-review checklist
- [ ] New behaviour has tests, including the refused and failing cases.
- [ ] No secret, token, password or personal domain in code, logs, fixtures or commits.
- [ ] Every new endpoint requires login unless it is explicitly marked public.
- [ ] Every query on user data is limited to the logged-in user.
- [ ] §7 is updated for each security control added.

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

| # | Phase | Status | Depends on |
|---|-------|--------|------------|
| 1 | Template structure and CI | DONE | D-2 |
| 2 | Production-ready server and security baseline | DONE | 1, D-8 |
| 3 | Login | IN REVIEW | 2 |
| 4 | VPS deployment | NOT STARTED | 3, D-9 |
| 5 | Security verification and template docs | NOT STARTED | 4 |

## 3. Decision log

| ID | Decision | Choice | Status |
|----|----------|--------|--------|
| D-1 | Repo | New sibling repo `nest-react-template`; one repo with `client/` and `server/` | DECIDED 2026-12-27 |
| D-2 | Node version | Develop and test on Node 22, as installed on the owner's machine. Recommended for production: Node 26 LTS; see §11 | DECIDED 2026-12-27 |
| D-3 | Login method | Email and password | DECIDED 2026-12-27 |
| D-4 | Refresh token | In an `HttpOnly` cookie | DECIDED 2026-12-27 |
| D-5 | Access token storage | In memory only, never in `localStorage` or `sessionStorage`; see below | DECIDED 2026-12-27 |
| D-6 | Hosting | One VPS, no Docker. Node.js runs under PM2 | DECIDED 2026-12-27 |
| D-7 | Security standard | ASVS 5.0.0 Level 2 | DECIDED 2026-12-27 |
| D-8 | Databases | Develop and test on MySQL 8.0, as installed on the owner's machine. Recommended for production: MySQL 8.4 LTS; see §11. E2e uses its own `*_test` database and refuses any other name | DECIDED 2026-12-27 |
| D-9 | Reverse proxy | Nginx, with certbot for HTTPS certificates and rate limits at the proxy; example in §10 | DECIDED 2026-12-27 |
| D-10 | Registration | A new account is active at once, without approval. Public sign-up can be turned off with `REGISTRATION_ENABLED` | DECIDED 2026-12-27 |

### D-5: access token storage
The access token lives in a JavaScript variable in `client/src/lib/access-token.ts` and is lost on reload. The owner first asked for `localStorage`, then chose memory on 2026-12-27: any script in the page can read `localStorage`, and OWASP advises against storing session identifiers there.

What follows from this:
- Each page load makes one refresh request through the cookie. Show a loading state until it finishes, so the login page does not flash.
- Each tab has its own token, so refreshes need a lock across tabs, and logout must reach the other tabs.
- Memory does not prevent XSS: a script can still act as the user while the page is open. The CSP and lint rules are still required.

## 4. Phases

### Phase 1: Template structure and CI

- [x] **P1-1: Toolchain**
  - Do: allow Node 22.22.2 and newer in `engines`, so Node 26 is accepted too. Set `.nvmrc` to 22 and keep `@types/node` on 22, so newer-only APIs fail the type check. Resolve the 18 moderate `npm audit` findings in the Jest development packages without `--force`; if no fix exists, record them in the backlog.
  - Verify: gate passes; `npm audit --omit=dev` reports 0.
- [x] **P1-2: Organise the client by feature**
  - Do: move the todo UI to `client/src/features/todos/` and split it into components; put the shared HTTP client in `client/src/lib/`. Add routing, an error boundary and a not-found page.
  - Verify: the existing client tests pass from their new location.
- [x] **P1-3: Tidy the server**
  - Do: move `in-memory-todo-store.ts` to `server/test/support/` so it is not in the build. Add an ESLint rule that blocks imports between `client/` and `server/`.
  - Verify: `server/dist` has no in-memory store; a deliberate cross-import fails lint, then is removed.
- [x] **P1-4: Add CI**
  - Do: GitHub Actions on every PR, with gate commands as parallel jobs on Node 22 and 26, least-privilege `permissions`, and actions pinned to commit SHAs. Add Dependabot for npm and actions, and an `npm audit --omit=dev` job.
  - Verify: CI is green on the phase PR.

### Phase 2: Production-ready server and security baseline

- [x] **P2-1: OWNER: create the test database**
  - Do (owner): create `nest_react_template_test`, a user for it, and `.env.test`.
- [x] **P2-2: Validated configuration**
  - Do: add `server/src/config/`, which checks every variable at startup (`NODE_ENV`, `HOST`, `PORT`, `DB_*`, `APP_ORIGIN`) and stops with the names, never values, of invalid ones. Read `.env` only outside production.
  - Do: read the Vite port and allowed hosts from local environment variables.
  - Do: fix the MySQL connection. Over TCP without TLS, `mysql2` refuses a `caching_sha2_password` login that MySQL has not cached (`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`), for example after a MySQL restart. Support a Unix socket through an optional setting, and TLS with a verified certificate for TCP. Do not set `allowPublicKeyRetrieval` or turn off certificate checks. Update `.env.example`; the owner updates `.env` and `.env.test`.
  - Verify: the app and `db:migrate` connect right after a MySQL restart, before any other login has filled the cache. The owner restarts MySQL, because that affects every database on this machine.
- [x] **P2-3: Logs and errors**
  - Do: JSON logs with a request ID, and one error format for all endpoints. Remove passwords, tokens, cookies and `Authorization` from logs. Unexpected errors return a generic 500 and are logged in full on the server.
- [x] **P2-4: HTTP hardening**
  - Do: Helmet, a small JSON body limit, request and header timeouts, rejection of unknown body fields, and a global rate limit. Trust proxy headers from loopback only, so clients cannot fake their IP. Keep CORS off.
- [x] **P2-5: Health, shutdown and paging**
  - Do: `/api/health/live` (process up) and `/api/health/ready` (MySQL answers, 503 if not). Finish open requests on shutdown. Page `GET /api/todos` by cursor with a maximum size.
- [x] **P2-6: API documentation**
  - Do: generate OpenAPI and the client's types from it; serve the docs page only outside production. CI fails if the generated types are out of date.
- [x] **P2-7: Separate e2e database**
  - Do: point `test:e2e` to `.env.test` and refuse to run unless the database name ends in `_test`. Run it in CI on Node 22 with MySQL 8.0 and on Node 26 with MySQL 8.4, so the recommended upgrade stays tested.

**Exit:** gate and e2e pass; tests cover a missing setting, an oversized body, an unknown field, a rate-limited client and a stopped database.

### Phase 3: Login

- [x] **P3-1: Users and passwords**
  - Do: `users` table with a unique normalised email and `created_at`. Hash with Argon2id, at least OWASP's minimum (19 MiB, 2 iterations, parallelism 1). Passwords are 12 to 128 characters, any character allowed, no composition rules, and refused if on a common-password list.
- [x] **P3-2: Sessions and refresh tokens**
  - Do: `sessions` table. The refresh token is 256 random bits; store only its SHA-256 hash. Replace it on every use; reuse of an old one revokes the whole session. 7 days idle, 30 days maximum.
  - Do: cookie `__Secure-refresh` with `HttpOnly; Secure; SameSite=Strict; Path=/api/auth`. Local development may use a different name without `Secure`.
- [x] **P3-3: Access tokens**
  - Do: JWT valid for 10 minutes with a fixed algorithm and checked `iss`, `aud` and `exp`. The key comes from the environment, at least 256 bits, with support for a previous key during rotation. No personal data in the token.
- [x] **P3-4: Endpoints**
  - Do: `register`, `login`, `refresh`, `logout`, `logout-all`, `me` and `change-password` under `/api/auth`. Changing the password needs the current one and revokes all other sessions.
  - Do: `register` creates the account and logs the user in.
  - Do: `login` gives the same answer, with similar timing, for a wrong password and an unknown email. Limit attempts per IP and per account with growing delays, not a permanent lock that an attacker could trigger.
  - Do: log login, failure, token reuse and password change as security events.
- [x] **P3-5: CSRF protection**
  - Do: API calls use the `Authorization` header, never the cookie, for access. On the cookie-based endpoints require `Origin` to equal `APP_ORIGIN` plus a custom header, on top of `SameSite=Strict`.
- [x] **P3-6: Access control**
  - Do: a global guard requires login on everything except routes marked `@Public()`. Add `user_id` to `todos` with a foreign key and limit every query to it. Another user's todo gives 404.
- [x] **P3-7: Client**
  - Do: login, register and change-password pages, protected routes, and the access token in memory only (D-5). Refresh on page load, with a loading state, and once on 401; use a browser lock so several tabs do not refresh together and trigger reuse detection.
  - Do: send logout to the other tabs with `BroadcastChannel`, so they drop their token and show the login page.
  - Do: ESLint blocks `dangerouslySetInnerHTML`, `innerHTML`, `eval` and use of `localStorage` or `sessionStorage`. Links built from user input allow only `http:`, `https:` and `mailto:`, so `javascript:` URLs are refused.
  - Verify: tests cover staying logged in after a reload, two tabs refreshing at once, logout in one tab logging out the other, a refused `javascript:` URL, and no token in browser storage.
- [x] **P3-8: Account recovery command**
  - Do: `npm run user:set-password`, run on the server, prompts for a new password and revokes all sessions. It never takes the password as an argument.

**Exit:** e2e covers token rotation, reuse, expiry, logout, a wrong `Origin`, a forged or `alg: none` JWT, login limits, and user A trying to list, change and delete user B's todo.

### Phase 4: VPS deployment

All files go in `deploy/`, with placeholders for domain and app name.

- [ ] **P4-1: Nginx**
  - Do: turn the example in §10 into files under `deploy/nginx/`: HTTPS with HTTP redirect, SPA fallback, `/api` proxy, long caching for hashed assets and none for `index.html`.
  - Do: headers for the SPA: HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and a CSP with `default-src 'self'`, no inline script, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'` and Trusted Types. Set `build.assetsInlineLimit: 0` in Vite, because the CSP blocks `data:` files.
  - Do: rate limits per client IP, strict on the password endpoints, on top of the API's own limits (P2-4, P3-4).
  - Do: certificates through certbot, with a renewal hook that reloads Nginx.
  - Verify: `nginx -t` passes; requests over the limit get 429, also with changed letter case or a fake `X-Forwarded-For`; every response has the security headers once; `certbot renew --dry-run` passes.
- [ ] **P4-2: PM2 for the API**
  - Do: `ecosystem.config.cjs` with one process in `fork` mode, because the rate limits are kept in memory. Set automatic restart with growing delays, a memory limit, and a `kill_timeout` long enough to finish open requests.
  - Do: install a pinned PM2 version and run it as the app's own user without a login shell, never as root. Start it at boot with the systemd unit from `pm2 startup`, plus `pm2 save`.
  - Do: harden that unit with a drop-in file (`NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`), with `PM2_HOME` outside `/home` and writable. Do not set `MemoryDenyWriteExecute`, which breaks Node.
  - Do: keep secrets in `/etc/<app>/api.env`, owned by root and readable by the app's group, loaded with Node's `--env-file`. Do not pass them through PM2, because `pm2 save` writes its environment to disk in plain text.
  - Verify: the API returns after a crash and a reboot; `dump.pm2` contains no secret; the process does not run as root.
- [ ] **P4-3: MySQL accounts**
  - Do: SQL for an app user (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) and a separate migration user. MySQL listens on loopback only.
- [ ] **P4-4: Release and rollback scripts**
  - Do: each release goes in its own folder with a `current` symlink: install with `npm ci --omit=dev`, back up, migrate, switch, restart through PM2, check `/api/health/ready`, and switch back if it fails. Keep the last 5 releases.
  - Verify: after a release and a rollback, the running process uses the expected release folder, because PM2 can keep the old path behind the symlink.
  - Do: document that migrations must work with the previous release, because rollback does not undo them.
- [ ] **P4-5: Backup and restore**
  - Do: daily encrypted dump through a systemd timer with retention, an optional off-server copy, and a restore script that targets a new database by default.
  - Verify: restore a dump into an empty test database and compare row counts.
- [ ] **P4-6: Server hardening guide**
  - Do: SSH keys only and no root login, firewall open on 22, 80 and 443 only, automatic security updates, fail2ban, time sync, log rotation (including PM2's log files), and an uptime check on `/api/health/ready`.
- [ ] **P4-7: OWNER: trial deployment**
  - Do (owner): provide a VPS and domain. The agent changes the server only with the owner's explicit approval.

**Exit:** deploy, failed deploy with automatic switch-back, server reboot and restore are each tried once on the VPS and noted in §9.

### Phase 5: Security verification and template docs

- [ ] **P5-1: Browser tests**
  - Do: Playwright for register, login, reload, todo use and logout, run against the production build behind Nginx so a CSP violation fails the test.
- [ ] **P5-2: ASVS self-assessment**
  - Do: `docs/security/asvs.md` lists every Level 1 and 2 requirement as met (with file or test), not applicable, or exception with reason. Fix the gaps or record them.
- [ ] **P5-3: Automated security checks**
  - Do: add CodeQL, secret scanning and an OWASP ZAP baseline scan of the trial deployment. Add `SECURITY.md`.
- [ ] **P5-4: Start-a-project guide**
  - Do: a script that sets the app name, database names and ports, plus instructions to remove `todos`, add a feature and rotate secrets. Rewrite `README.md`, including the version and upgrade guide from §11, and add `CLAUDE.md`.
  - Verify: create a project from the template in a scratch folder, rename it, remove `todos`, and pass the gate.
- [ ] **P5-5: OWNER: publish**
  - Do (owner): turn on "Template repository", branch protection and required CI checks on GitHub.

## 5. Guardrails

- Never commit, print or change `.env*` other than the example files.
- Never write our own cryptography, password hashing or JWT parsing.
- Schema changes go through migrations only.
- Security controls are not switched off to make a test pass.
- Do not touch `test-todo-v1` or its database.

## 6. What the template cannot provide

Each new project still needs its own secrets, domain, monitoring alerts, off-server backup location, regular restore test, dependency updates and, for sensitive data, an independent penetration test.

## 7. Security map

| OWASP Top 10:2025 | Tasks |
|---|---|
| A01 Broken Access Control | P3-5, P3-6 |
| A02 Security Misconfiguration | P2-2, P2-4, P4-1, P4-2, P4-6 |
| A03 Software Supply Chain Failures | P1-1, P1-4, P5-3 |
| A04 Cryptographic Failures | P2-2, P3-1, P3-2, P3-3, P4-1, P4-5 |
| A05 Injection | P2-4, P3-7, P4-1; TypeORM parameters |
| A06 Insecure Design | §3, P2-4, P3-4, P4-1, P5-2 |
| A07 Authentication Failures | P3-1 to P3-4, P3-7, P3-8, P4-1 |
| A08 Software or Data Integrity Failures | P1-4, P4-4 |
| A09 Security Logging and Alerting Failures | P2-3, P3-4, P4-6 |
| A10 Mishandling of Exceptional Conditions | P2-3, P2-5 |

**Known exceptions so far**
- No second login factor (ASVS Level 2 expects one): backlog.
- Registration reveals whether an email is in use until email verification exists. Rate limits reduce this; `REGISTRATION_ENABLED=false` removes it.
- MySQL 8.0 no longer gets fixes from Oracle, and Node 22 support ends 2027-04-30. Fine for local development; production should use the versions in §11.
- A stolen access token stays valid for up to 10 minutes after logout.

## 8. Backlog

| Item | Why deferred |
|------|--------------|
| Email verification and self-service password reset | Needs an email provider |
| Second factor (TOTP or passkeys) | After basic login works; needed for full ASVS Level 2 |
| Roles, admin pages and admin approval of new accounts | Depends on each project |
| Shared rate-limit store | Needed only with more than one API process |
| Error tracking service | Optional per project |
| Remove the `overrides` for `glob` and `minimatch` in `package.json` | They replace vulnerable versions used by Jest; drop them once Jest itself depends on patched ones |
| Remove the `overrides` for `openapi-typescript` in `package.json` | Version 7.13 lists only TypeScript 5 as supported, but works with 6 |

## 9. Progress log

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
| 2026-12-27 | 2 | none | Phase 2 approved by owner: PR #2 is merged. |
| 2026-12-27 | 3 | P3-1 | `users` table with a unique normalised email, Argon2id at 19 MiB, 2 iterations and parallelism 1, and the rules for new passwords. The common-password list is the 10,000 most common ones of 12 or more characters from SecLists (MIT), because shorter ones are refused anyway. Tests: 16 unit, 3 e2e. |
| 2026-12-27 | 3 | P3-2 | `sessions` table and the refresh cookie. The cookie value is the session ID plus 256 random bits, and only the SHA-256 of those bits is stored, so any replaced token is recognised without keeping old hashes. An expired session is deleted when it is used or at the user's next login. The cookie is `__Secure-refresh` when `APP_ORIGIN` is https, otherwise `refresh` without `Secure`. Tests: 4 unit, 13 e2e. |
| 2026-12-27 | 3 | P3-3 | HS256 access tokens through `jose`, valid for 10 minutes, with fixed algorithm and type and with `iss`, `aud` and `exp` checked. They hold only the user ID and session ID. `ACCESS_TOKEN_KEY` is required in production; elsewhere each start makes a random key, so `.env` needs no change. `ACCESS_TOKEN_PREVIOUS_KEY` is still accepted during a rotation. Tests: 17 unit. |
| 2026-12-27 | 3 | P3-4 | `register`, `login`, `refresh`, `logout`, `logout-all`, `me` and `change-password` under `/api/auth`. An unknown email costs the same hash check as a wrong password. Delays double after 5 failures per account (at most 1 minute) and 20 per IP (at most 15 minutes), counted before the password is checked, so parallel guesses do not slip through. An IP that logged in to an account before has its own counter, so strangers cannot lock its owner out. Logging in ends the session it replaces. Security events are logged with user ID and IP, never the email. `REGISTRATION_ENABLED` is required in production. Tests: 14 unit, 29 e2e. |
| 2026-12-27 | 3 | P3-5 | Every `/api/auth` request except `GET` needs `Origin` equal to `APP_ORIGIN` and the header `X-CSRF: 1`; new endpoints there are covered by default. Everything else takes only the `Authorization` header. Tests: 38 e2e. |
| 2026-12-27 | 3 | P3-6 | Every route needs an access token unless it is marked `@Public(true)`; a test compares all documented endpoints with the list of public ones. `todos.user_id` has a foreign key, every query uses it, and another user's todo gives 404. The migration stops instead of deleting anything when it finds todos without an owner. Migrations also checked by undoing and repeating them. Tests: 2 unit, 4 e2e. |
| 2026-12-27 | 3 | P3-7 | Login, register and change-password pages, protected routes, and the access token in a module variable only. A browser lock keeps refreshes, logins and logouts of all tabs in sequence, and `BroadcastChannel` tells the other tabs about a logout or login. Todos have no links, so `SafeLink` is there for features that do; lint refuses other computed links, HTML from text, `eval` and browser storage (checked with deliberate violations). Token responses are sent with `no-store`. Also checked in Firefox: reloads, four tabs refreshing at once, logout and login across tabs. Tests: 26 client. |
| 2026-12-27 | 3 | P3-8 | `npm run user:set-password` asks for the email and twice for the new password without showing it, applies the rules for new passwords and ends all sessions of that user. It refuses arguments and piped input. Also run in a real terminal, including Ctrl+C. Tests: 2 unit, 5 e2e. |
| 2026-12-27 | 3 | none | Phase 3 closed, awaiting review. Gate green: 144 server, 46 client and 108 e2e tests; the production audit reports 0. |
| 2026-12-27 | 3 | P3-8 | CI failed on Node 26 only: a test read a stream once, and Node 26 returns one chunk per read. The test now reads all chunks; the command itself was not affected. |
| 2026-12-27 | 3 | P3-7 | CI showed a race in a client test, which went offline before the todos had loaded. The tests now wait for the list; checked under load and with a slow fake API. |

## 10. Nginx example (P4-1)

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

## 11. Versions and upgrades (D-2, D-8)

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
