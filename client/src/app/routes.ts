import type { RouteObject } from 'react-router';
import { TodosPage } from '../features/todos/TodosPage';
import { ErrorPage } from './ErrorPage';
import { NotFoundPage } from './NotFoundPage';

export const routes: RouteObject[] = [
  {
    ErrorBoundary: ErrorPage,
    children: [
      { path: '/', Component: TodosPage },
      { path: '*', Component: NotFoundPage },
    ],
  },
];
