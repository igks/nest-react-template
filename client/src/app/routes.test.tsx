import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TodosPage } from '../features/todos/TodosPage';
import { SessionStatus } from '../lib/session-status';
import { routes } from './routes';

vi.mock('../features/todos/TodosPage', () => ({ TodosPage: vi.fn() }));
vi.mock('../lib/session', () => ({
  useSessionStatus: () => SessionStatus.LoggedIn,
}));

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
}

beforeEach(() => {
  vi.mocked(TodosPage).mockReturnValue(<h1>Todos</h1>);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('routes', () => {
  it('shows the todos on the start page', () => {
    open('/');
    expect(screen.getByRole('heading')).toHaveTextContent('Todos');
  });

  it('shows the page to change the password', () => {
    open('/change-password');
    expect(screen.getByRole('heading')).toHaveTextContent(
      'Change your password',
    );
  });

  it('shows a not-found page with a way back', async () => {
    const user = userEvent.setup();
    open('/no/such/page');
    expect(screen.getByRole('heading')).toHaveTextContent('Page not found');

    await user.click(screen.getByRole('link'));

    expect(await screen.findByRole('heading')).toHaveTextContent('Todos');
  });

  it('shows an error page without details when a page crashes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(TodosPage).mockImplementation(() => {
      throw new Error('internal detail');
    });
    open('/');
    expect(screen.getByRole('heading')).toHaveTextContent(
      'Something went wrong',
    );
    expect(document.body).not.toHaveTextContent('internal detail');
  });
});
