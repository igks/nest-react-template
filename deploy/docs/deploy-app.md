# Deploy the app

For a server that is ready: Node.js, MySQL, Nginx, certbot and PM2 work, and the domain points to it. If not, start with [prepare-server.md](prepare-server.md), and then secure it with [server-hardening.md](server-hardening.md).

- **[Before every deployment](#before-every-deployment): the deployment checks**
- [First deployment](#first-deployment): steps 1 to 6, once
- [Every new release](#every-new-release): three commands
- [Go back to an earlier release](#go-back-to-an-earlier-release)
- [Daily use](#daily-use)

## Before every deployment

**Important: run the deployment checks first, and deploy only when all of them pass.** They try the files in `deploy/` with the built app: the limits and headers of Nginx, the rights in MySQL, restarts, backups, and going back after a failed release. `npm test` tests none of this and CI only a small part, so a mistake would first show on your server.

On your computer, with your changes committed and `.env.test` in place:

```bash
npm ci
npm run deploy:check
```

This builds the app and takes a few minutes. It stops at the first part that fails and names it; at the end it has to say "All 6 parts passed". What each one does is in [reference.md](reference.md#the-check-scripts).

## First deployment

### 1. Build the app

On your computer. This builds the last commit in a temporary folder, so changes that are not committed are left out:

```bash
deploy/release/package.sh
```

Each release saves the database first, encrypted with a key of yours. Make the key as described in [backups.md](backups.md#make-the-keys), then copy both files to the server:

```bash
scp app.tar.gz backup-key.asc your-server:
```

All other steps are on the server, in the unpacked files:

```bash
mkdir -p first && tar -xzf app.tar.gz -C first && cd first
```

**Other apps on this server?** These commands must find nothing, or the names or the ports are taken; then see [reference.md](reference.md#a-second-app-on-one-server):

```bash
id app
ls -d /srv/app /etc/app
sudo ss -ltnp | grep -E '3010|3011'
```

### 2. Users and folders

`app` runs the API. `app-migration` changes the tables; it is a user of its own, so the API can never see that password:

```bash
sudo useradd --system --create-home --home-dir /var/lib/app --shell /usr/sbin/nologin app
sudo useradd --system --no-create-home --shell /usr/sbin/nologin app-migration
sudo chmod 750 /var/lib/app
sudo install -d -m 700 -o app -g app /var/lib/app/uploads
sudo install -d -m 755 /srv/app
sudo install -d -m 750 -o root -g app /etc/app
sudo install -m 644 ~/backup-key.asc /etc/app/backup-key.asc
```

### 3. Database and settings

MySQL makes the two passwords and shows each one once:

```bash
sudo mysql --table < deploy/mysql/accounts.sql
```

Make the two files with settings:

```bash
sudo install -m 640 -o root -g app deploy/pm2/api.env.example /etc/app/api.env
sudo install -m 600 /dev/null /etc/app/migration.env
sudo nano /etc/app/api.env
sudo nano /etc/app/migration.env
```

In `api.env`, fill in the empty values:

| Name                    | Value                                                       |
| ----------------------- | ----------------------------------------------------------- |
| `APP_ORIGIN`            | exactly `https://your-domain.com`, or logging in is refused |
| `REGISTRATION_ENABLED`  | `true` when anyone may create an account, otherwise `false` |
| `ACCESS_TOKEN_KEY`      | the output of `openssl rand -base64 32`                     |
| `DB_USER` and `DB_NAME` | `app`                                                       |
| `DB_PASSWORD`           | the password of `app`                                       |

Leave the settings for mail and `EMAIL_VERIFICATION_ENABLED` as they are for now; [mail.md](mail.md) turns them on later.

`UPLOAD_DIR` is the folder `uploads` from step 2. A user can store 200 MB there, and the backups need up to six times as much. The API refuses uploads when less than 1 GB would stay free.

**May anybody create an account?** Then turn on mail and the check of new accounts before you tell others about the app, or somebody can register with the address of another person. [mail.md](mail.md#6-check-new-accounts) has the steps. Your own first account is made before that and is not checked, which is fine.

`migration.env` gets these lines:

```bash
NODE_ENV=production
DB_SOCKET=/var/run/mysqld/mysqld.sock
DB_USER=app_migration
DB_PASSWORD='<the password of app_migration>'
DB_NAME=app
```

Put a value with `#`, spaces or quotes between single quotes.

### 4. The service

systemd starts PM2 as `app`, and PM2 starts the API:

```bash
sudo install -m 644 deploy/pm2/ecosystem.config.cjs /etc/app/
sudo pm2 startup systemd -u app --hp /var/lib/app
sudo install -d /etc/systemd/system/pm2-app.service.d
sudo install -m 644 deploy/pm2/pm2-app.service.d/hardening.conf /etc/systemd/system/pm2-app.service.d/
sudo systemctl daemon-reload
sudo systemctl enable --now pm2-app
```

### 5. The first release

```bash
sudo deploy/release/release.sh ~/app.tar.gz
```

**Check:** `curl http://127.0.0.1:3010/api/health/ready` answers `{"status":"ok"}`.

### 6. The Nginx site

Without IPv6 on the server, remove the `listen [::]` lines. Always run `nginx -t` before a reload.

1. Copy everything except the HTTPS file, with your domain filled in:

   ```bash
   cd deploy/nginx
   fill() { sed -e 's/example\.com/your-domain.com/g' "$1" | sudo tee "/etc/nginx/$1" > /dev/null; }
   for file in snippets/*.conf conf.d/app-0*.conf conf.d/app-10-http.conf; do fill "$file"; done
   sudo nginx -t && sudo systemctl reload nginx
   ```

2. Get the certificate. Certbot remembers the hook, so Nginx also reloads after every renewal:

   ```bash
   sudo certbot certonly --webroot -w /var/www/certbot -d your-domain.com \
     --deploy-hook "nginx -t && systemctl reload nginx"
   ```

3. Add the HTTPS file, in the same shell:

   ```bash
   fill conf.d/app-20-https.conf
   sudo nginx -t && sudo systemctl reload nginx
   ```

4. Check that renewal works. Ubuntu's certbot package renews by itself, through a systemd timer:

   ```bash
   sudo certbot renew --dry-run
   systemctl list-timers certbot.timer
   ```

**Other sites on this server?** `nginx -t` then may say `duplicate default server`. The first `server` block of both files answers for unknown domains, and a server can have only one of those. Take it out, and test again:

```bash
sudo sed -i '1,/^}/d' /etc/nginx/conf.d/app-10-http.conf
sudo sed -i '1,/^}/d' /etc/nginx/conf.d/app-20-https.conf
```

Run each line once only, and the second one only when that file is there. `app-00-limits.conf` sets the answer 429 for limited requests of all sites; when it says that `limit_req_status` or `limit_conn_status` is a duplicate, delete that line from it.

**Check:** open `https://your-domain.com` and create an account.

### Afterwards

- Let users reset their password by email, and check the address of new accounts: [mail.md](mail.md).
- Turn on [daily backups](backups.md#back-up-every-day). Until then, only releases make one.
- Let the logs rotate: [server-hardening.md, step 7](server-hardening.md#7-log-rotation).
- Delete the folder `first`.

## Every new release

**Run the [deployment checks](#before-every-deployment) first.** Then on your computer, and after that on the server:

```bash
deploy/release/package.sh
scp app.tar.gz your-server:
```

```bash
sudo /srv/app/current/deploy/release/release.sh app.tar.gz
```

**Does `/etc/app/api.env` have no `EMAIL_VERIFICATION_ENABLED` yet?** Add the missing settings first, as in [mail.md](mail.md#update-a-server-that-runs-already), or the new release does not start.

**Does it have no `UPLOAD_DIR` yet?** The same is true for files: [do these steps first](#add-files-to-a-server-that-runs-already).

The script installs the packages, makes a backup, migrates, switches `current` and restarts the API. Then it waits until `/api/health/ready` answers from the new folder. If that takes longer than 60 seconds, it switches back to the release before and restarts that one. If anything fails before the switch, the running API is not touched. A failed release is removed.

**Migrations are not undone** when a release is switched back. So write each migration so that the release before still works with it. Add a column first, and remove the old one a release later. If the data itself is damaged, restore the backup that the release made.

## Add files to a server that runs already

A server from before the page "Files" needs a folder, a setting and a few lines in Nginx. Keep to this order: without the first two, the new release does not start, and `release.sh` switches back.

1. Make the folder and add the setting:

   ```bash
   sudo install -d -m 700 -o app -g app /var/lib/app/uploads
   echo 'UPLOAD_DIR=/var/lib/app/uploads' | sudo tee -a /etc/app/api.env > /dev/null
   ```

2. Install the new release as above.

3. Tell Nginx about the uploads. Until then, it refuses files over 64 KB. This adds two files and one line, and changes nothing else:

   ```bash
   cd /srv/app/current/deploy/nginx
   sudo cp snippets/app-files.conf /etc/nginx/snippets/
   sudo cp conf.d/app-05-files.conf /etc/nginx/conf.d/
   grep -q app-files.conf /etc/nginx/conf.d/app-20-https.conf ||
     sudo sed -i 's#^    location /api/ {#    include snippets/app-files.conf;\n\n&#' /etc/nginx/conf.d/app-20-https.conf
   grep app-files.conf /etc/nginx/conf.d/app-20-https.conf
   sudo nginx -t && sudo systemctl reload nginx
   ```

   The last `grep` must show one line.

4. Do you have the daily backup? Then add the one for the files:

   ```bash
   sudo install -m 644 /srv/app/current/deploy/backup/systemd/* /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl start app-backup.service
   systemctl --failed
   sudo ls -l /var/backups/app
   ```

**Check:** upload a photo on the page "Files", and download it again. `sudo -u www-data ls /var/lib/app/uploads` must be refused.

## Go back to an earlier release

```bash
sudo /srv/app/current/deploy/release/rollback.sh
```

This switches to the release before the one in use and checks it in the same way. Give a name to choose another one: `rollback.sh 20261228T091500Z`. The names are the folders in `/srv/app/releases`. The database stays as it is.

The last 5 releases are kept; each new release removes older ones, but never the one in use. `KEEP_RELEASES` sets another number.

## Daily use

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

`sudo grep limiting /var/log/nginx/error.log` shows whose requests were limited. `sudo du -sh /var/lib/app/uploads` shows the space of all files, and this who uses the most:

```bash
sudo mysql app -e 'SELECT user_id, COUNT(*) AS files, ROUND(SUM(size) / 1024 / 1024) AS mb FROM files GROUP BY user_id ORDER BY mb DESC LIMIT 10'
```
