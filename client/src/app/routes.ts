import type { RouteObject } from 'react-router';
import { ChangePasswordPage } from '../features/auth/ChangePasswordPage';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { Authenticated, Unauthenticated } from '../features/auth/SessionGate';
import { TodosPage } from '../features/todos/TodosPage';
import { ErrorPage } from './ErrorPage';
import { NotFoundPage } from './NotFoundPage';

export const routes: RouteObject[] = [
  {
    ErrorBoundary: ErrorPage,
    children: [
      {
        Component: Authenticated,
        children: [
          { path: '/', Component: TodosPage },
          { path: '/change-password', Component: ChangePasswordPage },
        ],
      },
      {
        Component: Unauthenticated,
        children: [
          { path: '/login', Component: LoginPage },
          { path: '/register', Component: RegisterPage },
          { path: '/forgot-password', Component: ForgotPasswordPage },
        ],
      },
      { path: '*', Component: NotFoundPage },
    ],
  },
];
