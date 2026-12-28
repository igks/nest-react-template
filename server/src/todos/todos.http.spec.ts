import type { NestExpressApplication } from '@nestjs/platform-express';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { InMemoryTodoStore } from '../../test/support/in-memory-todo-store.js';
import { startTestApp } from '../../test/support/test-app.js';
import { AccessTokens } from '../auth/access-tokens.js';
import { LoginGuard } from '../auth/login.guard.js';
import { TodoStore } from './todo-store.js';
import { TodosController } from './todos.controller.js';
import { TodosService } from './todos.service.js';

describe('/api/todos', () => {
  let app: NestExpressApplication;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TodosController],
      providers: [
        TodosService,
        { provide: TodoStore, useClass: InMemoryTodoStore },
        { provide: APP_GUARD, useClass: LoginGuard },
        {
          provide: AccessTokens,
          useValue: {
            verify: async (token: string) => ({
              userId: Number(token),
              mustChangePassword: false,
            }),
          },
        },
      ],
    }).compile();
    ({ app } = await startTestApp(moduleRef));
  });

  afterEach(async () => {
    await app?.close();
  });

  const api = (userId = 1) =>
    request.agent(app.getHttpServer()).set('Authorization', `Bearer ${userId}`);

  async function add(title: string): Promise<number> {
    const response = await api().post('/api/todos').send({ title }).expect(201);
    return response.body.id;
  }

  it("gives 404 for another user's todo and leaves it alone", async () => {
    const id = await add('Buy milk');
    const before = await api().get('/api/todos').expect(200);

    await api(2).get('/api/todos').expect(200, { items: [], nextCursor: null });
    await api(2).patch(`/api/todos/${id}`).send({ done: true }).expect(404);
    await api(2).delete(`/api/todos/${id}`).expect(404);

    await api().get('/api/todos').expect(200, before.body);
  });

  describe('GET', () => {
    it('returns an empty list at first', async () => {
      await api()
        .get('/api/todos')
        .expect(200, { items: [], nextCursor: null });
    });

    it('returns the newest todo first', async () => {
      const first = await add('first');
      const second = await add('second');
      const third = await add('third');

      const response = await api().get('/api/todos').expect(200);

      expect(
        response.body.items.map((todo: { id: number }) => todo.id),
      ).toEqual([third, second, first]);
    });

    it('gives every todo once, page by page', async () => {
      const ids: number[] = [];
      for (const title of ['a', 'b', 'c', 'd']) {
        const id = await add(title);
        ids.unshift(id);
      }

      const first = await api().get('/api/todos?limit=2').expect(200);
      // A new todo belongs before the first page and must not shift the second.
      await add('added in between');
      const second = await api()
        .get('/api/todos')
        .query({ limit: 2, cursor: first.body.nextCursor })
        .expect(200);

      const pages = [...first.body.items, ...second.body.items];
      expect(pages.map((todo: { id: number }) => todo.id)).toEqual(ids);
      expect(second.body.nextCursor).toBeNull();
    });

    it.each([
      'limit=0',
      'limit=101',
      'limit=1.5',
      'limit=abc',
      'cursor=',
      'cursor=abc',
      'cursor=a&cursor=b',
      `cursor=${Buffer.from("1_1' OR 1").toString('base64url')}`,
      'unknown=1',
    ])('refuses ?%s', async (query) => {
      await api().get(`/api/todos?${query}`).expect(400);
    });
  });

  describe('POST', () => {
    it('creates a todo that is not done', async () => {
      const response = await api()
        .post('/api/todos')
        .send({ title: 'Buy milk' })
        .expect(201);

      expect(response.body).toEqual({
        id: expect.any(Number),
        title: 'Buy milk',
        done: false,
        createdAt: expect.any(String),
      });
      expect(new Date(response.body.createdAt).toISOString()).toBe(
        response.body.createdAt,
      );
    });

    it('trims the title', async () => {
      const response = await api()
        .post('/api/todos')
        .send({ title: '  Buy milk \n' })
        .expect(201);
      expect(response.body.title).toBe('Buy milk');
    });

    it('accepts 200 characters after trimming', async () => {
      const title = 'a'.repeat(200);
      const response = await api()
        .post('/api/todos')
        .send({ title: ` ${title} ` })
        .expect(201);
      expect(response.body.title).toBe(title);
    });

    it.each([
      ['a missing title', {}],
      ['an empty title', { title: '' }],
      ['a title of only spaces', { title: '   ' }],
      ['a title over 200 characters', { title: 'a'.repeat(201) }],
      ['a title that is not text', { title: 42 }],
    ])('rejects %s', async (_case, body) => {
      await api().post('/api/todos').send(body).expect(400);
      await api()
        .get('/api/todos')
        .expect(200, { items: [], nextCursor: null });
    });
  });

  describe('PATCH', () => {
    it('marks a todo done and not done again', async () => {
      const id = await add('Buy milk');

      const done = await api()
        .patch(`/api/todos/${id}`)
        .send({ done: true })
        .expect(200);
      expect(done.body).toMatchObject({ id, title: 'Buy milk', done: true });
      const list = await api().get('/api/todos').expect(200);
      expect(list.body.items).toEqual([done.body]);

      const undone = await api()
        .patch(`/api/todos/${id}`)
        .send({ done: false })
        .expect(200);
      expect(undone.body.done).toBe(false);
    });

    it.each([
      ['a missing value', {}],
      ['text', { done: 'true' }],
      ['a number', { done: 1 }],
      ['null', { done: null }],
    ])('rejects %s for done', async (_case, body) => {
      const id = await add('Buy milk');
      await api().patch(`/api/todos/${id}`).send(body).expect(400);
    });

    it.each(['999999', 'abc'])('gives 404 for unknown id %s', async (id) => {
      await api().patch(`/api/todos/${id}`).send({ done: true }).expect(404);
    });
  });

  describe('DELETE', () => {
    it('removes only the given todo', async () => {
      const keep = await add('keep');
      const drop = await add('drop');

      await api().delete(`/api/todos/${drop}`).expect(204, {});

      const response = await api().get('/api/todos').expect(200);
      expect(
        response.body.items.map((todo: { id: number }) => todo.id),
      ).toEqual([keep]);
    });

    it.each(['999999', 'abc'])('gives 404 for unknown id %s', async (id) => {
      await api().delete(`/api/todos/${id}`).expect(404);
    });
  });
});
