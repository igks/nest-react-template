import { once } from 'node:events';
import http from 'node:http';
import { json } from 'node:stream/consumers';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export async function startFakeMailProvider({ port, fail = false, onMail }) {
  const server = http.createServer(async (request, response) => {
    const answer = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    if (request.method !== 'POST' || request.url !== '/emails') {
      return answer(404, { name: 'not_found' });
    }
    if (!/^Bearer \S+$/.test(request.headers.authorization ?? '')) {
      return answer(401, { name: 'missing_api_key' });
    }
    const mail = await json(request).catch(() => null);
    if (!mail?.from || !mail.to?.length || !mail.subject || !mail.text) {
      return answer(422, { name: 'missing_required_field' });
    }
    onMail(mail);
    return fail
      ? answer(503, { name: 'service_unavailable' })
      : answer(200, { id: 'fake' });
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      port: { type: 'string', default: '3025' },
      fail: { type: 'boolean', default: false },
    },
  });
  const { port, fail } = values;
  await startFakeMailProvider({
    port: Number(port),
    fail,
    onMail: ({ from, to, subject, text }) =>
      console.log(
        `\n${new Date().toLocaleTimeString()} ${fail ? 'refused' : 'caught'}\nFrom: ${from}\nTo: ${to}\nSubject: ${subject}\n\n${text}`,
      ),
  });
  console.log(
    `${fail ? 'Refusing' : 'Catching'} mails on http://127.0.0.1:${port}. Ctrl+C stops it.`,
  );
}
