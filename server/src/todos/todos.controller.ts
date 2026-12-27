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
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiDefaultResponse,
  ApiNoContentResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import { CurrentLogin } from '../auth/access-token.guard.js';
import type { Login } from '../auth/access-tokens.js';
import { ErrorBody } from '../http/error-filter.js';
import { CreateTodoDto } from './dto/create-todo.dto.js';
import { ListTodosQuery } from './dto/list-todos.query.js';
import { UpdateTodoDto } from './dto/update-todo.dto.js';
import { Todo, TodoPage } from './todo.js';
import { TodosService } from './todos.service.js';

const todoId = new ParseIntPipe({
  errorHttpStatusCode: HttpStatus.NOT_FOUND,
});

@ApiBearerAuth()
@ApiDefaultResponse({ type: ErrorBody })
@Controller('todos')
export class TodosController {
  constructor(private readonly todos: TodosService) {}

  @Get()
  @ApiOkResponse({ type: TodoPage })
  list(
    @CurrentLogin() { userId }: Login,
    @Query() query: ListTodosQuery,
  ): Promise<TodoPage> {
    return this.todos.list(userId, query.limit, query.cursor);
  }

  @Post()
  @ApiCreatedResponse({ type: Todo })
  create(
    @CurrentLogin() { userId }: Login,
    @Body() body: CreateTodoDto,
  ): Promise<Todo> {
    return this.todos.create(userId, body.title);
  }

  @Patch(':id')
  @ApiOkResponse({ type: Todo })
  setDone(
    @CurrentLogin() { userId }: Login,
    @Param('id', todoId) id: number,
    @Body() body: UpdateTodoDto,
  ): Promise<Todo> {
    return this.todos.setDone(userId, id, body.done);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(
    @CurrentLogin() { userId }: Login,
    @Param('id', todoId) id: number,
  ): Promise<void> {
    return this.todos.remove(userId, id);
  }
}
