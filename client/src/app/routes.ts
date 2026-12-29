import type { RouteObject } from 'react-router';
import { ChangePasswordPage } from '../features/auth/ChangePasswordPage';
import { CompleteRegistrationPage } from '../features/auth/CompleteRegistrationPage';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage';
import { Authenticated, Unauthenticated } from '../features/auth/SessionGate';
import { FilesPage } from '../features/files/FilesPage';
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
          { path: '/files', Component: FilesPage },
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
      { path: '/complete-registration', Component: CompleteRegistrationPage },
      { path: '/reset-password', Component: ResetPasswordPage },
      { path: '*', Component: NotFoundPage },
    ],
  },
];
