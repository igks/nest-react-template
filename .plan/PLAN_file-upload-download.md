# Plan: file upload and download

Created: 2026-12-29
Baseline: commit 33024cd on `main`
Issue list: `.plan/TODO_list.md`, row "File upload and download"
Replaces: none

Run with the `execute-plan` skill: `execute .plan/PLAN_file-upload-download.md`. One task of at most 30 files per run; the owner tests and approves it, then the next task starts.

---

## 0. How to execute this plan

### 0.1 Before you start
- Read this plan, `CLAUDE.md`, `docs/add-a-feature.md`, `docs/security/decisions.md` and the files the task names.
- Do not start a task while a decision it needs is OPEN in §3.
- The todos are the model for the API and the page: `server/src/todos/`, `server/test/todos.e2e-spec.ts` and `client/src/features/todos/`.

### 0.2 Status legend
Tasks: `[ ]` to do, `[~]` in progress, `[x]` done, `[!]` blocked, `[-]` skipped
Phases: NOT STARTED, IN PROGRESS, DONE

### 0.3 Working rules
- One task at a time, with at most 30 files. **For this plan the owner asked for all tasks in one go, without commits:** the changes stay uncommitted on the branch, and the owner reviews them at the end.
- Write the test first and see it fail. Every new behaviour also has a test for the refused case.
- `OWNER` tasks are done by the owner. The agent prepares the commands but does not run them.
- Update `docs/how-it-works.md`, `docs/security/decisions.md` and `docs/security/asvs.md` in the task that changes the behaviour or the rule, not at the end.
- No comments in new code. Reasons go into the review report or the docs.

### 0.4 Phase gate

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
npm run api:check
npm run test:e2e
npm run test:browser
```

`npm test` runs alone, because one of its tests measures time. `build` and `api:check` both write `server/dist`, so never run those two at once, or next to the browser tests. `lint`, `format:check` and `typecheck` may run side by side, and so may `test:e2e` and `test:browser`.

### 0.5 Self-review checklist
- [ ] Only files the task needs were changed.
- [ ] New behaviour has tests, including the refused and failing cases.
- [ ] No file name, file content or path on the disk in logs or error messages.
- [ ] No path on the disk is built from anything that a user sent.
- [ ] Every route finds a file by its ID **and** the logged-in user; those of others answer 404.
- [ ] After a refused, broken or failed upload, no part of the file is left.
- [ ] The larger body limit counts for the upload route only.
- [ ] `decisions.md`, `asvs.md` and `how-it-works.md` say what the code now does.

### 0.6 Project rules
- Base branch: `main`
- Services the gate needs: MySQL, for `npm run test:e2e`; its settings are in `.env.test`. The browser tests start their own MySQL and Nginx.
- Extra checks: `npm run deploy:check`, once in the last task of phases 1, 2 and 3 and at the start of P4-3. Never in the other tasks, also not when they change `deploy/` (the owner's wish).
- Read-only files: every `.env*` file except `.env.example`
- Generated files: `client/src/lib/api-schema.ts`
- Skill install commands: none
- Allowed interface changes: new `GET` and `POST /api/files`, `GET /api/files/{id}/content` and `DELETE /api/files/{id}` (D-1); new table `files`; new setting `UPLOAD_DIR` (D-5); `backup.sh` makes a second file (D-9)

## 1. Goal and scope

**Goal:** a logged-in user can upload pictures and PDFs on a page "Files", see them in a list, download them again and delete them. Nobody else can reach them.

**How it works**

```
POST /api/files (multipart/form-data, one part "file")
  Nginx    -> takes up to 11 MB, for this route only, and passes on the whole body
  login    -> checked before the API reads the body
  multer   -> streams it to UPLOAD_DIR/<random name>.part, stops after 10 MB
  checks   -> free space, extension, content, name
  database -> locks the row of the user, checks their limits, adds the row
  rename   -> <random name>.part becomes <random name>
  201 {id, name, type, size, createdAt}

GET /api/files                -> {items, nextCursor, usedBytes, maxBytes}
GET /api/files/{id}/content   -> the file, always as a download
DELETE /api/files/{id}        -> deletes the row, then the file
every hour                    -> deletes files on the disk that have no row
```

**Why the API sends the files and not Nginx:** the API checks who asks. If Nginx served the folder, everybody with the address could open a file. The folder is closed to all users but `app`, and lies outside the page and the releases, so a release or rollback never touches it.

**Why a file is always a download and never shown in the page:** a file from a user could be crafted to run something in the browser. As a download with a fixed type and `nosniff`, it cannot run under the address of the app, and the Content-Security-Policy stays as it is. A preview would need `img-src blob:`.

**Why the page downloads with `send` and not with a plain link:** a link cannot carry the access token. A token in the address would land in logs. So the page fetches the file and hands it to the browser as a `blob:` address, which is fine up to 10 MB.

**Why the name on the disk is random:** a name from a user could contain a path, or clash with another file. The original name is only in the database.

**Why the server checks the content too:** the extension and the type that the browser sends are only claims. The first bytes of the file must fit the extension.

**Out of scope:** sharing files with others, previews and thumbnails, Office files, files over 10 MB, resuming a broken upload, a progress bar in percent, object storage such as S3, a second server.

**Known limits that stay**
- There is no virus scan (D-4). Only the owner of a file can download it. Look at this again before users can share files.
- A check of the first bytes does not prove that a file is harmless or complete; a damaged picture is accepted.
- Pictures keep what the camera wrote into them, such as the place. Only their owner gets them.
- HEIC photos of an iPhone are refused. Safari usually converts them when a page asks for JPEG.
- All files are on one disk, next to MySQL. That is one of the reasons for the limits (D-3, D-7).
- A slow connection has to send without a pause of more than 10 seconds, as for every request.

## 2. Status board
| # | Phase | Status | Depends on | Exit gate |
|---|-------|--------|------------|-----------|
| 1 | Files through the API | DONE | none | gate green; Exit line of §4 |
| 2 | The page "Files" | DONE | 1 | gate green; Exit line of §5 |
| 3 | Backups with files | DONE | 1 | gate green; Exit line of §6 |
| 4 | Guides and the real server | DONE | 2, 3 | gate green; Exit line of §7 |

Do not release before phase 3 is done: until then, the files are in no backup.

## 3. Decision log
| ID | Decision | Default | Status |
|----|----------|---------|--------|
| D-1 | Where files belong | a page "Files" of its own; every user has a private list; removing the todos does not touch it | DECIDED 2026-12-29 |
| D-2 | Allowed types | JPEG, PNG, WebP and PDF. The extension (`.jpg`, `.jpeg`, `.png`, `.webp`, `.pdf`) and the content must fit each other. One list in the code, for a project to extend | DECIDED 2026-12-29 |
| D-3 | Sizes | 10 MB per file and 200 MB per user (1 MB = 1024 × 1024 bytes), as numbers in the code like the other limits | DECIDED 2026-12-29 |
| D-4 | Virus scan | none; an exception in `asvs.md` (V5.4.3) with the reason | DECIDED 2026-12-29 |
| D-5 | Where the files are | setting `UPLOAD_DIR`. Required in production, as an absolute path: `/var/lib/app/uploads`. Otherwise `uploads/` in the repo, and `uploads-test/` for tests, both ignored by git. The API does not start when the folder is missing or not writable in production; elsewhere it creates it | DECIDED 2026-12-29 |
| D-6 | A switch to turn uploads off | no setting. Instead a script, `npm run feature:remove -- files`, takes the feature out of a project; it can also remove the example `todos` and replaces the steps by hand in `docs/remove-todos.md`. A plain Node script like `project:setup`, no agent needed. It checks everything first and changes nothing when a file does not look as expected | DECIDED 2026-12-29 |
| D-7 | Against a full disk | at most 1,000 files per user, and no upload when less than 1 GB would stay free: 507 "There is no space for files right now", and an error in the log | DECIDED 2026-12-29 |
| D-8 | Request limits | at Nginx 30 uploads and downloads a minute per client with 10 more at once, next to the limit of `/api/`; at most 5 of them open at the same time | DECIDED 2026-12-29 |
| D-9 | Backup of the files | the daily backup writes a second encrypted file with the whole folder, kept 5 days; the new variable `KEEP_FILES_DAYS` changes that. The database keeps its 14 days in `KEEP_DAYS`. Needs up to 6 times the space of the uploads. A database older than 5 days then has rows without files. Releases back up the database only, because they do not change files | DECIDED 2026-12-29 |
| D-10 | Packages | `multer` comes with Nest already. `file-type` is installed through Nest too and becomes a direct dependency, for reading the type from the content. New for development only: `@types/multer` | DECIDED 2026-12-29 |
| D-11 | Files of a deleted user | their rows go with the user, as for todos; the hourly cleanup then deletes the files. It only touches files with a name that the server made, and older than an hour | DECIDED 2026-12-29 |

---

## 4. Phase 1 — Files through the API

- [x] **P1-1 — A folder for uploads** (needs D-5)
  - Do:
    - Read `UPLOAD_DIR` in a new `server/src/config/upload-config.ts`, as in D-5: a relative path in production is refused with a clear message.
    - At the start, check that it is a folder and that the API can write in it. In development and tests, create it. The message names the setting and says what is wrong.
    - Add it to `.env.example`, `deploy/pm2/api.env.example` and the environments in `e2e/serve.js` and the four `deploy/*/check.js` that start the API, each with a folder of its own below their temporary folder.
    - `.gitignore`: `/uploads/` and `/uploads-test/`.
  - Files: about 15; `server/src/config/` (3), a check at the start in `server/src/files/`, `.env.example`, `deploy/pm2/api.env.example`, `e2e/serve.js`, `deploy/{mysql,nginx,pm2,release}/check.js`, `.gitignore`, `README.md`, `.plan/TODO_list.md` (row to `In progress`)
  - Ref: `server/src/config/mail-config.ts` and its tests in `config.spec.ts`
  - Test: `npm run dev` creates `uploads/` in the repo, and `git status` does not show it. Start with `UPLOAD_DIR=/root/x`: the API stops and says why
  - Verify: unit tests for the default of each environment, a relative path in production, a missing setting in production, a folder that is missing, a file in its place, and a folder without write access

- [x] **P1-2 — Upload a file and list the files** (needs D-1, D-2, D-3, D-7, D-10, P1-1)
  - Do:
    - Migration and entity `files`: the audit columns, `user_id` (foreign key with `ON DELETE CASCADE`), `name` `varchar(255)`, `type` `varchar(50)`, `size` `int unsigned`, `storage_name` `char(36)` unique, and the index for the list as in `todos`.
    - `POST /api/files` with one part `file`, streamed to the disk by multer, never as a whole in memory: one file, no other fields, 10 MB. The login is checked before the body is read. `defParamCharset: 'utf8'`, so that names with accents stay right.
    - Then check the content with `file-type` and the extension against the list of D-2. The type that the browser claims is ignored.
    - The name: only the part after the last `/` or `\`, NFC, without control characters and characters that turn the direction of the text, 1 to 255 characters.
    - In one `UnitOfWork`: lock the row of the user, check 200 MB and 1,000 files, insert. So two uploads at once cannot pass the limit together. Then rename the file; if that fails, the row must not stay.
    - Whatever fails, the partial file is deleted at once.
    - Answers: 400 with `details` for a missing file, a second one or a bad name; 413 "The file is larger than 10 MB"; 415 "Only JPEG, PNG, WebP and PDF files are allowed"; 409 "You have no space left. Delete some files first."; 507 as in D-7.
    - `GET /api/files` in pages like the todos, with `usedBytes` and `maxBytes`. Move `todo-cursor.ts` to a shared place, because a project may remove the todos.
    - Security log: `upload refused` with the user ID and the reason (`type`, `size`, `space`), without the name.
    - Records: input, limits, access, fields and data in `decisions.md`; V5.1.1, V5.2.1, V5.2.2, V5.2.3, V5.3.1, V5.3.2, V5.4.3 and V1.3.4 in `asvs.md`; a part "Files" in `how-it-works.md`; the moved file in `remove-todos.md`.
  - Files: about 26; a migration, `server/src/files/` (entity, folder, type check with spec, name with spec, service, controller, answers, module), the shared cursor with its users, `server/src/app.module.ts`, `server/test/` (new `files.e2e-spec.ts`, `support/`), `server/package.json`, docs (4). If it grows past 30, make the shared cursor a task of its own before this one
  - Ref: `server/src/todos/`; `server/test/todos.e2e-spec.ts`
  - Test: in the API documentation, upload a photo: 201, and the file is in `uploads/` under a random name. Rename a text file to `photo.png` and upload it: 415, and the folder has no new file. Upload something over 10 MB: 413
  - Verify: e2e tests for each allowed type; a wrong extension, a wrong content, an extension and a content that do not fit each other, HTML and SVG under a picture's name; 10 MB exactly and one byte more; a client that breaks off; two files; no file; an unknown field; a name with a path, `..`, an accent, an emoji, a zero byte and 256 characters; no login, where nothing reaches the disk; a full user; two uploads at once at the limit, where one wins; too little free space; a failing database; the list with pages and only the own files. After every refused case the folder is empty. A test shows that the memory does not grow with the file

- [x] **P1-3 — Download a file** (needs P1-2)
  - Do:
    - `GET /api/files/{id}/content` streams the file with `Content-Disposition: attachment`, the name encoded by the library that Express uses, the stored type, `Content-Length`, `nosniff` and `no-store`.
    - 404 for an unknown ID and for a file of another user, with the same answer. If the row is there but the file is gone: 404 "This file is missing on the server" and an error in the log with the ID.
    - Records: V5.4.1, V5.4.2 and V3.2.1 in `asvs.md`, and `decisions.md`.
  - Files: about 9; `server/src/files/` (service, folder, controller), `server/test/files.e2e-spec.ts`, docs (3)
  - Test: upload a photo in the API documentation and download it again; compare both with `cmp`
  - Verify: e2e tests that the bytes are the same; names with quotes, a line break, an accent and an emoji; the headers; another user, no login, a temporary password and an ID that is no number; a missing file; a client that breaks off leaves no open file

- [x] **P1-4 — Delete files, and clean up** (needs D-11, P1-2)
  - Do:
    - `DELETE /api/files/{id}` deletes the row with its user ID, then the file, and answers 204. If the file cannot be deleted, the answer is still 204, because the cleanup gets it; the log says so.
    - An hourly cleanup deletes files in `UPLOAD_DIR` that have no row, as in D-11. Two apps must never share one folder; `decisions.md` and `.env.example` say so.
    - Records: retention in `decisions.md`.
  - Files: about 9; `server/src/files/` (service, controller, cleanup, module), `server/test/files.e2e-spec.ts`, docs (2), `.env.example`
  - Ref: `server/src/password-resets/password-reset-cleanup.ts`
  - Test: delete a file in the API documentation: it is gone from the list and from `uploads/`
  - Verify: e2e tests for the own file, one of another user and one that is gone already; the space can be used again; the cleanup deletes an old file without a row, and keeps a new one, one with a row, and one with a foreign name; files of a deleted user are gone after the cleanup

- [x] **P1-5 — Files through Nginx** (needs D-8, P1-3)
  - Do:
    - A `location` for `/api/files` in `app-20-https.conf`, without regard to the letter case like the one for passwords: `client_max_body_size 11m`, the limits of D-8 with a new zone in `app-00-limits.conf`, and the proxy settings of the API. Everywhere else 64 KB stays.
    - A 413 made by Nginx itself has the JSON format of the API.
    - New cases in `deploy/nginx/check.js`: 10 MB goes through on this route, 11 MB does not, 64 KB is still the limit on others and on odd spellings of the path, the limits count, and a download has all security headers once.
    - Set the size limits side by side in the docs: 11 MB in Nginx must stay above 10 MB in the API.
    - Last task of the phase: `npm run deploy:check`.
  - Files: about 7; `deploy/nginx/` (3), `deploy/docs/reference.md`, `docs/security/` (2)
  - Test: automated tests only; the browser comes in phase 2
  - Verify: `npm run deploy:check` passes with the new cases

**Exit:** a user can upload, list, download and delete own files through the API behind Nginx, and nobody else can reach them; no refused upload leaves anything on the disk; the limits hold for uploads at the same time; `npm run deploy:check` passes.

## 5. Phase 2 — The page "Files"

- [x] **P2-1 — See and upload files** (needs P1-5)
  - Do:
    - Page `/files` behind the login, linked from the todos and back.
    - The list with name, size and date, "Load more" as for the todos, and "12 MB of 200 MB used".
    - A field to choose a file, labelled and usable with the keyboard, with `accept` for the types of D-2. The page checks size and extension first and says what is wrong without sending anything; the server decides.
    - While it sends: "Uploading…", and no second upload. Then the new file is at the top. A refusal shows the text of the server; the file can be chosen again.
    - `request` in `client/src/lib/http.ts` also takes `FormData`, and then sets no `Content-Type`. The upload goes through `send`, so an expired access token is renewed and the upload repeated.
    - The browser tests get a small photo of their own, made in the test and not a file in the repo.
  - Files: about 15; `client/src/features/files/` (page, form, item, `api.ts`, tests), `client/src/lib/` (`http.ts` with test, a function for sizes with test), `client/src/app/routes.ts`, `TodosPage.tsx`, `client/src/test-support/fake-browser.ts`, docs (2)
  - Ref: `client/src/features/todos/`
  - Test: choose a photo on `/files`: it appears in the list, and the used space grows. Choose a text file and a file over 10 MB: the page says why not. Try it with the keyboard only
  - Verify: page tests for the list, an empty list, the upload, both checks in the page, each refusal of the server, an unreachable server, a renewed access token during an upload, and no second upload while one runs

- [x] **P2-2 — Download and delete files** (needs P2-1)
  - Do:
    - "Download" fetches the file with `send` and saves it under its name through a `blob:` address, which is released afterwards. The Content-Security-Policy stays as it is.
    - "Delete" asks first, because a file cannot be brought back. Then it goes from the list, and the used space shrinks.
    - Both buttons have the name of the file in their label. A failure is shown, and the list stays right.
    - A browser test for the whole way behind Nginx: upload, reload, download with the same bytes, delete; a second user sees nothing. It also checks that no file name is in the logs of Nginx and the API.
    - Last task of the phase: `npm run deploy:check`.
  - Files: about 11; `client/src/features/files/` (page, item, `api.ts`, tests), `client/src/components/ui/` (a dialog, if one is needed), `client/src/test-support/fake-browser.ts`, `e2e/files.spec.js`, `docs/how-it-works.md`, `docs/remove-todos.md` (the start page then links to the files)
  - Test: download a photo and open it; delete it, and cancel the question once
  - Verify: page tests for both, for a cancelled question, a file that is gone and an unreachable server; `npm run test:browser` passes twice in a row without an error of the Content-Security-Policy

**Exit:** the whole way works in a real browser behind Nginx with the unchanged Content-Security-Policy; every refusal is shown in plain words; the page works with the keyboard; `npm run deploy:check` passes.

## 6. Phase 3 — Backups with files

- [x] **P3-1 — Back up and restore the files** (needs D-9, P1-4)
  - Do:
    - `backup.sh` first saves the database as today, then the folder as `app-files-<time>.tar.gpg`, encrypted with the same key, with the same time in the name, and the same copy to another place. It is kept for `KEEP_FILES_DAYS`, 5 by default. The order matters: every row in the dump then has its file, except one that is deleted in between.
    - Before the second part, check that the files fit on the disk and 1 GB stays free; otherwise fail with a clear message and keep all old backups. A full disk would stop MySQL.
    - Releases save the database only (`--database-only`). Without a folder, as on a server from before, the script says so and saves the database.
    - A new `restore-files.sh` unpacks into a **new** folder and never into one that exists; it refuses a damaged or incomplete archive before it writes anything.
    - The unit for the daily backup may read the folder. Check its hardening settings.
    - `deploy/docs/backups.md`: the second file, the space it needs, and how to restore both. Stop the API first, and move the folder in use aside: with an older database, the cleanup would delete newer files.
    - Only task of the phase: `npm run deploy:check`.
  - Files: about 9; `deploy/backup/` (4 with the unit), `deploy/release/` (`release.sh`, `check.js`), `deploy/docs/` (`backups.md`, `reference.md`), `docs/security/decisions.md`
  - Ref: `deploy/backup/backup.sh`, `restore.sh` and `check.js`
  - Test: run `node deploy/backup/check.js`, and read the part "Restore" of `backups.md` as if the server were lost
  - Verify: new cases in `deploy/backup/check.js`: a restored folder has the same bytes, names and rights; too little space, a damaged archive, a wrong key and an existing folder are refused and change nothing; old files are removed only after a success; a release makes no backup of the files

**Exit:** a lost server can be rebuilt with its database and files; a backup never fills the disk; `npm run deploy:check` passes.

## 7. Phase 4 — Guides and the real server

- [x] **P4-1 — A command that removes a feature** (needs D-6, P3-1)
  - Do:
    - `scripts/remove-feature.js`, called as `npm run feature:remove -- files` or `-- todos`: deletes the files of the feature and takes it out of the shared ones: module, routes, links, settings, Nginx, backups, tests, packages and docs. For the todos it also makes the start page that `docs/remove-todos.md` has today.
    - It reads everything first. If a file is missing or does not look as expected, or there are uncommitted changes, it says so and changes nothing.
    - Migrations: by default it deletes those of the feature, which is right only while no database with real data exists. With `--in-use` it keeps them and adds one that drops the table. The files on the disk are never touched; it says where they are.
    - `docs/remove-todos.md` becomes `docs/remove-a-feature.md`, short.
  - Files: about 10; `scripts/` (script, test), `package.json`, `docs/`, `README.md`, `CLAUDE.md` if it names the old guide
  - Ref: `scripts/set-up-project.js` and its test
  - Test: in a copy of the repo, run `npm run feature:remove -- files`, then the checks
  - Verify: in a copy of the repo, removing `files`, `todos` and both in either order leaves nothing of the feature behind, and lint, format, types, unit tests, build and e2e tests pass; a changed file is refused and nothing changes

- [x] **P4-2 — Guides** (needs P3-1)
  - Do:
    - `deploy-app.md` and `simple-deploy.md`: make the folder (`install -d -m 700 -o app -g app /var/lib/app/uploads`; on a simple server `/srv/app/uploads`) and set `UPLOAD_DIR`; how large the disk should be.
    - Existing servers, in this order: the folder, the setting, the release, then the two files of Nginx and the unit of the backup. Without the first two, the new API does not start and `release.sh` switches back. As in `mail.md`, change only the lines that are new, and keep what the server changed itself.
    - `reference.md`: the folder in the part about a second app. `README.md`: the setting. How to see which user needs how much space.
    - `docs/add-a-feature.md`: what to copy for a feature with files, and what to think about before users can share them.
  - Files: about 7; `deploy/docs/` (3), `README.md`, `docs/` (2)
  - Test: read the part for existing servers as if you had to do it now
  - Verify: `npm run format:check` passes; every link and anchor in the changed guides exists; the commands that change Nginx files work on the version of commit 33024cd; `npm run project:setup` still works in a copy of the repo

- [x] **P4-3 — OWNER: files on a server** (needs P4-2)
  - Do: run `npm run deploy:check` and continue only when it passes. Then update the server as the guide says
  - Files: none in the repo, except corrections to the guides
  - Test: upload a photo from a phone and a PDF from a computer, download both and open them. Run the daily backup by hand, and restore its files on your own computer. Install a second release: the files are still there
  - Verify: `sudo -u www-data ls /var/lib/app/uploads` is refused; the log has no file name; accounts and todos from before are unchanged

- [x] **P4-4 — Update the TODO list**
  - Do: in `.plan/TODO_list.md`, set "File upload and download" to `Done` with the date. Look through the other rows for text that is no longer true, such as "Delete my account" and "Download my data", which now have to include files. The owner chose "Previews" and "Object storage" as new rows with `Pending`
  - Files: 1; `.plan/TODO_list.md`
  - Test: read the list
  - Verify: `grep 'File upload' .plan/TODO_list.md` shows `Done` and a date, and no row links to this plan as `Planned` or `In progress`

**Exit:** files work on the real server and survive a release; a real backup was restored; the guides are enough to repeat it; the TODO list is up to date.

## 8. Guardrails
- Never build a path on the disk from a name, a type or an ID that a user sent. Only the random name from the database.
- Never put the upload folder below the page, the releases or anything that Nginx serves.
- Never send a file with a type that the browser runs, and never without `attachment` and `nosniff`.
- Never open the Content-Security-Policy, the limits of the other routes, the systemd limits or the guards for this feature.
- Never put an access token into an address.
- Never log a file name or content; a name can say something about a person.
- The tests write only into `uploads-test/` or a temporary folder, never into `UPLOAD_DIR` of the developer.
- The cleanup deletes only files with a name that the server made. Before changing it, run its tests for what it must keep.
- Change the schema with a new migration only, one that the release before still works with.

## 9. Traceability
| Source | Tasks |
|--------|-------|
| TODO row "File upload and download": checks of size and type | P1-2, P1-5, P2-1 |
| TODO row: access, for downloads too | P1-2, P1-3, P1-4 |
| TODO row: a place outside the app folder | P1-1, P4-2 |
| TODO row: in the backups | P3-1 |
| ASVS V5.1.1 to V5.3.2, V5.4.3, V1.3.4 | P1-2 |
| ASVS V5.4.1, V5.4.2, V3.2.1 | P1-3 |

## 10. Backlog
| Item | Why later |
|------|-----------|
| Share files with other users | needs rules for access, and then a virus scan (D-4) |
| Previews and thumbnails | need `img-src blob:` in the Content-Security-Policy, or pictures that the server makes new |
| Take the place out of photos | matters when files are shared; needs a library that rewrites pictures |
| Office files | ZIP archives; need checks against archives that unpack to a huge size |
| Object storage such as S3 | several servers or very many files; needs a way through Nginx, as for mail |
| Back up only new files | when the daily full backup needs too much space or time |
| Larger files with a progress bar | needs uploads in parts that can be resumed |

## 11. Progress log
| Date | Phase | Task | Note |
|------|-------|------|------|
| 2026-12-29 | none | none | Plan created. The owner chose a page of its own, pictures and PDF, 10 MB and 200 MB, and no virus scan (D-1 to D-4). |
| 2026-12-29 | none | none | The owner decided D-5 to D-11: a script to remove a feature instead of a switch (D-6, new task P4-1), 5 days for backups of files (D-9), the rest as proposed. All tasks in one go, uncommitted, with one review at the end. |
| 2026-12-29 | 1 | P1-1 to P1-5 | Files through the API and Nginx. The code for pages of a list is shared by todos and files (`server/src/http/paging.ts`). Nginx has its own files for this feature, `app-05-files.conf` and `app-files.conf`. Tests: `files.e2e-spec.ts` (54) and unit tests. |
| 2026-12-29 | 2 | P2-1, P2-2 | The page "Files", linked from the start page. Two full browser runs in a row passed (9 tests each). |
| 2026-12-29 | 3 | P3-1 | Different from the plan: the files have their own script and unit (`backup-files.sh`, `app-backup-files.service`) instead of an option of `backup.sh`. So a release saves only the database, and one failed backup does not stop the other. |
| 2026-12-29 | 4 | P4-1 | `npm run feature:remove`. Different from the plan: `--in-use` keeps the table and says which migration to add later, because dropping it at once would break the release before. In copies, lint, format, types, unit tests, build and e2e tests passed without files, without todos and without both. |
| 2026-12-29 | 4 | P4-2 | Guides. All links and anchors exist, and the Nginx command works on the version of 33024cd. |
| 2026-12-29 | 4 | P4-4 | Two new rows and two changed ones. The status stays `In progress` until the owner has done P4-3. |
| 2026-12-29 | none | none | Gate: lint, format, types, unit (server 302, page 210, scripts 35), build, api:check, e2e 325, browser 9, `deploy:check`. All pass. Nothing is committed; the owner reviews everything at once. |
| 2026-12-29 | 4 | P4-3 | Done by the owner, who confirmed that it passed. |
| 2026-12-29 | 4 | P4-4 | "File upload and download" is `Done` in the TODO list. All phases are done. |
