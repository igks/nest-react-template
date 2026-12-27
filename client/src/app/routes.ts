import type { RouteObject } from 'react-router';
import { ChangePasswordPage } from '../features/auth/ChangePasswordPage';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { TodosPage } from '../features/todos/TodosPage';
import { ErrorPage } from './ErrorPage';
import { NotFoundPage } from './NotFoundPage';
import { LoggedInOnly, LoggedOutOnly } from './SessionGate';

export const routes: RouteObject[] = [
  {
    ErrorBoundary: ErrorPage,
    children: [
      {
        Component: LoggedInOnly,
        children: [
          { path: '/', Component: TodosPage },
          { path: '/change-password', Component: ChangePasswordPage },
        ],
      },
      {
        Component: LoggedOutOnly,
        children: [
          { path: '/login', Component: LoginPage },
          { path: '/register', Component: RegisterPage },
        ],
      },
      { path: '*', Component: NotFoundPage },
    ],
  },
];
