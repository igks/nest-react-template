# Deploy the app, the simple way

Build, copy, set the env, start PM2, configure Nginx. It uses your own user and your own PM2, so there is little to set up. Good for a test or lab server.

**For real users, take [deploy-app.md](deploy-app.md).** The simple way has no automatic backup, no way back when a release fails, and a few seconds without the app at each update. The app also runs as you, so somebody who takes it over can read your files and your other apps.

**Before the first time and before every update, run the [deployment checks](deploy-app.md#before-every-deployment)** on your computer, and go on only when all of them pass.

You need Node.js 22.22.2 or newer, PM2, MySQL and Nginx on the server. The app uses the folder `/srv/app`, the ports 3010 and 3011, and the name `app` in MySQL and Nginx. These commands must find nothing:

```bash
ls -d /srv/app
sudo ss -ltnp | grep -E '3010|3011'
sudo mysql -e "SHOW DATABASES LIKE 'app'"
```

## First time

### 1. Build and copy

On your computer. This builds your last commit:

```bash
deploy/release/package.sh
scp app.tar.gz your-server:
```

All other steps are on the server:

```bash
sudo mkdir /srv/app
sudo chown $USER: /srv/app
cd /srv/app
tar -xzf ~/app.tar.gz
npm ci --omit=dev --workspace server --ignore-scripts
```

The folder is not in your home, because Nginx cannot read files there.

### 2. Database

Open `sudo mysql` and run this with a password of your own:

```sql
CREATE DATABASE app CHARACTER SET utf8mb4;
CREATE USER app@localhost IDENTIFIED BY '<your-password>';
GRANT ALL PRIVILEGES ON app.* TO app@localhost;
```

### 3. Env

```bash
cd /srv/app
cp deploy/pm2/api.env.example api.env
chmod 600 api.env
mkdir -m 700 uploads
nano api.env
```

| Name                    | Value                                                          |
| ----------------------- | -------------------------------------------------------------- |
| `APP_ORIGIN`            | the address in the browser, exactly: `https://your-domain.com` |
| `REGISTRATION_ENABLED`  | `true`, so that you can create an account                      |
| `ACCESS_TOKEN_KEY`      | the output of `openssl rand -base64 32`                        |
| `DB_USER` and `DB_NAME` | `app`                                                          |
| `DB_PASSWORD`           | the password from step 2, between single quotes                |
| `UPLOAD_DIR`            | `/srv/app/uploads`                                             |

Leave the settings for mail and `EMAIL_VERIFICATION_ENABLED` as they are; see step 6.

**May anybody create an account?** Then turn on mail and the check of new accounts before you tell others about the app, or somebody can register with the address of another person. [mail.md](mail.md#6-check-new-accounts) has the steps. Your own first account is made before that and is not checked, which is fine.

### 4. Tables and PM2

```bash
cd /srv/app/server
node --env-file=../api.env ../node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js
cd /srv/app
sed -e 's#/srv/app/current/#/srv/app/#' -e 's#/etc/app/#/srv/app/#' deploy/pm2/ecosystem.config.cjs > ecosystem.config.cjs
pm2 start ecosystem.config.cjs
pm2 save
```

**Check:** `curl http://127.0.0.1:3010/api/health/ready` answers `{"status":"ok"}`. If not, look at `pm2 logs app-api`.

Does PM2 not start by itself after a reboot yet? Run `pm2 startup`, and then the command that it prints.

### 5. Nginx

Put your domain in the first line. Without a domain, make up a name such as `app.lab`:

```bash
domain=your-domain.com
cd /srv/app/deploy/nginx
sudo cp snippets/app-*.conf /etc/nginx/snippets/
sudo cp conf.d/app-0*.conf conf.d/app-10-http.conf /etc/nginx/conf.d/
sudo sed -i -e '1,/^}/d' -e "s/example\.com/$domain/g" /etc/nginx/conf.d/app-10-http.conf
sudo nginx -t && sudo systemctl reload nginx
```

The `1,/^}/d` leaves out the first block of the file, which can clash with your other sites. If `nginx -t` fails, do not reload; your other sites then keep running.

Now the certificate. **With a domain** that points to this server:

```bash
sudo mkdir -p /var/www/certbot
sudo certbot certonly --webroot -w /var/www/certbot -d "$domain" --deploy-hook "systemctl reload nginx"
certificate=/etc/letsencrypt/live/$domain
```

**Without a domain**, make one yourself. The browser then shows a warning, which you can accept:

```bash
certificate=/etc/ssl/app
sudo mkdir -p "$certificate"
sudo openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 365 \
  -subj "/CN=$domain" -addext "subjectAltName=DNS:$domain" \
  -keyout "$certificate/privkey.pem" -out "$certificate/fullchain.pem"
```

Then the site itself, in the same shell:

```bash
sudo cp conf.d/app-20-https.conf /etc/nginx/conf.d/
sudo sed -i -e '1,/^}/d' -e "s#/etc/letsencrypt/live/example\.com#$certificate#" \
  -e "s/example\.com/$domain/g" -e 's#/srv/app/current/#/srv/app/#' /etc/nginx/conf.d/app-20-https.conf
sudo nginx -t && sudo systemctl reload nginx
```

With a made-up name, tell your own computer where it is: add the line `<IP of the server> app.lab` to `/etc/hosts` there.

**Check:** open `https://your-domain.com` and create an account.

### 6. Mail, if you want it

Users can then reset their password by email, and new accounts can need a link by email. This server needs Nginx for it too, because in production the API accepts no other way to the mail service:

```bash
sudo cp /srv/app/deploy/nginx/conf.d/app-30-mail.conf /etc/nginx/conf.d/
sudo nginx -t && sudo systemctl reload nginx
```

[mail.md](mail.md#turn-it-on) has the rest: the domain, the key and the settings.

## Every update

On your computer, after the [deployment checks](deploy-app.md#before-every-deployment):

```bash
deploy/release/package.sh
scp app.tar.gz your-server:
```

On the server. The second line saves the database first, because a migration cannot always be undone:

```bash
cd /srv/app
(umask 077; sudo mysqldump --single-transaction app > ~/app-before-update.sql)
rm -rf server/dist client/dist
tar -xzf ~/app.tar.gz
npm ci --omit=dev --workspace server --ignore-scripts
(cd server && node --env-file=../api.env ../node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js)
pm2 restart app-api
```

`api.env` and `ecosystem.config.cjs` stay as they are. If `api.env` has no `EMAIL_VERIFICATION_ENABLED` yet, add the missing settings **before** the update, as in [mail.md](mail.md#update-a-server-that-runs-already).

If it has no `UPLOAD_DIR` yet, make the folder and add the setting before the update too:

```bash
mkdir -m 700 /srv/app/uploads
echo 'UPLOAD_DIR=/srv/app/uploads' >> /srv/app/api.env
```

After the update, do [step 3 for Nginx](deploy-app.md#add-files-to-a-server-that-runs-already), with `/srv/app` in place of `/srv/app/current`.

The uploaded files are in no backup here; copy `/srv/app/uploads` yourself.

**Do you build on the server?** Keep a clone of the repository there, outside `/srv/app`. Run `git pull` and `deploy/release/package.sh` in it, and use its `app.tar.gz` in the steps above.

## Remove it again

```bash
pm2 delete app-api && pm2 save
sudo rm /etc/nginx/conf.d/app-*.conf /etc/nginx/snippets/app-*.conf
sudo nginx -t && sudo systemctl reload nginx
```

What is left is the folder `/srv/app`, the database `app` and its user. **Deleting those also deletes the accounts and everything that users stored:** `rm -r /srv/app`, and in `sudo mysql`: `DROP DATABASE app; DROP USER app@localhost;`
