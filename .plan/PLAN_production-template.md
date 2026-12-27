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

From Phase 2 also: `npm run test:e2e`, against the separate test database (D-8).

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
Internet -> Caddy :443 (HTTPS, headers, SPA files)
              /api/* -> NestJS 127.0.0.1:3010 (systemd)
                          -> MySQL 127.0.0.1:3306
```

SPA and API share one origin, so CORS stays off.

## 2. Status board

| # | Phase | Status | Depends on |
|---|-------|--------|------------|
| 1 | Template structure and CI | NOT STARTED | D-2 |
| 2 | Production-ready server and security baseline | NOT STARTED | 1, D-8 |
| 3 | Login | NOT STARTED | 2 |
| 4 | VPS deployment | NOT STARTED | 3, D-9 |
| 5 | Security verification and template docs | NOT STARTED | 4 |

## 3. Decision log

| ID | Decision | Choice | Status |
|----|----------|--------|--------|
| D-1 | Repo | New sibling repo `nest-react-template`; one repo with `client/` and `server/` | DECIDED 2026-12-27 |
| D-2 | Node version | Move from 22 (support ends 2027-04-30) to 24 LTS (2028-04-30). The owner installs Node 24 locally | OPEN |
| D-3 | Login method | Email and password | DECIDED 2026-12-27 |
| D-4 | Refresh token | In an `HttpOnly` cookie | DECIDED 2026-12-27 |
| D-5 | Access token storage | In memory only, never in `localStorage` or `sessionStorage`; see below | DECIDED 2026-12-27 |
| D-6 | Hosting | One VPS, no Docker: systemd services | DECIDED 2026-12-27 |
| D-7 | Security standard | ASVS 5.0.0 Level 2 | OPEN |
| D-8 | Databases | Production on MySQL 8.4 LTS (8.0 support ended 2026-04-30). E2e uses its own `*_test` database and refuses any other name | OPEN |
| D-9 | Reverse proxy | Caddy, for automatic HTTPS certificates; Nginx with certbot is the alternative | OPEN |
| D-10 | Registration | Public sign-up can be turned off with `REGISTRATION_ENABLED` | OPEN |

### D-5: access token storage
The access token lives in a JavaScript variable in `client/src/lib/access-token.ts` and is lost on reload. The owner first asked for `localStorage`, then chose memory on 2026-12-27: any script in the page can read `localStorage`, and OWASP advises against storing session identifiers there.

What follows from this:
- Each page load makes one refresh request through the cookie. Show a loading state until it finishes, so the login page does not flash.
- Each tab has its own token, so refreshes need a lock across tabs, and logout must reach the other tabs.
- Memory does not prevent XSS: a script can still act as the user while the page is open. The CSP and lint rules are still required.

## 4. Phases

### Phase 1: Template structure and CI

- [ ] **P1-1: Upgrade the toolchain**
  - Do: set Node 24 in `engines`, `.nvmrc` and `@types/node`. Resolve the 18 moderate `npm audit` findings in the Jest development packages without `--force`; if no fix exists, record them in the backlog.
  - Verify: gate passes; `npm audit --omit=dev` reports 0.
- [ ] **P1-2: Organise the client by feature**
  - Do: move the todo UI to `client/src/features/todos/` and split it into components; put the shared HTTP client in `client/src/lib/`. Add routing, an error boundary and a not-found page.
  - Verify: the existing client tests pass from their new location.
- [ ] **P1-3: Tidy the server**
  - Do: move `in-memory-todo-store.ts` to `server/test/support/` so it is not in the build. Add an ESLint rule that blocks imports between `client/` and `server/`.
  - Verify: `server/dist` has no in-memory store; a deliberate cross-import fails lint, then is removed.
- [ ] **P1-4: Add CI**
  - Do: GitHub Actions on every PR, with gate commands as parallel jobs, least-privilege `permissions`, and actions pinned to commit SHAs. Add Dependabot for npm and actions, and an `npm audit --omit=dev` job.
  - Verify: CI is green on the phase PR.

### Phase 2: Production-ready server and security baseline

- [ ] **P2-1: OWNER: create the test database**
  - Do (owner): create `nest_react_template_test`, a user for it, and `.env.test`.
- [ ] **P2-2: Validated configuration**
  - Do: add `server/src/config/`, which checks every variable at startup (`NODE_ENV`, `HOST`, `PORT`, `DB_*`, `APP_ORIGIN`) and stops with the names, never values, of invalid ones. Read `.env` only outside production.
  - Do: read the Vite port and allowed hosts from local environment variables.
- [ ] **P2-3: Logs and errors**
  - Do: JSON logs with a request ID, and one error format for all endpoints. Remove passwords, tokens, cookies and `Authorization` from logs. Unexpected errors return a generic 500 and are logged in full on the server.
- [ ] **P2-4: HTTP hardening**
  - Do: Helmet, a small JSON body limit, request and header timeouts, rejection of unknown body fields, and a global rate limit. Trust proxy headers from loopback only, so clients cannot fake their IP. Keep CORS off.
- [ ] **P2-5: Health, shutdown and paging**
  - Do: `/api/health/live` (process up) and `/api/health/ready` (MySQL answers, 503 if not). Finish open requests on shutdown. Page `GET /api/todos` by cursor with a maximum size.
- [ ] **P2-6: API documentation**
  - Do: generate OpenAPI and the client's types from it; serve the docs page only outside production. CI fails if the generated types are out of date.
- [ ] **P2-7: Separate e2e database**
  - Do: point `test:e2e` to `.env.test` and refuse to run unless the database name ends in `_test`. Run it in CI against MySQL 8.4.

**Exit:** gate and e2e pass; tests cover a missing setting, an oversized body, an unknown field, a rate-limited client and a stopped database.

### Phase 3: Login

- [ ] **P3-1: Users and passwords**
  - Do: `users` table with a unique normalised email. Hash with Argon2id, at least OWASP's minimum (19 MiB, 2 iterations, parallelism 1). Passwords are 12 to 128 characters, any character allowed, no composition rules, and refused if on a common-password list.
- [ ] **P3-2: Sessions and refresh tokens**
  - Do: `sessions` table. The refresh token is 256 random bits; store only its SHA-256 hash. Replace it on every use; reuse of an old one revokes the whole session. 7 days idle, 30 days maximum.
  - Do: cookie `__Secure-refresh` with `HttpOnly; Secure; SameSite=Strict; Path=/api/auth`. Local development may use a different name without `Secure`.
- [ ] **P3-3: Access tokens**
  - Do: JWT valid for 10 minutes with a fixed algorithm and checked `iss`, `aud` and `exp`. The key comes from the environment, at least 256 bits, with support for a previous key during rotation. No personal data in the token.
- [ ] **P3-4: Endpoints**
  - Do: `register`, `login`, `refresh`, `logout`, `logout-all`, `me` and `change-password` under `/api/auth`. Changing the password needs the current one and revokes all other sessions.
  - Do: `login` gives the same answer, with similar timing, for a wrong password and an unknown email. Limit attempts per IP and per account with growing delays, not a permanent lock that an attacker could trigger.
  - Do: log login, failure, token reuse and password change as security events.
- [ ] **P3-5: CSRF protection**
  - Do: API calls use the `Authorization` header, never the cookie, for access. On the cookie-based endpoints require `Origin` to equal `APP_ORIGIN` plus a custom header, on top of `SameSite=Strict`.
- [ ] **P3-6: Access control**
  - Do: a global guard requires login on everything except routes marked `@Public()`. Add `user_id` to `todos` with a foreign key and limit every query to it. Another user's todo gives 404.
- [ ] **P3-7: Client**
  - Do: login, register and change-password pages, protected routes, and the access token in memory only (D-5). Refresh on page load, with a loading state, and once on 401; use a browser lock so several tabs do not refresh together and trigger reuse detection.
  - Do: send logout to the other tabs with `BroadcastChannel`, so they drop their token and show the login page.
  - Do: ESLint blocks `dangerouslySetInnerHTML`, `innerHTML`, `eval` and use of `localStorage` or `sessionStorage`. Links built from user input allow only `http:`, `https:` and `mailto:`, so `javascript:` URLs are refused.
  - Verify: tests cover staying logged in after a reload, two tabs refreshing at once, logout in one tab logging out the other, a refused `javascript:` URL, and no token in browser storage.
- [ ] **P3-8: Account recovery command**
  - Do: `npm run user:set-password`, run on the server, prompts for a new password and revokes all sessions. It never takes the password as an argument.

**Exit:** e2e covers token rotation, reuse, expiry, logout, a wrong `Origin`, a forged or `alg: none` JWT, login limits, and user A trying to list, change and delete user B's todo.

### Phase 4: VPS deployment

All files go in `deploy/`, with placeholders for domain and app name.

- [ ] **P4-1: Caddy**
  - Do: HTTPS with HTTP redirect, SPA fallback, `/api` proxy, long caching for hashed assets and none for `index.html`.
  - Do: headers for the SPA: HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and a CSP with `default-src 'self'`, no inline script, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'` and Trusted Types.
- [ ] **P4-2: systemd service**
  - Do: run the API as its own user without a login shell, with automatic restart and sandboxing (`NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`). Do not set `MemoryDenyWriteExecute`, which breaks Node. Secrets live in `/etc/<app>/`, readable by root only and passed in by systemd.
- [ ] **P4-3: MySQL accounts**
  - Do: SQL for an app user (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) and a separate migration user. MySQL listens on loopback only.
- [ ] **P4-4: Release and rollback scripts**
  - Do: each release goes in its own folder with a `current` symlink: install with `npm ci --omit=dev`, back up, migrate, switch, restart, check `/api/health/ready`, and switch back if it fails. Keep the last 5 releases.
  - Do: document that migrations must work with the previous release, because rollback does not undo them.
- [ ] **P4-5: Backup and restore**
  - Do: daily encrypted dump through a systemd timer with retention, an optional off-server copy, and a restore script that targets a new database by default.
  - Verify: restore a dump into an empty test database and compare row counts.
- [ ] **P4-6: Server hardening guide**
  - Do: SSH keys only and no root login, firewall open on 22, 80 and 443 only, automatic security updates, fail2ban, time sync, log rotation, and an uptime check on `/api/health/ready`.
- [ ] **P4-7: OWNER: trial deployment**
  - Do (owner): provide a VPS and domain. The agent changes the server only with the owner's explicit approval.

**Exit:** deploy, failed deploy with automatic switch-back, server reboot and restore are each tried once on the VPS and noted in §9.

### Phase 5: Security verification and template docs

- [ ] **P5-1: Browser tests**
  - Do: Playwright for register, login, reload, todo use and logout, run against the production build behind Caddy so a CSP violation fails the test.
- [ ] **P5-2: ASVS self-assessment**
  - Do: `docs/security/asvs.md` lists every Level 1 and 2 requirement as met (with file or test), not applicable, or exception with reason. Fix the gaps or record them.
- [ ] **P5-3: Automated security checks**
  - Do: add CodeQL, secret scanning and an OWASP ZAP baseline scan of the trial deployment. Add `SECURITY.md`.
- [ ] **P5-4: Start-a-project guide**
  - Do: a script that sets the app name, database names and ports, plus instructions to remove `todos`, add a feature and rotate secrets. Rewrite `README.md` and add `CLAUDE.md`.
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
| A04 Cryptographic Failures | P3-1, P3-2, P3-3, P4-1, P4-5 |
| A05 Injection | P2-4, P3-7, P4-1; TypeORM parameters |
| A06 Insecure Design | §3, P3-4, P5-2 |
| A07 Authentication Failures | P3-1 to P3-4 |
| A08 Software or Data Integrity Failures | P1-4, P4-4 |
| A09 Security Logging and Alerting Failures | P2-3, P3-4, P4-6 |
| A10 Mishandling of Exceptional Conditions | P2-3, P2-5 |

**Known exceptions so far**
- No second login factor (ASVS Level 2 expects one): backlog.
- Registration reveals whether an email is in use until email verification exists. Rate limits reduce this; `REGISTRATION_ENABLED=false` removes it.
- A stolen access token stays valid for up to 10 minutes after logout.

## 8. Backlog

| Item | Why deferred |
|------|--------------|
| Email verification and self-service password reset | Needs an email provider |
| Second factor (TOTP or passkeys) | After basic login works; needed for full ASVS Level 2 |
| Roles and admin pages | Depends on each project |
| Shared rate-limit store | Needed only with more than one API process |
| Error tracking service | Optional per project |

## 9. Progress log

| Date | Phase | Task | Note |
|------|-------|------|------|
| 2026-12-27 | none | none | Repo imported and renamed; personal dev domain removed. Gate green. Plan created. |
| 2026-12-27 | none | none | D-5 decided by the owner: access token in memory. P3-7 extended with logout across tabs, URL checks and tests. |
