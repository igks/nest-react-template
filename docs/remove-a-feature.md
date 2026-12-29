# Remove a feature

One command takes a feature out of the whole project: the API, the page, the tests, the settings, Nginx, the backups and the guides.

| Feature | What it is                                                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------------- |
| `files` | the page "Files", where users upload pictures and PDFs                                                                    |
| `todos` | the example. Keep it until your first own feature works, because you can copy from it. A small start page takes its place |

Commit your work first, then run it in the root of the repository:

```bash
npm run feature:remove -- files
```

`npm run feature:remove -- files todos` removes both. The command checks everything before it writes: when a file is not as it expects, it names the file and changes nothing. When only a guide was changed, it goes on and names that guide. Look at the result with `git diff`; `git restore . && git clean -fd client server` undoes it, as long as you have not committed.

After that, run `npm install` and the checks in [`README.md`](../README.md#checks).

## The database

**Without real data,** the command deletes the migrations of the feature. Did you run `npm run db:migrate` before? Then the development and the test database still have the old tables. Make both again in a MySQL admin session, with your own names. **This deletes everything in them**, so the accounts too:

```sql
DROP DATABASE my_shop;
CREATE DATABASE my_shop CHARACTER SET utf8mb4;
DROP DATABASE my_shop_test;
CREATE DATABASE my_shop_test CHARACTER SET utf8mb4;
```

Then run `npm run db:migrate`. The e2e tests migrate the test database themselves.

**Is the app in use already?** Add `--in-use`. The migrations and the table then stay, because the release before still needs them. When you no longer want to go back to it, add a new migration that drops the table.

The command never touches the uploaded files, on your computer or on a server. On a server, delete the folder in `UPLOAD_DIR` yourself, and take the parts for files out of Nginx and systemd.

## By hand

For a feature of your own, or when the command refuses. The steps use `notes` as the example; do them in the root of the repository. For the features of the template, the parts below say what comes on top.

1. Commit your work, so that `git diff` shows only the removal.
2. Delete the folders and the tests of the feature:

   ```bash
   rm -r server/src/notes client/src/features/notes
   rm server/test/notes.e2e-spec.ts e2e/notes.spec.js
   ```

3. Take it out of the API: delete the two lines with `NotesModule` in `server/src/app.module.ts`.
4. Take it out of the page: delete its lines in `client/src/app/routes.ts`, and every link to it.
5. Remove its table:
   - **No database with real data exists:** delete the migrations of the feature in `server/src/database/migrations/`, and make your databases again as in [The database](#the-database).
   - **The app is in use:** leave the old migrations alone. First release the app without the feature. In a later release, add a migration that drops the table; its `down` makes the table again, but not the data.
6. Remove what only this feature needed: settings in `server/src/config/`, `.env.example` and `deploy/pm2/api.env.example`, and packages with `npm uninstall <package> --workspace server`.
7. Make the types of the API again, with `npm run api:types`. TypeScript then shows the code that still calls it.
8. Look for what is left, in the guides too:

   ```bash
   git grep -in notes
   ```

   Take its rows out of [security/decisions.md](security/decisions.md), and correct the rows of [security/asvs.md](security/asvs.md) that name its files.

9. Run the checks in [`README.md`](../README.md#checks), and look at `git diff` before you commit.

### By hand: the files

1. In step 2, delete these:

   ```bash
   rm -r server/src/files client/src/features/files
   rm server/test/files.e2e-spec.ts server/test/support/sample-files.ts e2e/files.spec.js
   rm server/src/config/upload-config.ts server/src/config/upload-config.spec.ts
   rm deploy/nginx/check-files.js deploy/nginx/conf.d/app-05-files.conf deploy/nginx/snippets/app-files.conf
   rm deploy/backup/check-files.js deploy/backup/backup-files.sh deploy/backup/restore-files.sh
   rm deploy/backup/systemd/app-backup-files.service
   ```

2. In step 5, the migration is `*-create-files.ts`.
3. In step 6, the setting is `UPLOAD_DIR`, called `uploadDir` in `app-config.ts` and `config.spec.ts`. Remove the packages with `npm uninstall file-type @types/multer --workspace server`.
4. Delete `lock` in `server/src/users/users.service.ts`, and the two lines with `uploads` in `.gitignore`.
5. In `deploy/`:
   - `nginx/conf.d/app-20-https.conf`: the line `include snippets/app-files.conf;`
   - `backup/systemd/app-backup.service`: the line with `app-backup-files.service`
   - `nginx/check.js` and `backup/check.js`: the import and the call of `checkFiles`
   - `check-support.js`: the function `makeUploadFolder`, and its uses in the four `check.js` of `mysql`, `nginx`, `pm2` and `release`, and in `e2e/serve.js`
6. In `e2e/test.js`, take `415` out of the refusals that a test may cause.
7. In step 8, look for `git grep -inE 'upload|app-files|backup-files|FilesPage'`. In `docs/security/asvs.md`, the rows V1.3.4 and V5.1.1 to V5.4.3 become "Not applicable"; correct the counts too.

### By hand: the todos

1. In step 2, delete these:

   ```bash
   rm -r server/src/todos client/src/features/todos
   rm server/test/todos.e2e-spec.ts server/test/todos-migration.e2e-spec.ts
   rm server/test/support/in-memory-todo-store.ts e2e/todos.spec.js
   ```

2. The todos are the start page, so make another one, `client/src/features/home/HomePage.tsx`. If you keep the page "Files", add a link to `/files` too:

   ```tsx
   import { useState } from 'react';
   import { Link } from 'react-router';
   import { PageCard } from '@/components/PageCard';
   import { Alert, AlertDescription } from '@/components/ui/alert';
   import { LogoutButton } from '../auth/LogoutButton';

   export function HomePage() {
     const [error, setError] = useState<string | null>(null);

     return (
       <PageCard title="Home" action={<LogoutButton onFailure={setError} />}>
         {error && (
           <Alert variant="destructive">
             <AlertDescription>{error}</AlertDescription>
           </Alert>
         )}
         <p>You are logged in.</p>
         <Link to="/change-password" className="underline underline-offset-4">
           Change password
         </Link>
       </PageCard>
     );
   }
   ```

3. In step 4, put `HomePage` in the place of `TodosPage`, in `routes.ts` and `routes.test.tsx`. Change the title in `client/index.html`, and the link "Back to the todos" in `ChangePasswordPage.tsx`.
4. The tests look for the start page. Change the heading `Todos` to `Home` and the text `No todos yet.` to `You are logged in.` in `routes.test.tsx`, `e2e/test.js`, and in `client/src/features/auth/` in `auth.test.tsx`, `password-reset.test.tsx` and `registration.test.tsx`.
5. In step 5, the migrations are `*-create-todos.ts`, `*-index-todos-for-paging.ts` and `*-add-user-to-todos.ts`. If you delete them, also take `'todos'` out of the two lists in `*-add-audit-columns.ts`.
6. Take `'todo'` out of `server/src/auth/context-words.ts`.
