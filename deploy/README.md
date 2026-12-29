# Deployment

Run the app on one Ubuntu 24.04 server with Nginx, PM2 and MySQL. Nginx is the only part that the internet can reach: it serves the page, passes `/api` on to the API on port 3010 of the same machine, and handles HTTPS.

| Read this                                  | When                                                                   |
| ------------------------------------------ | ---------------------------------------------------------------------- |
| [server-hardening.md](server-hardening.md) | once, for a new server: SSH, firewall, updates                         |
| [prepare-server.md](prepare-server.md)     | once, for each server: Node.js, MySQL, Nginx and PM2                   |
| **[deploy-app.md](deploy-app.md)**         | **to put the app on a prepared server, and for every new release**     |
| [simple-deploy.md](simple-deploy.md)       | for a test or lab server: build, copy, PM2, Nginx                      |
| [mail.md](mail.md)                         | when users should be able to reset their password by email             |
| [backups.md](backups.md)                   | daily backups, and how to restore one                                  |
| [reference.md](reference.md)               | when you want to know why something is set the way it is, or change it |

**Is the server ready already?** Then you only need [deploy-app.md](deploy-app.md).

## Names in the files

| Placeholder    | Meaning                                                               |
| -------------- | --------------------------------------------------------------------- |
| `example.com`  | your domain                                                           |
| `/srv/app`     | the app's folder; the page is served from `current/client/dist` in it |
| `/etc/app`     | the folder with the API's settings                                    |
| `/var/lib/app` | the home folder of the app's user, `app`, with PM2's files            |
| `app`          | in the MySQL files: the database and its user                         |

The steps fill in your domain. The other names can stay as they are, unless a second app made from this template goes on the same server; see [reference.md](reference.md#a-second-app-on-one-server).

## Try it without a server

After `npm run build`, `node deploy/<part>/check.js` tries the files of one part on your own computer: `nginx`, `pm2`, `mysql`, `backup`, `release` or `server`. It installs nothing and changes nothing outside this folder. **Run all of them before every deployment**, as [deploy-app.md](deploy-app.md#before-every-deployment) shows; they are not part of `npm test` or CI. [reference.md](reference.md#the-check-scripts) says what each one does.
