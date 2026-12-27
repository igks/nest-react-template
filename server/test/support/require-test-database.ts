import { loadDatabaseConfig } from '../../src/config/load-config.js';

// Jest runs this before every e2e file. The tests migrate the database and
// change its data, so they must never run against a real one.
if (!loadDatabaseConfig().database.endsWith('_test')) {
  throw new Error(
    'Refusing to run: e2e tests need a database whose name ends in "_test"',
  );
}
