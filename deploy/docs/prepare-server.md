# Prepare the server

Once for each server. **Skip every step whose program is already there and works.** For a new server, do [server-hardening.md](server-hardening.md) right after this, on the same day: until then, SSH may still accept passwords and there is no firewall. Everything about the app itself is in [deploy-app.md](deploy-app.md).

Run commands with `deploy/…` in a copy of this repository on the server, or copy the files over first with `scp`.

**Other apps on this server?** Look before each step: step 2 restarts MySQL and closes it to other computers, and step 3 removes the default site of Nginx. The notes say what to leave out.

## 1. Node.js

Look first if it is there already:

```bash
sudo node -v
```

Is it 22.22.2 or newer? Then go on with step 2. Otherwise install Node.js 26 from NodeSource, because Ubuntu's own package is too old:

```bash
curl -fsSL https://deb.nodesource.com/setup_26.x -o nodesource_setup.sh
less nodesource_setup.sh   # read it before running it as root
sudo -E bash nodesource_setup.sh
sudo apt-get install -y nodejs
```

**Check:** `sudo node -v` shows 26. A version from `nvm` is not enough, because it belongs to one user, and PM2 and the release script run as others.

**Other apps on this server that use Node.js?** This changes the version for them too, unless they bring their own. Check first that they work with it. [versions.md](../../docs/versions.md) says how long each version is supported and how to go back.

## 2. MySQL

Install MySQL and its settings. Its log should show no error, and `ss` only addresses that start with `127.0.0.1`:

```bash
sudo apt install mysql-server
sudo install -m 644 deploy/mysql/app.cnf /etc/mysql/mysql.conf.d/zz-app.cnf
sudo systemctl restart mysql
sudo tail /var/log/mysql/error.log
sudo ss -ltnp | grep mysqld
```

**Is MySQL there already, with other databases?** Install only the package if it is missing, and leave out `app.cnf` when another computer uses this MySQL.

## 3. Nginx and certbot

```bash
sudo apt install nginx certbot
sudo rm /etc/nginx/sites-enabled/default
sudo mkdir -p /var/www/certbot
```

The second line removes the example site, which also claims port 80. Leave it out when you use that file for a site of your own.

Point the domain's DNS records at the server, and open ports 80 and 443.

**Check:** `sudo nginx -t` reports no problem.

## 4. PM2

Always give the exact version, and change it here first when you upgrade:

```bash
sudo npm install --global --ignore-scripts pm2@7.1.4
```

**Check:** `sudo pm2 -v` shows that version.

The server is ready. Continue with [deploy-app.md](deploy-app.md).
