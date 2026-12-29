# ASVS self-assessment

This compares the template with the OWASP Application Security Verification Standard [ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0), Levels 1 and 2. We did it ourselves; it is not a certification.

| Result                     | Number  |
| -------------------------- | ------- |
| Met                        | 173     |
| Not applicable             | 69      |
| Exception, with the reason | 11      |
| **Total**                  | **253** |

The topics are short names; the full text of each requirement is in the standard. The files prove the claim: a test where there is one, otherwise the code or the document. "Not applicable" means that the template does not have the feature. **Check those rows again when you add one**, such as mail or a login through another service.

## Exceptions

Decide for each project if you accept these:

- **V3.3.3 Cookies: \__Host- prefix**
- **V5.4.3 Virus scan**
- **V6.3.3 Second factor**
- **V7.4.1 Logout ends the session**
- **V7.5.2 Users see and end their sessions**
- **V12.3.1 Encryption for all connections**
- **V12.3.3 TLS between internal HTTP services**
- **V13.2.1 No fixed passwords between parts**
- **V13.3.1 Key vault**
- **V16.4.2 Logs cannot be changed**
- **V16.4.3 Logs on another system**

## V1 Encoding and Sanitization

| ID      | Level | Topic                              | Result         | Why or where                                                                                                                             |
| ------- | ----- | ---------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| V1.1.1  | 2     | Decode input once                  | Met            | Express decodes the URL and JSON once, before validation; nothing decodes again. `server/src/app-setup.ts`                               |
| V1.1.2  | 2     | Encode output last                 | Met            | React and the JSON answer encode when they write. `client/src/features/todos/TodoItem.tsx`                                               |
| V1.2.1  | 1     | Encode for HTML and headers        | Met            | React escapes all text; raw HTML is a lint error. `eslint.config.js`, `e2e/todos.spec.js`                                                |
| V1.2.2  | 1     | Build URLs safely                  | Met            | The page only calls fixed paths with number IDs and an encoded cursor, and shows no links from users. `client/src/features/todos/api.ts` |
| V1.2.3  | 1     | Build JavaScript and JSON safely   | Met            | JSON only through `JSON.stringify` and Express; no script is built. `client/src/lib/http.ts`                                             |
| V1.2.4  | 1     | No SQL injection                   | Met            | TypeORM sends every value as a parameter. `server/src/todos/mysql-todo-store.ts`                                                         |
| V1.2.5  | 1     | No OS command injection            | Met            | The API starts no other programs. The deployment scripts check names before they use them. `deploy/backup/restore.sh`                    |
| V1.2.6  | 2     | LDAP injection                     | Not applicable | No LDAP                                                                                                                                  |
| V1.2.7  | 2     | XPath injection                    | Not applicable | No XML                                                                                                                                   |
| V1.2.8  | 2     | LaTeX injection                    | Not applicable | No LaTeX                                                                                                                                 |
| V1.2.9  | 2     | Escape regular expressions         | Met            | No regular expression is built from input                                                                                                |
| V1.3.1  | 1     | Clean HTML from editors            | Not applicable | Users cannot enter HTML; it is shown as text                                                                                             |
| V1.3.2  | 1     | No eval                            | Met            | Lint forbids it, and the CSP blocks it. `eslint.config.js`, `e2e/csp.spec.js`                                                            |
| V1.3.3  | 2     | Clean input for dangerous contexts | Met            | Input reaches only SQL parameters and JSON, with a length limit per field. `server/src/todos/dto/create-todo.dto.ts`                     |
| V1.3.4  | 2     | Clean SVG                          | Not applicable | SVG files are refused                                                                                                                    |
| V1.3.5  | 2     | Clean Markdown and style sheets    | Not applicable | Text is shown as it is                                                                                                                   |
| V1.3.6  | 2     | No SSRF                            | Not applicable | The API makes no HTTP requests                                                                                                           |
| V1.3.7  | 2     | Template injection                 | Not applicable | No templates on the server                                                                                                               |
| V1.3.8  | 2     | JNDI injection                     | Not applicable | No Java                                                                                                                                  |
| V1.3.9  | 2     | Memcache injection                 | Not applicable | No memcache                                                                                                                              |
| V1.3.10 | 2     | Format strings                     | Met            | Input is never used as a format; log lines are JSON objects. `server/src/logging/logger.ts`                                              |
| V1.3.11 | 2     | Mail injection                     | Met            | The mail service gets JSON with one recipient. `server/src/mail/resend-api.spec.ts`                                                      |
| V1.4.1  | 2     | Memory-safe strings                | Met            | JavaScript is memory-safe                                                                                                                |
| V1.4.2  | 2     | Integer overflow                   | Met            | IDs and limits are checked as whole numbers in a range. `server/src/http/paging.ts`                                                      |
| V1.4.3  | 2     | Release memory                     | Met            | JavaScript frees memory by itself                                                                                                        |
| V1.5.1  | 1     | Safe XML parsers                   | Not applicable | No XML                                                                                                                                   |
| V1.5.2  | 2     | Safe deserialization               | Met            | Only JSON, into classes that list each field. `server/src/app-setup.ts`                                                                  |

## V2 Validation and Business Logic

| ID     | Level | Topic                                  | Result         | Why or where                                                                                                                                                              |
| ------ | ----- | -------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V2.1.1 | 1     | Validation rules written down          | Met            | `docs/security/decisions.md`, part Input                                                                                                                                  |
| V2.1.2 | 2     | Rules for combined fields written down | Met            | `docs/security/decisions.md`, part Input                                                                                                                                  |
| V2.1.3 | 2     | Limits written down                    | Met            | `docs/security/decisions.md`, part Limits                                                                                                                                 |
| V2.2.1 | 1     | Validate input against rules           | Met            | Every body and query has a class with rules; unknown fields are refused. `server/src/app-setup.ts`, `server/test/todos.e2e-spec.ts`                                       |
| V2.2.2 | 1     | Validate on the server                 | Met            | The API checks everything again. `server/test/auth.e2e-spec.ts`                                                                                                           |
| V2.2.3 | 2     | Check combined fields                  | Met            | A new password must differ from the current one. `server/src/auth/auth.service.ts`                                                                                        |
| V2.3.1 | 1     | Steps in the right order               | Met            | A temporary password must be replaced before anything else. `server/src/auth/login.guard.ts`, `server/test/login-required.e2e-spec.ts`                                    |
| V2.3.2 | 2     | Enforce the documented limits          | Met            | Login, request and page size limits. `server/src/auth/login-limits.ts`, `server/src/http/hardening.ts`                                                                    |
| V2.3.3 | 2     | Transactions                           | Met            | `server/src/database/unit-of-work.ts`, `server/test/unit-of-work.e2e-spec.ts`                                                                                             |
| V2.3.4 | 2     | Lock limited goods                     | Not applicable | Nothing can be sold out or booked twice                                                                                                                                   |
| V2.4.1 | 2     | Limits against automation              | Met            | Per client in Nginx, and per client and account in the API. `deploy/nginx/conf.d/app-00-limits.conf`, `server/src/auth/login-limits.ts`, `server/src/auth/link-limits.ts` |

## V3 Web Frontend Security

| ID     | Level | Topic                            | Result         | Why or where                                                                                                                                                                                                                |
| ------ | ----- | -------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V3.2.1 | 1     | No content in the wrong context  | Met            | The API sends JSON with `nosniff` and a CSP, and files only as a download with a fixed type. `deploy/nginx/check.js`                                                                                                        |
| V3.2.2 | 1     | Show text as text                | Met            | React text nodes. `e2e/todos.spec.js`                                                                                                                                                                                       |
| V3.3.1 | 1     | Cookies: Secure and a prefix     | Met            | `__Secure-refresh`. `server/src/auth/refresh-cookie.ts`, `e2e/login.spec.js`                                                                                                                                                |
| V3.3.2 | 2     | Cookies: SameSite                | Met            | `Strict`. `e2e/login.spec.js`                                                                                                                                                                                               |
| V3.3.3 | 2     | Cookies: __Host- prefix          | **Exception**  | That prefix needs the path `/`, so the session token would go along with every request. The cookie is limited to `/api/auth` instead and names no domain, so other hosts do not get it. `server/src/auth/refresh-cookie.ts` |
| V3.3.4 | 2     | Cookies: HttpOnly                | Met            | The refresh token is only ever in `Set-Cookie`. `e2e/login.spec.js`                                                                                                                                                         |
| V3.4.1 | 1     | HSTS                             | Met            | One year with subdomains, on every HTTPS answer. Browsers ignore it over HTTP, so the redirect has none. `deploy/nginx/snippets/app-security-headers.conf`                                                                  |
| V3.4.2 | 1     | CORS                             | Met            | Off: no answer has `Access-Control-Allow-Origin`. `server/src/app-setup.ts`                                                                                                                                                 |
| V3.4.3 | 2     | Content-Security-Policy          | Met            | `deploy/nginx/snippets/app-security-headers.conf`, `e2e/csp.spec.js`                                                                                                                                                        |
| V3.4.4 | 2     | nosniff                          | Met            | `deploy/nginx/check.js`                                                                                                                                                                                                     |
| V3.4.5 | 2     | Referrer-Policy                  | Met            | `deploy/nginx/check.js`                                                                                                                                                                                                     |
| V3.4.6 | 2     | frame-ancestors                  | Met            | `'none'` on every answer. `deploy/nginx/check.js`                                                                                                                                                                           |
| V3.5.1 | 1     | CSRF                             | Met            | `Origin` and `X-CSRF` on every endpoint that uses the cookie; the others need the access token in a header. `server/src/auth/same-origin.ts`, `server/test/csrf.e2e-spec.ts`                                                |
| V3.5.2 | 1     | No way around the CORS preflight | Met            | `X-CSRF` and `Authorization` always need one. `server/test/csrf.e2e-spec.ts`                                                                                                                                                |
| V3.5.3 | 1     | Right HTTP methods               | Met            | No GET changes anything. `server/src/auth/auth.controller.ts`, `server/src/todos/todos.controller.ts`                                                                                                                       |
| V3.5.4 | 2     | Own host name per app            | Met            | Nginx answers for one host name and serves one app. `deploy/nginx/conf.d/app-20-https.conf`                                                                                                                                 |
| V3.5.5 | 2     | Check postMessage                | Met            | The tabs use a `BroadcastChannel`, which only the same origin can reach, and accept one fixed text. `client/src/lib/session.ts`                                                                                             |
| V3.7.1 | 2     | No outdated browser technology   | Met            | React only. `client/package.json`                                                                                                                                                                                           |
| V3.7.2 | 2     | Redirects to other hosts         | Not applicable | The app never redirects to another host                                                                                                                                                                                     |

## V4 API and Web Service

| ID     | Level | Topic                         | Result         | Why or where                                                                                                                                                 |
| ------ | ----- | ----------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| V4.1.1 | 1     | Content-Type with charset     | Met            | `deploy/nginx/conf.d/app-20-https.conf`, `deploy/nginx/check.js`                                                                                             |
| V4.1.2 | 2     | Redirect only pages to HTTPS  | Met            | `/api/` gets 403 over HTTP. `deploy/nginx/conf.d/app-10-http.conf`, `deploy/nginx/check.js`                                                                  |
| V4.1.3 | 2     | Proxy headers cannot be faked | Met            | Nginx overwrites `X-Forwarded-For`, and the API trusts it from this machine only. `deploy/nginx/snippets/app-api-proxy.conf`, `server/src/http/http.spec.ts` |
| V4.2.1 | 2     | Request smuggling             | Met            | A request with both `Content-Length` and `Transfer-Encoding` gets 400. `deploy/nginx/check.js`                                                               |
| V4.3.1 | 2     | GraphQL limits                | Not applicable | No GraphQL                                                                                                                                                   |
| V4.3.2 | 2     | GraphQL introspection         | Not applicable | No GraphQL                                                                                                                                                   |
| V4.4.1 | 1     | WebSocket over TLS            | Not applicable | No WebSocket                                                                                                                                                 |
| V4.4.2 | 2     | WebSocket origin              | Not applicable | No WebSocket                                                                                                                                                 |
| V4.4.3 | 2     | WebSocket tokens              | Not applicable | No WebSocket                                                                                                                                                 |
| V4.4.4 | 2     | WebSocket login               | Not applicable | No WebSocket                                                                                                                                                 |

## V5 File Handling

| ID     | Level | Topic                   | Result         | Why or where                                                                                                                             |
| ------ | ----- | ----------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| V5.1.1 | 2     | Rules for uploads       | Met            | `docs/security/decisions.md`, part Files                                                                                                 |
| V5.2.1 | 1     | Size of uploads         | Met            | 10 MB per file and 200 MB per user; other bodies 16 KB. `server/src/files/file-limits.ts`, `server/test/files.e2e-spec.ts`               |
| V5.2.2 | 1     | Type of uploads         | Met            | The extension and the content must fit each other. `server/src/files/file-types.ts`                                                      |
| V5.2.3 | 2     | Compressed uploads      | Not applicable | Archives are refused                                                                                                                     |
| V5.3.1 | 1     | Uploads are not run     | Met            | Nginx never serves the folder; a file is only sent as a download. `server/src/files/files.controller.ts`                                 |
| V5.3.2 | 1     | File paths from input   | Met            | The server makes the name on the disk. `server/src/files/upload-folder.ts`                                                               |
| V5.4.1 | 2     | File names in downloads | Met            | The name is cleaned and sent as `attachment`. `server/src/files/file-name.ts`, `server/test/files.e2e-spec.ts`                           |
| V5.4.2 | 2     | Encode file names       | Met            | Express encodes it. `server/test/files.e2e-spec.ts`                                                                                      |
| V5.4.3 | 2     | Virus scan              | **Exception**  | No virus scan. Users only get back their own files; add a scan before they can share files, see `docs/security/decisions.md`, part Files |

## V6 Authentication

| ID      | Level | Topic                               | Result         | Why or where                                                                                                                                                                                            |
| ------- | ----- | ----------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V6.1.1  | 1     | Login limits written down           | Met            | `docs/how-it-works.md`, part Login limits                                                                                                                                                               |
| V6.1.2  | 2     | Words not to use in passwords       | Met            | `server/src/auth/context-words.ts`                                                                                                                                                                      |
| V6.1.3  | 2     | All ways to log in written down     | Met            | `docs/security/decisions.md`, part Login                                                                                                                                                                |
| V6.2.1  | 1     | At least 8 characters               | Met            | At least 12. `server/src/auth/dto/new-password.ts`                                                                                                                                                      |
| V6.2.2  | 1     | Users can change their password     | Met            | `client/src/features/auth/ChangePasswordPage.tsx`                                                                                                                                                       |
| V6.2.3  | 1     | A change needs the current password | Met            | `server/test/auth.e2e-spec.ts`                                                                                                                                                                          |
| V6.2.4  | 1     | Check common passwords              | Met            | 9,998 passwords. `server/src/auth/common-password.ts`                                                                                                                                                   |
| V6.2.5  | 1     | No rules for characters             | Met            | Only the length counts. `server/src/auth/dto/new-password.ts`                                                                                                                                           |
| V6.2.6  | 1     | Password fields are masked          | Met            | `client/src/features/auth/CredentialsForm.tsx`                                                                                                                                                          |
| V6.2.7  | 1     | Paste and password managers work    | Met            | Nothing blocks them, and `autocomplete` is set. `client/src/features/auth/CredentialsForm.tsx`, `client/src/features/auth/CompleteRegistrationForm.tsx`                                                 |
| V6.2.8  | 1     | Passwords are not changed           | Met            | Not trimmed or shortened. `server/test/auth.e2e-spec.ts`                                                                                                                                                |
| V6.2.9  | 2     | 64 characters are allowed           | Met            | Up to 128. `server/src/auth/dto/new-password.ts`                                                                                                                                                        |
| V6.2.10 | 2     | No forced regular change            | Met            | Only a temporary password must be replaced. `server/src/auth/auth.service.ts`                                                                                                                           |
| V6.2.11 | 2     | Use the list of words               | Met            | `server/src/auth/context-words.ts`, `server/src/auth/context-words.spec.ts`                                                                                                                             |
| V6.2.12 | 2     | Check breached passwords            | Met            | The list of common passwords comes from breaches. It does not ask an online service. `server/src/auth/common-passwords.txt`                                                                             |
| V6.3.1  | 1     | Protection against guessing         | Met            | `server/src/auth/login-limits.ts`, `deploy/nginx/check.js`                                                                                                                                              |
| V6.3.2  | 1     | No default accounts                 | Met            | The database starts without users. `server/test/auth.e2e-spec.ts`                                                                                                                                       |
| V6.3.3  | 2     | Second factor                       | **Exception**  | There is only a password. The template has no second factor; add one before the app holds sensitive data. Long passwords, the list of common ones and the login limits lower the risk                   |
| V6.3.4  | 2     | No hidden ways to log in            | Met            | An e2e test lists every open route. `docs/security/decisions.md`, `server/test/login-required.e2e-spec.ts`                                                                                              |
| V6.4.1  | 1     | First passwords expire              | Met            | A password set by an administrator works for 24 hours and must be replaced. `server/src/users/set-password.ts`, `server/test/set-password.e2e-spec.ts`                                                  |
| V6.4.2  | 1     | No secret questions                 | Met            | There are none                                                                                                                                                                                          |
| V6.4.3  | 2     | Safe password reset                 | Met            | A link by email that works once and for 10 minutes, and gives no session. There is no second factor to go around. `server/src/auth/reset-password.service.ts`, `server/test/password-reset.e2e-spec.ts` |
| V6.4.4  | 2     | Lost second factor                  | Not applicable | No second factor                                                                                                                                                                                        |
| V6.5.1  | 2     | Codes work once                     | Met            | Reset and registration links, also when used twice at once. `server/test/password-reset.e2e-spec.ts`, `server/test/registration-link.e2e-spec.ts`                                                       |
| V6.5.2  | 2     | Codes are hashed                    | Met            | Reset and registration links: 256 random bits, stored as SHA-256. `server/src/secret-token.ts`, `server/test/password-reset.e2e-spec.ts`, `server/test/registration-link.e2e-spec.ts`                   |
| V6.5.3  | 2     | Codes are random                    | Met            | Reset and registration links: from `node:crypto`. `server/src/secret-token.ts`                                                                                                                          |
| V6.5.4  | 2     | Codes are long enough               | Met            | Reset and registration links: 256 bits. `server/src/secret-token.ts`                                                                                                                                    |
| V6.5.5  | 2     | Codes expire                        | Met            | Reset and registration links: 10 minutes. `server/src/password-resets/password-resets.service.ts`, `server/src/registration-links/registration-links.service.ts`                                        |
| V6.6.1  | 2     | Codes by phone                      | Not applicable | No codes                                                                                                                                                                                                |
| V6.6.2  | 2     | Codes belong to one request         | Not applicable | No codes at login. A reset link belongs to one account and gives no session; a registration link belongs to one email                                                                                   |
| V6.6.3  | 2     | Codes cannot be guessed             | Met            | Reset and registration links: 256 bits, and limits for each client and address. `server/src/auth/link-limits.ts`                                                                                        |
| V6.8.1  | 2     | Several identity providers          | Not applicable | No identity provider                                                                                                                                                                                    |
| V6.8.2  | 2     | Signatures of identity providers    | Not applicable | No identity provider                                                                                                                                                                                    |
| V6.8.3  | 2     | SAML                                | Not applicable | No SAML                                                                                                                                                                                                 |
| V6.8.4  | 2     | Strength of an outside login        | Not applicable | No identity provider                                                                                                                                                                                    |

## V7 Session Management

| ID     | Level | Topic                              | Result         | Why or where                                                                                                                                                                                                                                 |
| ------ | ----- | ---------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V7.1.1 | 2     | Session times written down         | Met            | `docs/security/decisions.md`, part Sessions                                                                                                                                                                                                  |
| V7.1.2 | 2     | Number of sessions written down    | Met            | `docs/security/decisions.md`, part Sessions                                                                                                                                                                                                  |
| V7.1.3 | 2     | Sessions with other systems        | Not applicable | No single sign-on                                                                                                                                                                                                                            |
| V7.2.1 | 1     | Check tokens on the server         | Met            | `server/src/auth/login.guard.ts`                                                                                                                                                                                                             |
| V7.2.2 | 1     | Tokens are made per session        | Met            | `server/src/sessions/sessions.service.ts`                                                                                                                                                                                                    |
| V7.2.3 | 1     | Random tokens                      | Met            | 256 random bits. `server/src/sessions/sessions.service.ts`                                                                                                                                                                                   |
| V7.2.4 | 1     | A new login ends the old session   | Met            | `server/src/auth/auth.controller.ts`, `server/test/auth.e2e-spec.ts`                                                                                                                                                                         |
| V7.3.1 | 2     | End after no use                   | Met            | 7 days. `server/src/sessions/session-expiry.ts`                                                                                                                                                                                              |
| V7.3.2 | 2     | End after a maximum time           | Met            | 30 days. `server/src/sessions/session-expiry.ts`                                                                                                                                                                                             |
| V7.4.1 | 1     | Logout ends the session            | **Exception**  | The session ends at once, but an access token that was already given out works for up to 10 more minutes. Checking every request against the database would avoid that; 10 minutes is the accepted limit. `server/src/auth/access-tokens.ts` |
| V7.4.2 | 1     | Deleting a user ends the sessions  | Met            | MySQL deletes them with the user. `server/src/database/migrations/1798344000000-create-sessions.ts`                                                                                                                                          |
| V7.4.3 | 2     | A new password ends other sessions | Met            | Always. `server/test/auth.e2e-spec.ts`                                                                                                                                                                                                       |
| V7.4.4 | 2     | Logout is easy to find             | Met            | `client/src/features/auth/ChangePasswordPage.tsx`, `client/src/features/auth/auth.test.tsx`                                                                                                                                                  |
| V7.4.5 | 2     | Administrators can end sessions    | Met            | A command, for one user or all. `server/src/users/end-sessions.ts`, `server/test/end-sessions.e2e-spec.ts`                                                                                                                                   |
| V7.5.1 | 2     | Password before sensitive changes  | Met            | Only the password can be changed, and that needs the current one. `server/test/auth.e2e-spec.ts`                                                                                                                                             |
| V7.5.2 | 2     | Users see and end their sessions   | **Exception**  | Users cannot see a list of their sessions. They can end all others by changing the password, and all of them with `POST /api/auth/logout-all`. Add a list when a project needs it                                                            |
| V7.6.1 | 2     | Sessions with an identity provider | Not applicable | No identity provider                                                                                                                                                                                                                         |
| V7.6.2 | 2     | No session without an action       | Met            | Only registering or logging in starts one; opening a link by email does not, only choosing a password. `server/src/auth/auth.controller.ts`, `client/src/features/auth/registration.test.tsx`                                                |

## V8 Authorization

| ID     | Level | Topic                           | Result         | Why or where                                                                                                                     |
| ------ | ----- | ------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| V8.1.1 | 1     | Rules for access written down   | Met            | `docs/security/decisions.md`, part Access                                                                                        |
| V8.1.2 | 2     | Rules per field written down    | Met            | `docs/security/decisions.md`, part Access                                                                                        |
| V8.2.1 | 1     | Access per function             | Met            | Every route needs a login unless it is marked public. `server/src/auth/login.guard.ts`, `server/test/login-required.e2e-spec.ts` |
| V8.2.2 | 1     | Access per item                 | Met            | Every query is limited to the user. `server/test/todos.e2e-spec.ts`                                                              |
| V8.2.3 | 2     | Access per field                | Met            | Each request lists the fields it accepts; others are refused. `server/test/todos.e2e-spec.ts`                                    |
| V8.3.1 | 1     | Access is decided on the server | Met            | `server/src/auth/login.guard.ts`                                                                                                 |
| V8.4.1 | 2     | Separate tenants                | Not applicable | No tenants; users are separated under V8.2.2                                                                                     |

## V9 Self-contained Tokens

| ID     | Level | Topic                     | Result | Why or where                                                                |
| ------ | ----- | ------------------------- | ------ | --------------------------------------------------------------------------- |
| V9.1.1 | 1     | Check token signatures    | Met    | `server/src/auth/access-tokens.spec.ts`                                     |
| V9.1.2 | 1     | Fixed list of algorithms  | Met    | HS256 only. `server/src/auth/access-tokens.spec.ts`                         |
| V9.1.3 | 1     | Keys from a trusted place | Met    | From the settings, never from the token. `server/src/auth/access-tokens.ts` |
| V9.2.1 | 1     | Check the time            | Met    | `server/src/auth/access-tokens.spec.ts`                                     |
| V9.2.2 | 2     | Check the token type      | Met    | `at+jwt`. `server/src/auth/access-tokens.spec.ts`                           |
| V9.2.3 | 2     | Check the audience        | Met    | `server/src/auth/access-tokens.spec.ts`                                     |
| V9.2.4 | 2     | One audience per key      | Met    | One key, one audience. `server/src/auth/access-tokens.ts`                   |

## V10 OAuth and OIDC

| ID       | Level | Topic                           | Result         | Why or where               |
| -------- | ----- | ------------------------------- | -------------- | -------------------------- |
| V10.1.1  | 2     | Generic OAuth and OIDC Security | Not applicable | No OAuth or OpenID Connect |
| V10.1.2  | 2     | Generic OAuth and OIDC Security | Not applicable | No OAuth or OpenID Connect |
| V10.2.1  | 2     | OAuth Client                    | Not applicable | No OAuth or OpenID Connect |
| V10.2.2  | 2     | OAuth Client                    | Not applicable | No OAuth or OpenID Connect |
| V10.3.1  | 2     | OAuth Resource Server           | Not applicable | No OAuth or OpenID Connect |
| V10.3.2  | 2     | OAuth Resource Server           | Not applicable | No OAuth or OpenID Connect |
| V10.3.3  | 2     | OAuth Resource Server           | Not applicable | No OAuth or OpenID Connect |
| V10.3.4  | 2     | OAuth Resource Server           | Not applicable | No OAuth or OpenID Connect |
| V10.4.1  | 1     | OAuth Authorization Server      | Not applicable | No OAuth or OpenID Connect |
| V10.4.2  | 1     | OAuth Authorization Server      | Not applicable | No OAuth or OpenID Connect |
| V10.4.3  | 1     | OAuth Authorization Server      | Not applicable | No OAuth or OpenID Connect |
| V10.4.4  | 1     | OAuth Authorization Server      | Not applicable | No OAuth or OpenID Connect |
| V10.4.5  | 1     | OAuth Authorization Server      | Not applicable | No OAuth or OpenID Connect |
| V10.4.6  | 2     | OAuth Authorization Server      | Not applicable | No OAuth or OpenID Connect |
| V10.4.7  | 2     | OAuth Authorization Server      | Not applicable | No OAuth or OpenID Connect |
| V10.4.8  | 2     | OAuth Authorization Server      | Not applicable | No OAuth or OpenID Connect |
| V10.4.9  | 2     | OAuth Authorization Server      | Not applicable | No OAuth or OpenID Connect |
| V10.4.10 | 2     | OAuth Authorization Server      | Not applicable | No OAuth or OpenID Connect |
| V10.4.11 | 2     | OAuth Authorization Server      | Not applicable | No OAuth or OpenID Connect |
| V10.5.1  | 2     | OIDC Client                     | Not applicable | No OAuth or OpenID Connect |
| V10.5.2  | 2     | OIDC Client                     | Not applicable | No OAuth or OpenID Connect |
| V10.5.3  | 2     | OIDC Client                     | Not applicable | No OAuth or OpenID Connect |
| V10.5.4  | 2     | OIDC Client                     | Not applicable | No OAuth or OpenID Connect |
| V10.5.5  | 2     | OIDC Client                     | Not applicable | No OAuth or OpenID Connect |
| V10.6.1  | 2     | OpenID Provider                 | Not applicable | No OAuth or OpenID Connect |
| V10.6.2  | 2     | OpenID Provider                 | Not applicable | No OAuth or OpenID Connect |
| V10.7.1  | 2     | Consent Management              | Not applicable | No OAuth or OpenID Connect |
| V10.7.2  | 2     | Consent Management              | Not applicable | No OAuth or OpenID Connect |
| V10.7.3  | 2     | Consent Management              | Not applicable | No OAuth or OpenID Connect |

## V11 Cryptography

| ID      | Level | Topic                        | Result         | Why or where                                                                                                                                         |
| ------- | ----- | ---------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| V11.1.1 | 2     | How keys are managed         | Met            | `docs/security/decisions.md`, part Keys                                                                                                              |
| V11.1.2 | 2     | List of all cryptography     | Met            | `docs/security/decisions.md`, part Keys                                                                                                              |
| V11.2.1 | 2     | Known libraries only         | Met            | `jose`, `@node-rs/argon2`, Node.js, OpenSSL and GPG. `server/package.json`                                                                           |
| V11.2.2 | 2     | Cryptography can be replaced | Met            | Keys have a changeover time, and each password hash holds its own settings. `server/src/auth/access-tokens.ts`, `server/src/auth/password-hasher.ts` |
| V11.2.3 | 2     | At least 128 bits            | Met            | Keys and tokens have 256 bits. `server/src/config/app-config.ts`                                                                                     |
| V11.3.1 | 1     | No weak block modes          | Met            | Only TLS and GPG encrypt. `deploy/nginx/snippets/app-hardening.conf`                                                                                 |
| V11.3.2 | 1     | Approved ciphers             | Met            | AES-GCM and ChaCha20-Poly1305 in TLS; backups use GPG with AES. `deploy/nginx/snippets/app-hardening.conf`, `deploy/backup/backup.sh`                |
| V11.3.3 | 2     | Notice changed data          | Met            | A damaged backup is refused. `deploy/backup/check.js`                                                                                                |
| V11.4.1 | 1     | Approved hash functions      | Met            | SHA-256 and HMAC-SHA-256. `server/src/sessions/sessions.service.ts`                                                                                  |
| V11.4.2 | 2     | Slow password hashes         | Met            | Argon2id with 19 MiB and 2 rounds, as OWASP advises. `server/src/auth/password-hasher.ts`                                                            |
| V11.4.3 | 2     | Long enough hashes           | Met            | 256 bits. `server/src/auth/access-tokens.ts`                                                                                                         |
| V11.4.4 | 2     | Keys made from passwords     | Not applicable | The app makes no keys from passwords                                                                                                                 |
| V11.5.1 | 2     | Secure random numbers        | Met            | `randomBytes(32)`. The ID of a request is a UUID, but it is no secret. `server/src/sessions/sessions.service.ts`                                     |
| V11.6.1 | 2     | Safe key generation          | Met            | OpenSSL, GPG and certbot make the keys. `deploy/docs/deploy-app.md`                                                                                  |

## V12 Secure Communication

| ID      | Level | Topic                              | Result         | Why or where                                                                                                                                                                                                                                                                        |
| ------- | ----- | ---------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V12.1.1 | 1     | TLS 1.2 and 1.3 only               | Met            | `deploy/nginx/check.js`                                                                                                                                                                                                                                                             |
| V12.1.2 | 2     | Strong cipher suites               | Met            | All with forward secrecy. `deploy/nginx/snippets/app-hardening.conf`                                                                                                                                                                                                                |
| V12.1.3 | 2     | Client certificates                | Not applicable | Not used                                                                                                                                                                                                                                                                            |
| V12.2.1 | 1     | TLS for everything outside         | Met            | `deploy/nginx/check.js`                                                                                                                                                                                                                                                             |
| V12.2.2 | 1     | Publicly trusted certificate       | Met            | Let's Encrypt, through certbot. `deploy/docs/deploy-app.md`                                                                                                                                                                                                                         |
| V12.3.1 | 2     | Encryption for all connections     | **Exception**  | Nginx reaches the API, and the API reaches Nginx for mails, over plain HTTP, but only inside the server (`127.0.0.1`). MySQL uses a local socket, or TLS when it is on another server. Whoever can listen there already controls the server. `server/src/config/database-config.ts` |
| V12.3.2 | 2     | Check certificates                 | Met            | MySQL over TCP needs a checked certificate, and Nginx checks the one of the mail provider and its name. `server/src/config/database-config.ts`, `deploy/nginx/check.js`                                                                                                             |
| V12.3.3 | 2     | TLS between internal HTTP services | **Exception**  | See V12.3.1. `deploy/nginx/snippets/app-api-proxy.conf`, `deploy/nginx/conf.d/app-30-mail.conf`                                                                                                                                                                                     |
| V12.3.4 | 2     | Trusted internal certificates      | Met            | `DB_SSL_CA` names the only CA that is trusted. `server/src/database/database-options.ts`                                                                                                                                                                                            |

## V13 Configuration

| ID      | Level | Topic                            | Result        | Why or where                                                                                                                                                                                           |
| ------- | ----- | -------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| V13.1.1 | 2     | Connections written down         | Met           | `docs/security/decisions.md`, part Connections                                                                                                                                                         |
| V13.2.1 | 2     | No fixed passwords between parts | **Exception** | The API and the migrations each have their own MySQL account, but with a fixed password. It works on this server only and can be replaced with one command. `deploy/mysql/accounts.sql`                |
| V13.2.2 | 2     | Least rights between parts       | Met           | `deploy/mysql/check.js`                                                                                                                                                                                |
| V13.2.3 | 2     | No default passwords             | Met           | MySQL makes random ones. `deploy/mysql/accounts.sql`                                                                                                                                                   |
| V13.2.4 | 2     | List of allowed connections      | Met           | systemd lets PM2 and the API reach this machine only; mails go through Nginx to one host. `deploy/pm2/pm2-app.service.d/hardening.conf`, `deploy/pm2/check.js`, `deploy/nginx/conf.d/app-30-mail.conf` |
| V13.2.5 | 2     | List for the web server          | Met           | Nginx passes requests to the API, and mails to one path of one host. `deploy/nginx/snippets/app-api-proxy.conf`, `deploy/nginx/conf.d/app-30-mail.conf`, `deploy/nginx/check.js`                       |
| V13.3.1 | 2     | Key vault                        | **Exception** | Secrets are in files that only root and the app's user can read, outside the code and the releases. One server without a vault service does not gain enough from one. `deploy/pm2/api.env.example`     |
| V13.3.2 | 2     | Least access to secrets          | Met           | The API cannot read the migration password, and the server cannot read backups. `deploy/release/check.js`, `deploy/docs/backups.md`                                                                    |
| V13.4.1 | 1     | No .git on the server            | Met           | A release holds only the listed files, and hidden files give 404. `deploy/release/package.sh`, `deploy/nginx/check.js`                                                                                 |
| V13.4.2 | 2     | No debug mode                    | Met           | `NODE_ENV=production`; stack traces only go to the log. `server/src/http/error-filter.ts`                                                                                                              |
| V13.4.3 | 2     | No directory listings            | Met           | `deploy/nginx/check.js`                                                                                                                                                                                |
| V13.4.4 | 2     | No TRACE                         | Met           | `deploy/nginx/check.js`                                                                                                                                                                                |
| V13.4.5 | 2     | No public API docs or monitoring | Met           | The docs page does not exist in production. The two health addresses are public on purpose and only say `ok`. `deploy/nginx/check.js`, `server/src/health/health.controller.ts`                        |

## V14 Data Protection

| ID      | Level | Topic                                | Result | Why or where                                                                                                                                                                                                                                     |
| ------- | ----- | ------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| V14.1.1 | 2     | Sensitive data is listed             | Met    | `docs/security/decisions.md`, part Data                                                                                                                                                                                                          |
| V14.1.2 | 2     | Protection per kind of data          | Met    | `docs/security/decisions.md`, part Data                                                                                                                                                                                                          |
| V14.2.1 | 1     | No sensitive data in URLs            | Met    | Only IDs and a cursor. The token of a reset link is after `#`, which browsers do not send. `server/src/todos/todos.controller.ts`, `e2e/password-reset.spec.js`                                                                                  |
| V14.2.2 | 2     | No sensitive data in server caches   | Met    | Nginx caches nothing from the API. `deploy/nginx/snippets/app-api-proxy.conf`                                                                                                                                                                    |
| V14.2.3 | 2     | No data to third parties             | Met    | The CSP allows only our own address. Only the mail service gets data: the address and the link, see `docs/security/decisions.md`, part Data. `deploy/nginx/snippets/app-security-headers.conf`                                                   |
| V14.2.4 | 2     | Protect data as written down         | Met    | The table names the protection of each kind. `docs/security/decisions.md`                                                                                                                                                                        |
| V14.3.1 | 1     | Clear data after logout              | Met    | Todos and the access token are only in memory, and leave every tab at logout. Without a connection the session still exists, so the page says that logging out failed; closing the tab clears the data. `client/src/features/auth/auth.test.tsx` |
| V14.3.2 | 2     | No caching of sensitive data         | Met    | `no-store` on every API answer. `deploy/nginx/check.js`                                                                                                                                                                                          |
| V14.3.3 | 2     | Nothing sensitive in browser storage | Met    | Lint forbids browser storage. `eslint.config.js`, `e2e/login.spec.js`                                                                                                                                                                            |

## V15 Secure Coding and Architecture

| ID      | Level | Topic                            | Result         | Why or where                                                                                          |
| ------- | ----- | -------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------- |
| V15.1.1 | 1     | Time limits for updates          | Met            | `docs/security/decisions.md`, part Updates                                                            |
| V15.1.2 | 2     | List of all packages             | Met            | With source and checksum. `package-lock.json`                                                         |
| V15.1.3 | 2     | Expensive functions written down | Met            | `docs/security/decisions.md`, part Limits                                                             |
| V15.2.1 | 1     | No outdated packages             | Met            | CI checks them, and Dependabot proposes updates. `.github/workflows/ci.yml`, `.github/dependabot.yml` |
| V15.2.2 | 2     | Protection against overload      | Met            | `server/src/http/hardening.ts`, `deploy/nginx/conf.d/app-00-limits.conf`                              |
| V15.2.3 | 2     | No test code in production       | Met            | `server/tsconfig.build.json`, `deploy/release/check.js`                                               |
| V15.3.1 | 1     | Return only the needed fields    | Met            | `server/src/todos/todo.ts`, `server/src/auth/dto/responses.ts`                                        |
| V15.3.2 | 2     | Do not follow redirects          | Not applicable | The API makes no HTTP requests                                                                        |
| V15.3.3 | 2     | No mass assignment               | Met            | Unknown fields are refused. `server/src/app-setup.ts`                                                 |
| V15.3.4 | 2     | The right client address         | Met            | `deploy/nginx/snippets/app-api-proxy.conf`, `server/src/http/http.spec.ts`                            |
| V15.3.5 | 2     | Strict types                     | Met            | TypeScript in strict mode; input is checked while running. `server/tsconfig.json`                     |
| V15.3.6 | 2     | No prototype pollution           | Met            | No code merges input into objects; validation refuses unknown names. `server/src/app-setup.ts`        |
| V15.3.7 | 2     | Parameters sent twice            | Met            | They become a list, which validation refuses. `server/src/todos/todos.http.spec.ts`                   |

## V16 Security Logging and Error Handling

| ID      | Level | Topic                               | Result        | Why or where                                                                                                                                                            |
| ------- | ----- | ----------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V16.1.1 | 2     | What is logged where                | Met           | `docs/security/decisions.md`, part Logs                                                                                                                                 |
| V16.2.1 | 2     | When, where, who and what           | Met           | Time, request ID, client address, user ID and event. `server/src/logging/logger.ts`, `server/src/http/request-log.ts`                                                   |
| V16.2.2 | 2     | Same time everywhere                | Met           | UTC, with a synchronized clock. `server/src/logging/logger.ts`, `deploy/docs/server-hardening.md`                                                                       |
| V16.2.3 | 2     | Logs go only to listed places       | Met           | `docs/security/decisions.md`, part Logs                                                                                                                                 |
| V16.2.4 | 2     | Common log format                   | Met           | JSON lines. `server/src/logging/logger.ts`                                                                                                                              |
| V16.2.5 | 2     | No secrets in logs                  | Met           | `server/src/logging/logger.spec.ts`                                                                                                                                     |
| V16.3.1 | 2     | Log every login action              | Met           | `server/src/auth/auth.service.ts`, `server/test/auth.e2e-spec.ts`                                                                                                       |
| V16.3.2 | 2     | Log refused access                  | Met           | The request line has the path, client address and status 401, 403 or 404. `server/src/http/request-log.ts`                                                              |
| V16.3.3 | 2     | Log attempts to get around controls | Met           | Reused tokens, login limits and limits for links by email as security events; other refusals in the request line. `server/src/auth/auth.service.ts`                     |
| V16.3.4 | 2     | Log unexpected errors               | Met           | `server/src/http/error-filter.ts`                                                                                                                                       |
| V16.4.1 | 2     | No log injection                    | Met           | JSON encodes every value. `server/src/logging/logger.ts`                                                                                                                |
| V16.4.2 | 2     | Logs cannot be changed              | **Exception** | Only root and the user `app` can read the logs, but `app` writes them, so someone who takes over the API could change them. See V16.4.3. `deploy/server/logrotate.conf` |
| V16.4.3 | 2     | Logs on another system              | **Exception** | The template is for one server and sends its logs nowhere. For sensitive data, send them to a log service, for example with `rsyslog` or `vector`                       |
| V16.5.1 | 2     | General error messages              | Met           | `server/src/http/error-filter.ts`, `server/src/http/http.spec.ts`                                                                                                       |
| V16.5.2 | 2     | Work on when a part fails           | Met           | Without MySQL the API answers with errors and recovers by itself. `server/test/health.e2e-spec.ts`                                                                      |
| V16.5.3 | 2     | Fail safely                         | Met           | An error refuses the request, and transactions are undone. `server/test/unit-of-work.e2e-spec.ts`                                                                       |

## V17 WebRTC

| ID      | Level | Topic       | Result         | Why or where |
| ------- | ----- | ----------- | -------------- | ------------ |
| V17.1.1 | 2     | TURN Server | Not applicable | No WebRTC    |
| V17.2.1 | 2     | Media       | Not applicable | No WebRTC    |
| V17.2.2 | 2     | Media       | Not applicable | No WebRTC    |
| V17.2.3 | 2     | Media       | Not applicable | No WebRTC    |
| V17.2.4 | 2     | Media       | Not applicable | No WebRTC    |
| V17.3.1 | 2     | Signaling   | Not applicable | No WebRTC    |
| V17.3.2 | 2     | Signaling   | Not applicable | No WebRTC    |
