import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { AppConfig } from '../../src/config/app-config.js';
import { loadAppConfig } from '../../src/config/load-config.js';
import { startTestApp, type TestApp } from './test-app.js';

export async function startE2eApp(
  overrides: Partial<AppConfig> = {},
): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AppConfig)
    .useValue({ ...loadAppConfig(), ...overrides })
    .compile();
  const testApp = await startTestApp(moduleRef);
  try {
    await testApp.app.get(DataSource).runMigrations();
  } catch (error) {
    await testApp.app.close();
    throw error;
  }
  return testApp;
}
