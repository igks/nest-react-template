import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { vi } from 'vitest';

export async function openPage(pathname: string, state?: unknown, hash = '') {
  vi.resetModules();
  const { routes } = await import('../app/routes');
  const { restoreSession, send } = await import('../lib/session');
  const router = createMemoryRouter(routes, {
    initialEntries: ['/before', { pathname, state, hash }],
    initialIndex: 1,
  });
  restoreSession();
  const { container } = render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  const page = within(container);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return {
    page,
    user,
    router,
    loadAnything: () => send('/example'),
    location: () => router.state.location,
    heading: (name: string) => page.findByRole('heading', { name }),
    press: (name: string) => user.click(page.getByRole('button', { name })),
  };
}
