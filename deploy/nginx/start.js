import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {
  repoRoot,
  start,
  unpackPackages,
  until,
  work,
} from '../check-support.js';

export const domain = 'app.localhost';

const configs = path.join(repoRoot, 'deploy/nginx');
const page = path.join(repoRoot, 'client/dist');

export const certificate = {
  key: path.join(work, 'privkey.pem'),
  cert: path.join(work, 'fullchain.pem'),
};

export async function startNginx(ports) {
  const { binary, mimeTypes } = findNginx();
  makeCertificate(domain);
  writeConfig(ports, mimeTypes);
  const args = ['-p', work, '-c', path.join(work, 'nginx.conf')];
  execFileSync(binary, ['-t', '-q', ...args], { stdio: 'inherit' });
  start('Nginx', binary, [...args, '-g', 'daemon off;']);
  await until(async () => {
    const socket = net.connect(ports.https, '127.0.0.1');
    await once(socket, 'connect');
    socket.destroy();
  });
}

function findNginx() {
  if (existsSync('/usr/sbin/nginx')) {
    return { binary: '/usr/sbin/nginx', mimeTypes: '/etc/nginx/mime.types' };
  }
  const cache = unpackPackages('nginx', 'nginx-common');
  return {
    binary: path.join(cache, 'usr/sbin/nginx'),
    mimeTypes: path.join(cache, 'etc/nginx/mime.types'),
  };
}

export function makeCertificate(name, files = certificate, issuer) {
  execFileSync(
    'openssl',
    [
      ...[
        'req',
        '-x509',
        '-newkey',
        'ec',
        '-pkeyopt',
        'ec_paramgen_curve:P-256',
      ],
      ...['-nodes', '-days', '7', '-subj', `/CN=${name}`],
      ...['-addext', `subjectAltName=DNS:${name}`],
      ...['-keyout', files.key, '-out', files.cert],
      ...(issuer ? ['-CA', issuer.cert, '-CAkey', issuer.key] : []),
    ],
    { stdio: 'pipe' },
  );
}

function writeConfig(ports, mimeTypes) {
  const replacements = [
    ['/etc/letsencrypt/live/example.com', work],
    ['/var/www/certbot', path.join(work, 'certbot')],
    ['/srv/app/current/client/dist', page],
    ['https://example.com', `https://example.com:${ports.https}`],
    ['127.0.0.1:3010', `127.0.0.1:${ports.api}`],
    ['127.0.0.1:3011', `127.0.0.1:${ports.mail}`],
    ['resolver 127.0.0.53', `resolver 127.0.0.1:${ports.dns}`],
    ['https://$mail_provider', `https://$mail_provider:${ports.provider}`],
    ['/etc/ssl/certs/ca-certificates.crt', certificate.cert],
    ['listen 80', `listen 127.0.0.1:${ports.http}`],
    ['listen [::]:80', `listen [::1]:${ports.http}`],
    ['listen 443', `listen 127.0.0.1:${ports.https}`],
    ['listen [::]:443', `listen [::1]:${ports.https}`],
    ['example.com', domain],
  ];
  const unused = new Set(replacements);
  for (const folder of ['snippets', 'conf.d']) {
    mkdirSync(path.join(work, folder));
    for (const name of readdirSync(path.join(configs, folder))) {
      let config = readFileSync(path.join(configs, folder, name), 'utf8');
      for (const replacement of replacements) {
        if (config.includes(replacement[0])) {
          config = config.replaceAll(...replacement);
          unused.delete(replacement);
        }
      }
      writeFileSync(path.join(work, folder, name), config);
    }
  }
  assert.deepEqual([...unused], [], 'not found in the Nginx files');

  const challenges = path.join(work, 'certbot/.well-known/acme-challenge');
  mkdirSync(challenges, { recursive: true });
  writeFileSync(path.join(challenges, 'token'), 'proof');
  const temporary = ['client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi'];
  writeFileSync(
    path.join(work, 'nginx.conf'),
    `worker_processes 1;
pid ${work}/nginx.pid;
error_log ${work}/error.log;
events {}
http {
  include ${mimeTypes};
  default_type application/octet-stream;
  access_log ${work}/access.log;
  ${temporary.map((name) => `${name}_temp_path ${work}/${name};`).join('\n  ')}
  include ${work}/conf.d/*.conf;
  ${ports.key ? keyServer(ports.key) : ''}
}
`,
  );
}

function keyServer(port) {
  return `server {
    listen 127.0.0.1:${port};
    set_real_ip_from 127.0.0.1;
    real_ip_header X-Test-Address;
    default_type text/plain;
    return 200 $limit_key;
  }`;
}
