import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module.js';
import { AppConfig } from './config/app-config.js';
import { ConfigModule } from './config/config.module.js';
import { databaseOptions } from './database/database-options.js';
import { UnitOfWorkModule } from './database/unit-of-work.module.js';
import { FilesModule } from './files/files.module.js';
import { HealthController } from './health/health.controller.js';
import { TodosModule } from './todos/todos.module.js';

@Module({
  imports: [
    ConfigModule,
    ScheduleModule.forRoot(),
    TypeOrmModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => databaseOptions(config.database),
    }),
    UnitOfWorkModule,
    AuthModule,
    FilesModule,
    TodosModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
