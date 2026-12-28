# Deployment

Example files for one Ubuntu 24.04 server that runs Nginx, the API and MySQL. Nginx is the only part that the internet can reach: it serves the page, passes `/api` on to the API on port 3010 of the same machine, and handles HTTPS.

The files hold these placeholders. Replace them in the copies on the server:

| Placeholder    | Meaning                                                               |
| -------------- | --------------------------------------------------------------------- |
| `example.com`  | your domain                                                           |
| `/srv/app`     | the app's folder; the page is served from `current/client/dist` in it |
| `/etc/app`     | the folder with the API's settings                                    |
| `/var/lib/app` | the home folder of the app's user, `app`, with PM2's files            |
| `app`          | in the MySQL files: the database and its user                         |

The `app-` in the file names is the app's name. For a second app on the same server, use another name there, in the `include` lines, in `app_tls` and in the names in `app-00-limits.conf`, and another API port. Leave out its two `default_server` blocks: a server has one of each.

Set up the server in this order: [server hardening](server-hardening.md), then MySQL, the API under PM2, Backups, Releases, and Nginx last.

`node deploy/<part>/check.js` tries the files of one part on your own computer, without a server. Run it after changing them.

## Nginx

| File                                 | What it does                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| `snippets/app-hardening.conf`        | time limits, size limits and TLS settings                                      |
| `snippets/app-security-headers.conf` | the security headers, including the Content-Security-Policy                    |
| `snippets/app-api-proxy.conf`        | passes requests on to the API                                                  |
| `conf.d/app-00-limits.conf`          | how requests are counted for the limits                                        |
| `conf.d/app-10-http.conf`            | port 80: certbot's check, 403 for `/api`, and a redirect to HTTPS for the rest |
| `conf.d/app-20-https.conf`           | port 443: the page, its files and `/api`                                       |

A `location` with its own `add_header` loses the headers of the server around it, so include `app-security-headers.conf` in every such `location`.

### Try it without a server

```bash
npm run build
node deploy/nginx/check.js
```

This starts these files in an Nginx of its own, on free ports and with a self-signed certificate, together with the built API and the database of `.env.test`. It checks the answers, then prints an address to open in the browser; accept the warning about the certificate. Ctrl+C stops everything. With `--once` it stops after the checks. If Nginx is not installed, it unpacks Ubuntu's package into `node_modules/.cache` and installs nothing.

### Set it up

Point the domain's DNS records at the server first, and open ports 80 and 443. Without IPv6 on the server, remove the `listen [::]` lines.

1. Install Nginx and certbot, and remove the default site, which also claims port 80:

   ```bash
   sudo apt install nginx certbot
   sudo rm /etc/nginx/sites-enabled/default
   ```

2. Copy everything except the HTTPS file, with your domain and folder filled in:

   ```bash
   cd deploy/nginx
   fill() { sed -e 's/example\.com/your-domain.com/g' -e 's#/srv/app/#/srv/your-app/#g' "$1" | sudo tee "/etc/nginx/$1" > /dev/null; }
   for file in snippets/*.conf conf.d/app-00-limits.conf conf.d/app-10-http.conf; do fill "$file"; done
   sudo mkdir -p /var/www/certbot
   sudo nginx -t && sudo systemctl reload nginx
   ```

3. Get the certificate. Certbot remembers the hook, so Nginx also reloads after every renewal:

   ```bash
   sudo certbot certonly --webroot -w /var/www/certbot -d your-domain.com \
     --deploy-hook "nginx -t && systemctl reload nginx"
   ```

4. Add the HTTPS file, in the same shell as step 2:

   ```bash
   fill conf.d/app-20-https.conf
   sudo nginx -t && sudo systemctl reload nginx
   ```

5. Check that renewal works. Ubuntu's certbot package renews by itself, through a systemd timer:

   ```bash
   sudo certbot renew --dry-run
   systemctl list-timers certbot.timer
   ```

Always run `nginx -t` before a reload.

### Limits

| Requests                                     | Per client            | At once  |
| -------------------------------------------- | --------------------- | -------- |
| `login`, `register` and `change-password`    | 10 a minute, together | 5 more   |
| everything in `/api/`, including those       | 10 a second           | 20 more  |
| the page and its files                       | 50 a second           | 100 more |
| open connections; with HTTP/2, open requests | 50 at a time          | none     |

A client is one IPv4 address or one IPv6 /64, so people behind one office or mobile address share these limits. Requests over a limit get 429, from `/api/` as JSON and with `Retry-After`. The rates are in `app-00-limits.conf`, the rest is in `app-20-https.conf`.

Nginx cannot see which account is being attacked; the API's own login limits do that. Neither stops a large DDoS attack.

`sudo grep limiting /var/log/nginx/error.log` shows who was limited.

### Good to know

- **HSTS lasts a year.** Browsers then refuse plain HTTP for the domain and all its subdomains. Until the site works, use `max-age=300` in `app-security-headers.conf` on the server, and leave out `includeSubDomains` if a subdomain has no HTTPS.
- **The Content-Security-Policy** allows only files from the same address. Inline scripts, `data:` files and other sites are blocked.
- **`APP_ORIGIN`** of the API must be exactly `https://your-domain.com`, or logging in is refused.
- **Behind a CDN** every visitor seems to have the CDN's IP address. Set `set_real_ip_from` and `real_ip_header` first.

## MySQL

The API's account can only read and write rows. A second account, used only for migrations, can also create and change tables. So someone who takes over the API cannot drop a table or reach another database.

| File                 | What it does                                               |
| -------------------- | ---------------------------------------------------------- |
| `mysql/app.cnf`      | MySQL answers on this machine only, without the X Protocol |
| `mysql/accounts.sql` | the database and the two accounts                          |

### Try it without a server

```bash
npm run build
node deploy/mysql/check.js
```

This runs these files in a MySQL of its own in a temporary folder, migrates it, uses the API, and tries what each account must not do. The MySQL on this machine is not touched. It unpacks Ubuntu's package into `node_modules/.cache`. Ctrl+C stops everything; `--once` stops after the checks.

### Set it up

1. Install MySQL and its settings. Its log should show no error, and `ss` only addresses that start with `127.0.0.1`:

   ```bash
   sudo apt install mysql-server
   sudo install -m 644 deploy/mysql/app.cnf /etc/mysql/mysql.conf.d/zz-app.cnf
   sudo systemctl restart mysql
   sudo tail /var/log/mysql/error.log
   sudo ss -ltnp | grep mysqld
   ```

2. Make the database and the accounts. MySQL makes the passwords and shows each one once:

   ```bash
   sudo mysql --table < deploy/mysql/accounts.sql
   ```

3. Keep the password of `app_migration` in a file that only root can read. The password of `app` goes into `/etc/app/api.env`, in the next part. Put both between single quotes:

   ```bash
   sudo install -d /etc/app
   sudo install -m 600 /dev/null /etc/app/migration.env
   sudo nano /etc/app/migration.env
   ```

   ```bash
   NODE_ENV=production
   DB_SOCKET=/var/run/mysqld/mysqld.sock
   DB_USER=app_migration
   DB_PASSWORD='<the password of app_migration>'
   DB_NAME=app
   ```

### Good to know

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

### Try it without a server

```bash
npm run build
node deploy/pm2/check.js
```

This runs the built API in a PM2 of its own with the database of `.env.test`, and checks crashes, restarts, a start at boot and the systemd unit. It installs PM2 into `node_modules/.cache`. Ctrl+C stops everything; `--once` stops after the checks.

### Set it up

1. Make the user, and install PM2. Always give the exact version, and change it here first when you upgrade:

   ```bash
   sudo useradd --system --create-home --home-dir /var/lib/app --shell /usr/sbin/nologin app
   sudo chmod 750 /var/lib/app
   sudo npm install --global --ignore-scripts pm2@7.1.4
   ```

2. Fill in the settings. Only root can change the file, and only the group `app` can read it:

   ```bash
   sudo install -d -m 750 -o root -g app /etc/app
   sudo install -m 640 -o root -g app deploy/pm2/api.env.example /etc/app/api.env
   sudo nano /etc/app/api.env
   sudo install -m 644 deploy/pm2/ecosystem.config.cjs /etc/app/
   ```

   Put a value with `#`, spaces or quotes between single quotes.

3. Make the systemd service, and add the limits:

   ```bash
   sudo pm2 startup systemd -u app --hp /var/lib/app
   sudo install -d /etc/systemd/system/pm2-app.service.d
   sudo install -m 644 deploy/pm2/pm2-app.service.d/hardening.conf /etc/systemd/system/pm2-app.service.d/
   sudo systemctl daemon-reload
   ```

4. Start PM2. It has nothing to run yet; the first release starts the API:

   ```bash
   sudo systemctl enable --now pm2-app
   ```

### Daily use

These need this function, for example in your `~/.bashrc`. It runs PM2 as `app`:

```bash
app_pm2() { (cd / && sudo -u app env HOME=/var/lib/app PM2_HOME=/var/lib/app/.pm2 PM2_DISABLE_VERSION_CHECK=true pm2 "$@"); }
```

| Task                                   | Command                                                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------- |
| see the state or the log               | `app_pm2 status`, `app_pm2 logs app-api`                                                |
| restart, also after changing `api.env` | `app_pm2 restart app-api`                                                               |
| after changing `ecosystem.config.cjs`  | `app_pm2 delete app-api`, `app_pm2 start /etc/app/ecosystem.config.cjs`, `app_pm2 save` |

Run `app_pm2` only while the service runs. Otherwise it starts a PM2 of its own, without the limits.

### Good to know

- **One process only.** The API counts its rate and login limits in memory, so two processes would each have their own count.
- **Secrets stay in `api.env`.** Node reads the file itself. PM2 writes the environment of its processes to `dump.pm2` as plain text, so never add secrets to `ecosystem.config.cjs`. `filter_env` keeps the variables of your shell out.
- **Restarts.** After a crash PM2 waits 0.1 seconds, then longer each time, up to 15 seconds, and keeps trying. It also restarts the API when it uses more than 512 MB.
- **Stopping.** The API gets 35 seconds to finish open requests, a little more than the 30 seconds that a request may take.
- **No contact with pm2.io.** `PM2_DISABLE_VERSION_CHECK` stops PM2's daily update check, so look for new versions yourself. `pmx: false` keeps PM2's own code for measurements out of the API.
- **The API reaches this server only.** systemd blocks every other address for PM2 and the API, so someone who takes over the API cannot send data out with it. When the API needs another server, such as a mail service or MySQL elsewhere, add `IPAddressAllow=<its address>` to `hardening.conf`. It takes addresses, not names; for a service whose addresses change, remove both `IPAddress` lines.
- **Do not add `MemoryDenyWriteExecute`** to the systemd limits. Node cannot run with it.

## Backups

A backup is one encrypted file. The server only has the public key, so it can make backups but not read them. The private key stays with you.

| File                | What it does                              |
| ------------------- | ----------------------------------------- |
| `backup/backup.sh`  | saves the database into an encrypted file |
| `backup/restore.sh` | puts a backup into a new database         |
| `backup/systemd/`   | a service and a timer for daily backups   |

### Try it without a server

```bash
npm run build
node deploy/backup/check.js
```

This makes and restores backups with a MySQL and keys of its own, and tries damaged files and a wrong key. Ctrl+C stops everything; `--once` stops after the checks.

### Make the keys

Do this once, on your own computer and **not on the server**. GPG asks for a passphrase:

```bash
gpg --quick-generate-key "app backup" default default never
gpg --armor --export "app backup" > backup-key.asc
gpg --armor --export-secret-keys "app backup" > backup-private-key.asc
```

Keep `backup-private-key.asc` and its passphrase in a password manager and in a second place that is not this computer, then delete the file. **Without them no backup can ever be read.** Copy `backup-key.asc` to the server:

```bash
sudo install -m 644 backup-key.asc /etc/app/backup-key.asc
```

### Back up

```bash
sudo deploy/backup/backup.sh
```

The file goes into `/var/backups/app`, which only root can open. `DB_NAME`, `BACKUP_DIR` and `BACKUP_KEY` set another database, folder or key: `sudo DB_NAME=other deploy/backup/backup.sh`.

### Back up every day

The timer starts the backup of the release in use every night, some time between 3:15 and 3:30, or right after the next start if the server was off:

```bash
sudo install -d -m 700 /var/backups/app
sudo install -m 644 deploy/backup/systemd/* /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now app-backup.timer
sudo systemctl start app-backup.service
journalctl -u app-backup.service
systemctl list-timers app-backup.timer
```

Each successful backup removes those older than 14 days, also the ones that releases made. A failed one removes nothing. `KEEP_DAYS` sets another number.

**Copy them to another place.** Without that, a lost server means lost backups. `rclone` can copy to most storage services:

```bash
sudo apt install rclone
sudo rclone config --config /etc/app/rclone.conf
printf 'BACKUP_REMOTE=my-storage:my-bucket/app\nRCLONE_CONFIG=/etc/app/rclone.conf\n' | sudo tee /etc/app/backup.env
sudo chmod 600 /etc/app/rclone.conf /etc/app/backup.env
sudo systemctl start app-backup.service
```

Use a storage key that can add files but not delete them, so that someone who takes over the server cannot remove the copies. Let the storage service delete old copies by itself. Choose a service with fixed keys, such as S3 or B2: the backup cannot save a renewed login in `/etc`.

**Notice failures.** A failed backup or copy makes the service fail. `systemctl --failed` lists it, and `journalctl -u app-backup.service` says why. Look at this regularly, together with a test restore.

### Restore

Restoring needs the private key, so do it on your own computer with a MySQL there. Try this regularly; a backup that was never restored is only a hope:

```bash
deploy/backup/restore.sh app-20261228T031500Z.sql.gpg
```

It reads the whole backup first and refuses one that is damaged. Then it makes a new database, such as `app_restored_20261228_091500`, and never changes an existing one. A second argument sets the name. It runs `sudo mysql`; set `MYSQL` for another command, such as `MYSQL="mysql --user=me --password"`.

**To restore on the server,** open the backup on your own computer and send the readable dump, so that the private key stays with you:

```bash
gpg --decrypt app-20261228T031500Z.sql.gpg | ssh your-server 'umask 077; cat > app.sql'
```

On the server, restore it under a new name first and look at it. To replace the real database, stop the API, make a last backup, drop `app` and restore under that name:

```bash
deploy/backup/restore.sh app.sql
app_pm2 stop app-api
sudo deploy/backup/backup.sh
sudo mysql -e 'DROP DATABASE app'
deploy/backup/restore.sh app.sql app
app_pm2 start app-api
shred -u app.sql
```

The rights of `app` and `app_migration` belong to the name `app`, so they still work.

## Releases

Each release has its own folder in `/srv/app/releases`, and `/srv/app/current` points to the one in use. Root owns the folders, so the API cannot change its own code.

| File                  | What it does                                            |
| --------------------- | ------------------------------------------------------- |
| `release/package.sh`  | on your computer: builds the app into `app.tar.gz`      |
| `release/release.sh`  | on the server: installs that archive and switches to it |
| `release/rollback.sh` | on the server: goes back to an earlier release          |
| `release/common.sh`   | what the scripts on the server share                    |

### Try it without a server

```bash
npm run build
node deploy/release/check.js
```

This makes real releases in a temporary folder, with a MySQL and PM2 of its own, and tries releases that cannot start, never answer or are interrupted. It takes one to two minutes. Ctrl+C stops everything; `--once` stops after the checks.

### Prepare the server once

Do the parts MySQL, PM2 and Backups first. Then make the folder, and the user that runs the migrations. It is not `app`, so the API can never see the password of `app_migration`:

```bash
sudo install -d -m 755 /srv/app
sudo useradd --system --no-create-home --shell /usr/sbin/nologin app-migration
```

### Make a release

On your computer. This builds the last commit in a temporary folder, so changes that are not committed are left out:

```bash
deploy/release/package.sh
scp app.tar.gz your-server:
```

On the server. For the first release, unpack the scripts from the archive; later ones can use those of the release in use:

```bash
mkdir -p first && tar -xzf app.tar.gz -C first deploy
sudo first/deploy/release/release.sh app.tar.gz
```

```bash
sudo /srv/app/current/deploy/release/release.sh app.tar.gz
```

The script installs the packages, makes a backup, migrates, switches `current` and restarts the API. Then it waits until `/api/health/ready` answers from the new folder. If that takes longer than 60 seconds, it switches back to the release before and restarts that one. If anything fails before the switch, the running API is not touched. A failed release is removed.

**Migrations are not undone** when a release is switched back. So write each migration so that the release before still works with it. Add a column first, and remove the old one a release later. If the data itself is damaged, restore the backup that the release made.

### Go back

```bash
sudo /srv/app/current/deploy/release/rollback.sh
```

This switches to the release before the one in use and checks it in the same way. Give a name to choose another one: `rollback.sh 20261228T091500Z`. The names are the folders in `/srv/app/releases`. The database stays as it is.

The last 5 releases are kept; each new release removes older ones, but never the one in use. `KEEP_RELEASES` sets another number.
