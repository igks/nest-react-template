# Backups

A backup is one encrypted file. The server only has the public key, so it can make backups but not read them. The private key stays with you. Every release makes a backup; the timer below adds one each day.

## Make the keys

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

## Back up

```bash
sudo deploy/backup/backup.sh
```

The file goes into `/var/backups/app`, which only root can open. `DB_NAME`, `BACKUP_DIR` and `BACKUP_KEY` set another database, folder or key: `sudo DB_NAME=other deploy/backup/backup.sh`.

## Back up every day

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

## Restore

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
