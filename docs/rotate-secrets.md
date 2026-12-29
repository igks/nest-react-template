# Replace secrets

Replace a secret **at once when it may have leaked**: it was in a commit, a chat, a log or a screenshot, or somebody who knew it has left. Otherwise replace the access token key, the MySQL passwords and the mail key once a year. Never commit a secret; the secret scan in CI finds many of them, but only after the push.

`app_pm2` is the function from [`deploy/docs/deploy-app.md`](../deploy/docs/deploy-app.md#daily-use), part "Daily use".

## The key of the access tokens

Make a new key with `openssl rand -base64 32`, and open `/etc/app/api.env` with `sudo nano`.

- **Once a year:** move the old key to `ACCESS_TOKEN_PREVIOUS_KEY`, put the new one in `ACCESS_TOKEN_KEY`, and run `app_pm2 restart app-api`. Nobody notices. After 10 minutes, empty `ACCESS_TOKEN_PREVIOUS_KEY` and restart again.
- **After a leak:** put the new key in `ACCESS_TOKEN_KEY`, leave `ACCESS_TOKEN_PREVIOUS_KEY` empty, and restart. Tokens made with the old key stop working at once. The page gets new ones by itself through the session cookie, so nobody has to log in again.

## The MySQL passwords

```bash
sudo mysql -e "ALTER USER app@localhost IDENTIFIED BY RANDOM PASSWORD"
```

This shows the new password once. Put it in `/etc/app/api.env` and run `app_pm2 restart app-api` right away: until then, the API cannot open new connections. For the migrations, do the same with `app_migration@localhost` and `/etc/app/migration.env`; nothing needs a restart.

## The API key of Resend

Only when mail is turned on. Whoever has the key can send mails in the name of your domain, but cannot read the ones that were sent.

1. At Resend, make a new key that may only send, and only for your domain.
2. Put it in `MAIL_API_TOKEN` in `/etc/app/api.env`, and run `app_pm2 restart app-api`.
3. Ask for a reset link for your own account. When the mail has arrived, delete the old key at Resend.

**After a leak, delete the old key first.** Until the new one is in place, no mails go out. Then look at Resend for mails that you did not send. If somebody got into the account at Resend itself, change its password and end its sessions there, and delete all its keys. The mails there hold reset and registration links, which work for 10 minutes.

## The backup key

Make a new pair as described under "Make the keys" in [`deploy/docs/backups.md`](../deploy/docs/backups.md#make-the-keys), and replace `/etc/app/backup-key.asc` on the server. Then start a backup and restore it on your own computer.

**Keep the old private key** as long as you have backups made with it. If the private key itself has leaked, whoever has it can read every old backup they can get: delete those backups, also in the other storage, once the new ones work.

## The certificate

Certbot renews it by itself. After a leak of its private key:

```bash
sudo certbot revoke --cert-name your-domain.com --reason keycompromise --no-delete-after-revoke
sudo certbot renew --cert-name your-domain.com --force-renewal
```

## Passwords and sessions of users

- **One account:** set a temporary password with `user:set-password`. That ends all its sessions too.
- **The database may have been read:** end all sessions with `user:end-sessions -- --all`, replace the key of the access tokens as after a leak, and ask the users to change their passwords. The database only holds slow hashes, but weak passwords can still be found.

Both commands are in [how-it-works.md](how-it-works.md#a-lost-password).

## SSH keys and access of people

Remove the key from `~/.ssh/authorized_keys` on the server, and the person from the GitHub repository. Then replace the secrets they knew.
