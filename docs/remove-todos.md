# Remove the example feature

`todos` shows how a feature is built. Keep it until your first own feature works, because you can copy from it. Then follow these steps in the root of the repository, in Bash. Commit your work first, so you can see what they change with `git diff`.

1. Delete its files:

   ```bash
   rm -r server/src/todos client/src/features/todos
   rm server/test/todos.e2e-spec.ts server/test/todos-migration.e2e-spec.ts
   rm server/test/support/in-memory-todo-store.ts e2e/todos.spec.js
   ```

2. Take it out of the API, and make its types again:

   ```bash
   sed -i '/TodosModule/d' server/src/app.module.ts
   npm run api:types
   ```

3. Take its table out of the migrations. This is right only while no database with real data exists:

   ```bash
   rm server/src/database/migrations/*-create-todos.ts
   rm server/src/database/migrations/*-index-todos-for-paging.ts
   rm server/src/database/migrations/*-add-user-to-todos.ts
   sed -i "s/\['users', 'todos'\]/['users']/; s/\['todos', 'users'\]/['users']/" \
     server/src/database/migrations/*-add-audit-columns.ts
   ```

   Is the app in use already? Then leave the migrations alone and write a new one that drops the table `todos`.

4. Make a start page that takes its place:

   ```bash
   mkdir client/src/features/home
   cat > client/src/features/home/HomePage.tsx <<'EOF'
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
   EOF
   sed -i 's#features/todos/TodosPage#features/home/HomePage#; s/TodosPage/HomePage/g' \
     client/src/app/routes.ts client/src/app/routes.test.tsx
   sed -i 's/Back to the todos/Back to the start page/' \
     client/src/features/auth/ChangePasswordPage.tsx
   sed -i 's#<title>Todos</title>#<title>Home</title>#' client/index.html
   ```

5. Tell the tests what the start page looks like now:

   ```bash
   sed -i "s/heading: 'Todos', text: 'No todos yet.'/heading: 'Home', text: 'You are logged in.'/" \
     client/src/features/auth/auth.test.tsx
   sed -i "s/name: 'Todos'/name: 'Home'/" e2e/test.js
   sed -i "s/<h1>Todos/<h1>Home/; s/'Todos'/'Home'/; s/shows the todos on/shows the home page on/" \
     client/src/app/routes.test.tsx
   ```

6. Did you run `npm run db:migrate` before? Then the development and the test database still have the old tables. Make both again in a MySQL admin session, with your own names. **This deletes everything in them**, so the accounts too:

   ```sql
   DROP DATABASE my_shop;
   CREATE DATABASE my_shop CHARACTER SET utf8mb4;
   DROP DATABASE my_shop_test;
   CREATE DATABASE my_shop_test CHARACTER SET utf8mb4;
   ```

   Then run `npm run db:migrate`. The e2e tests migrate the test database themselves.

7. Check the result:

   ```bash
   npx prettier --write client server e2e
   npm run lint && npm run typecheck && npm test && npm run build
   npm run api:check && npm run test:e2e && npm run test:browser
   ```

What is left is text: the description at the top of `README.md`, the word `todo` in `server/src/auth/context-words.ts`, example paths in `client/src/lib/http.test.ts`, and the rows about todos in [security/decisions.md](security/decisions.md). In [security/asvs.md](security/asvs.md), some rows name files that are gone now; name the matching files of your own feature there.
