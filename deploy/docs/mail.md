# Mail

Mail does two things, and each has its own setting:

| `MAIL_ENABLED` | `EMAIL_VERIFICATION_ENABLED` | What happens                                                                                                                     |
| -------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `true`         | `true`                       | a new account needs a link by email; users can reset their password by email                                                     |
| `true`         | `false`                      | nobody checks the address of a new account; users can reset their password by email                                              |
| `false`        | `false`                      | nobody checks the address of a new account; you set lost passwords [from the server](../../docs/how-it-works.md#a-lost-password) |
| `false`        | `true`                       | the API does not start, because the links need mail                                                                              |

**May anybody create an account? Then turn both on.** Otherwise somebody can register with the address of another person. The mails go out through [Resend](https://resend.com).

The API cannot reach the internet itself. It gives each mail to Nginx on the same server, and Nginx passes it on to Resend; [reference.md](reference.md#mail) says why.

- [Update a server that runs already](#update-a-server-that-runs-already): read this first when the app is older than this guide
- [Turn it on](#turn-it-on): steps 1 to 5 for mail, and step 6 to check new accounts
- [When no mail arrives](#when-no-mail-arrives)
- [Limits](#limits)
- [Turn it off](#turn-it-off)
- [Use another mail service](#use-another-mail-service)

The commands are for a server made with [deploy-app.md](deploy-app.md). `app_pm2` is the function from its part [Daily use](deploy-app.md#daily-use). On a server made with [simple-deploy.md](simple-deploy.md), these differ:

|               | deploy-app.md               | simple-deploy.md      |
| ------------- | --------------------------- | --------------------- |
| the settings  | `/etc/app/api.env`          | `/srv/app/api.env`    |
| restart       | `app_pm2 restart app-api`   | `pm2 restart app-api` |
| the log       | `app_pm2 logs app-api`      | `pm2 logs app-api`    |
| the app files | `/srv/app/current/deploy/…` | `/srv/app/deploy/…`   |

## Update a server that runs already

**1. Before you install the release, add the settings that are missing.** Without `MAIL_ENABLED` and `EMAIL_VERIFICATION_ENABLED` the new API does not start: `release.sh` then switches back to the release before, and on a simple server the app stays down until you add them. If the settings for mail are there already, add only the last line:

```bash
MAIL_ENABLED=false
MAIL_FROM=
MAIL_API_URL=http://127.0.0.1:3011
MAIL_API_TOKEN=
EMAIL_VERIFICATION_ENABLED=false
```

**2. Install the release** as always. The app works as before. Whoever has the page open from before must load it again.

**3. Give Nginx the new routes.** Asking for a link belongs under the strict limit for password requests. A release does not change the files in `/etc/nginx`, so until you do this, only the wide limit of the API counts there. This command changes that one line, and nothing else in your file:

```bash
routes='login|register|registration-link|change-password|forgot-password|reset-password'
sudo sed -i -E "s#(location ~\* \^/api/auth/\()[^)]*#\1$routes#" /etc/nginx/conf.d/app-20-https.conf
grep registration-link /etc/nginx/conf.d/app-20-https.conf
sudo nginx -t && sudo systemctl reload nginx
```

`grep` must show one line. If it shows none, your file is older than the limit for password requests; then copy the whole file again, as in the guide that you used for the server.

Now follow the steps below, as far as you have not done them yet.

## Turn it on

### 1. The domain at Resend

Make an account at Resend, and turn on its second login factor if you can: whoever gets into the account can read the links in the mails.

Add your domain there. Resend advises a subdomain that only sends mail, such as `notifications.example.com`. The sender's address must then be at that subdomain. Any region works; it does not change where Resend stores the data, see [decisions.md](../../docs/security/decisions.md#data).

Resend shows a few DNS records. Copy them exactly to the place where you manage your domain:

| Record | What it says                                                         |
| ------ | -------------------------------------------------------------------- |
| SPF    | which servers may send mail for the domain                           |
| DKIM   | the public key that proves that a mail was not changed on the way    |
| DMARC  | what others should do with mail that fails both; you add it yourself |

**A name can have only one SPF record.** If there is one already at the same name, add the part of Resend to it instead of making a second one.

For DMARC, add a `TXT` record with the name `_dmarc`:

```
v=DMARC1; p=none; rua=mailto:<your own address>
```

`p=none` only reports. When all your mails pass for a few weeks, change it to `p=quarantine`, and later to `p=reject`.

Wait until Resend shows the domain as verified. This often takes 15 minutes, and up to 72 hours.

**Leave open tracking and click tracking off,** as they are by default. Click tracking replaces the link in the mail with one of its own, so Resend would see each click on a link.

### 2. The API key

Make a key at Resend that may only send, and only for this domain. Resend shows it once. Paste it straight into the settings in the next step, never into a chat, a mail or the repository.

### 3. The settings

```bash
sudo nano /etc/app/api.env
```

| Name             | Value                                                                     |
| ---------------- | ------------------------------------------------------------------------- |
| `MAIL_ENABLED`   | leave it at `false` until step 5                                          |
| `MAIL_FROM`      | one plain address at the domain of step 1, such as `no-reply@example.com` |
| `MAIL_API_URL`   | `http://127.0.0.1:3011`; the API does not start with an address outside   |
| `MAIL_API_TOKEN` | the key of step 2                                                         |

### 4. Nginx

```bash
sudo cp /srv/app/current/deploy/nginx/conf.d/app-30-mail.conf /etc/nginx/conf.d/
sudo nginx -t && sudo systemctl reload nginx
```

**Check, without sending a mail:**

```bash
curl -i http://127.0.0.1:3011/emails
curl -i -X POST http://127.0.0.1:3011/emails
```

The first one gets 403 from Nginx, because only `POST` is allowed. The second one gets 401 with `missing_api_key`: that answer comes from Resend, so the way there works. A 502 means that it does not; look at the log of Nginx, see [below](#when-no-mail-arrives).

From another computer, `curl http://your-domain.com:3011/emails` must get no answer.

### 5. Turn it on and try it

Set `MAIL_ENABLED=true` in the settings, and restart:

```bash
app_pm2 restart app-api
```

On the login page, choose "Forgot your password?" and enter the address of your own account. **Check:**

- The mail arrives within a minute, and not in the spam folder.
- The link starts with your domain and has `#token=` in it. It opens the page for a new password, and the new password works.
- A second mail says that the password was changed.
- In the source of the mail ("Show original" in Gmail), SPF, DKIM and DMARC say `pass`.

Try it with an address at a second mail service too. Each has its own rules for spam.

### 6. Check new accounts

Do this only when step 5 works, because then nobody can register without a mail. Set `EMAIL_VERIFICATION_ENABLED=true` in the settings, and restart:

```bash
app_pm2 restart app-api
```

**Check:**

- "Create an account" on the login page asks only for the email. Enter an address that has no account yet: the mail arrives, and its link leads to a page that names the address and asks for a password. After that you are logged in.
- Enter the same address again: the page says the same, but the mail says that there is an account already.

**Accounts that exist already are not checked,** also not the first one that you made before mail worked. For your own address that is fine. Whoever owns the mailbox of an account can always take it over with "Forgot your password?".

To stop checking, set it to `false` and restart. New users then choose a password at once again, and the password reset by email keeps working.

## When no mail arrives

The page never says that a mail failed, because that would tell a stranger which addresses have an account. This is so for both kinds of link. Look in the log of the API:

```bash
app_pm2 logs app-api --lines 1000 --nostream | grep -E 'mail given up|password reset|registration'
```

| Event                        | Meaning                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------- |
| `password reset requested`   | somebody asked for a link; without a user ID, the address has no account          |
| `password reset mail sent`   | Resend took the mail; look for it in the list of mails at Resend, and in the spam |
| `password reset limited`     | a [limit](#limits) was reached; `reason` says which one                           |
| `password reset mail failed` | the mail did not go out; `mail given up` says why                                 |

For a registration, the same events start with `registration link` instead of `password reset`. A user ID in `registration link requested` means that the address has an account already, so the mail had no link. Two more: `registered` when the account is made, and `registration failed` for a link that no longer works or is missing.

The `reason` of `mail given up`:

| Reason                                               | What to do                                                                   |
| ---------------------------------------------------- | ---------------------------------------------------------------------------- |
| `401` with any name                                  | the key is wrong or was deleted; put a new one in `MAIL_API_TOKEN`           |
| `403 validation_error`                               | the domain is not verified, or `MAIL_FROM` is not at that domain             |
| `429 daily_quota_exceeded`, `monthly_quota_exceeded` | your plan at Resend is used up                                               |
| `no connection`                                      | nothing answers on port 3011; repeat step 4                                  |
| `502` or `504`                                       | Nginx cannot reach Resend, or its certificate is wrong; see the log of Nginx |
| `no answer in time`, `500` or `503`                  | Resend has a problem; ask for a new link later                               |

```bash
sudo grep api.resend.com /var/log/nginx/error.log
```

After a change in the settings, restart the API, and ask for a new link. A mail that was given up is not sent again.

## Limits

| What                         | Limit                                | Where                            |
| ---------------------------- | ------------------------------------ | -------------------------------- |
| mails to one address         | 3 an hour                            | `server/src/auth/link-limits.ts` |
| reset links for all accounts | 80 a day; 40 with email verification | the same file                    |
| mails for registration       | 40 a day                             | the same file                    |
| mails on Resend's free plan  | 100 a day and 3,000 a month          | your account at Resend           |

The days are UTC days. These numbers leave room for the mails that say "Your password was changed". When one is used up, nobody gets that kind of link until the next day; the log then has an error with `daily limit of all accounts`. You can still [set a password from the server](../../docs/how-it-works.md#a-lost-password). With a paid plan, raise the numbers in that file. When many people register on one day, 40 is soon used up; many behind one address, as in a school, also share the 20 requests an hour per client. The API counts in memory, so a restart starts the count again.

## Turn it off

Set `MAIL_ENABLED=false` **and** `EMAIL_VERIFICATION_ENABLED=false`, and restart the API. With only the first, the API does not start. Reset links that were sent already stop working too, and the page says that the reset by email is turned off. Anybody can then register without a check; set `REGISTRATION_ENABLED=false` as well if you do not want that. The other three settings may stay.

For good, also delete the key at Resend, and take Nginx's part away:

```bash
sudo rm /etc/nginx/conf.d/app-30-mail.conf
sudo nginx -t && sudo systemctl reload nginx
```

## Use another mail service

In the code, change `server/src/mail/resend-api.ts`, its test and `e2e/fake-mail-provider.js`. In `conf.d/app-30-mail.conf`, change the host `api.resend.com` and the path `/emails`, and both in `nginx/check.js` too. The new service must take mails over HTTPS, and must not rewrite links. Then run the [deployment checks](deploy-app.md#before-every-deployment), do steps 1 to 5 with the new service, and update the parts about Resend in [decisions.md](../../docs/security/decisions.md).
