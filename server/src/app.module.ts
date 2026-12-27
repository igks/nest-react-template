import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { databaseOptions } from './database/database-config.js';
import { HealthController } from './health.controller.js';
import { TodosModule } from './todos/todos.module.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({ useFactory: databaseOptions }),
    TodosModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
