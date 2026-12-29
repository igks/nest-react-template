# Deployment

Run the app on one Ubuntu 24.04 server with Nginx, PM2 and MySQL. Nginx is the only part that the internet can reach: it serves the page, passes `/api` on to the API on port 3010 of the same machine, and handles HTTPS.

For a new server, do these in order:

| Step | Read this                                       | When                                                                                   |
| ---- | ----------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1    | [prepare-server.md](docs/prepare-server.md)     | once, for each server: Node.js, MySQL, Nginx and PM2; skip what is there already       |
| 2    | [server-hardening.md](docs/server-hardening.md) | once, right after step 1, for a server that is not secured yet: SSH, firewall, updates |
| 3    | **[deploy-app.md](docs/deploy-app.md)**         | **to put the app on a prepared server, and for every new release**                     |

The others, when you need them:

| Read this                                 | When                                                                   |
| ----------------------------------------- | ---------------------------------------------------------------------- |
| [simple-deploy.md](docs/simple-deploy.md) | for a test or lab server: build, copy, PM2, Nginx                      |
| [mail.md](docs/mail.md)                   | when users should be able to reset their password by email             |
| [backups.md](docs/backups.md)             | daily backups of the database and the files, and how to restore them   |
| [reference.md](docs/reference.md)         | when you want to know why something is set the way it is, or change it |

**Is the server ready already?** Then you only need [deploy-app.md](docs/deploy-app.md).

## Names in the files

| Placeholder    | Meaning                                                               |
| -------------- | --------------------------------------------------------------------- |
| `example.com`  | your domain                                                           |
| `/srv/app`     | the app's folder; the page is served from `current/client/dist` in it |
| `/etc/app`     | the folder with the API's settings                                    |
| `/var/lib/app` | the home folder of the app's user, `app`, with PM2's files            |
| `app`          | in the MySQL files: the database and its user                         |

The steps fill in your domain. The other names can stay as they are, unless a second app made from this template goes on the same server; see [reference.md](docs/reference.md#a-second-app-on-one-server).

## Try it without a server

After `npm run build`, `node deploy/<part>/check.js` tries the files of one part on your own computer: `nginx`, `pm2`, `mysql`, `backup`, `release` or `server`. It installs nothing and changes nothing outside this folder. **Run all of them before every deployment** with `npm run deploy:check`, as [deploy-app.md](docs/deploy-app.md#before-every-deployment) shows; they are not part of `npm test` or CI. [reference.md](docs/reference.md#the-check-scripts) says what each one does.
