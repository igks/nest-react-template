import type { Plugin } from 'vite';

const thisMachine = ['localhost', '127.0.0.1'];

export function rightAddress(
  appOrigin: string,
  host: string | undefined,
  path: string,
): string | null {
  if (!host || !URL.canParse(appOrigin) || !URL.canParse(`http://${host}`)) {
    return null;
  }
  const right = new URL(appOrigin);
  const opened = new URL(`http://${host}`);
  const isOtherName =
    right.protocol === 'http:' &&
    right.port === opened.port &&
    right.hostname !== opened.hostname &&
    thisMachine.includes(right.hostname) &&
    thisMachine.includes(opened.hostname);
  return isOtherName ? right.origin + path : null;
}

export function devOrigin(appOrigin: string): Plugin {
  return {
    name: 'dev-origin',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const address =
          request.headers['sec-fetch-dest'] === 'document' &&
          rightAddress(appOrigin, request.headers.host, request.url ?? '/');
        if (address) {
          response.writeHead(302, { Location: address }).end();
        } else {
          next();
        }
      });
    },
  };
}
