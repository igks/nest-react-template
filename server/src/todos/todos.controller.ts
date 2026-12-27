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
  ApiCreatedResponse,
  ApiDefaultResponse,
  ApiNoContentResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import { Public } from '../auth/public.js';
import { ErrorBody } from '../http/error-filter.js';
import { CreateTodoDto } from './dto/create-todo.dto.js';
import { ListTodosQuery } from './dto/list-todos.query.js';
import { UpdateTodoDto } from './dto/update-todo.dto.js';
import { Todo, TodoPage } from './todo.js';
import { TodosService } from './todos.service.js';

const todoId = new ParseIntPipe({
  errorHttpStatusCode: HttpStatus.NOT_FOUND,
});

@ApiDefaultResponse({ type: ErrorBody })
@Public()
@Controller('todos')
export class TodosController {
  constructor(private readonly todos: TodosService) {}

  @Get()
  @ApiOkResponse({ type: TodoPage })
  list(@Query() query: ListTodosQuery): Promise<TodoPage> {
    return this.todos.list(query.limit, query.cursor);
  }

  @Post()
  @ApiCreatedResponse({ type: Todo })
  create(@Body() body: CreateTodoDto): Promise<Todo> {
    return this.todos.create(body.title);
  }

  @Patch(':id')
  @ApiOkResponse({ type: Todo })
  setDone(
    @Param('id', todoId) id: number,
    @Body() body: UpdateTodoDto,
  ): Promise<Todo> {
    return this.todos.setDone(id, body.done);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@Param('id', todoId) id: number): Promise<void> {
    return this.todos.remove(id);
  }
}
