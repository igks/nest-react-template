import { randomUUID } from 'node:crypto';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { type AddressInfo, connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { jest } from '@jest/globals';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, In, type Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { AccessTokens } from '../src/auth/access-tokens.js';
import { UnitOfWork } from '../src/database/unit-of-work.js';
import { FileCleanup } from '../src/files/file-cleanup.js';
import { FileEntity } from '../src/files/file.entity.js';
import {
  maxFileBytes,
  maxFilesPerUser,
  maxUserBytes,
  minFreeBytes,
} from '../src/files/file-limits.js';
import { UploadFolder } from '../src/files/upload-folder.js';
import { UserEntity } from '../src/users/user.entity.js';
import { UsersService } from '../src/users/users.service.js';
import { loginHeaders } from './support/login-headers.js';
import { samples } from './support/sample-files.js';
import { type LogLine, startTestApp } from './support/test-app.js';

const typesMessage = 'Only JPEG, PNG, WebP and PDF files are allowed';
const oneFile = 'send exactly one file, in the field "file"';
const hour = 60 * 60 * 1000;

describe('/api/files with MySQL', () => {
  let app: NestExpressApplication;
  let logs: LogLine[];
  let folder: string;
  let files: Repository<FileEntity>;
  let userId: number;
  let otherUserId: number;
  let headers: Record<string, string>;
  let otherHeaders: Record<string, string>;
  const uploadDirBefore = process.env.UPLOAD_DIR;

  const newUser = () =>
    app
      .get(UsersService)
      .create(`files-${randomUUID()}@example.test`, 'no password');

  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), 'files-e2e-'));
    process.env.UPLOAD_DIR = folder;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    ({ app, logs } = await startTestApp(moduleRef));
    await app.get(DataSource).runMigrations();
    await app.listen(0, '127.0.0.1');
    files = app.get(DataSource).getRepository(FileEntity);
    userId = await newUser();
    otherUserId = await newUser();
    headers = await loginHeaders(app, userId);
    otherHeaders = await loginHeaders(app, otherUserId);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await files.delete({ userId: In([userId, otherUserId]) });
    readdirSync(folder).forEach((name) => rmSync(join(folder, name)));
    logs.length = 0;
  });

  afterAll(async () => {
    await app
      ?.get(DataSource)
      .getRepository(UserEntity)
      .delete({ id: In([userId, otherUserId]) });
    await app?.close();
    rmSync(folder, { recursive: true });
    if (uploadDirBefore === undefined) {
      delete process.env.UPLOAD_DIR;
    } else {
      process.env.UPLOAD_DIR = uploadDirBefore;
    }
  });

  const api = () => request.agent(app.getHttpServer()).set(headers);
  const otherApi = () => request.agent(app.getHttpServer()).set(otherHeaders);
  const upload = (name = 'photo.png', content = samples.png, agent = api()) =>
    agent.post('/api/files').attach('file', content, name);

  async function add(
    name?: string,
    content?: typeof samples.png,
    agent = api(),
  ) {
    const response = await upload(name, content, agent);
    expect(response.body).toMatchObject({ id: expect.any(Number) });
    expect(response.status).toBe(201);
    return response.body;
  }

  const list = async (agent = api()) =>
    (await agent.get('/api/files').expect(200)).body;

  const refusals = () =>
    logs.filter((line) => line.context === 'Security').map((line) => line.data);

  async function expectNothingStored() {
    expect(readdirSync(folder)).toEqual([]);
    expect(await list()).toMatchObject({ items: [], usedBytes: 0 });
  }

  const addRow = (values: Partial<FileEntity>) =>
    files.insert({
      userId,
      name: 'row.png',
      type: 'image/png',
      size: 1,
      storageName: randomUUID(),
      ...values,
    });

  async function until(isTrue: () => boolean) {
    for (let tries = 0; !isTrue(); tries++) {
      expect(tries).toBeLessThan(200);
      await sleep(20);
    }
  }

  function startUpload(content: Buffer): Promise<Socket> {
    const { port } = app.getHttpServer().address() as AddressInfo;
    const start = [
      '--x',
      'Content-Disposition: form-data; name="file"; filename="photo.png"',
      '',
      '',
    ].join('\r\n');
    return new Promise((resolve, reject) => {
      const socket = connect(port, '127.0.0.1', () => {
        socket.write(
          [
            'POST /api/files HTTP/1.1',
            'Host: 127.0.0.1',
            `Authorization: ${headers.Authorization}`,
            'Content-Type: multipart/form-data; boundary=x',
            `Content-Length: ${maxFileBytes}`,
            '',
            start,
          ].join('\r\n'),
        );
        socket.write(content, () => resolve(socket));
      });
      socket.once('error', reject);
    });
  }

  describe('upload', () => {
    it.each([
      ['photo.jpg', samples.jpeg, 'image/jpeg'],
      ['photo.png', samples.png, 'image/png'],
      ['photo.webp', samples.webp, 'image/webp'],
      ['paper.pdf', samples.pdf, 'application/pdf'],
    ])('stores %s under a random name', async (name, content, type) => {
      const file = await add(name, content);
      expect(file).toEqual({
        id: expect.any(Number),
        name,
        type,
        size: content.length,
        createdAt: expect.any(String),
      });
      const [stored, ...others] = readdirSync(folder);
      expect(others).toEqual([]);
      expect(stored).toMatch(/^[0-9a-f-]{36}$/);
      expect(readFileSync(join(folder, stored!))).toEqual(content);
      expect(statSync(join(folder, stored!)).mode & 0o777).toBe(0o600);
      expect(JSON.stringify(logs)).not.toContain(name);
    });

    it('does not believe the type that the client claims', async () => {
      const file = { filename: 'photo.png', contentType: 'text/html' };
      const response = await api()
        .post('/api/files')
        .attach('file', samples.png, file)
        .expect(201);
      expect(response.body.type).toBe('image/png');
    });

    it.each([
      ['another extension', 'photo.exe', samples.png],
      ['no extension', 'photo', samples.png],
      ['another allowed content', 'photo.png', samples.jpeg],
      ['HTML', 'photo.png', Buffer.from('<!doctype html><p>Hi</p>')],
      ['SVG', 'photo.png', Buffer.from('<svg onload="alert(1)"/>')],
      ['an empty file', 'photo.png', Buffer.alloc(0)],
    ])('refuses %s', async (_what, name, content) => {
      await upload(name, content).expect(415, {
        statusCode: 415,
        message: typesMessage,
      });
      await expectNothingStored();
      expect(refusals()).toEqual([
        { event: 'upload refused', userId, reason: 'type' },
      ]);
      expect(JSON.stringify(logs)).not.toContain(name);
    });

    it('takes 10 MB and not one byte more', async () => {
      const ofSize = (size: number) =>
        Buffer.concat([samples.png, Buffer.alloc(size - samples.png.length)]);
      await upload('big.png', ofSize(maxFileBytes + 1)).expect(413, {
        statusCode: 413,
        message: 'The file is larger than 10 MB',
      });
      await expectNothingStored();
      expect(refusals()).toEqual([
        { event: 'upload refused', userId, reason: 'size' },
      ]);
      expect((await add('big.png', ofSize(maxFileBytes))).size).toBe(
        maxFileBytes,
      );
    });

    it('writes to the disk while it receives, and cleans up when the client goes', async () => {
      const half = Buffer.concat([samples.png, Buffer.alloc(5 * 1024 * 1024)]);
      const socket = await startUpload(half);
      const received = () => {
        const [part] = readdirSync(folder);
        return part ? statSync(join(folder, part)).size : 0;
      };
      await until(() => received() > half.length - 100_000);
      expect(readdirSync(folder)).toEqual([
        expect.stringMatching(/^[0-9a-f-]{36}\.part$/),
      ]);
      expect(await list()).toMatchObject({ items: [] });

      socket.destroy();
      await until(() => readdirSync(folder).length === 0);
      await until(() => logs.some((line) => line.aborted));
      await expectNothingStored();
      expect(logs.filter((line) => line.level === 'error')).toEqual([]);
    });

    it.each([
      ['no file', () => api().post('/api/files').field({})],
      ['JSON', () => api().post('/api/files').send({ file: 'x' })],
      ['a file without a name', () => upload('')],
      ['two files', () => upload().attach('file', samples.png, 'b.png')],
      [
        'another field for the file',
        () => api().post('/api/files').attach('photo', samples.png, 'a.png'),
      ],
      ['a field before it', () => api().post('/api/files').field('a', 'b')],
      ['a field after it', () => upload().field('name', 'other.png')],
    ])('refuses %s', async (_what, send) => {
      await send().expect(400, {
        statusCode: 400,
        message: 'Validation failed',
        details: [oneFile],
      });
      await expectNothingStored();
    });

    it('refuses a broken body', async () => {
      await api()
        .post('/api/files')
        .set('Content-Type', 'multipart/form-data')
        .send('x')
        .expect(400);
      await api()
        .post('/api/files')
        .set('Content-Type', 'multipart/form-data; boundary=x')
        .send(
          '--x\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\n\r\n',
        )
        .expect(400);
      const zeroInName = 'name="file"; filename="zero\0byte.png"';
      await api()
        .post('/api/files')
        .set('Content-Type', 'multipart/form-data; boundary=x')
        .send(
          `--x\r\nContent-Disposition: form-data; ${zeroInName}\r\n\r\na\r\n--x--\r\n`,
        )
        .expect(400);
      await until(() => readdirSync(folder).length === 0);
      await expectNothingStored();
    });

    it.each([
      ['../../etc/photo.png', 'photo.png'],
      ['C:\\fake\\photo.png', 'photo.png'],
      ['..png', '..png'],
      ['café 😀.png', 'café 😀.png'],
      ['a "quote" 50%.png', 'a "quote" 50%.png'],
    ])('stores the name %j as %j', async (name, stored) => {
      expect((await add(name)).name).toBe(stored);
      expect(readdirSync(folder)).toHaveLength(1);
    });

    it('refuses a name with 256 characters', async () => {
      await add(`${'é'.repeat(251)}.png`);
      await upload(`${'é'.repeat(252)}.png`).expect(400, {
        statusCode: 400,
        message: 'Validation failed',
        details: ['name must have 1 to 255 characters'],
      });
      expect(readdirSync(folder)).toHaveLength(1);
    });

    it('needs a login, before anything reaches the disk', async () => {
      const receive = jest.spyOn(app.get(UploadFolder), 'receive');
      await upload(
        'photo.png',
        samples.png,
        request.agent(app.getHttpServer()),
      ).expect(401);
      const accessToken = await app.get(AccessTokens).issue(userId, true);
      await upload('photo.png', samples.png, request.agent(app.getHttpServer()))
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);
      expect(receive).not.toHaveBeenCalled();
      await expectNothingStored();
    });

    it.each([
      ['200 MB', () => addRow({ size: maxUserBytes - samples.png.length + 1 })],
      [
        '1,000 files',
        () =>
          files.insert(
            Array.from({ length: maxFilesPerUser }, () => ({
              userId,
              name: 'row.png',
              type: 'image/png',
              size: 0,
              storageName: randomUUID(),
            })),
          ),
      ],
    ])('refuses more than %s per user', async (_what, fill) => {
      await fill();
      await upload().expect(409, {
        statusCode: 409,
        message: 'You have no space left. Delete some files first.',
      });
      expect(readdirSync(folder)).toEqual([]);
      expect(refusals()).toEqual([
        { event: 'upload refused', userId, reason: 'space' },
      ]);
      await add('photo.png', samples.png, otherApi());
    });

    it('lets only one of two uploads take the last space', async () => {
      await addRow({ size: maxUserBytes - samples.png.length });
      const responses = await Promise.all([upload(), upload()]);
      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(readdirSync(folder)).toHaveLength(1);
      expect((await list()).usedBytes).toBe(maxUserBytes);
    });

    it('stops while there is little space on the disk', async () => {
      const freeBytes = jest.spyOn(app.get(UploadFolder), 'freeBytes');
      freeBytes.mockResolvedValue(minFreeBytes + maxFileBytes - 1);
      await upload().expect(507, {
        statusCode: 507,
        message: 'There is no space for files right now',
      });
      await expectNothingStored();
      expect(refusals()).toEqual([
        { event: 'upload refused', userId, reason: 'space' },
      ]);
      expect(logs.some((line) => line.level === 'error')).toBe(true);
      freeBytes.mockResolvedValue(minFreeBytes + maxFileBytes);
      await add();
    });

    it('leaves nothing when the database fails', async () => {
      jest
        .spyOn(app.get(UnitOfWork), 'run')
        .mockRejectedValueOnce(new Error('no database'));
      await upload().expect(500, {
        statusCode: 500,
        message: 'Internal server error',
      });
      await expectNothingStored();
    });

    it('leaves nothing when the disk fails at the end', async () => {
      jest
        .spyOn(app.get(UploadFolder), 'keep')
        .mockRejectedValueOnce(new Error('no disk'));
      await upload().expect(500);
      await expectNothingStored();
    });
  });

  describe('list', () => {
    it('is empty at first', async () => {
      expect(await list()).toEqual({
        items: [],
        nextCursor: null,
        usedBytes: 0,
        maxBytes: maxUserBytes,
      });
    });

    it('has the newest first, in pages, and only the own files', async () => {
      const first = await add('first.png');
      const second = await add('second.pdf', samples.pdf);
      await add('other.png', samples.png, otherApi());
      const usedBytes = samples.png.length + samples.pdf.length;

      const page = await api().get('/api/files?limit=1').expect(200);
      expect(page.body).toMatchObject({ items: [second], usedBytes });
      const next = await api()
        .get('/api/files')
        .query({ limit: 1, cursor: page.body.nextCursor })
        .expect(200);
      expect(next.body).toMatchObject({
        items: [first],
        nextCursor: null,
        usedBytes,
      });
    });

    it.each(['limit=0', 'limit=101', 'cursor=x', 'user=1'])(
      'refuses %s',
      async (query) => {
        await api().get(`/api/files?${query}`).expect(400);
      },
    );
  });

  describe('download', () => {
    const download = (id: number | string, agent = api()) =>
      agent.get(`/api/files/${id}/content`).buffer(true);

    it.each([
      ['photo.jpeg', samples.jpeg, 'image/jpeg'],
      ['paper.pdf', samples.pdf, 'application/pdf'],
    ])('gives back the bytes of %s', async (name, content, type) => {
      const { id } = await add(name, content);
      const response = await download(id)
        .parse((stream, done) => {
          const chunks: Buffer[] = [];
          stream.on('data', (chunk: string) =>
            chunks.push(Buffer.from(chunk, 'binary')),
          );
          stream.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(response.body).toEqual(content);
      expect(response.headers).toMatchObject({
        'content-type': type,
        'content-length': String(content.length),
        'content-disposition': `attachment; filename=${name}`,
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      });
    });

    it.each(['a "quote".png', 'line\nbreak.png', 'café 😀.png'])(
      'sends the name %j safely',
      async (name) => {
        const { id, name: stored } = await add(name);
        const response = await download(id).expect(200);
        const header = response.headers['content-disposition']!;
        expect(header).toMatch(/^attachment; filename=/);
        const encoded = /filename\*=UTF-8''(\S+)$/.exec(header)?.[1];
        const quoted = /filename="?((?:\\.|[^"\\])*)"?/.exec(header)![1]!;
        expect(
          encoded
            ? decodeURIComponent(encoded)
            : quoted.replaceAll(/\\(.)/g, '$1'),
        ).toBe(stored);
      },
    );

    it('answers the same for the file of another user and for none', async () => {
      const { id } = await add();
      const notFound = { statusCode: 404, message: 'File not found' };
      await download(id, otherApi()).expect(404, notFound);
      await download(4294967295).expect(404, notFound);
      await download('x').expect(404);
      await download(id, request.agent(app.getHttpServer())).expect(401);
    });

    it('says when the file is missing on the disk', async () => {
      const { id } = await add();
      rmSync(join(folder, readdirSync(folder)[0]!));
      await download(id).expect(404, {
        statusCode: 404,
        message: 'This file is missing on the server',
      });
      expect(logs).toContainEqual(
        expect.objectContaining({
          level: 'error',
          data: { event: 'file is missing on the disk', fileId: id },
        }),
      );
    });

    it('closes the file when the client goes', async () => {
      const content = Buffer.concat([
        samples.png,
        Buffer.alloc(maxFileBytes - samples.png.length),
      ]);
      const { id } = await add('big.png', content);
      const openFiles = () =>
        readdirSync('/proc/self/fd').filter((fd) => {
          try {
            return statSync(`/proc/self/fd/${fd}`).size === maxFileBytes;
          } catch {
            return false;
          }
        }).length;
      const { port } = app.getHttpServer().address() as AddressInfo;
      const socket = connect(port, '127.0.0.1');
      socket.write(
        `GET /api/files/${id}/content HTTP/1.1\r\nHost: a\r\nAuthorization: ${headers.Authorization}\r\n\r\n`,
      );
      await until(() => openFiles() === 1);
      socket.destroy();
      await until(() => openFiles() === 0);
    });
  });

  describe('delete', () => {
    it('removes the file and gives the space back', async () => {
      const { id } = await add();
      await api().delete(`/api/files/${id}`).expect(204);
      await expectNothingStored();
      await api().delete(`/api/files/${id}`).expect(404);
    });

    it('leaves the file of another user', async () => {
      const { id } = await add();
      await otherApi()
        .delete(`/api/files/${id}`)
        .expect(404, { statusCode: 404, message: 'File not found' });
      await request(app.getHttpServer()).delete(`/api/files/${id}`).expect(401);
      expect((await list()).items).toHaveLength(1);
      expect(readdirSync(folder)).toHaveLength(1);
    });

    it('works when the disk fails, and leaves the rest to the cleanup', async () => {
      const { id } = await add();
      jest
        .spyOn(app.get(UploadFolder), 'remove')
        .mockRejectedValueOnce(Object.assign(new Error(), { code: 'EIO' }));
      await api().delete(`/api/files/${id}`).expect(204);
      expect((await list()).items).toEqual([]);
      expect(logs).toContainEqual(
        expect.objectContaining({
          level: 'warn',
          data: { event: 'file stays on the disk', fileId: id, code: 'EIO' },
        }),
      );
      expect(readdirSync(folder)).toHaveLength(1);
      await app.get(FileCleanup).removeWithoutRow(Date.now() + 2 * hour);
      expect(readdirSync(folder)).toEqual([]);
    });
  });

  describe('cleanup', () => {
    const cleanUp = (now?: number) =>
      app.get(FileCleanup).removeWithoutRow(now);

    it('deletes only old files without a row that the server named', async () => {
      await add();
      const [withRow] = readdirSync(folder);
      const foreign = ['notes.txt', `${randomUUID()}.bak`, '.keep'];
      const withoutRow = [randomUUID(), `${randomUUID()}.part`];
      for (const name of [...foreign, ...withoutRow]) {
        writeFileSync(join(folder, name), 'x');
      }

      await cleanUp();
      expect(readdirSync(folder)).toHaveLength(6);

      await cleanUp(Date.now() + 2 * hour);
      expect(readdirSync(folder).sort()).toEqual([withRow, ...foreign].sort());
    });

    it('deletes the files of a deleted user', async () => {
      const id = await newUser();
      const agent = request
        .agent(app.getHttpServer())
        .set(await loginHeaders(app, id));
      await add('photo.png', samples.png, agent);
      await app.get(DataSource).getRepository(UserEntity).delete(id);
      await cleanUp(Date.now() + 2 * hour);
      expect(readdirSync(folder)).toEqual([]);
    });

    it('deletes nothing when the database fails', async () => {
      writeFileSync(join(folder, randomUUID()), 'x');
      jest
        .spyOn(app.get(DataSource).getRepository(FileEntity), 'find')
        .mockRejectedValueOnce(new Error('no database'));
      await expect(cleanUp(Date.now() + 2 * hour)).rejects.toThrow();
      expect(readdirSync(folder)).toHaveLength(1);
    });
  });
});
