import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import request from 'supertest';
import { InMemoryTodoStore } from '../../test/support/in-memory-todo-store.js';
import { configureApp } from '../app-setup.js';
import { TodoStore } from './todo-store.js';
import { TodosController } from './todos.controller.js';
import { TodosService } from './todos.service.js';

describe('/api/todos', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TodosController],
      providers: [
        TodosService,
        { provide: TodoStore, useClass: InMemoryTodoStore },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
  });

  const api = () => request(app.getHttpServer());

  async function add(title: string): Promise<number> {
    const response = await api().post('/api/todos').send({ title }).expect(201);
    return response.body.id;
  }

  describe('GET', () => {
    it('returns an empty list at first', async () => {
      await api().get('/api/todos').expect(200, []);
    });

    it('returns the newest todo first', async () => {
      const first = await add('first');
      const second = await add('second');
      const third = await add('third');

      const response = await api().get('/api/todos').expect(200);

      expect(response.body.map((todo: { id: number }) => todo.id)).toEqual([
        third,
        second,
        first,
      ]);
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
      await api().get('/api/todos').expect(200, []);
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
      expect(list.body).toEqual([done.body]);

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
      expect(response.body.map((todo: { id: number }) => todo.id)).toEqual([
        keep,
      ]);
    });

    it.each(['999999', 'abc'])('gives 404 for unknown id %s', async (id) => {
      await api().delete(`/api/todos/${id}`).expect(404);
    });
  });
});
