# Deployment reference

What the files do, and why they are set this way. You do not need this to deploy; see [deploy-app.md](deploy-app.md) for that.

## Nginx

| File                                 | What it does                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| `snippets/app-hardening.conf`        | time limits, size limits and TLS settings                                      |
| `snippets/app-security-headers.conf` | the security headers, including the Content-Security-Policy                    |
| `snippets/app-api-proxy.conf`        | passes requests on to the API                                                  |
| `snippets/app-files.conf`            | uploads and downloads of files; the HTTPS file includes it                     |
| `conf.d/app-00-limits.conf`          | how requests are counted for the limits                                        |
| `conf.d/app-05-files.conf`           | how uploads and downloads are counted                                          |
| `conf.d/app-10-http.conf`            | port 80: certbot's check, 403 for `/api`, and a redirect to HTTPS for the rest |
| `conf.d/app-20-https.conf`           | port 443: the page, its files and `/api`                                       |
| `conf.d/app-30-mail.conf`            | port 3011, for this server only: passes mails of the API on to Resend          |

A `location` with its own `add_header` loses the headers of the server around it, so include `app-security-headers.conf` in every such `location`.

- **HSTS lasts a year.** Browsers then refuse plain HTTP for the domain and all its subdomains. Until the site works, use `max-age=300` in `app-security-headers.conf` on the server, and leave out `includeSubDomains` if a subdomain has no HTTPS.
- **The Content-Security-Policy** allows only files from the same address. Inline scripts, `data:` files and other sites are blocked.
- **`APP_ORIGIN`** of the API must be exactly `https://your-domain.com`, or logging in is refused.
- **Behind a CDN** every visitor seems to have the CDN's IP address. Set `set_real_ip_from` and `real_ip_header` first.

### Mail

[mail.md](mail.md) says how to turn mail on. systemd keeps the API away from the internet, so Nginx passes its mails on. `app-30-mail.conf` accepts only `POST /emails` from this server, sends it only to `https://api.resend.com`, and checks the certificate and its name.

- **`MAIL_API_URL`** of the API is `http://127.0.0.1:3011`. In production the API does not start with an address outside the server.
- **Finding Resend:** Nginx asks `127.0.0.53`, the resolver of Ubuntu, so it notices a new address without a restart. If `resolvectl status` does not work on your server, use an address from `/etc/resolv.conf` after `resolver`.
- **Logs:** there is no access log for mails. `sudo grep api.resend.com /var/log/nginx/error.log` shows connections that failed; the API logs the rest.

### Limits

| Requests                                                   | Per client            | At once  |
| ---------------------------------------------------------- | --------------------- | -------- |
| `login`, `register` and the routes for passwords and links | 10 a minute, together | 5 more   |
| everything in `/api/`, including those                     | 10 a second           | 20 more  |
| uploads and downloads of files, together                   | 30 a minute           | 10 more  |
| open uploads and downloads                                 | 5 at a time           | none     |
| the page and its files                                     | 50 a second           | 100 more |
| open connections; with HTTP/2, open requests               | 50 at a time          | none     |

A client is one IPv4 address or one IPv6 /64, so people behind one office or mobile address share these limits. Requests over a limit get 429, from `/api/` as JSON and with `Retry-After`. The rates are in `app-00-limits.conf`, the rest is in `app-20-https.conf`; those for files are in `app-05-files.conf` and `app-files.conf`.

A body may have 64 KB, and 11 MB in `POST /api/files` only. That must stay above `maxFileBytes` in `server/src/files/file-limits.ts`, so that the API can give the answer. Nginx keeps the whole upload on the disk before it passes it on, so a slow client does not keep the API busy.

Nginx cannot see which account is being attacked; the API's own login limits do that. Neither stops a large DDoS attack.

`sudo grep limiting /var/log/nginx/error.log` shows who was limited.

## MySQL

The API's account can only read and write rows. A second account, used only for migrations, can also create and change tables. So someone who takes over the API cannot drop a table or reach another database.

| File                 | What it does                                               |
| -------------------- | ---------------------------------------------------------- |
| `mysql/app.cnf`      | MySQL answers on this machine only, without the X Protocol |
| `mysql/accounts.sql` | the database and the two accounts                          |

- **A new password:** `sudo mysql -e "ALTER USER app@localhost IDENTIFIED BY RANDOM PASSWORD"` shows it. Put it in `api.env` and restart the API.
- **Another database name:** in `GRANT`, `_` stands for any character. Write `my\_app` there, or use a name without it.
- **A migration that needs more,** such as a trigger or a view, fails with "command denied". Grant that right to `app_migration`, never to `app`.

## The API under PM2

PM2 starts the API, starts it again after a crash, and systemd starts PM2 when the server boots. Both run as the user `app`, who cannot log in.

| File                                   | What it does                                 |
| -------------------------------------- | -------------------------------------------- |
| `pm2/ecosystem.config.cjs`             | how PM2 runs the API                         |
| `pm2/api.env.example`                  | the API's settings, to fill in on the server |
| `pm2/pm2-app.service.d/hardening.conf` | limits what the systemd service may do       |

- **One process only.** The API counts its rate and login limits in memory, so two processes would each have their own count.
- **Secrets stay in `api.env`.** Node reads the file itself. PM2 writes the environment of its processes to `dump.pm2` as plain text, so never add secrets to `ecosystem.config.cjs`. `filter_env` keeps the variables of your shell out.
- **Restarts.** After a crash PM2 waits 0.1 seconds, then longer each time, up to 15 seconds, and keeps trying. It also restarts the API when it uses more than 512 MB.
- **Stopping.** The API gets 35 seconds to finish open requests, a little more than the 30 seconds that a request may take.
- **No contact with pm2.io.** `PM2_DISABLE_VERSION_CHECK` stops PM2's daily update check, so look for new versions yourself. `pmx: false` keeps PM2's own code for measurements out of the API.
- **The API reaches this server only.** systemd blocks every other address for PM2 and the API, so someone who takes over the API cannot send data out with it. When the API needs another server with a fixed address, such as MySQL elsewhere, add `IPAddressAllow=<its address>` to `hardening.conf`. It takes addresses, not names. For a service on the internet, whose addresses change, keep the block and let Nginx pass the requests on, as `app-30-mail.conf` does for [mail](#mail).
- **Do not add `MemoryDenyWriteExecute`** to the systemd limits. Node cannot run with it.

## Backups

| File                      | What it does                                    |
| ------------------------- | ----------------------------------------------- |
| `backup/backup.sh`        | saves the database into an encrypted file       |
| `backup/restore.sh`       | puts a backup into a new database               |
| `backup/backup-files.sh`  | saves the uploaded files into an encrypted file |
| `backup/restore-files.sh` | puts them into a new folder                     |
| `backup/systemd/`         | a service and a timer for daily backups         |

[backups.md](backups.md) says how to use them.

A backup of the files is a script of its own, so a release saves only the database: releases do not change files. `app-backup.service` starts `app-backup-files.service`, which waits for it and runs also when the database backup or its copy failed.

## Releases

Each release has its own folder in `/srv/app/releases`, and `/srv/app/current` points to the one in use. Root owns the folders, so the API cannot change its own code.

| File                  | What it does                                            |
| --------------------- | ------------------------------------------------------- |
| `release/package.sh`  | on your computer: builds the app into `app.tar.gz`      |
| `release/release.sh`  | on the server: installs that archive and switches to it |
| `release/rollback.sh` | on the server: goes back to an earlier release          |
| `release/common.sh`   | what the scripts on the server share                    |

## A second app on one server

The names `app` and the ports 3010 and 3011 can be used once per server. For another app made from this template, choose a name such as `shop` and two other ports, and replace them in your copy of `deploy/`:

- the port of the API, 3010, in `snippets/app-api-proxy.conf`, `api.env.example` and `release/common.sh`
- the port for mails, 3011, in `conf.d/app-30-mail.conf` and `api.env.example`, and in `nginx/start.js` for the checks
- in Nginx, the `app-` in the file names and `include` lines, `app_tls`, and the names in `app-00-limits.conf`; also leave out the two `default_server` blocks, because a server has one of each
- `UPLOAD_DIR` in `api.env.example` and in `backup/backup-files.sh`; two apps in one folder would delete each other's files
- the folders `/srv/app`, `/etc/app`, `/var/lib/app` and `/var/backups/app`, the users `app` and `app-migration`, the service `pm2-app`, the PM2 process `app-api`, and the database and its two accounts

Then run the check scripts, which find most mistakes. Two servers, or two virtual machines, are less work.

## The check scripts

**Run them all before every deployment** with `npm run deploy:check`; see [deploy-app.md](deploy-app.md#before-every-deployment). It builds the app first and stops at the first part that fails.

To run one part, run `npm run build` first, then `node deploy/<part>/check.js`. Ctrl+C stops everything that a script started; with `--once` it stops after the checks.

- **`nginx`:** This starts these files in an Nginx of its own, on free ports and with a self-signed certificate, together with the built API and the database of `.env.test`. It checks the answers, then prints an address to open in the browser; accept the warning about the certificate. Ctrl+C stops everything. With `--once` it stops after the checks. If Nginx is not installed, it unpacks Ubuntu's package into `node_modules/.cache` and installs nothing.
- **`mysql`:** This runs these files in a MySQL of its own in a temporary folder, migrates it, uses the API, and tries what each account must not do. The MySQL on this machine is not touched. It unpacks Ubuntu's package into `node_modules/.cache`. Ctrl+C stops everything; `--once` stops after the checks.
- **`pm2`:** This runs the built API in a PM2 of its own with the database of `.env.test`, and checks crashes, restarts, a start at boot and the systemd unit. It installs PM2 into `node_modules/.cache`. Ctrl+C stops everything; `--once` stops after the checks.
- **`backup`:** This makes and restores backups with a MySQL and keys of its own, and tries damaged files and a wrong key. Ctrl+C stops everything; `--once` stops after the checks.
- **`release`:** This makes real releases in a temporary folder, with a MySQL and PM2 of its own, and tries releases that cannot start, never answer or are interrupted. It takes one to two minutes. Ctrl+C stops everything; `--once` stops after the checks.
- **`server`:** see the end of [server-hardening.md](server-hardening.md).
