# Plan: email verification

Created: 2026-12-29
Baseline: commit 4b25419 on `main`
Issue list: `.plan/TODO_list.md`, row "Email verification"
Replaces: none

Run with the `execute-plan` skill: `execute .plan/PLAN_email-verification.md`. One task of at most 30 files per run; the owner tests and approves it, then the next task starts.

---

## 0. How to execute this plan

### 0.1 Before you start
- Read this plan, `CLAUDE.md`, `docs/add-a-feature.md`, `docs/security/decisions.md` and the files the task names.
- Do not start a task while a decision it needs is OPEN in §3.
- The password reset is the model for nearly everything here: `server/src/password-resets/`, `server/src/auth/forgot-password.service.ts`, `server/test/password-reset.e2e-spec.ts` and `client/src/features/auth/ResetPassword*.tsx`.

### 0.2 Status legend
Tasks: `[ ]` to do, `[~]` in progress, `[x]` done, `[!]` blocked, `[-]` skipped
Phases: NOT STARTED, IN PROGRESS, DONE

### 0.3 Working rules
- One task per run, with at most 30 files. The owner approves each task before the next one starts.
- Write the test first and see it fail. Every new behaviour also has a test for the refused case.
- `OWNER` tasks are done by the owner. The agent prepares the commands but does not run them.
- Update `docs/how-it-works.md`, `docs/security/decisions.md` and `docs/security/asvs.md` in the task that changes the behaviour or the rule, not at the end.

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

`npm test` runs alone, because one of its tests measures time. `build` and `api:check` both write `server/dist`, so never run those two at once, or next to the browser tests. `lint`, `format:check` and `typecheck` may run side by side, and so may `test:e2e` and `test:browser`.

### 0.5 Self-review checklist
- [ ] Only files the task needs were changed.
- [ ] New behaviour has tests, including the refused and failing cases.
- [ ] No token, link, password or email address in logs, error messages, fixtures or commits.
- [ ] The answer of `registration-link` is the same for an email with and without an account.
- [ ] With `EMAIL_VERIFICATION_ENABLED=false`, registration works as before, with mail on and with mail off.
- [ ] No security control was turned off or loosened to make a test pass.
- [ ] `decisions.md`, `asvs.md` and `how-it-works.md` say what the code now does.

### 0.6 Project rules
- Base branch: `main`
- Services the gate needs: MySQL, for `npm run test:e2e`; its settings are in `.env.test`. The browser tests start their own MySQL and Nginx, and a stand-in for Resend.
- Extra checks: `npm run deploy:check`, once in the last task of each phase and never in the other tasks. By the owner's wish, also when a task changes files in `deploy/`. The owner runs it again before a deployment (P3-2).
- Read-only files: every `.env*` file except `.env.example`
- Generated files: `client/src/lib/api-schema.ts`
- Skill install commands: none
- Allowed interface changes: new `POST /api/auth/registration-link` and `GET /api/auth/registration`; a new optional field `token` in `POST /api/auth/register`, which is needed when the verification is on (D-1, D-5); new table `registration_links` (D-6); new setting `EMAIL_VERIFICATION_ENABLED` (D-10)

## 1. Goal and scope

**Goal:** with email verification turned on, an account exists only after somebody has opened a link in the mailbox of its address. Nobody can register with the address of another person any more.

**The setting:** `EMAIL_VERIFICATION_ENABLED`, next to `MAIL_ENABLED`:

| `MAIL_ENABLED` | `EMAIL_VERIFICATION_ENABLED` | What happens |
| --- | --- | --- |
| `true` | `true` | a new account needs a link by email; password reset by email works |
| `true` | `false` | registration as today, without a check; password reset by email works |
| `false` | `false` | registration as today, without a check; no password reset by email |
| `false` | `true` | the API does not start: "EMAIL_VERIFICATION_ENABLED can only be true when MAIL_ENABLED is true" |

`REGISTRATION_ENABLED=false` closes registration in every case.

**How it works**

```
GET /api/auth/registration -> {"method": "link" | "password" | "closed"}

"link": REGISTRATION_ENABLED=true and EMAIL_VERIFICATION_ENABLED=true
/register  -> one field: the email
           -> POST /api/auth/registration-link {email}
           -> 202 at once, always the same answer
           -> right after it, one of two mails:
              no account yet: a link to choose a password
              has an account: "You already have an account", without a token
           -> "Send again" after 1 minute, as in the password reset
mail link: APP_ORIGIN/complete-registration#token=...&email=...
/complete-registration -> shows the email, asks for a password
           -> POST /api/auth/register {email, password, token}
           -> in one transaction: use up the token, create the account,
              end the other links of this email, start the session
           -> 201, and the user is logged in

"password": REGISTRATION_ENABLED=true and EMAIL_VERIFICATION_ENABLED=false
/register  -> email and password, as today. The address is not checked.

"closed": REGISTRATION_ENABLED=false
/register  -> says that registration is closed
```

**Why the link comes before the password:** nobody can prepare an account for a stranger. If the password came first, somebody could register with your address, wait until you confirm it, and then know your password. There are also no half-finished accounts, so the login, the access tokens and the guards stay as they are.

**Why the answer is the same for a taken email:** today `register` answers 409 "This email already has an account", so a stranger can find out who has one. With the link, only the owner of the mailbox learns it.

**Why the link has the email in it, and the server compares it:** somebody could ask for a link for their own address and send it to you. You would choose a password and use an account that belongs to their mailbox, and they could take it over with a password reset. So the page shows for which address the account is, and the server refuses the link when that address was changed. Password managers also need the address next to the password. It comes after `#`, like the token, so it reaches no server log.

**Why registration gets its own limit for mails:** a reset link only goes to addresses with an account. A registration link goes to any address that somebody types. If both used one daily number, a stranger could use it up and nobody could reset their password.

**Out of scope:** checking accounts that exist already (D-3), changing the email address, a second factor, a CAPTCHA, reading bounces from Resend, HTML mails.

**Known limits that stay**
- With the verification turned off, addresses are not checked, and a taken email still gives 409. The guides say so.
- Accounts from before this change, or made while the verification was off, were never checked. Turning it on later does not check them. Whoever owns the mailbox can take one over with a password reset, as today.
- Anybody can make the app send a mail to any address. The limits keep this small: 3 an hour per address, 20 requests an hour per client, and the daily number of D-7. The mail has no text that the sender can choose.
- Somebody with a few addresses of their own can use up the daily number of registration mails. New users then have to wait for the next UTC day; password resets still work.
- Mails to addresses that do not exist bounce, and many bounces hurt the reputation of the domain at Resend. Bounces are not read yet; see the TODO list.
- An access token works for up to 10 minutes after a logout, as everywhere.

## 2. Status board

| # | Phase | Status | Depends on | Exit gate |
|---|-------|--------|------------|-----------|
| 1 | The link through the API | DONE | none | gate green; Exit line of §4 |
| 2 | Registration in the browser | DONE | 1 | gate green; Exit line of §5 |
| 3 | Guides and the real server | DONE | 2 | gate green; Exit line of §6 |

Do not release before P2-3 is done: until then, `register` still accepts an email without a link.

## 3. Decision log

| ID | Decision | Default | Status |
|----|----------|---------|--------|
| D-1 | How an address is proved | Link first: the email, then the link, then the password. An account exists only after the link was used | DECIDED 2026-12-29 |
| D-2 | Registration when the verification is off, with or without mail | Works as today, without a check, in development and in production. The guides tell a server with open registration to turn mail and the verification on | DECIDED 2026-12-29 |
| D-3 | Accounts that exist already | They keep working and are not checked. No new column in `users` | DECIDED 2026-12-29 |
| D-4 | How long a link works | 10 minutes, as for the password reset and the most that ASVS 6.5.5 allows. A longer time, such as 1 hour, is easier for users whose mail is slow | DECIDED 2026-12-29 |
| D-5 | After the password was chosen | The user is logged in at once, as after a registration today. `decisions.md` keeps its three ways to a session. The other choice is to send the user to the login page, as after a reset | DECIDED 2026-12-29 |
| D-6 | Where open links are kept | A table of their own, `registration_links`, with the email, the hash of the token and the end. Several links side by side; using one ends all of the same email. Expired ones are deleted every hour | DECIDED 2026-12-29 |
| D-7 | Mails a day | 40 registration mails and 40 reset links, counted apart in UTC days. That leaves 20 of the 100 on Resend's free plan for "Your password was changed". Today resets may use 80. With the verification off, no registration mails go out and resets keep their 80. With a paid plan, raise the numbers | DECIDED 2026-12-29 |
| D-8 | Other limits | As for the reset: 3 mails an hour per address, then silently none; 20 requests an hour per client, then 429, counted apart from the reset; the 10 a minute of Nginx, shared with the other password routes | DECIDED 2026-12-29 |
| D-9 | Somebody registers with an email that has an account | A mail says so, with the addresses of the login page and of "Forgot your password?". No token in it. It counts for the same limits | DECIDED 2026-12-29 |
| D-10 | A setting of its own for the verification | `EMAIL_VERIFICATION_ENABLED`, `true` or `false`, as in the table of §1. `true` without mail is refused at the start, in every environment | DECIDED 2026-12-29 |
| D-11 | When the setting is missing | Production has no defaults, so it is required there, like `MAIL_ENABLED`; existing servers add it before the release. Elsewhere `false` | DECIDED 2026-12-29 |

A task may start when its open decisions have an answer. "Take the defaults" is an answer.

---

## 4. Phase 1 — The link through the API

- [x] **P1-1 — The setting `EMAIL_VERIFICATION_ENABLED`** (needs D-11)
  - Do:
    - Set "Email verification" in `.plan/TODO_list.md` to `In progress`.
    - Read it in `server/src/config/app-config.ts` as `emailVerificationEnabled`, like `registrationEnabled`. Refuse `true` when `MAIL_ENABLED` is not `true`, with the message of §1. The error names the settings, never a value of another one, and it must not hide other errors: all of them are still listed together.
    - Give the setting to everything that starts the API in production mode: `e2e/serve.js` and the `check.js` of `nginx`, `pm2`, `mysql` and `release`, all with `false` for now. P2-2 turns it on in `e2e/serve.js`.
    - Add it to `.env.example`, `deploy/pm2/api.env.example` and the list of required settings in `README.md`. Until P2-3 it has no effect on registration; say so in the report, not in the files.
  - Files: about 11; `server/src/config/` (2), `e2e/serve.js`, `deploy/*/check.js` (4), `deploy/pm2/api.env.example`, `.env.example`, `README.md`, `.plan/TODO_list.md`
  - Ref: `registrationEnabled` in `app-config.ts` and `config.spec.ts`
  - Test: set `EMAIL_VERIFICATION_ENABLED=true` and `MAIL_ENABLED=false` in your own `.env` and run `npm run dev`: the API stops and names the setting. With both `true` and the mail settings filled in, it starts
  - Verify: `config.spec.ts` covers all four rows of the table in development and production, a missing value in both, an invalid and an empty one, and a wrong mail setting next to it. `node deploy/<part>/check.js --once` passes for the four changed parts

- [x] **P1-2 — Ask for a link with `POST /api/auth/registration-link`** (needs D-4, D-6, D-7, D-8, D-9)
  - Do:
    - New migration for `registration_links`: the audit columns, `email` (`varchar(254)`, `utf8mb4_bin` as in `users`, index), `token_hash` `binary(32)` unique, `expires_at` with an index. No foreign key: there is no user yet.
    - New `server/src/registration-links/` with entity, service, module and an hourly cleanup, in the shape of `server/src/password-resets/`. Token and hash come from `server/src/secret-token.ts`.
    - The route is `@Public()`, `@SameOrigin()` and `no-store`, and answers 202 without a body, before it looks for an account. Its DTO uses `@IsAccountEmail()`. 403 "Registration is closed" when `REGISTRATION_ENABLED=false`, and 403 "Email verification is turned off" when `EMAIL_VERIFICATION_ENABLED=false`, also when mail is on.
    - Right after the answer: with an account, send the mail of D-9 to the stored address. Without one, store the hash and send the link to the normalized address. Build links from `APP_ORIGIN`, never from the request, with `URLSearchParams` for the part after `#`, so that a `+` in an address survives.
    - The mail says that somebody asked for an account, and to ignore it if it was not you. It has no text from the request except the address in the link.
    - Do not copy the machinery of `forgot-password.service.ts` (limits, one mail at a time, the log, waiting at a shutdown). Move it into one shared class and use it for both. `ResetLinkLimits` becomes a class with its own numbers per kind of mail (for resets 40 or 80 a day, see D-7), with the normalized email or the user ID as the key; rename it and its spec to fit.
    - Security events `registration link requested` (with the user ID if there is an account) and `registration link limited`, `sent` and `failed` as for the reset. No email, token or link.
    - Add the route to the password `location` in `deploy/nginx/conf.d/app-20-https.conf` and to `deploy/nginx/check.js`.
    - Records: input, limits, access and data (an email without an account is kept for at most 10 minutes and an hour) in `decisions.md`; V6.5.2 to V6.5.5 and V6.6.3 in `asvs.md`; the changed daily number in `how-it-works.md` and `deploy/docs/mail.md`.
  - Files: about 24; a migration, `server/src/registration-links/` (4), `server/src/auth/` (shared class, limits with spec, `forgot-password.service.ts`, new service, DTO, controller, module), `server/test/` (new `registration-link.e2e-spec.ts`, `login-required`, `csrf`, `password-reset`), `deploy/nginx/` (2), `docs/` (3), `deploy/docs/mail.md`. If it grows past 30, make moving the shared class and the new daily numbers a task of its own, before this one
  - Ref: `server/src/auth/forgot-password.service.ts`, `server/src/auth/reset-link-limits.ts`
  - Test: run `npm run mail:catch` in one terminal and `npm run dev` in another, with the mail settings and `EMAIL_VERIFICATION_ENABLED=true` in your own `.env`. In the API documentation at the address of the page, ask for a link for a new email: 202, and the mail has a link. Ask for one for your own account: 202 as well, and the mail says that you have an account. The link leads to the not-found page until P2-1
  - Verify: e2e tests for the same status, headers and body with and without an account; the answer comes while Resend has not answered yet; only the hash is in the table; no token in the mail for an existing account; an email in other letter case counts as the same; a `+` and a non-ASCII letter in an address survive the link; a forged `Host` does not change the link; no fourth mail in an hour; the daily numbers of registration and reset do not touch each other; resets keep 80 a day when the verification is off; 429 for one client and not for another; 403 when closed, when the verification is off with mail on and off, and from another origin; the cleanup deletes only expired rows. All tests of the password reset still pass. The new case in `deploy/nginx/check.js` runs when the phase closes

- [x] **P1-3 — Create the account with the link** (needs D-5)
  - Do:
    - `RegisterDto` gets an optional `token` (text of at most 128 characters).
    - With a token and the verification on: look the token up by hash, end and email first, and refuse it before hashing, so a wrong one costs no expensive work. Then hash the password. Then in one `UnitOfWork`: delete the row and continue only if exactly one was deleted, delete the other links of the email, create the account, start the session.
    - One answer for an unknown, used or expired token and for one of another email: 400 "This link no longer works. Ask for a new one."
    - A refused password does not use up the link. If the account was made in the meantime, the answer is 409 as today: whoever has the link owns the mailbox.
    - Without a token nothing changes yet; P2-3 closes that way when the verification is on. With the verification off, a token is ignored.
    - Security events `registered` as today, and `registration failed` for a link that is refused.
  - Files: about 12; `server/src/auth/` (`register.dto.ts`, `auth.service.ts` or a service of its own, controller, module), `server/src/registration-links/` (service), `server/test/` (`registration-link`, `auth`), `docs/how-it-works.md`, `docs/security/asvs.md` (V6.5.1), generated API types
  - Ref: `server/src/auth/reset-password.service.ts`; the race tests in `server/test/password-reset.e2e-spec.ts`
  - Test: take the token from a caught mail and send it to `register` with the same email and a password: 201 with an access token. Send it again: 400. Try a new link with another email: 400
  - Verify: e2e tests for the above; an expired token; two requests at once with one token, where one wins; two links for one email used at once, which make one account; a second link that dies with the first; a common or short password gives 400 and the link still works; nothing is stored and the link still works when starting the session fails; no token, password or email in the logs

**Exit:** the whole registration by link works through the API; every refused case has a test; `registration-link` does not tell whether an account exists; the password reset works as before, with the daily number of D-7; `npm run deploy:check` passes; the API does not start with the verification on and mail off.

## 5. Phase 2 — Registration in the browser

- [x] **P2-1 — The page to choose a password with the link**
  - Do:
    - `/complete-registration`, outside both `Authenticated` and `Unauthenticated`, like `/reset-password`.
    - Read the token and the email from the part after `#` once, keep them in memory, and remove them from the address and the history at once with `replace`. Move the part that does this out of `ResetPasswordPage.tsx` and use it for both pages.
    - Nothing is sent until the user submits, because mail scanners open links.
    - Show "Create the account for <email>", with the email as text in a read-only field with `autocomplete="username"`, and one field for the password with the rules and the hint that the other pages have.
    - After 201 the user is logged in and sees the start page. If somebody else was logged in in this browser, their other tabs show the login page first, so no tab mixes two accounts.
    - A 400 for the link, or a link without a token or an email, shows a link to `/register`. A 409 shows the message with a link to `/login`.
  - Files: about 12; `client/src/features/auth/` (page, form, the shared part, `ResetPasswordPage.tsx`, `ResetLinkProblem.tsx`, `schemas.ts`, new `registration.test.tsx`), `client/src/app/routes.ts`, `client/src/lib/session.ts`, `client/src/test-support/fake-browser.ts`, `docs/how-it-works.md`
  - Ref: `ResetPasswordPage.tsx`, `ResetPassword.tsx`, `ResetPasswordForm.tsx`
  - Test: ask for a link in the API documentation, as in P1-2, and open it from the caught mail: the address shows neither token nor email, and the page names the email. Choose a password: you are logged in. Open the link again and choose a password: it no longer works. Repeat it while another account is logged in in a second tab
  - Verify: tests for the token and the email leaving the address and the history, no request before the submit, success with and without a session, a second tab, a refused password that leaves the form usable, a used link, a 409, and links without a token or an email. The tests of the reset page still pass

- [x] **P2-2 — Ask for the link on the registration page**
  - Do:
    - New `GET /api/auth/registration`, `@Public()` and `no-store`, answers `{ "method": "link" | "password" | "closed" }`, as in §1. An enum, not two booleans.
    - `/register` asks for it first. `link`: a form with only the email, then "If this email can be used, a mail is on its way", with "Send again" after 60 seconds, at most twice, and "Use another email". `password`: the form of today. `closed`: "Registration is closed", and no form. If the server cannot be reached: a clear error and "Try again".
    - The text after the request is the same for everybody. It never says that the email has an account or that sending failed.
    - Make `ResetLinkSent.tsx` and `ForgotPasswordForm.tsx` usable for both kinds of link instead of copying them. The pages give them the texts and the function that sends.
    - Set `EMAIL_VERIFICATION_ENABLED=true` in `e2e/serve.js`. The helper `register` in `e2e/test.js` goes the new way: email, link from the caught mail, password. Move `linkMailedTo` there from `password-reset.spec.js`. Each registration now needs 2 of the 10 password requests a minute that Nginx allows; `press` waits, so raise the time limits of the tests where needed, never the limit of Nginx.
  - Files: about 21; `server/src/auth/` (controller, response, service), `server/test/` (`login-required`, `registration-closed`, `registration-link`), `client/src/features/auth/` (`RegisterPage.tsx`, the two shared parts, `ForgotPasswordPage.tsx`, `schemas.ts`, tests), `client/src/lib/session.ts`, `client/src/test-support/fake-browser.ts`, `e2e/` (`serve.js`, `test.js`, `password-reset.spec.js`, `login.spec.js`, `todos.spec.js`), `docs/how-it-works.md`, `README.md`, generated API types
  - Ref: `ForgotPasswordPage.tsx`, `ResetLinkSent.tsx`
  - Test: with mail and the verification on, register from the login page to the start page, with the mail from `npm run mail:catch`. Try it with an email that has an account: the page says the same, and the mail says that you have one. Set `EMAIL_VERIFICATION_ENABLED=false` in your own `.env`, leave mail on, and restart: the page has both fields again, and "Forgot your password?" still sends a mail. Set `REGISTRATION_ENABLED=false`: the page says that it is closed
  - Verify: tests in `registration.test.tsx` with fake timers for the three methods, an unreachable server, the message, the countdown, the end after three requests, another email, an invalid email and 429; e2e tests for the answers of the new route, with mail on and off when the verification is off; `npm run test:browser` passes twice in a row

- [x] **P2-3 — With the verification on, no account without a link**
  - Do:
    - When the verification is on, `register` without a token answers 400 "This link no longer works. Ask for a new one.", before the password is hashed. When it is off, nothing changes.
    - A browser test for the whole way: ask for a link, open it, choose a password, log out and in. It also tries `register` without a token, and finds no token or email in the logs of Nginx and the API.
    - Records: in `decisions.md`, the row "registration" of the ways to a session, the text about a taken email, and "Known limits" of §1 where they fit; in `asvs.md`, check V6.2, V6.3, V6.5, V6.6 and V7.6 again; in `how-it-works.md`, the part "Registration".
  - Files: about 9; `server/src/auth/` (service), `server/test/` (`registration-link`, `csrf`), `e2e/registration.spec.js`, `e2e/test.js`, `docs/` (3)
  - Test: with the verification on, send `register` with an email and a password but no token in the API documentation: 400, and no account
  - Verify: e2e tests for a missing, `null` and empty token with the verification on, that no account and no session is made, and that registration still works with it off, with mail on and off; `npm run test:browser` passes twice in a row. Remove the check once by hand: the tests fail

**Exit:** the gate is green; with the verification on, an account can only be made with a link from its mailbox; with it off, registration works as before; the token is never in a request address, a log or browser storage; `npm run deploy:check` passes.

## 6. Phase 3 — Guides and the real server

- [x] **P3-1 — Guides**
  - Do:
    - `deploy/docs/mail.md`: the new setting and the table of §1, how to turn the verification on and off, and in which order: mail first. Turning mail off means turning the verification off too, or the API does not start; the test of step 5 creates an account too; the events in the log; the daily numbers.
    - `deploy-app.md` and `simple-deploy.md`, at `REGISTRATION_ENABLED`: with open registration, turn mail and the verification on, or anybody can use the address of another person. The first account on a new server is made before mail works, so it is not checked; that is fine for your own.
    - Existing servers: add `EMAIL_VERIFICATION_ENABLED=false` to `api.env` **before** the release, or the new API does not start and `release.sh` switches back. Then copy the changed `app-20-https.conf` again, or `registration-link` only has the wide limit of `/api/`. After the release, a page that was open before must be loaded again to register.
    - `README.md` and `.env.example`: which settings belong together. `docs/rotate-secrets.md` and `docs/remove-todos.md` only if they say something that is no longer true.
  - Files: about 7; `deploy/docs/` (`mail.md`, `deploy-app.md`, `simple-deploy.md`, `reference.md`), `README.md`, `.env.example`, `docs/how-it-works.md`
  - Test: read `deploy/docs/mail.md` as if you had never set up mail
  - Verify: `npm run format:check` passes; every link and anchor in the changed guides exists; `npm run project:setup` still works in a copy of the repo

- [x] **P3-2 — OWNER: register with real mail on a server**
  - Do: run `npm run deploy:check` and continue only when it passes. Then deploy as `deploy/docs/deploy-app.md` says, copy `app-20-https.conf` as in P3-1, reload Nginx, set `EMAIL_VERIFICATION_ENABLED=true` and restart the API
  - Files: none in the repo, except corrections to the guides
  - Test: register with an address at two different mail services: the mail arrives within a minute, outside spam. Register again with the same address: the mail says that you have an account. Reset the password of one of them: that still works
    Then set the verification to `false` and restart: the page has both fields again, and the reset still works. Turn it on again
  - Verify: the log has `registration link requested` and `registered` without an email address; an account from before the release can still log in

- [x] **P3-3 — Update the TODO list**
  - Do: in `.plan/TODO_list.md`, set "Email verification" to `Done` with the date. Look through the other rows for text that is no longer true, such as "Change the email address", which can now use the same kind of link. Ask the owner which backlog items of §9 become rows with `Pending`
  - Files: 1; `.plan/TODO_list.md`
  - Test: read the list
  - Verify: `grep 'Email verification' .plan/TODO_list.md` shows `Done` and a date, and no row links to this plan as `Planned` or `In progress`

**Exit:** new accounts on the server are checked with real mail; accounts from before still work; the guides are enough to repeat it; the TODO list is up to date.

## 7. Guardrails

- Never log, print or commit a token, a link, a password or an email address, and never store a token or link, only the hash.
- Never put the token or the email in a path or a query string of the page; only after `#`, and in the body of `register`.
- Never make `registration-link` answer differently, or later, for an email that has an account.
- Never create an account, a session or a user row before the link was used, when the verification is on.
- Never build a link from `Host`, `Origin` or another part of the request, and never put text from the request in a mail, except the address in the link.
- Never start with the verification on and mail off, and never fall back to registration without a check because a mail could not be sent.
- Never open the CSP, the Nginx limits, the systemd limits or the guards for this feature.
- Do not change `.env` or `.env.test`. Tests set mail through `AppConfig` and use a fake provider; no test ever contacts the real one.
- Never point the e2e tests at a database whose name does not end in `_test`.
- The migration only adds a table, so the release before still works with it.
- Only `node:crypto` makes and hashes tokens, and only `password-hasher.ts` hashes passwords.

## 8. Traceability

| ID | Requirement | Tasks |
|----|-------------|-------|
| TODO "Email verification" | nobody can use the address of another person | all; P2-3 closes the old way, P3-3 updates the list |
| Known limit of the password reset plan | emails are not verified | P1-3, P2-3; stays for old accounts and with the verification off |
| Known limit of the password reset plan | registration says when an email has an account | P1-2, P2-3; stays with the verification off |
| ASVS 1.3.11 | no mail injection | P1-2 |
| ASVS 6.3.1 | limits against automation and guessing | P1-2 |
| ASVS 6.3.8 (level 3) | do not reveal accounts, now also at registration | P1-2, P2-3 |
| ASVS 6.5.1 | a link works once | P1-3 |
| ASVS 6.5.2, 6.5.3, 6.5.4 | random, long and stored as a hash | P1-2 |
| ASVS 6.5.5 | a link expires, D-4 | P1-2, P1-3 |
| ASVS 6.6.3 | limits against guessing | P1-2 |
| ASVS 14.2.1 | no secrets in addresses | P1-2, P2-1, P2-3 |

## 9. Backlog

| Item | Why later |
|------|-----------|
| Check accounts that exist already | D-3; needs a column in `users` and a limited login |
| A CAPTCHA or similar for the registration page | only when somebody misuses the mails; most services need another site in the CSP |
| Only allow certain mail domains, for a company app | a project can add it to the DTO in one line |
| Invite users by mail while registration is closed | can use the same table and page; needs somebody with the right to invite |
| Change the email address | the TODO list has it; it can use the same kind of link |

## 10. Progress log

| Date | Phase | Task | Note |
|------|-------|------|------|
| 2026-12-29 | none | none | Plan created. The owner chose: the link before the password, registration as today without mail, and no check of old accounts. |
| 2026-12-29 | none | none | Revised by the owner's wish: `EMAIL_VERIFICATION_ENABLED` turns the verification on by itself (D-10). With mail on and the verification off, registration works as today; the verification without mail is refused at the start. New task P1-1 for the setting; the two tasks after it moved to P1-2 and P1-3. |
| 2026-12-29 | none | none | The owner took the defaults of D-4 to D-9 and D-11. |
| 2026-12-29 | 1 | P1-1 | Approved: the setting `EMAIL_VERIFICATION_ENABLED`, required in production and `false` elsewhere, and refused at the start without mail. 16 config tests added. Unit 262 + 137, e2e 218, browser 6, and the checks of nginx, pm2, mysql and release pass. |
| 2026-12-29 | none | none | By the owner's wish, the deployment checks run only when a phase closes, not in every task. |
| 2026-12-29 | 1 | P1-2 | Approved: `POST /api/auth/registration-link`, the table `registration_links` with its cleanup, and the two mails. The password reset and the registration share `link-requests.ts` and `link-limits.ts`; resets have 40 mails a day with the verification on and 80 without. 29 e2e tests added. Unit 262 + 137, e2e 247, browser 6. |
| 2026-12-29 | 1 | P1-3 | Approved: `register` takes the token of a link, creates the account and uses up all links of the email. The links of the email are locked first, so two of them used at once cannot end in a deadlock. 15 e2e tests added. Unit 262 + 137, e2e 262, browser 6. Phase close: `npm run deploy:check` passed all 6 parts. |
| 2026-12-29 | 2 | P2-1 | Approved: page `/complete-registration`, which shares the reading of the link with the reset page. Other tabs of somebody else are logged out, and a tab that waits to renew its login no longer sends its request as the new user. 19 page tests added. Unit 262 + 156, e2e 262, browser 6. |
| 2026-12-29 | 2 | P2-2 | Approved: `GET /api/auth/registration`, and `/register` in the three forms link, password and closed. The page of the password reset and this one share `LinkRequest.tsx`. The browser tests register with a link now. 5 e2e and 9 page tests added. Unit 262 + 165, e2e 267, browser 6 (twice). |
| 2026-12-29 | 2 | P2-3 | Approved: with the verification on, `register` without a link answers 400 and makes no account. Browser tests for the whole way and for the refusal. 4 e2e and 2 browser tests added. Unit 262 + 165, e2e 271, browser 8 (twice). Phase close: `npm run deploy:check` passed all 6 parts. |
| 2026-12-29 | 3 | P3-1 | Approved: the guides for the server say how to update, turn the verification on and off, and what the log shows. The command that adds the route to Nginx was tried on the current file and on the one before this plan. No broken link in 88; `project:setup` works in a copy. |
| 2026-12-29 | 3 | P3-2 | Approved: `npm run deploy:check` passed all 6 parts; the owner confirmed the steps with real mail on the server. |
| 2026-12-29 | 3 | P3-3 | TODO list updated. The owner chose three backlog items as new rows: CAPTCHA, only certain mail domains, invitations. Not chosen: checking accounts that exist already. Reviewed in the pull request. |
