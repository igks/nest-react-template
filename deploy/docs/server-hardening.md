# Server hardening

For a new Ubuntu 24.04 server, after [prepare-server.md](prepare-server.md) and before the app is on it. Do the steps in order. Each one has a check and a way back.

**Do not lock yourself out.** Keep one SSH session open until the end of step 2, and test every change in a second one. Make sure that you can reach the server through your provider's web console, which works without SSH.

Commands run on the server, unless a step says otherwise. Run those with `deploy/…` in a copy of this repository there, or copy the files over first with `scp`.

## 1. Your own user, with a key

On your computer, make a key if you have none, with a passphrase:

```bash
ssh-keygen -t ed25519
```

On the server, as root:

```bash
adduser me
usermod -aG sudo me
```

On your computer:

```bash
ssh-copy-id me@your-server
```

**Check**, in a second terminal. The first command must log in without asking for the password of `me`, and the second must answer `root`:

```bash
ssh -o PasswordAuthentication=no me@your-server
sudo whoami
```

Do not go on until both work.

**Way back:** as root, `deluser --remove-home me`.

## 2. SSH with keys only, and no root login

```bash
sudo install -m 644 deploy/server/sshd.conf /etc/ssh/sshd_config.d/00-app.conf
sudo sshd -t && sudo systemctl restart ssh
```

The name starts with `00` because SSH uses the first value that it finds, and providers often add a file that allows passwords.

**Check.** Your open session stays. In a second terminal:

```bash
ssh me@your-server
ssh -o PubkeyAuthentication=no me@your-server
ssh root@your-server
```

The first logs in. The other two answer `Permission denied (publickey)`. On the server, this shows the settings in use:

```bash
sudo sshd -T | grep -E 'permitrootlogin|passwordauthentication|authenticationmethods'
```

**Way back**, from the open session or the web console:

```bash
sudo rm /etc/ssh/sshd_config.d/00-app.conf
sudo systemctl restart ssh
```

## 3. Firewall

Allow SSH first, then turn it on. If SSH uses another port, allow that one instead of `OpenSSH`:

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

**Check.** Log in once more in a second terminal. Then:

```bash
sudo ufw status verbose
sudo ss -ltnp
```

Only 22, 80 and 443 are allowed. In the second list, MySQL (3306), the API (3010) and Nginx's port for mails (3011) may only have the address `127.0.0.1`. If your provider has a firewall of its own, open the same three ports there.

**Way back:** `sudo ufw disable`

## 4. Automatic security updates

```bash
sudo apt update && sudo apt upgrade
sudo apt install unattended-upgrades
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' | sudo tee /etc/apt/apt.conf.d/20auto-upgrades
printf 'Unattended-Upgrade::Automatic-Reboot "true";\nUnattended-Upgrade::Automatic-Reboot-Time "04:30";\n' | sudo tee /etc/apt/apt.conf.d/52app-reboot
```

The second file lets the server reboot at 4:30 when an update needs it, after the nightly backup. PM2 then starts the API again.

**Check:**

```bash
sudo unattended-upgrade --dry-run --debug
systemctl list-timers 'apt-daily*'
```

This covers Ubuntu's own packages, such as Nginx and MySQL. Update Node.js from NodeSource, PM2 and the app's packages yourself.

**Way back:** `sudo rm /etc/apt/apt.conf.d/52app-reboot` stops the reboots; `sudo apt remove unattended-upgrades` stops the updates.

## 5. fail2ban

It blocks an address for an hour after 5 failed SSH logins in 10 minutes, and longer each time after that:

```bash
sudo apt install fail2ban
sudo install -m 644 deploy/server/fail2ban.local /etc/fail2ban/jail.d/app.local
sudo fail2ban-client -t && sudo systemctl restart fail2ban
```

**Check:** `sudo fail2ban-client status sshd`

**Way back.** Unblock one address, or stop it:

```bash
sudo fail2ban-client set sshd unbanip 203.0.113.9
sudo systemctl disable --now fail2ban
```

## 6. Time

Logins, certificates and backups need the right time. Ubuntu sets it over the network:

```bash
sudo timedatectl set-ntp true
```

**Check:** `timedatectl` shows `System clock synchronized: yes` and `NTP service: active`.

**Way back:** `sudo timedatectl set-ntp false`

## 7. Log rotation

Nginx, MySQL and the system rotate their own logs. PM2 does not, so do this step after the first deployment in [deploy-app.md](deploy-app.md):

```bash
sudo install -m 644 -o root -g root deploy/server/logrotate.conf /etc/logrotate.d/app
```

It keeps 14 days, compressed.

**Check.** The first command only shows what would happen; the second does it once:

```bash
sudo logrotate -d /etc/logrotate.d/app
sudo logrotate -f /etc/logrotate.d/app
sudo ls -l /var/lib/app/.pm2/logs
```

**Way back:** `sudo rm /etc/logrotate.d/app`

## 8. Uptime check

Do this when the app runs. Use a service **outside** the server, because a server that is down cannot report itself. Let it open `https://your-domain.com/api/health/ready` every minute or so, and send you a message when the answer is not 200. That address also checks MySQL. If the service can do it, also let it warn before the certificate expires.

**Check:** stop the API with `app_pm2 stop app-api`, wait for the message, and start it again with `app_pm2 start app-api`.

**Way back:** remove the check at the service.

Also look at the server itself once in a while:

```bash
systemctl --failed
df -h /
sudo fail2ban-client status sshd
```

## Try the files without a server

```bash
node deploy/server/check.js
```

This gives the files in `deploy/server/` to Ubuntu's own `sshd`, `fail2ban` and `logrotate`, unpacked into `node_modules/.cache`, and rotates some logs in a temporary folder. It changes nothing on your computer.
