import base from './jest.config.js';

export default {
  ...base,
  roots: ['<rootDir>/test'],
  testRegex: '\\.e2e-spec\\.ts$',
  setupFilesAfterEnv: ['<rootDir>/test/support/require-test-database.ts'],
  maxWorkers: 1, // the files share one database
};
