import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const configs = path.join(repoRoot, 'deploy/nginx');
const page = path.join(repoRoot, 'client/dist');
const server = path.join(repoRoot, 'server');
const domain = 'app.localhost';

const securityHeaders = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'content-security-policy':
    "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; require-trusted-types-for 'script'; trusted-types 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy':
    'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
};

const work = mkdtempSync(path.join(tmpdir(), 'nginx-check-'));
const children = [];
let failures = 0;
let ports;

process.once('SIGINT', () => process.exit());
process.once('SIGTERM', () => process.exit());
process.once('exit', () => {
  children.forEach((child) => child.kill());
  rmSync(work, { recursive: true, force: true, maxRetries: 5 });
});

await main();

async function main() {
  for (const built of [page, path.join(server, 'dist')]) {
    if (!existsSync(built)) {
      throw new Error(`${built} is missing. Run "npm run build" first.`);
    }
  }
  const [http, https, api, key] = await freePorts(4);
  ports = { http, https, api, key };
  const apiEnv = readApiEnv();
  const nginx = findNginx();
  makeCertificate();
  writeConfig(nginx.mimeTypes);

  const nginxArgs = ['-p', work, '-c', path.join(work, 'nginx.conf')];
  execFileSync(nginx.binary, ['-t', '-q', ...nginxArgs], { stdio: 'inherit' });
  console.log('✓ nginx -t');
  start(nginx.binary, [...nginxArgs, '-g', 'daemon off;'], {});
  await until(() => connect(ports.https).then((socket) => socket.destroy()));

  await checkWithoutApi();

  execFileSync(
    'npx',
    [
      'typeorm',
      'migration:run',
      '-d',
      path.join(server, 'dist/database/data-source.js'),
    ],
    { cwd: server, env: { ...apiEnv, NODE_ENV: 'test' }, stdio: 'pipe' },
  );
  start(process.execPath, [path.join(server, 'dist/main.js')], {
    env: apiEnv,
    cwd: server,
  });
  await until(async () =>
    assert.equal((await get('/api/health/ready')).status, 200),
  );

  await checkHttp();
  await checkPage();
  await checkApi();
  await checkErrors();
  await checkTls();
  await checkLimits();
  process.exitCode = failures ? 1 : 0;
  console.log(failures ? `\n${failures} failed` : '\nAll checks passed');

  if (!process.argv.includes('--once')) {
    console.log(`\nOpen https://${domain}:${ports.https} (Ctrl+C stops it)`);
  } else {
    process.exit();
  }
}

async function checkWithoutApi() {
  await check('a stopped API gives 503 as JSON', async () => {
    const response = await get('/api/todos');
    assert.equal(response.status, 503);
    assert.deepEqual(JSON.parse(response.body), {
      statusCode: 503,
      message: 'Service unavailable',
    });
    hasHeaders(response, { 'cache-control': 'no-store' });
  });
}

async function checkHttp() {
  await check('HTTP redirects to HTTPS', async () => {
    const response = await send(plain, requestText('/a/b?c=d'));
    assert.equal(response.status, 301);
    assert.deepEqual(response.header('location'), [
      `https://${domain}:${ports.https}/a/b?c=d`,
    ]);
  });
  await check('certbot can prove the domain over HTTP', async () => {
    const challenge = '/.well-known/acme-challenge/token';
    const response = await send(plain, requestText(challenge));
    assert.equal(response.status, 200);
    assert.equal(response.body, 'proof');
  });
  await check('an unknown host gets no answer over HTTP', async () => {
    const other = requestText('/', { Host: 'other.example' });
    assert.equal(await exchange(plain, other), '');
  });
}

async function checkPage() {
  const index = readFileSync(path.join(page, 'index.html'), 'utf8');
  for (const url of ['/', '/index.html', '/login', '/some/page?x=1']) {
    await check(`${url} opens the page`, async () => {
      const response = await get(url);
      assert.equal(response.status, 200);
      assert.equal(response.body, index);
      hasHeaders(response, {
        'cache-control': 'no-cache',
        'content-type': 'text/html',
      });
    });
  }
  for (const file of readdirSync(path.join(page, 'assets'))) {
    await check(`/assets/${file} is cached for a year`, async () => {
      const response = await get(`/assets/${file}`);
      assert.equal(response.status, 200);
      hasHeaders(response, {
        'cache-control': 'public, max-age=31536000, immutable',
      });
      const unchanged = await get(`/assets/${file}`, {
        'If-None-Match': response.header('etag')[0],
      });
      assert.equal(unchanged.status, 304);
      hasHeaders(unchanged);
      const packed = await get(`/assets/${file}`, {
        'Accept-Encoding': 'gzip',
      });
      assert.deepEqual(packed.header('content-encoding'), ['gzip']);
    });
  }
}

async function checkApi() {
  const noStore = { 'cache-control': 'no-store' };
  await check('the API answers', async () => {
    const response = await get('/api/health/live');
    assert.equal(response.status, 200);
    hasHeaders(response, noStore);
    assert.deepEqual(response.header('x-powered-by'), []);
  });
  await check("the API's own errors pass through", async () => {
    const response = await get('/api/todos');
    assert.equal(response.status, 401);
    assert.equal(JSON.parse(response.body).message, 'Login required');
    hasHeaders(response, noStore);
  });
  await check('the API accepts requests from the page only', async () => {
    const body = '{"email":"nobody@example.test","password":"not a password"}';
    const login = (origin) =>
      send(
        secure,
        requestText(
          '/api/auth/login',
          {
            Origin: origin,
            'X-CSRF': '1',
            'Content-Type': 'application/json',
            'Content-Length': body.length,
          },
          'POST',
          body,
        ),
      );
    const own = await login(`https://${domain}:${ports.https}`);
    assert.equal(own.status, 401);
    hasHeaders(own, noStore);
    const other = await login('https://other.example');
    assert.equal(other.status, 403);
    hasHeaders(other, noStore);
  });
  await check('the API docs are not public', async () => {
    const response = await get('/api/docs');
    assert.notEqual(response.status, 200);
    hasHeaders(response, noStore);
  });
}

async function checkErrors() {
  const cases = [
    ['a missing asset', 404, requestText('/assets/missing.js')],
    ['a hidden file', 404, requestText('/.env')],
    ['a hidden folder', 404, requestText('/.git/config')],
    ['a POST to the page', 405, requestText('/', {}, 'POST')],
    [
      'a body over 64 KB',
      413,
      requestText(
        '/api/todos',
        { 'Content-Length': 65537 },
        'POST',
        'a'.repeat(65537),
      ),
    ],
    ['a too long address', 414, requestText(`/${'a'.repeat(9000)}`)],
    ['a too long header', 400, requestText('/', { X: 'a'.repeat(9000) })],
    ['a request without a host', 400, 'GET / HTTP/1.1\r\n\r\n'],
    [
      'HTTP on the HTTPS port',
      400,
      requestText('/'),
      () => connect(ports.https),
    ],
  ];
  for (const [name, status, request, open = secure] of cases) {
    await check(`${name} gives ${status}`, async () => {
      const response = await send(open, request);
      assert.equal(response.status, status);
      hasHeaders(response);
    });
  }
}

async function checkTls() {
  await check('HTTP/2 is on', async () => {
    const socket = await secure({ ALPNProtocols: ['h2', 'http/1.1'] });
    socket.destroy();
    assert.equal(socket.alpnProtocol, 'h2');
  });
  await check('TLS 1.1 is refused', async () => {
    const old = {
      minVersion: 'TLSv1',
      maxVersion: 'TLSv1.1',
      ciphers: 'DEFAULT@SECLEVEL=0',
    };
    await assert.rejects(secure(old), /alert protocol version/);
  });
  await check('an unknown host gets no answer over HTTPS', async () => {
    const servername = 'other.example';
    await assert.rejects(secure({ servername }), /unrecognized name/);
    const other = requestText('/', { Host: servername });
    assert.equal(await exchange(secure, other), '');
  });
}

async function checkLimits() {
  const login = '/api/auth/login';
  const post = (client, url, headers) =>
    send(() => secure({}, client), requestText(url, headers, 'POST'));
  const isLimited = (response) => {
    assert.equal(response.status, 429);
    assert.deepEqual(JSON.parse(response.body), {
      statusCode: 429,
      message: 'Too many requests',
    });
    hasHeaders(response, {
      'cache-control': 'no-store',
      'content-type': 'application/json',
      'retry-after': '10',
    });
  };

  await check('the 7th login request in a row gives 429', async () => {
    for (let count = 1; count <= 6; count++) {
      assert.notEqual((await post('127.0.0.2', login)).status, 429);
    }
    isLimited(await post('127.0.0.2', login));
  });
  await check('limited requests are in the error log', () => {
    const log = readFileSync(path.join(work, 'error.log'), 'utf8');
    assert.match(log, /limiting requests.*client: 127\.0\.0\.2/);
  });
  for (const [name, url, headers] of [
    ['another letter case', '/API/Auth/LOGIN'],
    ['a slash at the end', `${login}/`],
    ['an encoded letter', '/api/auth/%6Cogin'],
    ['a query', `${login}?a=b`],
    ['a fake IP', login, { 'X-Forwarded-For': '203.0.113.9' }],
    ['register', '/api/auth/register'],
    ['change-password', '/api/auth/change-password'],
  ]) {
    await check(`${name} does not avoid that limit`, async () => {
      isLimited(await post('127.0.0.2', url, headers));
    });
  }
  await check('that limit leaves other paths and clients alone', async () => {
    const live = requestText('/api/health/live');
    const response = await send(() => secure({}, '127.0.0.2'), live);
    assert.equal(response.status, 200);
    assert.notEqual((await post('127.0.0.3', login)).status, 429);
  });

  const burst = (client, url, count) =>
    Promise.all(
      Array.from({ length: count }, () =>
        send(() => secure({}, client), requestText(url)),
      ),
    );
  await check('too many API requests at once give 429', async () => {
    const responses = await burst('127.0.0.4', '/api/health/live', 60);
    const limited = responses.filter(({ status }) => status !== 200);
    assert.ok(responses.length - limited.length >= 21, 'too strict');
    assert.notEqual(limited.length, 0);
    limited.forEach(isLimited);
  });
  await check('too many page requests at once give 429', async () => {
    const responses = await burst('127.0.0.5', '/', 300);
    const limited = responses.filter(({ status }) => status !== 200);
    assert.notEqual(limited.length, 0);
    for (const response of limited) {
      assert.equal(response.status, 429);
      hasHeaders(response);
    }
  });

  const keyOf = async (address) => {
    const headers = { 'X-Test-Address': address };
    const open = () => connect(ports.key);
    return (await send(open, requestText('/', headers))).body;
  };
  await check('an IPv6 /64 counts as one client', async () => {
    const same = [
      ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::1', '2001:db8:1:2:ffff::'],
      ['2001:db8:1::1', '2001:db8:1:0:5:6:7:8'],
      ['2001:db8::1', '2001:db8::5:6:7:8', '2001:db8:0:0:1::'],
      ['203.0.113.1'],
      ['203.0.113.2'],
      ['::1'],
    ];
    const keys = [];
    for (const addresses of same) {
      const found = await Promise.all(addresses.map(keyOf));
      assert.equal(new Set(found).size, 1, `${addresses}: ${found}`);
      keys.push(found[0]);
    }
    assert.equal(new Set(keys).size, same.length, String(keys));
  });
}

async function check(name, run) {
  try {
    await run();
    console.log(`✓ ${name}`);
  } catch (error) {
    failures++;
    console.log(`✗ ${name}\n  ${error.message.replaceAll('\n', '\n  ')}`);
  }
}

function hasHeaders(response, others = {}) {
  for (const [name, value] of Object.entries({
    ...securityHeaders,
    ...others,
  })) {
    assert.deepEqual(response.header(name), [value], name);
  }
  assert.deepEqual(response.header('server'), ['nginx']);
}

function get(url, headers) {
  return send(secure, requestText(url, headers));
}

function requestText(url, headers = {}, method = 'GET', body = '') {
  const lines = Object.entries({
    Host: domain,
    Connection: 'close',
    ...headers,
  }).map(([name, value]) => `${name}: ${value}\r\n`);
  return `${method} ${url} HTTP/1.1\r\n${lines.join('')}\r\n${body}`;
}

async function send(open, request) {
  const answer = await exchange(open, request);
  const end = answer.indexOf('\r\n\r\n');
  assert.notEqual(end, -1, 'no answer');
  const [first, ...lines] = answer.slice(0, end).split('\r\n');
  const headers = lines.map((line) => {
    const colon = line.indexOf(':');
    return [line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()];
  });
  return {
    status: Number(first.split(' ')[1]),
    header: (name) =>
      headers.filter(([key]) => key === name).map(([, value]) => value),
    body: answer.slice(end + 4),
  };
}

async function exchange(open, request) {
  const socket = await open();
  socket.setTimeout(5000, () => socket.destroy(new Error('no answer in 5 s')));
  socket.write(request);
  return text(socket);
}

function plain() {
  return connect(ports.http);
}

async function connect(port) {
  const socket = net.connect(port, '127.0.0.1');
  await once(socket, 'connect');
  return socket;
}

async function secure(options = {}, localAddress = '127.0.0.1') {
  const socket = tls.connect({
    host: '127.0.0.1',
    localAddress,
    port: ports.https,
    servername: domain,
    ca: readFileSync(path.join(work, 'fullchain.pem')),
    ...options,
  });
  await once(socket, 'secureConnect');
  return socket;
}

async function freePorts(count) {
  const servers = Array.from({ length: count }, () => net.createServer());
  const found = [];
  for (const each of servers) {
    each.listen(0, '127.0.0.1');
    await once(each, 'listening');
    found.push(each.address().port);
  }
  for (const each of servers) {
    each.close();
  }
  return found;
}

function readApiEnv() {
  const file = path.join(repoRoot, '.env.test');
  if (existsSync(file)) {
    process.loadEnvFile(file);
  }
  if (!process.env.DB_NAME?.endsWith('_test')) {
    throw new Error('DB_NAME must end in "_test". See .env.test in README.md.');
  }
  return {
    ...process.env,
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(ports.api),
    APP_ORIGIN: `https://${domain}:${ports.https}`,
    REGISTRATION_ENABLED: 'true',
  };
}

function findNginx() {
  if (existsSync('/usr/sbin/nginx')) {
    return { binary: '/usr/sbin/nginx', mimeTypes: '/etc/nginx/mime.types' };
  }
  const cache = path.join(repoRoot, 'node_modules/.cache/nginx');
  if (!existsSync(cache)) {
    console.log(`Nginx is not installed. Unpacking Ubuntu's into ${cache}`);
    const download = path.join(work, 'download');
    const unpacked = path.join(work, 'unpacked');
    mkdirSync(download);
    execFileSync('apt-get', ['download', 'nginx', 'nginx-common'], {
      cwd: download,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    for (const file of readdirSync(download)) {
      execFileSync('dpkg-deb', ['-x', path.join(download, file), unpacked]);
    }
    mkdirSync(path.dirname(cache), { recursive: true });
    execFileSync('cp', ['-r', unpacked, `${cache}.new`]);
    renameSync(`${cache}.new`, cache);
  }
  return {
    binary: path.join(cache, 'usr/sbin/nginx'),
    mimeTypes: path.join(cache, 'etc/nginx/mime.types'),
  };
}

function makeCertificate() {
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
      ...['-nodes', '-days', '7', '-subj', `/CN=${domain}`],
      ...['-addext', `subjectAltName=DNS:${domain}`],
      ...['-keyout', path.join(work, 'privkey.pem')],
      ...['-out', path.join(work, 'fullchain.pem')],
    ],
    { stdio: 'pipe' },
  );
}

function writeConfig(mimeTypes) {
  const replacements = [
    ['/etc/letsencrypt/live/example.com', work],
    ['/var/www/certbot', path.join(work, 'certbot')],
    ['/srv/app/current/client/dist', page],
    ['https://example.com', `https://example.com:${ports.https}`],
    ['127.0.0.1:3010', `127.0.0.1:${ports.api}`],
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
  access_log off;
  ${temporary.map((name) => `${name}_temp_path ${work}/${name};`).join('\n  ')}
  include ${work}/conf.d/*.conf;
  server {
    listen 127.0.0.1:${ports.key};
    set_real_ip_from 127.0.0.1;
    real_ip_header X-Test-Address;
    default_type text/plain;
    return 200 $limit_key;
  }
}
`,
  );
}

function start(command, args, options) {
  const log = path.join(work, `${path.basename(command)}.log`);
  const output = openSync(log, 'w');
  const child = spawn(command, args, {
    ...options,
    stdio: ['ignore', output, output],
    detached: true,
  });
  child.once('exit', () => {
    console.error(readFileSync(log, 'utf8'));
    console.error(`${path.basename(command)} stopped`);
    process.exit(1);
  });
  children.push(child);
}

async function until(attempt) {
  const end = Date.now() + 20_000;
  for (;;) {
    try {
      return await attempt();
    } catch (error) {
      if (Date.now() > end) {
        throw error;
      }
      await sleep(100);
    }
  }
}
