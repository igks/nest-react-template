# Add a feature

`todos` is the model: copy the shape of its files, and [remove it later](remove-a-feature.md). The steps below use `notes` as the example. Write the tests first; each step names the test to copy.

## 1. The table

1. Add `server/src/notes/note.entity.ts`. Extend `AuditableEntity`, which gives `id` and the four columns that say who changed a row and when. Files called `*.entity.ts` are found by themselves.
2. Add a migration in `server/src/database/migrations/`. Its name starts with the time in milliseconds (`date +%s000`), and the class ends with the same number. Create the columns of `AuditableEntity` in it, as `*-create-sessions.ts` does.
3. Give the table a `user_id` with a foreign key to `users` and `ON DELETE CASCADE`, so that deleting a user deletes their notes. Add an index that starts with `user_id`.
4. Run `npm run db:migrate`.

Never change a migration that has already run on another computer. During a release the old version still runs for a moment after the migration, so add first, and remove in a later release.

## 2. The API

| File                        | What it does                                             | Example               |
| --------------------------- | -------------------------------------------------------- | --------------------- |
| `notes/dto/*.ts`            | one class per body or query, with a rule for every field | `create-todo.dto.ts`  |
| `notes/note.ts`             | what the API answers; never the entity itself            | `todo.ts`             |
| `notes/note-store.ts`       | which queries the feature needs                          | `todo-store.ts`       |
| `notes/mysql-note-store.ts` | those queries in MySQL                                   | `mysql-todo-store.ts` |
| `notes/notes.service.ts`    | the rules of the feature                                 | `todos.service.ts`    |
| `notes/notes.controller.ts` | the routes                                               | `todos.controller.ts` |
| `notes/notes.module.ts`     | puts them together; add it to `app.module.ts`            | `todos.module.ts`     |

Keep to these rules; the tests of `todos` show how to check them:

- **Every route needs a login** by itself. Only a route with `@Public()` does not, and `server/test/login-required.e2e-spec.ts` lists those.
- **Every query has the user in it**, taken from `@CurrentUserId()` and never from the request. A note of somebody else answers 404, as if it did not exist.
- **Every list has a limit** and pages.
- **Several changes that belong together** go through `UnitOfWork.run`.
- **Never log** the content or an email, and never put them in an address.

Tests: `todos.http.spec.ts` for the rules of the input, without a database, and `server/test/todos.e2e-spec.ts` for the real queries, with two users.

## 3. The page

1. Run `npm run api:types`. The client then knows the new routes and their types.
2. Add `client/src/features/notes/` with `api.ts` for the calls, which go through `send`, and the page.
3. Add the page in `client/src/app/routes.ts`, under `Authenticated`.
4. Show text as text, and pass links from users through `safeUrl`. Lint refuses `innerHTML` and browser storage. The Content-Security-Policy blocks inline scripts, styles added by scripts, and other sites.

Tests: `TodosPage.test.tsx` for the page, and `e2e/todos.spec.js` for the way through the real app.

### A feature with files

`server/src/files/` is the model. Let your feature use it instead of building a second one: a note with a picture can keep the ID of a row in `files`. The rules are in [security/decisions.md](security/decisions.md#files). If other users may see a file, first decide:

- Who may read it? Today every route looks for the file **and** its user.
- What scans it? There is no virus scan.
- What is in a picture? It can say where it was taken.

## 4. Before you commit

1. Add the input, the access rules and the kind of data to [security/decisions.md](security/decisions.md).
2. Does the feature bring something new, such as mail or calls to another service? Read the rows marked "Not applicable" in [security/asvs.md](security/asvs.md) again. The server blocks outgoing connections of the API; see "The API under PM2" in [`deploy/docs/reference.md`](../deploy/docs/reference.md#the-api-under-pm2).
3. Run the checks in [`README.md`](../README.md#checks).

## 5. Make it removable

Only for a feature of the template that some projects will not need. In a single project, deleting it by hand is simpler. [`npm run feature:remove`](remove-a-feature.md) knows only the features in the list `features` in `scripts/remove-feature.js`. To add yours:

1. Add an entry with its folders, files, migrations and table, and an edit for every shared file that names it, such as `app.module.ts`, `routes.ts`, `api-schema.ts` and the guides.
2. Add a row to the table in [remove-a-feature.md](remove-a-feature.md), and an edit that takes the row out again.
3. In the template, add a test to `scripts/remove-feature.test.js` like the one for the files: nothing may still name the feature, and the types must be right. Then remove it in a copy of the repository, and run all checks there.
