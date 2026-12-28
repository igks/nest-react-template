# Versions and upgrades

Checked on 2026-12-27. Look at the dates again before you choose.

|         | Minimum                             | Recommended for production | Newest LTS            |
| ------- | ----------------------------------- | -------------------------- | --------------------- |
| Node.js | 22.22.2, supported until 2027-04-30 | 26 LTS, until 2029-04-30   | 26                    |
| MySQL   | 8.0.13, support ended 2026-04-30    | 8.4 LTS, until 2032-04-30  | 9.7, until 2034-04-30 |

- Node 24 also works, but has been in maintenance since 2026-10-20 and ends 2028-04-30.
- MySQL 8.4 is recommended over 9.7 because 8.0 can be upgraded to it directly. Going to 9.7 means 8.0 to 8.4 first, then 8.4 to 9.7; an LTS series cannot be skipped.

## Node.js: new setup or upgrade to 26 (Ubuntu, NodeSource)

```bash
curl -fsSL https://deb.nodesource.com/setup_26.x -o nodesource_setup.sh
less nodesource_setup.sh   # read it before running it as root
sudo -E bash nodesource_setup.sh
sudo apt-get install -y nodejs
node -v
npm ci                     # in the project; reinstalls native modules
```

Then run the checks in [`README.md`](../README.md#checks). On a server, also restart the PM2 service, because its running process still uses the old version. To go back, run the same steps with `setup_22.x` and `sudo apt-get install -y --allow-downgrades 'nodejs=22.*'`.

## MySQL 8.4: new server (Ubuntu 24.04)

1. Download the `mysql-apt-config` package from <https://dev.mysql.com/downloads/repo/apt/>.
2. Install it and choose `mysql-8.4-lts` in the dialog:

```bash
sudo dpkg -i mysql-apt-config_*_all.deb
sudo apt-get update
sudo apt-get install mysql-server
mysql --version
```

## MySQL: upgrade from 8.0 to 8.4

This upgrades the whole MySQL server, so it affects **every** database on it, also those of other projects. There is no in-place way back: returning to 8.0 means loading the dump into a new 8.0 server.

1. Back up everything, and test that the dump can be restored:

```bash
(umask 077; sudo mysqldump --all-databases --routines --events --triggers --single-transaction > mysql-8.0-backup.sql)
```

2. Add the APT repository as above, choose `mysql-8.4-lts`, and run `sudo apt-get update`. Do not install the server yet.
3. Run Oracle's upgrade checker with a MySQL admin account, and fix every error it reports:

```bash
sudo apt-get install mysql-shell
mysqlsh -- util check-for-server-upgrade { --user=<admin> --host=localhost --port=3306 } --target-version=8.4.13 --config-path=/etc/mysql/my.cnf
```

4. Find accounts that use `mysql_native_password`, which 8.4 turns off by default. Move them to `caching_sha2_password`, or they can no longer log in:

```sql
SELECT user, host FROM mysql.user WHERE plugin = 'mysql_native_password';
ALTER USER '<user>'@'<host>' IDENTIFIED WITH caching_sha2_password BY '<new password>';
```

5. Stop the apps, then upgrade. Do not purge the old Ubuntu packages first; that can break the new server.

```bash
sudo apt-get install mysql-server
sudo mysql -e "SELECT VERSION();"
```

6. Start the apps, then run `npm run db:migrate` and `npm run test:e2e`.
