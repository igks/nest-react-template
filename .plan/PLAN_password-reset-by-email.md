# Plan: password reset by email

Created: 2026-12-28
Baseline: commit 690b318 on `feature/production-templatev2`
Issue list: `.plan/TODO_list.md`, row "Password reset by email"
Replaces: none

Run with the `execute-plan` skill: `execute .plan/PLAN_password-reset-by-email.md`. One task of at most 30 files per run; the owner tests and approves it, then the next task starts.

---

## 0. How to execute this plan

### 0.1 Before you start
- Read this plan, `CLAUDE.md`, `docs/add-a-feature.md`, `docs/security/decisions.md` and the files the task names.
- Do not start a task while a decision it needs is OPEN in §3.
- The code this plan builds on must be in `main` first; see P1-1.
- Read Resend's current API docs before P2-1: <https://resend.com/docs/api-reference/emails/send-email>, `/api-reference/errors`, `/api-reference/rate-limit` and `/dashboard/emails/idempotency-keys`.

### 0.2 Status legend
Tasks: `[ ]` to do, `[~]` in progress, `[x]` done, `[!]` blocked, `[-]` skipped
Phases: NOT STARTED, IN PROGRESS, DONE

### 0.3 Working rules
- One task per run, with at most 30 files. The owner approves each task before the next one starts.
- Write the test first and see it fail. Every new behaviour also has a test for the refused case.
- `OWNER` tasks are done by the owner. The agent prepares the commands but does not run them.
- Update `docs/security/decisions.md` and `docs/security/asvs.md` in the task that changes the rule, not at the end.

### 0.4 Phase gate

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
npm run api:check
npm run test:e2e
npm run test:browser
```

Run them one after the other. `npm test` has a test that measures time, and `build` and `api:check` both write `server/dist`.

### 0.5 Self-review checklist
- [ ] Only files the task needs were changed.
- [ ] New behaviour has tests, including the refused and failing cases.
- [ ] No token, link, password or email address in logs, error messages, fixtures or commits.
- [ ] The answer of `forgot-password` is the same for a known and an unknown email.
- [ ] No security control was turned off or loosened to make a test pass.
- [ ] `decisions.md`, `asvs.md` and `how-it-works.md` say what the code now does.

### 0.6 Project rules
- Base branch: `main` (D-1)
- Services the gate needs: MySQL, for `npm run test:e2e`; its settings are in `.env.test`. The browser tests start their own MySQL and Nginx.
- Extra checks: none. The scripts `deploy/<part>/check.js` are not part of development; the owner runs all of them before a deployment (P4-4), as `deploy/deploy-app.md` says. The one exception is P4-2, which writes new checks for Nginx and runs that script to see that they work.
- Read-only files: every `.env*` file except `.env.example`
- Generated files: `client/src/lib/api-schema.ts`
- Skill install commands: none
- Allowed interface changes: new `POST /api/auth/forgot-password` and `POST /api/auth/reset-password`; new table `password_resets`; new settings `MAIL_ENABLED`, `MAIL_FROM`, `MAIL_API_URL` and `MAIL_API_TOKEN` (D-2, D-3)

## 1. Goal and scope

**Goal:** a user who lost the password asks for a link on the login page, gets it by email, and chooses a new password. Nobody with server access is needed.

**How it works**

```
/forgot-password -> POST /api/auth/forgot-password {email}
                    -> 202 at once, always the same answer
                    -> right after it: find the account, store SHA-256(token), send the link
                    -> failed: try again after 2, 4, 8 and 16 seconds; stop after 1 minute
                    -> the page offers "Send again" after 1 minute
production:  API -> Nginx on 127.0.0.1:3011 -> HTTPS -> api.resend.com -> user
development: API -> the fake provider, or api.resend.com directly
mail link: APP_ORIGIN/reset-password#token=...
/reset-password  -> POST /api/auth/reset-password {token, newPassword}
                    -> in one transaction: use up the token, set the password, end all sessions
                    -> 204, then the login page; the mail "your password was changed" goes out
```

**Why at once and without a queue:** the user is waiting for this mail, and a link that comes late is worth nothing. After 1 minute it is better to stop and let the user ask again than to send an old link later. The mail lives in memory only; the database has just the hash of the token.

**Why the page does not say that sending failed:** the answer comes before the account is looked up. For an unknown email nothing is sent, so nothing can fail. A message about a failure would therefore tell a stranger that the account exists. The page says the same to everybody and offers "Send again". The failure is in the log.

**Why through Nginx in production:** systemd blocks the API from every address outside the server (`deploy/pm2/pm2-app.service.d/hardening.conf`), so that somebody who takes over the API cannot send data out. `api.resend.com` is behind Cloudflare: its addresses are shared with very many other sites and can change, so `IPAddressAllow` cannot name only Resend. Nginx is already there and may connect out. One small `server` block passes on exactly one path to exactly one host, with a checked certificate, and the block on the API stays.

**Out of scope:** email verification, changing the email address, mails about logins, HTML mails, a second factor, a queue for mails that can wait, more than one API process, reading bounces from Resend.

**Known limits that stay**
- Emails are not verified. Whoever owns the mailbox can take over an account that somebody else registered with that address, including its todos.
- Registration still says when an email already has an account (409), so an attacker can find that out there while registration is open.
- An access token that was given out before the reset works for up to 10 minutes, as after a password change.
- A restart of the API stops a mail that is being tried again. The user sends it again from the page.
- Resend sees the address and the link. It stores both in the United States for 30 days, also when the sending region is in Europe. The link is dead after 10 minutes, the address is personal data.
- When the limit of D-11 or the daily quota of Resend is used up, nobody gets a link until the next day. `user:set-password` still works.

## 2. Status board

| # | Phase | Status | Depends on | Exit gate |
|---|-------|--------|------------|-----------|
| 1 | OWNER: preparation | DONE | none | Exit line of §4 |
| 2 | Reset through the API | DONE | 1 | gate green; Exit line of §5 |
| 3 | Reset in the browser | DONE | 2 | gate green; Exit line of §6 |
| 4 | Mail on the server | DONE | 3 | gate green; Exit line of §7 |

Do not set `MAIL_ENABLED=true` on a server before phase 4 is done.

## 3. Decision log

| ID | Decision | Default | Status |
|----|----------|---------|--------|
| D-1 | Base branch | `main`. It is 29 commits behind `feature/production-templatev2` and lacks code this plan needs, so that branch is merged first (P1-1) | DECIDED 2026-12-28 |
| D-2 | Mail provider | Resend, through its API: `POST https://api.resend.com/emails`, with an API key that may only send. Reasons: click tracking, which rewrites links, is off by default, and the key can do nothing else. Chosen after registering at Sender failed. Only `MailSender` knows the provider, and nothing uses features that only one provider has, such as stored templates, so changing it is one small task | DECIDED 2026-12-28 |
| D-3 | Turning it on | `MAIL_ENABLED`, required in production like `REGISTRATION_ENABLED`; `false` by default elsewhere. When `false`, both routes answer 403 "Password reset by email is turned off". When `true`, the other three settings are required | DECIDED 2026-12-28 |
| D-4 | How long a link works | 10 minutes, the most that ASVS 6.5.5 allows for codes sent another way. It starts when the link is made, right after the request | DECIDED 2026-12-28 |
| D-5 | Several links at once | Each works until it expires; using one ends all of them. If a new link ended the old one, anybody could keep breaking the links of somebody else | DECIDED 2026-12-28 |
| D-6 | After the reset | All sessions end, and the user logs in with the new password. The link never starts a session, so `decisions.md` keeps its three ways to one | DECIDED 2026-12-28 |
| D-7 | Mail after a reset | Yes, "Your password was changed", without a link. It warns the owner when somebody else did it | DECIDED 2026-12-28 |
| D-8 | Limits | 3 mails an hour per account, then silently none; a mail that could not be sent does not count; 20 requests an hour per client, then 429; plus the 10 a minute of Nginx, shared with the other password routes | DECIDED 2026-12-28 |
| D-9 | When a mail is sent | At once, without a queue. After a failure it tries again after 2, 4, 8 and 16 seconds, and stops within 1 minute of the request (after 55 seconds, see P2-1). Then the user can send it again from the page. Replaces the queue in the database that was decided earlier on the same day | DECIDED 2026-12-28 |
| D-10 | How the API reaches Resend | Development: `MAIL_API_URL` is the fake provider on this machine or `https://api.resend.com`, so real mail can be tried locally. Production: only an address on this machine, where Nginx passes the mail on; see §1. P4-2 adds that rule | DECIDED 2026-12-28 |
| D-11 | Limit for all mails together | 80 reset links a day, counted in UTC days like the quota of Resend's free plan, which is 100 mails a day. The rest is left for "Your password was changed". It is a constant in the code; raise it with a paid plan. After that, silently none, with an error in the log | DECIDED 2026-12-28 |

---

## 4. Phase 1 — OWNER: preparation

- [x] **P1-1 — OWNER: merge the template into `main`**
  - Do: merge `feature/production-templatev2` into `main`. This plan and `.plan/TODO_list.md` are the first commit of `feature/password-reset-by-email`
  - Files: none
  - Test: CI is green on `main`
  - Verify: `git merge-base --is-ancestor 690b318 main` succeeds

**Exit:** `main` has the template.

## 5. Phase 2 — Reset through the API

- [x] **P2-1 — Send a mail through Resend, with retries**
  - Do:
    - Set "Password reset by email" in `.plan/TODO_list.md` to `In progress`.
    - Add the settings to `server/src/config/app-config.ts`. Production has no defaults; elsewhere mail is off. `MAIL_FROM` is one plain address. `MAIL_API_URL` is an origin such as `https://api.resend.com`, with `https`, or `http` to this machine only; P4-2 makes this stricter in production. An error names the setting, never its value.
    - New `server/src/mail/` with `MailSender.send({ to, subject, text })`: Node's `fetch`, no new package, a time limit of 10 seconds, no redirects followed. The name of the sender is the host of `APP_ORIGIN`. Text only, without `html`. This one file holds everything about the provider: path, header, body and the meaning of its errors.
    - Tell two kinds of failure apart. Try again: 408, 429 with `rate_limit_exceeded`, 409 with `concurrent_idempotent_requests`, 5xx, no connection and no answer in time. Give up at once: everything else, because a minute does not repair it, such as 400 or 401 for a wrong key, 403 for a domain that is not verified, and 429 with `daily_quota_exceeded` or `monthly_quota_exceeded`. Of Resend's answer, log only the status and the name of the error, and that only when it is one of the known names. Never log its message, because it can repeat an address.
    - Try again after 2, 4, 8 and 16 seconds, or as long as `Retry-After` says. Stop 55 seconds after the start, also in the middle of an attempt: a little before the page allows "Send again" after 60, or that request could meet the old one and be ignored; when the next attempt would come later than that, stop at once. Log `mail given up` as an error with the kind of mail and the status.
    - Each mail has its own `Idempotency-Key`, the same for all its attempts. Resend then sends it once, also when an answer was lost.
    - The caller does not wait, and no failure is left unhandled. At most 100 mails are under way at once; more are given up and logged. A shutdown starts no new attempt and lets a running one finish, within the 35 seconds of PM2.
    - New `e2e/fake-mail-provider.js`: answers like Resend on `127.0.0.1` and prints each mail. An option makes it fail, to try the retries. Script `npm run mail:catch`. Not in `scripts/`, because `project:setup` deletes that folder.
    - `.env.example` shows both ways to develop: the fake provider, and the real one. The real one sends real mails to whatever address is typed.
    - Give the new settings to every script that starts the API: `e2e/serve.js` and the `check.js` of `nginx`, `pm2`, `mysql` and `release`, with `MAIL_ENABLED=false`. The PM2 check also looks for `MAIL_API_TOKEN` among the secrets that must not leak.
    - `asvs.md`: V1.3.11 (mail injection).
  - Files: about 19; `server/src/config/` (2), `server/src/mail/` (sender, retries, module, specs), `package.json`, `e2e/` (2), `deploy/*/check.js` (4), `deploy/pm2/api.env.example`, `.env.example`, `README.md`, `docs/security/asvs.md`, `.plan/TODO_list.md`
  - Ref: `registrationEnabled` in `app-config.ts` and `config.spec.ts`
  - Test: automated tests only; no route sends mail yet
  - Verify: the spec runs against a real HTTP server on a free port and covers the exact request, both kinds of failure, both kinds of 429 and of 409, a redirect, a server that never answers, and errors without address, text or token. With fake timers: each delay, `Retry-After`, the end after 55 seconds also during an attempt, the same key for all attempts, the limit of 100, and a shutdown. `config.spec.ts` covers missing, invalid and empty values. The four `check.js --once` pass

- [x] **P2-2 — Ask for a link with `POST /api/auth/forgot-password`**
  - Do:
    - New migration for `password_resets`: the audit columns, `user_id` (foreign key, `ON DELETE CASCADE`, index), `token_hash` `binary(32)` unique, `expires_at` with an index.
    - New `server/src/password-resets/` with entity, service, module and an hourly cleanup of expired rows. The token is 32 random bytes in base64url, and only its SHA-256 is stored. Move `newToken` and `hashToken` out of `sessions.service.ts` into one shared file; do not copy them.
    - The route is `@Public()`, `@SameOrigin()` and `no-store`, and answers 202 without a body. Its DTO uses the email rules of `RegisterDto`. It answers before it looks at the accounts, so neither the answer nor its time says anything.
    - Right after the answer: find the account, or stop. Make the token, store its hash, and send. Send to the address stored in the account, never to the one typed. Build the link from `APP_ORIGIN`, never from the request. The token goes after `#`, so it reaches no server log and no `Referer`.
    - While a mail to an account is still being tried, another request for it starts no second one.
    - Limits as in D-8 and D-11. A link counts for D-11 when its sending starts, because a failed attempt can use the quota too. Move `ExpiringMap` from `login-limits.ts` to its own file and use it for both.
    - Security events `password reset requested` (with the user ID, or none for an unknown email) and `password reset limited`. No email, token or link.
    - Add both new routes to the password `location` in `deploy/nginx/conf.d/app-20-https.conf`, to `deploy/nginx/check.js` and to the table in `deploy/reference.md`.
  - Files: about 26; a migration, `server/src/password-resets/` (entity, service, module, cleanup, limits, specs), shared token file, `server/src/sessions/sessions.service.ts`, `server/src/auth/` (`expiring-map.ts`, `login-limits.ts`, DTO, controller, service, module), `server/test/` (`password-reset.e2e-spec.ts`, `login-required`, `csrf`), `deploy/nginx/` (2), `deploy/reference.md`, `docs/` (3), generated API types. If it grows past 30, make the Nginx part its own task
  - Ref: `server/src/sessions/` for the token, entity and cleanup
  - Test: run `npm run mail:catch` in one terminal, and `npm run dev` in another with the mail settings in your own `.env`; `.env.example` shows them. Ask for a link in the API documentation at the page's address: 202, and the mail appears at once. Then let the fake provider fail: the log shows the end after 1 minute, and a new request works. An unknown email: 202 and no mail. The link leads to the not-found page until P3-2
  - Verify: e2e tests for the same status, headers and body for known and unknown emails; the answer comes while Resend has not answered yet; only the hash is in the table; an address in other letter case gets the mail at the stored address; a forged `Host` does not change the link; no fourth mail in an hour; no link after the daily limit, with the same answer, and links again on the next UTC day; 429 for one client and not for another; 403 when turned off or from another origin; a failed attempt followed by a good one; a mail that was given up does not count for the limit; two requests at once send one mail; deleting a user deletes the resets. `login-required` and `csrf` list the route

- [x] **P2-3 — Set the password with `POST /api/auth/reset-password`**
  - Do:
    - `@Public()`, `@SameOrigin()`, `no-store`, answers 204. The body is `token` (text of at most 128 characters) and `newPassword` with `@IsNewPassword()`.
    - Look the token up first and refuse it before hashing, so a wrong token costs no expensive work. Then hash. Then in one `UnitOfWork`: delete the row by hash and expiry and continue only if exactly one was deleted, delete the user's other rows, `users.changePassword`, `sessions.endAll`. Clear the session cookie. After the transaction, send the mail of D-7 in the same way; if that fails, the reset still counts.
    - One answer for an unknown, used and expired token: 400 "This link no longer works. Ask for a new one."
    - A refused password does not use up the token.
    - It does not compare with the old password: the user does not know it, and the answer would tell a stranger something. Write that under "Combined rules" in `decisions.md`.
    - Security events `password reset` and `password reset failed`.
  - Files: about 12; `server/src/auth/` (DTO, controller, service), `server/src/password-resets/` (service, spec), `server/test/` (`password-reset`, `login-required`, `csrf`), `docs/` (3), generated API types
  - Ref: `changePassword` in `server/src/auth/auth.service.ts`; the race tests for `refresh` in `server/test/auth.e2e-spec.ts`
  - Test: take the token from a caught mail and send it with a new password: 204, and a second mail says that the password was changed. The new password works, the old one does not, and another browser is logged out. Send it again: 400
  - Verify: e2e tests for the above; an expired token; two requests at once with one token, where one wins; a second link that dies with the first; a common or short password gives 400 and the token still works; a temporary password is replaced and `mustChangePassword` is then `false`; everything stays as it was, and no mail is sent, when ending the sessions fails; no token or password in the logs

- [x] **P2-4 — Other password changes end open links**
  - Do: delete the open links of the user in `change-password` and in the command `user:set-password`, in the same transaction as the password. Otherwise somebody who got into the mailbox could still use an older link after the owner has changed the password. `user:end-sessions` deletes them too, also with `--all`, because it is the answer to a possible break-in.
  - Files: about 9; `server/src/auth/auth.service.ts`, `server/src/users/` (`account-command.ts`, `set-password.ts`, `end-sessions.ts`), `server/src/password-resets/` (service), `server/test/` (3), `docs/how-it-works.md`
  - Test: ask for a link, change the password in the browser, then use the token: 400
  - Verify: an e2e test for each of the three ways, and that links of other users keep working.

**Exit:** the whole reset works through the API; every refused case has a test; `forgot-password` does not tell whether an account exists; a mail goes out at once, and nothing is sent later than 1 minute after the request; with `MAIL_ENABLED=false` nothing else changed.

## 6. Phase 3 — Reset in the browser

- [x] **P3-1 — The page to ask for a link, and to send it again**
  - Do:
    - `/forgot-password` under `Unauthenticated`, linked from the login page as "Forgot your password?", and keeping the `state` as the link to `/register` does. One email field with React Hook Form and Zod. Add the call to `client/src/lib/session.ts`, with the `X-CSRF` header.
    - After 202 the form gives way to "If this email has an account, a link is on its way. It works for 10 minutes. Check your spam folder too."
    - Below it, "Send again" is disabled and counts down from 60 seconds, as long as the server may still be trying. Then it sends the same email again, and the countdown starts anew. The count is visible but not read out every second; a screen reader hears only when the button can be used.
    - After the third request the button gives way to "No mail? Check the address, or try again in an hour", because the server sends at most 3 an hour. "Use another email" leads back to the form.
    - The text is the same for everybody. It never says that sending failed; see §1.
  - Files: about 9; `client/src/features/auth/` (page, form, the part with "Send again", `LoginPage.tsx`, `schemas.ts`, test), `client/src/app/routes.ts`, `client/src/lib/session.ts`, `docs/how-it-works.md`
  - Ref: `ChangePasswordPage.tsx` and `ChangePasswordForm.tsx`
  - Test: send your email: the message appears, and the mail is caught. Let the fake provider fail, ask again, let it work, and press "Send again" after the countdown: the mail arrives. An unknown email shows exactly the same. A text that is not an address, and a stopped server, each give a clear error
  - Verify: tests in a new `password-reset.test.tsx` with fake timers for the message, the countdown, sending again, the end after three requests, another email, an invalid email, 403 when turned off, 429 for the first request and for "Send again", and a server that cannot be reached

- [x] **P3-2 — The page to choose a new password**
  - Do:
    - `/reset-password`, outside both `Authenticated` and `Unauthenticated`: with either, a browser with a session, or without one, would be sent elsewhere.
    - Read the token from the part after `#` once, keep it in memory, and remove it from the address and the history at once with `replace`. It must survive the double render of React's strict mode.
    - Nothing is sent until the user submits. Mail scanners open links, and that must not use one up.
    - One field for the new password, with the same rules and hint as elsewhere. After 204: end the session in this browser and its other tabs without calling `logout`, and show the success with a link to `/login`. A 400 for the link, or a missing token, shows a link to `/forgot-password`.
  - Files: about 8; `client/src/features/auth/` (page, form, `schemas.ts`, test), `client/src/app/routes.ts`, `client/src/lib/session.ts` with its callers, `docs/` (2)
  - Ref: `endSession` and the `BroadcastChannel` in `client/src/lib/session.ts`
  - Test: open the link from a caught mail: the address shows no token. Set a password and log in. Open the link again: it no longer works. Repeat it while another tab is logged in: that tab shows the login page
  - Verify: tests for the token leaving the address and history, no request before the submit, success with and without a session, a second tab, a refused password that leaves the form usable, a used link, and an address without a token.

- [x] **P3-3 — Browser test from the login page to the new password**
  - Do: let `e2e/serve.js` start the fake provider on a free port and the API with `MAIL_ENABLED=true`. The tests run in another process, so the fake provider offers its mails to them on `127.0.0.1` only. One test: register, log out, ask for a link, open it from the mail, set a password, log in. Nginx allows 10 password requests a minute here too, and the other tests use some of them: wait until it allows more, and never raise the limit.
  - Files: about 5; `e2e/` (`serve.js`, `fake-mail-provider.js`, `password-reset.spec.js`, `test.js`), `README.md`
  - Test: `npm run test:browser -- --headed` and watch it
  - Verify: `npm run test:browser` passes twice in a row, without errors from the Content-Security-Policy, and no token is in the Nginx access log of the run.

**Exit:** the gate is green; a user can reset the password with the page and the mail only; the token is never in a request address, a log or browser storage.

## 7. Phase 4 — Mail on the server

- [x] **P4-1 — OWNER: try Resend with real mail**
  - Do: this can be done at any time before, also next to phases 2 and 3.
    1. Make an account and an API key with "Sending access" only, limited to your domain. Never paste it into a chat, a file in the repo or this plan.
    2. Add your domain, set the DNS records that Resend shows, and add a DMARC record. A domain keeps only one SPF record per name. Leave open and click tracking off.
    3. Put the settings for the real provider into your own `.env`, as `.env.example` shows, and ask for a link for your own account.

    Without a domain, step 3 works too with `MAIL_FROM=onboarding@resend.dev`, but Resend then sends only to the address of your Resend account. That is enough for a first try, not for this task.
  - Files: none
  - Test: look at the source of the mail that arrives ("Show original")
  - Verify: the link is unchanged, including the part after `#`, and works; the mail has no HTML part and no tracking picture; SPF, DKIM and DMARC passed
  - If the link was changed although tracking is off, stop: D-2 is OPEN again

- [x] **P4-2 — Nginx passes mails on to Resend**
  - Do: from now on, production accepts only a `MAIL_API_URL` on this machine, so the check in `app-config.ts` refuses `https://api.resend.com` there; development stays as it is. New `deploy/nginx/conf.d/app-30-mail.conf` with a `server` on `127.0.0.1:3011` only. It passes on `POST /emails` to `https://api.resend.com` and refuses everything else. Check the certificate and its name (`proxy_ssl_verify`, `proxy_ssl_name`, `proxy_ssl_server_name`) against Ubuntu's list of CAs. Use the resolver of the server, so a changed address is noticed without a restart. Do not log headers or bodies. `MAIL_API_URL` in `api.env.example` points to it.
  - Files: about 9; `server/src/config/` (2), `deploy/nginx/` (`app-30-mail.conf`, `start.js`, `check.js`), `deploy/pm2/api.env.example`, `deploy/reference.md`, `docs/security/` (2)
  - Ref: `deploy/nginx/snippets/app-api-proxy.conf`
  - Test: `node deploy/nginx/check.js`, then send a `GET`, and a `POST` to another path, to the port of the mail server: both are refused
  - Verify: the check runs against a server of its own in place of Resend and covers a mail that is passed on, another path, another method, a certificate for another name and one from an unknown CA (both refused), and that the port listens on loopback only. `config.spec.ts` covers both addresses in both environments.

- [x] **P4-3 — Guides and records**
  - Do:
    - New `deploy/mail.md`: the account, key and domain at Resend, SPF, DKIM and DMARC, the settings, a test mail, what to look for in the logs, the daily limits, turning it off again, and changing to another provider. Link it from the deployment guides.
    - Existing servers: add the four settings to `api.env` **before** the release, or the new API does not start and `release.sh` switches back. The new Nginx file goes in place before `MAIL_ENABLED=true`.
    - `simple-deploy.md` gets the same Nginx file, because production accepts no other address.
    - `reference.md` says that a mail service needs `IPAddressAllow`; correct that. Add port 3011 to "A second app on one server".
    - `rotate-secrets.md`: the API key of Resend. `decisions.md`: Keys, Connections, Data (Resend stores the address and the link in the United States for 30 days; a project under the GDPR has to check its data processing agreement, or choose a provider in the EU), Limits, Access and Logs. `asvs.md`: V6.4.3, V6.5.1 to V6.5.5, V6.6.2, V6.6.3, V13.2.4, V14.2.1 and V14.2.3.
  - Files: about 11; `deploy/` (`mail.md`, `README.md`, `reference.md`, `deploy-app.md`, `simple-deploy.md`), `docs/` (`rotate-secrets.md`, `how-it-works.md`, `security/decisions.md`, `security/asvs.md`), `README.md`, `scripts/set-up-project.js` only if a new file holds a name or port that it replaces
  - Test: read `deploy/mail.md` as if you had never set up mail
  - Verify: `npm run format:check` passes; each changed ASVS row names a file that exists; `git grep "sends no mail"` finds nothing; `npm run project:setup` still works in a copy of the repo

- [x] **P4-4 — OWNER: send real mail from a server**
  - Do: after P4-1, run all deployment checks as `deploy/deploy-app.md` shows, and continue only when they pass. Then follow `deploy/mail.md` on a server, then set `MAIL_ENABLED=true` and restart
  - Files: none in the repo, except corrections to `deploy/mail.md`
  - Test: reset the password of an account at two different mail services. The mail arrives within a minute, outside spam. Put a wrong token in `api.env` and restart, and ask for a link: the log has `mail given up` with the status. Repair the token, restart, and press "Send again": the mail arrives
  - Verify: from another computer, port 3011 of the server does not answer; `systemctl show pm2-app -p IPAddressDeny -p IPAddressAllow` still allows only localhost

- [x] **P4-5 — Update the TODO list**
  - Do: in `.plan/TODO_list.md`, set "Password reset by email" to `Done` with the date. Look through the other rows for text that is no longer true, such as "Email about security events", which can now use the mail code. Add backlog items of this plan (§10) that the owner wants to keep as rows with `Pending`
  - Files: 1; `.plan/TODO_list.md`
  - Test: read the list
  - Verify: `grep 'Password reset by email' .plan/TODO_list.md` shows `Done` and a date, and no row links to this plan as `Planned` or `In progress`

**Exit:** real mail arrives; the API still reaches this machine only; the guides are enough to repeat it; the TODO list is up to date.

## 8. Guardrails

- Never log, print or commit a token, a link, a password or an email address, and never store a token or link. `npm run mail:catch` prints mails on purpose; it is for development only and is not part of the build.
- Never put the token in a path or a query string; only after `#`, and in the body of `reset-password`.
- Never make `forgot-password` answer differently, or later, for an account that exists.
- Never build a link from `Host`, `Origin` or another part of the request.
- Never open the systemd limits, the CSP, the Nginx limits or the guards for this feature.
- Do not change `.env` or `.env.test`. Tests set mail through `AppConfig` and use the fake provider or a replaced `MailSender`; no test ever contacts the real one.
- Never point the e2e tests at a database whose name does not end in `_test`.
- Only `node:crypto` makes and hashes tokens, and only `password-hasher.ts` hashes passwords.

## 9. Traceability

| ID | Requirement | Tasks |
|----|-------------|-------|
| TODO "Password reset by email" | users reset it themselves | all; P4-5 updates the list |
| ASVS 1.3.11 | no mail injection | P2-1 |
| ASVS 6.3.7 (level 3) | tell the user about a reset | P2-3 |
| ASVS 6.3.8 (level 3) | do not reveal accounts; `forgot-password` only, not registration | P2-2 |
| ASVS 6.4.3 | safe password reset | P2-2, P2-3, P2-4 |
| ASVS 6.5.1 | a link works once | P2-3 |
| ASVS 6.5.2, 6.5.3, 6.5.4 | random, long and stored as a hash | P2-2 |
| ASVS 6.5.5 | a link expires, D-4 | P2-2, P2-3 |
| ASVS 6.6.3 | limits against guessing | P2-2 |
| ASVS 13.2.4 | the API reaches this machine only | P4-2, P4-4 |
| ASVS 14.2.1 | no secrets in addresses | P2-2, P3-2, P3-3 |

## 10. Backlog

| Item | Why later |
|------|-----------|
| Email verification | the next feature; it can use the same mail code and the same kind of token. It closes the first known limit in §1 |
| A queue for mails that can wait, in the database with a Nest cron | nothing needs it yet; it is a row of its own in the TODO list |
| The same answer for a taken email at registration | needs email verification |
| Mails about a new login or a changed password | the TODO list has it; P2-3 only covers the reset |
| Limits shared between several API processes | they are in memory and count per process, like the login limits |
| Bounces and spam complaints from Resend | needs a public webhook; until then they are in Resend's own logs, for 30 days |
| A second provider that takes over when the first fails | needs two accounts and more code; the user can ask again |
| HTML mails with a design | plain text is safer and enough |

## 11. Progress log

| Date | Phase | Task | Note |
|------|-------|------|------|
| 2026-12-28 | none | none | Plan created. |
| 2026-12-28 | none | none | Revised by the owner's wishes: base `main`, Sender through its API, a queue in the database with a Nest cron, and a task of its own to update the TODO list. |
| 2026-12-28 | none | none | Revised by the owner's wishes: mails go out at once with retries for up to 1 minute instead of through a queue, the page can send again, and the way to Sender is flexible in development and strict in production. All decisions are made. |
| 2026-12-28 | none | none | Revised by the owner's wishes: Resend instead of Sender, because registering at Sender failed; a daily limit for all reset links (D-11); the test with real mail moved from phase 1 to P4-1, so it does not stop the coding. |
| 2026-12-28 | 1 | P1-1 | Merged by the owner as d914814 (PR #15). CI passed. The ZAP scan did not start in time; its wait is now longer. |
| 2026-12-28 | 2 | P2-1 | Approved: `MailSender` with retries, `ResendApi`, the mail settings, the fake mail provider and `npm run mail:catch`; 58 tests added. Unit 236 + 110, e2e 165, browser 5, and the checks of nginx, pm2, mysql and release pass. |
| 2026-12-28 | 2 | P2-2 | Approved: `POST /api/auth/forgot-password`, the table `password_resets` with its cleanup, the limits and the reset mail; 31 tests added. Unit 242 + 110, e2e 190, browser 5. The checks of nginx, mysql and pm2 pass; the one of release was stopped at the owner's request. |
| 2026-12-28 | none | none | By the owner's wish, the deployment checks are no longer part of development. They are now an important step before every deployment in the deployment guides. |
| 2026-12-28 | 2 | P2-3 | Approved: `POST /api/auth/reset-password` sets the password, uses up the link, ends the other links and all sessions in one transaction, then mails the user. The password is changed before the link is deleted, so that two links used at once wait for each other on the row of the user. 21 e2e tests added. Unit 242 + 110, e2e 211, browser 5. |
| 2026-12-28 | 2 | P2-4 | Approved: `change-password`, `user:set-password` and `user:end-sessions` (also with `--all`) end the open reset links in the same transaction. 7 e2e tests added. Unit 242 + 110, e2e 218, browser 5. |
| 2026-12-28 | 3 | P3-1 | Approved: the page `/forgot-password`, linked from the login page, with "Send again" after 60 seconds and at most twice. 13 tests added. Unit 242 + 123, e2e 218, browser 5. After the review, the last message also names the spam folder. Also looked at in Chromium with a faked API. |
| 2026-12-28 | 3 | P3-2 | Approved: the page `/reset-password`, which takes the token out of the address and the history, sends nothing before the user saves, and ends the session in all tabs. 14 tests added. Unit 242 + 137, e2e 218, browser 5. Also checked in Chromium that a server gets the token only in the body of `reset-password`. |
| 2026-12-28 | 3 | P3-3 | Approved: a browser test of the whole way, from the login page through the mail to the new password, behind Nginx and with mail turned on. It also finds no token or email in the logs of Nginx and the API; the Nginx of the tests now writes an access log. The tests wait when the 10 password requests a minute are used up. 1 browser test added. Unit 242 + 137, e2e 218, browser 6, twice in a row. |
| 2026-12-29 | 4 | P4-1 | Done by the owner, who confirmed that it passed. |
| 2026-12-29 | 4 | P4-2 | Approved: `app-30-mail.conf` passes `POST /emails` from this server on to Resend with a checked certificate, and production accepts only a `MAIL_API_URL` on this machine. 4 config tests and 13 Nginx checks added. Unit 246 + 137, e2e 218, browser 6, and the check of nginx passes. |
| 2026-12-29 | 4 | P4-3 | Approved: the new guide `deploy/mail.md`, linked from the deployment guides, with the update of existing servers, the log messages, the limits, turning it off and changing the provider. The key of Resend is in `rotate-secrets.md`, and what Resend stores is in `decisions.md` and `asvs.md`. No tests added; all links, anchors and files in the changed rows exist, and `project:setup` works in a copy. Unit 246 + 137, e2e 218, browser 6. |
| 2026-12-29 | 4 | P4-4 | Done by the owner, who confirmed that it passed. |
| 2026-12-29 | 4 | P4-5 | Approved: "Password reset by email" is `Done` in the TODO list, three other rows say what the mail code now offers, and three backlog items chosen by the owner are new rows. No tests; only the list and the plan changed. |
