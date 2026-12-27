import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CreateTodoDto } from './dto/create-todo.dto.js';
import { UpdateTodoDto } from './dto/update-todo.dto.js';
import type { Todo } from './todo.js';
import { TodosService } from './todos.service.js';

const todoId = new ParseIntPipe({
  errorHttpStatusCode: HttpStatus.NOT_FOUND,
});

@Controller('todos')
export class TodosController {
  constructor(private readonly todos: TodosService) {}

  @Get()
  list(): Promise<Todo[]> {
    return this.todos.list();
  }

  @Post()
  create(@Body() body: CreateTodoDto): Promise<Todo> {
    return this.todos.create(body.title);
  }

  @Patch(':id')
  setDone(
    @Param('id', todoId) id: number,
    @Body() body: UpdateTodoDto,
  ): Promise<Todo> {
    return this.todos.setDone(id, body.done);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', todoId) id: number): Promise<void> {
    return this.todos.remove(id);
  }
}
