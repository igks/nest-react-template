import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MysqlTodoStore } from './mysql-todo-store.js';
import { TodoStore } from './todo-store.js';
import { TodoEntity } from './todo.entity.js';
import { TodosController } from './todos.controller.js';
import { TodosService } from './todos.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([TodoEntity])],
  controllers: [TodosController],
  providers: [TodosService, { provide: TodoStore, useClass: MysqlTodoStore }],
})
export class TodosModule {}
