# Security decisions

The rules that this template follows. A project made from it should read them once, change what does not fit, and keep this file in step with the code. [asvs.md](asvs.md) refers to it.

## Input

The server checks all input; the browser only helps the user. A field that is not listed is refused, and so is a query parameter that is sent twice. The answer is 400 with the name of the field.

| Input             | Rule                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| email             | a valid address of at most 254 characters; spaces around it are removed, and it is stored lowercase       |
| password at login | text of at most 128 characters                                                                            |
| new password      | 12 to 128 characters, any kind, not common and not mostly the name of the app; never changed or shortened |
| title of a todo   | 1 to 200 characters, without spaces around it                                                             |
| `done`            | `true` or `false`                                                                                         |
| ID in an address  | a whole number                                                                                            |
| `limit`           | a whole number from 1 to 100                                                                              |
| `cursor`          | only what the API gave as `nextCursor`                                                                    |
| file              | JPEG, PNG, WebP or PDF, at most 10 MB; see [Files](#files)                                                |
| name of a file    | 1 to 255 characters; a path, control characters and those that turn the direction of the text are removed |

**Combined rules:** when a user changes the password, the new one must differ from the current one. After a reset link this is not checked: the user does not know the current one, and the answer would tell a stranger something about it. No other fields depend on each other. When you add some, such as a start and an end date, write the rule here and check it on the server.

## Limits

| What                           | Limit                                                                   | Where                                                                           |
| ------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| failed logins                  | 5 per account and 20 per client, then growing delays                    | `server/src/auth/login-limits.ts`                                               |
| password requests              | 10 a minute per client                                                  | `deploy/nginx/conf.d/app-00-limits.conf`                                        |
| requests for a link by email   | 20 an hour per client; apart for a new password and for registration    | `server/src/auth/link-limits.ts`                                                |
| mails with a reset link        | 3 an hour per account; 80 a day in total, or 40 with email verification | the same file                                                                   |
| mails for a registration       | 3 an hour per email, 40 a day in total                                  | the same file                                                                   |
| all mails                      | 100 a day on Resend's free plan                                         | your account at Resend                                                          |
| API requests                   | 10 a second and 300 a minute per client                                 | `deploy/nginx/conf.d/app-00-limits.conf`, `server/src/http/hardening.ts`        |
| size of a request              | 16 KB                                                                   | `server/src/http/hardening.ts`                                                  |
| time for a request             | 30 seconds                                                              | `server/src/http/hardening.ts`                                                  |
| rows in one answer             | 100                                                                     | `server/src/http/paging.ts`                                                     |
| size of an upload              | 10 MB, on this route only                                               | `server/src/files/file-limits.ts`, `deploy/nginx/snippets/app-files.conf`       |
| files per user                 | 200 MB and 1,000 files                                                  | `server/src/files/file-limits.ts`                                               |
| files in total                 | no upload while less than 1 GB would stay free on the disk              | the same file                                                                   |
| uploads and downloads          | 30 a minute and 5 at a time per client                                  | `deploy/nginx/conf.d/app-05-files.conf`, `deploy/nginx/snippets/app-files.conf` |
| todos per user, users in total | none; add one when a project needs it                                   |                                                                                 |

**Expensive work.** Hashing a password takes about 20 MB of memory and much more processor time than any other request. It happens at registration, login, a password change and a reset with a link that works, which is why those have the strictest limits. Everything else is a short query with an index, or a file that is read or written in small parts. Work that takes longer than a few seconds, such as an export, should not run inside a request.

## Login

There are three ways to a session, and no others:

| Way                  | Strength                                                    | Controls                                                                                       |
| -------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| registration         | a new password, and with email verification a link by email | can be turned off; the rules for new passwords; request limits; the limits for links           |
| login                | a password                                                  | login limits per account and client; the same answer for a wrong password and an unknown email |
| a temporary password | set on the server                                           | works for 24 hours, and must be replaced before anything else; the same limits as a login      |

The e2e test in `server/test/login-required.e2e-spec.ts` fails when another route answers without a login. There is no second factor; see the exceptions in [asvs.md](asvs.md).

**Words that make a password easy to guess** are in `server/src/auth/context-words.ts`: the name of the app and words like "password" and "admin". A new password is refused when fewer than 8 letters and digits are left without them. Add your company and product names there.

**A reset link** works for 10 minutes and gives no session. `forgot-password` answers the same for every email, before it looks for the account, and never says that a mail could not be sent. The link goes to the stored address and is built from `APP_ORIGIN`, never from the request. It works once, and using it ends the other links of the account. So does every other password change, and ending the sessions from the server. Several links work side by side until then, so nobody can break the link of somebody else by asking for a new one. After a reset the owner gets a mail about it. The token is after `#`, so it reaches no access log; the page takes it out of the address and the history at once and never stores it. Only with email verification off does registration say that an email already has an account.

**A registration link** goes out when `EMAIL_VERIFICATION_ENABLED` is `true`. `registration-link` follows the same rules: one answer for every email, before it looks for an account, and nothing about a mail that could not be sent. Only the mailbox learns more: it gets a link, or a mail that says that there is an account already. The mails have no text from the request except the address. Registration has its own number of mails a day, because it writes to any address that somebody types: with one number for both, a stranger could use it up, and nobody could reset a password.

With the setting on, there is no account without a link. The link comes before the password, so nobody can prepare an account with a password of their own for the address of somebody else. The server compares the email with the one the link was sent to, and the page names it, so nobody can pass on a link for their own mailbox unnoticed. With the setting off, nobody checks an address. Turning it on does not check the accounts that exist already; the owner of the mailbox can take one over with a reset link.

What stays: anybody can make the app send a mail to any address, at most 3 an hour. Somebody with several addresses can use up the 40 registration mails of a day; new users then wait until the next UTC day, and password resets still work.

**No lockout.** Failed logins only cause delays, of at most a minute per account, and an address that the owner used in the last 30 days has its own count. So nobody can lock somebody else out.

## Sessions

| Rule                             | Value                                                                    |
| -------------------------------- | ------------------------------------------------------------------------ |
| without use                      | ends after 7 days                                                        |
| at most                          | 30 days, however often it is used                                        |
| access token                     | 10 minutes; also the time that one keeps working after the session ended |
| sessions per account             | no limit, so that a login never ends one on another device               |
| one browser                      | one session: a new login ends the one before                             |
| a changed password               | ends all other sessions and the open reset links                         |
| a password set with a reset link | ends all sessions, also in this browser                                  |
| a password set on the server     | ends all sessions and the open reset links                               |
| an old refresh token             | ends its session, because it may be stolen                               |

**Why so long?** NIST SP 800-63B advises a new login after at most 30 days for a login with one factor, which is what the template has. An app with sensitive data should use shorter times, such as 1 hour without use and 24 hours at most, together with a second factor. Both times are in `server/src/sessions/session-expiry.ts`.

## Access

There are no roles. Everybody who is logged in has the same rights, over their own data only.

| What                          | Who                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------- |
| health checks                 | everybody                                                                     |
| register, log in, refresh     | everybody; `refresh` needs the session cookie                                 |
| choose a password with a link | whoever has a link that works                                                 |
| ask for a reset link          | everybody; it goes to the address of the account                              |
| ask for a registration link   | everybody, while registration is open; it goes to the address that was typed  |
| log out, change the password  | the logged-in user, also with a temporary password                            |
| own account (`me`)            | the logged-in user                                                            |
| todos                         | the user they belong to; those of others answer 404, as if they did not exist |
| files                         | the user they belong to; those of others answer 404, as if they did not exist |
| set a password, end sessions  | somebody with access to the server                                            |
| read the mails that were sent | whoever can log in to your account at Resend; so use a second factor there    |

| Field                                   | Read     | Write                                          |
| --------------------------------------- | -------- | ---------------------------------------------- |
| todo: `title`                           | its user | its user, when adding it                       |
| todo: `done`                            | its user | its user                                       |
| todo: `id`, `createdAt`                 | its user | nobody; the server sets them                   |
| todo: the user it belongs to            | nobody   | nobody; it comes from the login                |
| file: `name`, content                   | its user | its user, when uploading it                    |
| file: `id`, `type`, `size`, `createdAt` | its user | nobody; the server sets them                   |
| file: its user, its name on the disk    | nobody   | nobody; the server sets them                   |
| account: `id`, `email`, `createdAt`     | its user | nobody after the registration                  |
| account: password hash                  | nobody   | through a password change or a reset link only |
| `created_by`, `updated_by`              | nobody   | nobody; the server sets them                   |

## Files

Users upload files on the page "Files". Only their owner can reach them.

- **The content decides.** The extension and the first bytes must fit each other and one of the types in `server/src/files/file-types.ts`. The type that the browser sends is ignored. This keeps out HTML and SVG, which can hold scripts. It does not prove that a file is harmless or complete. Before you add a type, think about what opens it; office files can hold macros, and archives can unpack to a huge size.
- **The name on the disk is random.** No path is ever built from something that a user sent. The name of the user is only in the database, and is never logged.
- **A file is always a download,** with the type from the database, `Content-Disposition: attachment` and `nosniff`, so a browser never runs one under the address of the app. The page fetches it with the access token, which is never in an address.
- **Nginx never serves the folder.** `UPLOAD_DIR` is outside the page and the releases, and only the API checks who may have a file.
- **The size limit is in two places.** Nginx takes 11 MB on this route and 64 KB everywhere else, and the API takes 10 MB. Raise both, and keep the one of Nginx higher. The upload goes to the disk while it arrives, not into memory.
- **Nothing stays behind.** A refused or broken upload is deleted at once. Every hour, the API deletes files that have had no row in the database for at least an hour, such as those of a deleted user. It only touches names that it made itself. So never use one `UPLOAD_DIR` for two apps or two databases: each would delete the files of the other.
- **There is no virus scan.** Users only get back their own files. Add one, such as ClamAV, before users can share files.
- **Pictures keep what the camera wrote into them,** such as the place. Remove that before users can share pictures.

Files stay until their user deletes them, and in the backups for 5 more days. The security log has `upload refused` with the user ID and `type`, `size` or `space`. The error `request failed` with status 507 means that the disk is nearly full: nobody can upload until there is space.

## Keys

Only `jose`, `@node-rs/argon2`, Node.js, OpenSSL and GPG do cryptography. Nobody writes their own.

| Key or secret                            | Algorithm                          | Used for                                       | Who has it                       | Replace it                                                                 |
| ---------------------------------------- | ---------------------------------- | ---------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------- |
| `ACCESS_TOKEN_KEY`                       | HMAC-SHA-256, 256 bits             | signing access tokens; nothing else            | the API                          | every year and after a leak; see [rotate-secrets.md](../rotate-secrets.md) |
| session tokens                           | 256 random bits, stored as SHA-256 | recognizing a session                          | the user's browser               | by themselves, at every refresh                                            |
| tokens in reset links                    | 256 random bits, stored as SHA-256 | choosing a new password                        | the user's mailbox               | by themselves, after 10 minutes                                            |
| password hashes                          | Argon2id, 19 MiB, 2 rounds         | checking passwords; they cannot be turned back | the database                     | with the password                                                          |
| `MAIL_API_TOKEN`, the key of Resend      | made by Resend                     | sending mails; it may do nothing else          | the API and Resend               | every year and after a leak; see [rotate-secrets.md](../rotate-secrets.md) |
| tokens in registration links             | 256 random bits, stored as SHA-256 | creating an account for one email              | the mailbox of that email        | by themselves, after 10 minutes                                            |
| TLS certificate and its key              | chosen by certbot                  | HTTPS                                          | Nginx                            | by certbot, before the certificate ends                                    |
| backup key pair                          | GPG's default, with AES            | reading backups                                | public: the server; private: you | after a leak; keep the old one as long as its backups                      |
| password of `app` and of `app_migration` | made by MySQL                      | the API's queries, and the migrations          | the API; root                    | every year and after a leak; see [rotate-secrets.md](../rotate-secrets.md) |

Make a key where it is used, never send one by mail or chat, and never use one key for two things or two servers. A project that must resist a new attack on an algorithm can change it in one place: `server/src/auth/access-tokens.ts`, `server/src/auth/password-hasher.ts` or `deploy/nginx/snippets/app-hardening.conf`.

## Connections

| From         | To                                   | How                                                    |
| ------------ | ------------------------------------ | ------------------------------------------------------ |
| the internet | Nginx                                | HTTPS; port 80 only redirects pages and serves certbot |
| Nginx        | the API                              | HTTP inside the server, `127.0.0.1:3010`               |
| the API      | Nginx, for mails                     | HTTP inside the server, `127.0.0.1:3011`               |
| Nginx        | `api.resend.com`, for mails          | HTTPS with a checked certificate and name              |
| the API      | MySQL                                | the local socket, or TLS with a checked certificate    |
| certbot      | Let's Encrypt                        | HTTPS                                                  |
| the server   | Ubuntu, NodeSource and npm           | HTTPS, or signed packages; for updates and releases    |
| the backup   | your storage service, if you set one | HTTPS, through `rclone`                                |
| you          | the server                           | SSH with a key                                         |

The API itself connects to nothing outside the server, and systemd blocks it. Its mails go through Nginx, which passes on one path to one host and nothing else; in production the API refuses to start with a mail address outside the server. Someone who takes over the API can therefore still send mails, also with data in them, but cannot reach another site. Users cannot give an address that the server then opens.

## Data

| Level    | Data                                           | Protection                                                                                                            |
| -------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| secret   | passwords, tokens, keys                        | never logged or put in an address; stored only as a hash, or in a file that few can read; `[redacted]` in log objects |
| personal | emails, todos, the times of the account        | HTTPS and `no-store`; only for its user; not logged; backups encrypted                                                |
| personal | files and their names                          | the same; on the disk only the user of the API can read them                                                          |
| internal | client addresses, user IDs, logs, stack traces | only for administrators; deleted after 14 days; never in an answer to another user                                    |
| public   | the page and its files                         | `nosniff` and fixed names                                                                                             |

An access token is signed, not encrypted: everybody who has one can read the user ID in it. So put nothing else in it.

**Resend stores every mail,** with the address and the link, in the United States for 30 days. The region of the domain there only changes where mails are sent from. The link is dead after 10 minutes, but the address is personal data. So a project under the GDPR has to check Resend's data processing agreement and name Resend in its privacy notice, or choose a provider in the EU; [`deploy/docs/mail.md`](../../deploy/docs/mail.md#use-another-mail-service) says what to change. Nothing else goes there: a mail has no name, no password and no todos.

**Emails without an account.** Asking for a registration link stores the email before there is an account. It is deleted with the expired link, after 10 minutes and at most an hour. A backup from that time has it for 14 days.

**Retention.** Accounts and todos stay until they are deleted, ended sessions and expired reset links for at most an hour, backups for 14 days. Deleting a user deletes their todos and sessions; the backups forget them 14 days later, and Resend 30 days after the last mail. There is no button for it yet. The database files are not encrypted on the disk; choose a server with an encrypted disk if your data needs it, and check which privacy laws apply to your project.

## Logs

| Log                               | What it holds                                                          | Format | Who can read it                   | Kept             |
| --------------------------------- | ---------------------------------------------------------------------- | ------ | --------------------------------- | ---------------- |
| the API: `/var/lib/app/.pm2/logs` | one line per request, security events (`"context":"Security"`), errors | JSON   | root and `app`                    | 14 days          |
| PM2: `/var/lib/app/.pm2/pm2.log`  | starts, stops and crashes                                              | text   | root and `app`                    | 14 days          |
| Nginx: `/var/log/nginx`           | one line per request, limited requests, errors                         | text   | root and `adm`                    | 14 days          |
| MySQL: `/var/log/mysql/error.log` | starts, errors                                                         | text   | root, `mysql` and `adm`           | Ubuntu's setting |
| systemd: `journalctl`             | backups, SSH logins, fail2ban, updates                                 | text   | root, `adm` and `systemd-journal` | Ubuntu's setting |

The app writes to no other place. Nginx has no line for a mail that it passes on, only for a connection that failed; the API logs `mail given up` with the kind of mail and the reason, never the address, the text or the link. An API line has the time in UTC, the request ID, the method, path, client address and status; a security event has the user ID instead of the email. It never has a header, body, query string, password or token.

Use the logs to look into a problem: `X-Request-Id` in an answer leads to its lines. Many `login failed` or `login limited` events mean that somebody is guessing passwords, and `refresh token reused` can mean a stolen cookie. Many `password reset limited` or `registration link limited` events mean that somebody asks for links again and again, and `mail given up` that users get none.

## Updates

Dependabot proposes updates every week, and security updates at once. `npm audit` runs in CI for the packages used in production, and Ubuntu installs its security updates by itself.

| What                                             | Update within             |
| ------------------------------------------------ | ------------------------- |
| a hole that is being attacked, or rated critical | 2 days                    |
| rated high                                       | 7 days                    |
| rated moderate                                   | 30 days                   |
| rated low, and all other updates                 | 90 days                   |
| Node.js and MySQL                                | before their support ends |

The time starts when a fixed version exists. If there is none, turn the feature off or write down here why it is not a risk. Packages come from the npm registry only, and `package-lock.json` lists each one with its checksum.
