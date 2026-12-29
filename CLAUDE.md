# Working in this repository

A NestJS API (`server/`), a React page (`client/`) and MySQL, for one server without Docker. `README.md` lists the guides. Read `docs/add-a-feature.md` before adding a feature, and `docs/security/decisions.md` before changing input, login, access, keys or logs.

## Checks

Run all of these before you call something done, and `npm test` on its own, because one of its tests measures time:

```bash
npm run lint && npm run format:check && npm run typecheck && npm test
npm run build && npm run api:check && npm run test:e2e
npm run test:browser
```

The scripts `deploy/<part>/check.js` are not part of development: `npm run deploy:check` runs them all before a deployment; see `deploy/docs/deploy-app.md`. After a change to a route or DTO, run `npm run api:types` and commit `client/src/lib/api-schema.ts`.

## Rules

- Write the test first and see it fail. Every new behaviour also has a test for the refused case.
- Never turn off a security control to make a test pass: not the Content-Security-Policy, the limits, the guards or the lint rules.
- Never read out, print, log or commit secrets. `.env` and `.env.test` belong to the developer; do not change them.
- The e2e tests change the database of `.env.test`. Its name must end in `_test`; never point it at another database.
- Change the schema with a new migration only, one that the release before still works with.
- Use the libraries that are there for passwords, tokens and encryption. Do not write your own.
- When a security rule changes, update `docs/security/decisions.md`, and the row in `docs/security/asvs.md`.

## Conventions

- ES modules everywhere: imports in `server/` end in `.js`. In `client/`, `@/` is `client/src/`.
- Every route needs a login unless it has `@Public()`. Take the user from `@CurrentUserId()`, never from the request.
- The page calls the API through `send` in `client/src/lib/session.ts`.
- Add components with shadcn/ui on Base UI, and only those that a page uses.
- Names say what the code does; comments only say why, where that is not clear.
