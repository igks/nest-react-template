import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Response } from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { loginHeaders } from './support/login-headers.js';
import { startTestApp } from './support/test-app.js';
import { TodoEntity } from '../src/todos/todo.entity.js';
import { encodeCursor } from '../src/todos/todo-cursor.js';
import type { Todo } from '../src/todos/todo.js';
import { UserEntity } from '../src/users/user.entity.js';
import { UsersService } from '../src/users/users.service.js';

type TodoJson = Omit<Todo, 'createdAt'> & { createdAt: string };

describe('/api/todos with MySQL', () => {
  let app: NestExpressApplication;
  let userId: number;
  let otherUserId: number;
  let headers: Record<string, string>;
  let otherHeaders: Record<string, string>;
  const createdIds: number[] = [];

  async function startApp(): Promise<void> {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    ({ app } = await startTestApp(moduleRef));
  }

  beforeAll(async () => {
    await startApp();
    await app.get(DataSource).runMigrations();
    const newUser = () =>
      app
        .get(UsersService)
        .create(`todos-${randomUUID()}@example.test`, 'no password');
    userId = await newUser();
    otherUserId = await newUser();
    headers = await loginHeaders(app, userId);
    otherHeaders = await loginHeaders(app, otherUserId);
  });

  afterEach(async () => {
    const ids = createdIds.splice(0);
    if (ids.length > 0) {
      await app.get(DataSource).getRepository(TodoEntity).delete(ids);
    }
  });

  afterAll(async () => {
    await app
      ?.get(DataSource)
      .getRepository(UserEntity)
      .delete({ id: In([userId, otherUserId]) });
    await app?.close();
  });

  const api = () => request.agent(app.getHttpServer()).set(headers);
  const otherApi = () => request.agent(app.getHttpServer()).set(otherHeaders);

  async function post(body: object): Promise<Response> {
    const response = await api().post('/api/todos').send(body);
    if (Number.isInteger(response.body.id)) {
      createdIds.push(response.body.id);
    }
    return response;
  }

  async function add(title: string): Promise<TodoJson> {
    const response = await post({ title });
    expect(response.status).toBe(201);
    return response.body;
  }

  async function list(): Promise<TodoJson[]> {
    const todos: TodoJson[] = [];
    let cursor: string | undefined;
    do {
      const response = await api()
        .get('/api/todos')
        .query({ limit: 100, cursor })
        .expect(200);
      todos.push(...response.body.items);
      cursor = response.body.nextCursor ?? undefined;
    } while (cursor);
    return todos;
  }

  async function find(id: number): Promise<TodoJson | undefined> {
    return (await list()).find((todo) => todo.id === id);
  }

  it('needs a login for every request, and changes nothing without one', async () => {
    const todo = await add('Buy milk');
    const title = `from a visitor ${randomUUID()}`;
    const visitor = () => request(app.getHttpServer());
    const path = `/api/todos/${todo.id}`;

    const responses = [
      await visitor().get('/api/todos'),
      await visitor().post('/api/todos').send({ title }),
      await visitor().patch(path).send({ done: true }),
      await visitor().delete(path),
    ];

    for (const { status, body } of responses) {
      expect(status).toBe(401);
      expect(body).toEqual({ statusCode: 401, message: 'Login required' });
    }
    expect(await list()).toContainEqual(todo);
    expect((await list()).map((item) => item.title)).not.toContain(title);
  });

  it("keeps a user away from another user's todos", async () => {
    const mine = await add('mine');
    const { body: theirs } = await otherApi()
      .post('/api/todos')
      .send({ title: 'theirs' })
      .expect(201);
    const path = `/api/todos/${theirs.id}`;
    const notFound = { statusCode: 404, message: 'Todo not found' };

    expect((await list()).map(({ id }) => id)).not.toContain(theirs.id);
    await api().patch(path).send({ done: true }).expect(404, notFound);
    await api().delete(path).expect(404, notFound);

    await otherApi()
      .get('/api/todos')
      .expect(200, { items: [theirs], nextCursor: null });
    expect(await find(mine.id)).toEqual(mine);
  });

  it("shows only own todos with a cursor made from another user's todo", async () => {
    const older = await add('older');
    const { body: theirsBefore } = await otherApi()
      .post('/api/todos')
      .send({ title: 'theirs, older' })
      .expect(201);
    const { body: theirs } = await otherApi()
      .post('/api/todos')
      .send({ title: 'theirs' })
      .expect(201);
    const createdAt = new Date(theirs.createdAt);
    const cursor = encodeCursor({ createdAt, id: theirs.id });

    const { body } = await api()
      .get('/api/todos')
      .query({ cursor })
      .expect(200);

    const ids = body.items.map(({ id }: TodoJson) => id);
    expect(ids).toContain(older.id);
    expect(ids).not.toContain(theirsBefore.id);
    expect(ids).not.toContain(theirs.id);
  });

  it('creates a todo and lists it', async () => {
    const title = `${'é'.repeat(198)}🎉`;
    const before = Date.now();
    const todo = await add(`  ${title} `);

    expect(todo).toEqual({
      id: expect.any(Number),
      title,
      done: false,
      createdAt: expect.any(String),
    });
    const age = new Date(todo.createdAt).getTime() - before;
    expect(Math.abs(age)).toBeLessThan(60_000);
    expect(await find(todo.id)).toEqual(todo);
  });

  it('lists the newest todo first', async () => {
    const first = await add('first');
    const second = await add('second');
    const third = await add('third');
    const ids = [first.id, second.id, third.id];

    const listed = (await list()).map((todo) => todo.id);

    expect(listed.filter((id) => ids.includes(id))).toEqual([
      third.id,
      second.id,
      first.id,
    ]);
  });

  it('sorts by creation time, then by id', async () => {
    const early = new Date('2001-01-01T00:00:00.000Z');
    const late = new Date('2001-01-01T00:00:00.001Z');
    const a = await add('a');
    const b = await add('b');
    const c = await add('c');
    const todos = app.get(DataSource).getRepository(TodoEntity);
    await todos.update(a.id, { createdAt: late });
    await todos.update([b.id, c.id], { createdAt: early });
    const ids = [a.id, b.id, c.id];

    const listed = (await list()).map((todo) => todo.id);

    expect(listed.filter((id) => ids.includes(id))).toEqual([a.id, c.id, b.id]);
  });

  it('continues a page between todos of the same moment', async () => {
    const createdAt = new Date('2001-01-01T00:00:00.123Z');
    const ids: number[] = [];
    for (const title of ['a', 'b', 'c']) {
      const { id } = await add(title);
      ids.unshift(id);
    }
    await app
      .get(DataSource)
      .getRepository(TodoEntity)
      .update(ids, { createdAt });

    const found: number[] = [];
    let cursor = encodeCursor({ createdAt, id: ids[0]! + 1 });
    for (let page = 0; page < ids.length; page++) {
      const { body } = await api()
        .get('/api/todos')
        .query({ limit: 1, cursor })
        .expect(200);
      found.push(body.items[0].id);
      cursor = body.nextCursor;
    }

    expect(found).toEqual(ids);
  });

  it('marks only the given todo done and not done again', async () => {
    const other = await add('other');
    const todo = await add('Buy milk');

    for (const done of [true, true, false]) {
      const response = await api()
        .patch(`/api/todos/${todo.id}`)
        .send({ done })
        .expect(200);
      expect(response.body).toEqual({ ...todo, done });
      expect(await find(todo.id)).toEqual({ ...todo, done });
    }
    await api().patch(`/api/todos/${todo.id}`).send({ done: true }).expect(200);
    expect(await find(other.id)).toEqual(other);
  });

  it.each<[string, (id: number) => Promise<unknown>, boolean]>([
    [
      'the API',
      (id) => api().patch(`/api/todos/${id}`).send({ done: true }).expect(200),
      true,
    ],
    [
      'save()',
      async (id) => {
        const todos = app.get(DataSource).getRepository(TodoEntity);
        const todo = await todos.findOneByOrFail({ id });
        await todos.save(Object.assign(todo, { done: true }));
      },
      false,
    ],
  ])(
    'records when a todo was changed through %s',
    async (_case, change, byUser) => {
      const updatedBy = byUser ? userId : null;
      const { id, createdAt } = await add('Buy milk');
      const dataSource = app.get(DataSource);
      await dataSource.query(
        "UPDATE todos SET updated_at = '2001-01-01' WHERE id = ?",
        [id],
      );

      await change(id);

      const todo = await dataSource
        .getRepository(TodoEntity)
        .findOneByOrFail({ id });
      const age = Date.now() - todo.updatedAt.getTime();
      expect(Math.abs(age)).toBeLessThan(60_000);
      expect(todo.createdAt.toISOString()).toBe(createdAt);
      expect(todo).toMatchObject({ userId, createdBy: userId, updatedBy });
    },
  );

  it('deletes only the given todo', async () => {
    const keep = await add('keep');
    const drop = await add('drop');

    await api().delete(`/api/todos/${drop.id}`).expect(204);

    expect(await find(drop.id)).toBeUndefined();
    expect(await find(keep.id)).toEqual(keep);
  });

  it.each([
    ['a missing title', {}],
    ['an empty title', { title: '   ' }],
    ['a title over 200 characters', { title: 'a'.repeat(201) }],
  ])('gives 400 for %s', async (_case, body) => {
    expect((await post(body)).status).toBe(400);
  });

  it('gives 400 when done is not a boolean', async () => {
    const todo = await add('Buy milk');
    await api()
      .patch(`/api/todos/${todo.id}`)
      .send({ done: 'true' })
      .expect(400);
    expect(await find(todo.id)).toEqual(todo);
  });

  it('gives 404 for a deleted todo', async () => {
    const { id } = await add('gone');
    await api().delete(`/api/todos/${id}`).expect(204);

    await api().patch(`/api/todos/${id}`).send({ done: true }).expect(404);
    await api().delete(`/api/todos/${id}`).expect(404);
  });

  it.each([
    ['text', 'abc'],
    ['zero', '0'],
    ['a very large number', '9'.repeat(30)],
  ])('gives 404 when the id is %s', async (_case, id) => {
    await api().patch(`/api/todos/${id}`).send({ done: true }).expect(404);
    await api().delete(`/api/todos/${id}`).expect(404);
  });

  it('still has the todo after a restart', async () => {
    const todo = await add('survives');

    await app.close();
    await startApp();

    expect(await find(todo.id)).toEqual(todo);
  });
});
