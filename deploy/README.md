# Deployment

Example files for one Ubuntu 24.04 server that runs Nginx, the API and MySQL. Nginx is the only part that the internet can reach: it serves the page, passes `/api` on to the API on port 3010 of the same machine, and handles HTTPS.

The files hold two placeholders. Replace them in the copies on the server:

| Placeholder   | Meaning                                                               |
| ------------- | --------------------------------------------------------------------- |
| `example.com` | your domain                                                           |
| `/srv/app`    | the app's folder; the page is served from `current/client/dist` in it |

The `app-` in the file names is the app's name. For a second app on the same server, use another name there, in the `include` lines, in `app_tls` and in the names in `app-00-limits.conf`, and another API port. Leave out its two `default_server` blocks: a server has one of each.

## Nginx

| File                                 | What it does                                                   |
| ------------------------------------ | -------------------------------------------------------------- |
| `snippets/app-hardening.conf`        | time limits, size limits and TLS settings                      |
| `snippets/app-security-headers.conf` | the security headers, including the Content-Security-Policy    |
| `snippets/app-api-proxy.conf`        | passes requests on to the API                                  |
| `conf.d/app-00-limits.conf`          | how requests are counted for the limits                        |
| `conf.d/app-10-http.conf`            | port 80: certbot's check, and a redirect to HTTPS for the rest |
| `conf.d/app-20-https.conf`           | port 443: the page, its files and `/api`                       |

A `location` with its own `add_header` loses the headers of the server around it, so include `app-security-headers.conf` in every such `location`.

### Try it without a server

```bash
npm run build
node deploy/nginx/check.js
```

This starts these files in an Nginx of its own, on free ports and with a self-signed certificate, together with the built API and the database of `.env.test`. It checks the answers, then prints an address to open in the browser; accept the warning about the certificate. Ctrl+C stops everything. With `--once` it stops after the checks. If Nginx is not installed, it unpacks Ubuntu's package into `node_modules/.cache` and installs nothing.

### Set it up

Point the domain's DNS records at the server first, and open ports 80 and 443. Without IPv6 on the server, remove the `listen [::]` lines.

1. Install Nginx and certbot, and remove the default site, which also claims port 80:

   ```bash
   sudo apt install nginx certbot
   sudo rm /etc/nginx/sites-enabled/default
   ```

2. Copy everything except the HTTPS file, with your domain and folder filled in:

   ```bash
   cd deploy/nginx
   fill() { sed -e 's/example\.com/your-domain.com/g' -e 's#/srv/app/#/srv/your-app/#g' "$1" | sudo tee "/etc/nginx/$1" > /dev/null; }
   for file in snippets/*.conf conf.d/app-00-limits.conf conf.d/app-10-http.conf; do fill "$file"; done
   sudo mkdir -p /var/www/certbot
   sudo nginx -t && sudo systemctl reload nginx
   ```

3. Get the certificate. Certbot remembers the hook, so Nginx also reloads after every renewal:

   ```bash
   sudo certbot certonly --webroot -w /var/www/certbot -d your-domain.com \
     --deploy-hook "nginx -t && systemctl reload nginx"
   ```

4. Add the HTTPS file, in the same shell as step 2:

   ```bash
   fill conf.d/app-20-https.conf
   sudo nginx -t && sudo systemctl reload nginx
   ```

5. Check that renewal works. Ubuntu's certbot package renews by itself, through a systemd timer:

   ```bash
   sudo certbot renew --dry-run
   systemctl list-timers certbot.timer
   ```

Always run `nginx -t` before a reload.

### Limits

| Requests                                     | Per client            | At once  |
| -------------------------------------------- | --------------------- | -------- |
| `login`, `register` and `change-password`    | 10 a minute, together | 5 more   |
| everything in `/api/`, including those       | 10 a second           | 20 more  |
| the page and its files                       | 50 a second           | 100 more |
| open connections; with HTTP/2, open requests | 50 at a time          | none     |

A client is one IPv4 address or one IPv6 /64, so people behind one office or mobile address share these limits. Requests over a limit get 429, from `/api/` as JSON and with `Retry-After`. The rates are in `app-00-limits.conf`, the rest is in `app-20-https.conf`.

Nginx cannot see which account is being attacked; the API's own login limits do that. Neither stops a large DDoS attack.

`sudo grep limiting /var/log/nginx/error.log` shows who was limited.

### Good to know

- **HSTS lasts a year.** Browsers then refuse plain HTTP for the domain and all its subdomains. Until the site works, use `max-age=300` in `app-security-headers.conf` on the server, and leave out `includeSubDomains` if a subdomain has no HTTPS.
- **The Content-Security-Policy** allows only files from the same address. Inline scripts, `data:` files and other sites are blocked.
- **`APP_ORIGIN`** of the API must be exactly `https://your-domain.com`, or logging in is refused.
- **Behind a CDN** every visitor seems to have the CDN's IP address. Set `set_real_ip_from` and `real_ip_header` first.
