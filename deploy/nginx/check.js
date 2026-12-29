import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import dgram from 'node:dgram';
import { once } from 'node:events';
import { readdirSync, readFileSync } from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import tls from 'node:tls';
import {
  check,
  finish,
  freePorts,
  makeUploadFolder,
  migrate,
  needBuild,
  readTestEnv,
  repoRoot,
  startApi,
  until,
  work,
} from '../check-support.js';
import { checkFiles } from './check-files.js';
import { certificate, domain, makeCertificate, startNginx } from './start.js';

const page = path.join(repoRoot, 'client/dist');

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

let ports;

await main();

async function main() {
  needBuild('client/dist', 'server/dist');
  const names = ['http', 'https', 'api', 'key', 'mail', 'dns', 'provider'];
  const found = await freePorts(names.length);
  ports = Object.fromEntries(names.map((name, index) => [name, found[index]]));
  const apiEnv = readApiEnv();
  await startNginx(ports);
  console.log('✓ nginx -t');

  await checkWithoutApi();
  await checkMail();

  migrate({ ...apiEnv, NODE_ENV: 'test' });
  startApi(apiEnv);
  await until(async () =>
    assert.equal((await get('/api/health/ready')).status, 200),
  );

  await checkHttp();
  await checkPage();
  await checkApi();
  await checkErrors();
  await checkFiles({
    origin: `https://${domain}:${ports.https}`,
    ...{ get, hasHeaders, isLimited, requestText, secure, send },
  });
  await checkTls();
  await checkLimits();
  finish(`Open https://${domain}:${ports.https}`);
}

async function checkWithoutApi() {
  await check('a stopped API gives 503 as JSON', async () => {
    const response = await get('/api/auth/me');
    assert.equal(response.status, 503);
    assert.deepEqual(JSON.parse(response.body), {
      statusCode: 503,
      message: 'Service unavailable',
    });
    hasHeaders(response, { 'cache-control': 'no-store' });
  });
}

async function checkMail() {
  const provider = 'api.resend.com';
  const secret = 'Bearer not-a-real-token';
  const body = '{"to":["someone@example.test"],"text":"#token=not-a-token"}';
  const headers = {
    Host: `127.0.0.1:${ports.mail}`,
    Authorization: secret,
    'Content-Type': 'application/json',
    'Content-Length': body.length,
    'Idempotency-Key': 'some-key',
  };
  const post = (url = '/emails', method = 'POST') =>
    send(() => connect(ports.mail), requestText(url, headers, method, body));

  const trusted = makeProviderCertificate('trusted', provider, certificate);
  const otherName = makeProviderCertificate(
    'other-name',
    'other.example',
    certificate,
  );
  const unknownCa = makeProviderCertificate('unknown-ca', provider);
  const received = [];
  const first = await startProvider('127.0.0.1', trusted, received);
  await startProvider('127.0.0.2', trusted, received);
  const names = await startDns('127.0.0.1');

  await check('a mail is passed on to the provider', async () => {
    const response = await post();
    assert.equal(response.status, 200);
    assert.equal(response.body, '{"id":"stand-in"}');
    const [mail, ...others] = received.splice(0);
    assert.deepEqual(others, []);
    assert.equal(`${mail.method} ${mail.url}`, 'POST /emails');
    assert.equal(mail.servername, provider);
    assert.equal(mail.body, body);
    assert.equal(mail.headers.host, provider);
    assert.equal(mail.headers.authorization, secret);
    assert.equal(mail.headers['idempotency-key'], 'some-key');
    assert.deepEqual([...new Set(names.asked)], [provider]);
  });
  await check('an error of the provider reaches the API', async () => {
    first.answer = [429, { 'Retry-After': '7' }, '{"name":"some_error"}'];
    const response = await post();
    first.answer = undefined;
    received.length = 0;
    assert.equal(response.status, 429);
    assert.deepEqual(response.header('retry-after'), ['7']);
    assert.equal(response.body, '{"name":"some_error"}');
  });
  for (const [name, url, method, status] of [
    ['another path', '/domains', 'POST', 404],
    ['a path below it', '/emails/batch', 'POST', 404],
    ['the path with a slash', '/emails/', 'POST', 404],
    ['GET', '/emails', 'GET', 403],
    ['DELETE', '/emails', 'DELETE', 403],
  ]) {
    await check(`${name} is not passed on to the provider`, async () => {
      assert.equal((await post(url, method)).status, status);
      assert.deepEqual(received, []);
    });
  }
  await check('a query is not passed on to the provider', async () => {
    assert.equal((await post('/emails?a=b')).status, 200);
    assert.deepEqual(
      received.splice(0).map(({ url }) => url),
      ['/emails'],
    );
  });
  for (const [name, files, reason] of [
    ['for another name', otherName, /does not match "api\.resend\.com"/],
    ['from an unknown CA', unknownCa, /certificate verify error/],
  ]) {
    await check(`a certificate ${name} is refused`, async () => {
      first.server.setSecureContext(readCertificate(files));
      const response = await post();
      first.server.setSecureContext(readCertificate(trusted));
      assert.equal(response.status, 502);
      assert.deepEqual(received, []);
      assert.match(readFileSync(path.join(work, 'error.log'), 'utf8'), reason);
    });
  }
  await check('a new address of the provider needs no restart', async () => {
    names.address = '127.0.0.2';
    await until(async () => {
      received.length = 0;
      assert.equal((await post()).status, 200);
      assert.equal(received[0].address, '127.0.0.2');
    });
  });
  await check('the mail port answers on this machine only', () => {
    const lines = execFileSync(
      'ss',
      ['-Hltn', 'sport', '=', `:${ports.mail}`],
      { encoding: 'utf8' },
    );
    const addresses = lines
      .trim()
      .split('\n')
      .map((line) => line.split(/\s+/)[3]);
    assert.deepEqual(addresses, [`127.0.0.1:${ports.mail}`]);
  });
  await check('no log has the key or the text of a mail', () => {
    for (const name of ['access.log', 'error.log', 'nginx.log']) {
      const log = readFileSync(path.join(work, name), 'utf8');
      assert.doesNotMatch(log, /not-a-real-token|someone@|not-a-token/, name);
    }
  });
}

function makeProviderCertificate(file, name, issuer) {
  const files = {
    key: path.join(work, `${file}-key.pem`),
    cert: path.join(work, `${file}.pem`),
  };
  makeCertificate(name, files, issuer);
  return files;
}

function readCertificate({ key, cert }) {
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

async function startProvider(address, files, received) {
  const provider = { answer: undefined };
  provider.server = https.createServer(
    readCertificate(files),
    async (request, response) => {
      received.push({
        address,
        method: request.method,
        url: request.url,
        servername: request.socket.servername,
        headers: request.headers,
        body: await text(request),
      });
      const [status, headers, body] = provider.answer ?? [
        200,
        {},
        '{"id":"stand-in"}',
      ];
      response
        .writeHead(status, { ...headers, 'Content-Length': body.length })
        .end(body);
    },
  );
  provider.server.listen(ports.provider, address);
  await once(provider.server, 'listening');
  return provider;
}

async function startDns(address) {
  const names = { address, asked: [] };
  const socket = dgram.createSocket('udp4');
  socket.on('message', (query, { address: client, port }) => {
    const labels = [];
    let end = 12;
    while (query[end]) {
      labels.push(query.toString('latin1', end + 1, end + 1 + query[end]));
      end += query[end] + 1;
    }
    names.asked.push(labels.join('.'));
    const isIpv4 = query.readUInt16BE(end + 1) === 1;
    const header = Buffer.from(query.subarray(0, 12));
    header.writeUInt16BE(0x8180, 2);
    header.writeUInt16BE(isIpv4 ? 1 : 0, 6);
    header.writeUInt32BE(0, 8);
    const answer = Buffer.from([
      ...[0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 1, 0, 4],
      ...names.address.split('.').map(Number),
    ]);
    const question = query.subarray(12, end + 5);
    const parts = [header, question, ...(isIpv4 ? [answer] : [])];
    socket.send(Buffer.concat(parts), port, client);
  });
  socket.bind(ports.dns, '127.0.0.1');
  await once(socket, 'listening');
  return names;
}

async function checkHttp() {
  await check('HTTP redirects to HTTPS', async () => {
    const response = await send(plain, requestText('/a/b?c=d'));
    assert.equal(response.status, 301);
    assert.deepEqual(response.header('location'), [
      `https://${domain}:${ports.https}/a/b?c=d`,
    ]);
  });
  for (const url of ['/api/auth/login', '/API/auth/me', '/api']) {
    await check(`HTTP does not redirect ${url}`, async () => {
      const response = await send(plain, requestText(url, {}, 'POST'));
      assert.equal(response.status, 403);
      assert.deepEqual(response.header('location'), []);
    });
  }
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
        'content-type': 'text/html; charset=utf-8',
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
      if (/\.(js|css)$/.test(file)) {
        assert.match(response.header('content-type')[0], /; charset=utf-8$/);
      }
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
    const response = await get('/api/auth/me');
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
    ['a list of the assets', 404, requestText('/assets/')],
    ['TRACE to the page', 405, requestText('/', {}, 'TRACE')],
    ['TRACE to the API', 405, requestText('/api/health/live', {}, 'TRACE')],
    [
      'a body with two lengths',
      400,
      requestText(
        '/api/health/live',
        { 'Content-Length': 5, 'Transfer-Encoding': 'chunked' },
        'POST',
        '0\r\n\r\n',
      ),
    ],
    ['a POST to the page', 405, requestText('/', {}, 'POST')],
    [
      'a body over 64 KB',
      413,
      requestText(
        '/api/auth/login',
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
    ['forgot-password', '/api/auth/forgot-password'],
    ['reset-password', '/api/auth/reset-password'],
    ['registration-link', '/api/auth/registration-link'],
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

function isLimited(response) {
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
}

function hasHeaders(response, others = {}) {
  for (const [name, value] of Object.entries({
    ...securityHeaders,
    ...others,
  })) {
    if (value instanceof RegExp) {
      assert.match(response.header(name).join(), value, name);
    } else {
      assert.deepEqual(response.header(name), [value], name);
    }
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

function readApiEnv() {
  return {
    ...readTestEnv(),
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(ports.api),
    APP_ORIGIN: `https://${domain}:${ports.https}`,
    REGISTRATION_ENABLED: 'true',
    MAIL_ENABLED: 'false',
    EMAIL_VERIFICATION_ENABLED: 'false',
    UPLOAD_DIR: makeUploadFolder(),
  };
}
