import { readDatabaseConfig } from './database-config.js';

const complete = {
  DB_HOST: 'db.example',
  DB_PORT: '3307',
  DB_USER: 'someone',
  DB_PASSWORD: 'not-a-real-password',
  DB_NAME: 'some_database',
};

function errorFor(env: NodeJS.ProcessEnv): string {
  try {
    readDatabaseConfig(env);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('Expected readDatabaseConfig to fail');
}

describe('readDatabaseConfig', () => {
  it('reads all settings', () => {
    expect(readDatabaseConfig(complete)).toEqual({
      host: 'db.example',
      port: 3307,
      username: 'someone',
      password: 'not-a-real-password',
      database: 'some_database',
    });
  });

  it('names every variable when none is set', () => {
    const message = errorFor({});
    for (const name of Object.keys(complete)) {
      expect(message).toContain(name);
    }
  });

  it('names only missing or empty variables and shows no values', () => {
    const message = errorFor({
      ...complete,
      DB_HOST: undefined,
      DB_PASSWORD: '',
    });
    expect(message).toContain('DB_HOST, DB_PASSWORD');
    expect(message).not.toMatch(/DB_PORT|DB_USER|DB_NAME/);
    expect(message).not.toMatch(/3307|someone|some_database/);
  });

  it.each(['abc', '0', '65536', '33.5'])(
    'rejects port %s without showing it',
    (port) => {
      const message = errorFor({ ...complete, DB_PORT: port });
      expect(message).toContain('DB_PORT');
      expect(message).not.toContain(port);
    },
  );
});
