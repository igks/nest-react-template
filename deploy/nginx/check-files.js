import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { check, until } from '../check-support.js';

const account = JSON.stringify({
  email: 'nginx-files@example.test',
  password: 'seven blue kettles by the sea',
});

export async function checkFiles(nginx) {
  const { origin, get, hasHeaders, isLimited, requestText, secure, send } =
    nginx;
  const megabyte = 1024 * 1024;
  const enter = (action) =>
    send(
      secure,
      requestText(
        `/api/auth/${action}`,
        {
          Origin: origin,
          'X-CSRF': '1',
          'Content-Type': 'application/json',
          'Content-Length': account.length,
        },
        'POST',
        account,
      ),
    );
  const registered = await enter('register');
  const entered = registered.status === 409 ? await enter('login') : registered;
  const { accessToken } = JSON.parse(entered.body);
  const headers = { Authorization: `Bearer ${accessToken}` };
  const pdf = (size) => '%PDF-1.4\n'.padEnd(size, 'a');
  const upload = (url, content) => {
    const start =
      '--x\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\n\r\n';
    const body = `${start}${content}\r\n--x--\r\n`;
    const more = {
      ...headers,
      'Content-Type': 'multipart/form-data; boundary=x',
      'Content-Length': body.length,
    };
    return send(secure, requestText(url, more, 'POST', body));
  };
  const noStore = { 'cache-control': 'no-store' };

  for (const url of ['/api/files', '/API/Files/']) {
    await check(`a file of 10 MB goes through ${url} and back`, async () => {
      const content = pdf(10 * megabyte);
      const added = await upload(url, content);
      assert.equal(added.status, 201, added.body);
      hasHeaders(added, noStore);
      const { id } = JSON.parse(added.body);
      const response = await get(`/api/files/${id}/content`, headers);
      assert.equal(response.status, 200);
      hasHeaders(response, {
        ...noStore,
        'content-type': 'application/pdf',
        'content-disposition': 'attachment; filename=a.pdf',
        'content-length': String(content.length),
      });
      assert.ok(response.body === content, 'other bytes came back');
      const removed = await send(
        secure,
        requestText(`/api/files/${id}`, headers, 'DELETE'),
      );
      assert.equal(removed.status, 204);
    });
  }
  for (const [name, size] of [
    ['a little over 10 MB', 10 * megabyte + 1],
    ['over 11 MB', 11 * megabyte + 1],
  ]) {
    await check(`a file ${name} is refused as JSON`, async () => {
      const response = await upload('/api/files', pdf(size));
      assert.equal(response.status, 413);
      assert.deepEqual(JSON.parse(response.body), {
        statusCode: 413,
        message: 'The file is larger than 10 MB',
      });
      hasHeaders(response, {
        ...noStore,
        'content-type': /^application\/json/,
      });
    });
  }
  for (const url of [
    '/api/files/1',
    '/api/files/1/content',
    '/api/filesx',
    '/api/health/live',
    '/api/auth/me',
  ]) {
    await check(`${url} still takes only 64 KB`, async () => {
      assert.equal((await upload(url, pdf(65537))).status, 413);
    });
  }

  for (const [client, url] of [
    ['127.0.0.6', '/api/files'],
    ['127.0.0.7', '/api/files/1/content'],
    ['127.0.0.8', '/API/Files/1/CONTENT/'],
  ]) {
    const method = url.length > 10 ? 'GET' : 'POST';
    await check(`the 12th ${method} ${url} in a row gives 429`, async () => {
      const open = () => secure({}, client);
      for (let count = 1; count <= 11; count++) {
        const { status } = await send(open, requestText(url, {}, method));
        assert.equal(status, 401);
      }
      isLimited(await send(open, requestText(url, {}, method)));
    });
  }
  await check('the list of the files does not count for that', async () => {
    const responses = await Promise.all(
      Array.from({ length: 15 }, () =>
        send(() => secure({}, '127.0.0.9'), requestText('/api/files')),
      ),
    );
    assert.deepEqual(
      [...new Set(responses.map(({ status }) => status))],
      [401],
    );
  });
  await check('a client can have 5 uploads open, and not 6', async () => {
    const unfinished = requestText(
      '/api/files',
      { 'Content-Length': 1000 },
      'POST',
    );
    const open = () => secure({}, '127.0.0.10');
    const sockets = await Promise.all(Array.from({ length: 5 }, open));
    sockets.forEach((socket) => socket.write(unfinished));
    await sleep(300);
    isLimited(await send(open, requestText('/api/files', {}, 'POST')));
    sockets.forEach((socket) => socket.destroy());
    await until(async () => {
      const response = await send(open, requestText('/api/files', {}, 'POST'));
      assert.equal(response.status, 401);
    });
  });
}
