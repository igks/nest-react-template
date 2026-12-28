import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import { TodosPage } from './TodosPage';

vi.mock('./api');

const milk: api.Todo = {
  id: 1,
  title: 'Buy milk',
  done: false,
  createdAt: '2026-01-01T10:00:00.000Z',
};
const bread: api.Todo = {
  id: 2,
  title: 'Bake bread',
  done: true,
  createdAt: '2026-01-02T10:00:00.000Z',
};

const page = (
  items: api.Todo[],
  nextCursor: string | null = null,
): api.TodoPage => ({ items, nextCursor });

const titles = () =>
  screen.getAllByRole('listitem').map((item) => item.textContent);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listTodos).mockResolvedValue(page([bread, milk]));
});

describe('list', () => {
  it('shows a loading state until the todos arrive', async () => {
    let resolve: (page: api.TodoPage) => void = () => {};
    vi.mocked(api.listTodos).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    render(<TodosPage />, { wrapper: MemoryRouter });

    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText('No todos yet.')).not.toBeInTheDocument();

    resolve(page([milk]));
    expect(await screen.findByText('Buy milk')).toBeInTheDocument();
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
  });

  it('shows the todos in the order the API gives', async () => {
    render(<TodosPage />, { wrapper: MemoryRouter });

    expect(
      await screen.findByRole('checkbox', { name: 'Bake bread' }),
    ).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: 'Buy milk' }),
    ).not.toBeChecked();
    expect(titles()[0]).toContain('Bake bread');
    expect(titles()[1]).toContain('Buy milk');
  });

  it('shows an empty state', async () => {
    vi.mocked(api.listTodos).mockResolvedValue(page([]));
    render(<TodosPage />, { wrapper: MemoryRouter });
    expect(await screen.findByText('No todos yet.')).toBeInTheDocument();
  });

  it('shows an error, not the empty state, when loading fails', async () => {
    vi.mocked(api.listTodos).mockRejectedValue(new Error('down'));
    render(<TodosPage />, { wrapper: MemoryRouter });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load the todos.',
    );
    expect(screen.queryByText('No todos yet.')).not.toBeInTheDocument();
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  });
});

describe('load more', () => {
  const button = () => screen.queryByRole('button', { name: 'Load more' });

  it('adds the next page below and stops at the last one', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listTodos)
      .mockResolvedValueOnce(page([bread], 'next'))
      .mockResolvedValueOnce(page([milk]));
    render(<TodosPage />, { wrapper: MemoryRouter });
    await screen.findByText('Bake bread');

    await user.click(button()!);

    expect(await screen.findByText('Buy milk')).toBeInTheDocument();
    expect(api.listTodos).toHaveBeenLastCalledWith('next');
    expect(titles()[0]).toContain('Bake bread');
    expect(titles()[1]).toContain('Buy milk');
    expect(button()).not.toBeInTheDocument();
  });

  it('can be tried again after a failure', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listTodos)
      .mockResolvedValueOnce(page([bread], 'next'))
      .mockRejectedValueOnce(new Error('down'));
    render(<TodosPage />, { wrapper: MemoryRouter });
    await screen.findByText('Bake bread');

    await user.click(button()!);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load more todos.',
    );
    expect(screen.getByText('Bake bread')).toBeInTheDocument();
    expect(button()).toBeEnabled();
  });
});

describe('add', () => {
  it('puts the new todo on top and clears the input', async () => {
    const user = userEvent.setup();
    vi.mocked(api.createTodo).mockResolvedValue({
      ...milk,
      id: 3,
      title: 'Call Sam',
    });
    render(<TodosPage />, { wrapper: MemoryRouter });
    await screen.findByText('Buy milk');

    const input = screen.getByLabelText('New todo');
    await user.type(input, '  Call Sam ');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByText('Call Sam')).toBeInTheDocument();
    expect(api.createTodo).toHaveBeenCalledWith('Call Sam');
    expect(titles()[0]).toContain('Call Sam');
    expect(input).toHaveValue('');
  });

  it('does not send a blank title', async () => {
    const user = userEvent.setup();
    render(<TodosPage />, { wrapper: MemoryRouter });
    await screen.findByText('Buy milk');

    await user.type(screen.getByLabelText('New todo'), '   {Enter}');

    expect(api.createTodo).not.toHaveBeenCalled();
  });

  it('shows an error and keeps the text when the request fails', async () => {
    const user = userEvent.setup();
    vi.mocked(api.createTodo).mockRejectedValue(new Error('down'));
    render(<TodosPage />, { wrapper: MemoryRouter });
    await screen.findByText('Buy milk');

    const input = screen.getByLabelText('New todo');
    await user.type(input, 'Call Sam{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not add the todo.',
    );
    expect(input).toHaveValue('Call Sam');
  });
});

describe('mark done', () => {
  it('updates the checkbox', async () => {
    const user = userEvent.setup();
    vi.mocked(api.setTodoDone).mockResolvedValue({ ...milk, done: true });
    render(<TodosPage />, { wrapper: MemoryRouter });
    const checkbox = await screen.findByRole('checkbox', { name: 'Buy milk' });

    await user.click(checkbox);

    await waitFor(() => expect(checkbox).toBeChecked());
    expect(api.setTodoDone).toHaveBeenCalledWith(1, true);
  });

  it('works by clicking the title and with the space key', async () => {
    const user = userEvent.setup();
    vi.mocked(api.setTodoDone)
      .mockResolvedValueOnce({ ...milk, done: true })
      .mockResolvedValueOnce(milk);
    render(<TodosPage />, { wrapper: MemoryRouter });
    const checkbox = await screen.findByRole('checkbox', { name: 'Buy milk' });

    await user.click(screen.getByText('Buy milk'));
    await waitFor(() => expect(checkbox).toBeChecked());

    checkbox.focus();
    await user.keyboard(' ');
    await waitFor(() => expect(checkbox).not.toBeChecked());
    expect(vi.mocked(api.setTodoDone).mock.calls).toEqual([
      [1, true],
      [1, false],
    ]);
  });

  it('shows an error that goes away after a request succeeds', async () => {
    const user = userEvent.setup();
    vi.mocked(api.setTodoDone)
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ ...milk, done: true });
    render(<TodosPage />, { wrapper: MemoryRouter });
    const checkbox = await screen.findByRole('checkbox', { name: 'Buy milk' });

    await user.click(checkbox);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not update the todo.',
    );
    expect(checkbox).not.toBeChecked();

    await user.click(checkbox);
    await waitFor(() => expect(checkbox).toBeChecked());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('delete', () => {
  const deleteMilk = () =>
    within(screen.getByText('Buy milk').closest('li') as HTMLElement).getByRole(
      'button',
      { name: 'Delete Buy milk' },
    );

  it('removes only that todo', async () => {
    const user = userEvent.setup();
    vi.mocked(api.deleteTodo).mockResolvedValue(undefined);
    render(<TodosPage />, { wrapper: MemoryRouter });
    await screen.findByText('Buy milk');

    await user.click(deleteMilk());

    await waitFor(() =>
      expect(screen.queryByText('Buy milk')).not.toBeInTheDocument(),
    );
    expect(api.deleteTodo).toHaveBeenCalledWith(1);
    expect(screen.getByText('Bake bread')).toBeInTheDocument();
  });

  it('shows an error and keeps the todo when the request fails', async () => {
    const user = userEvent.setup();
    vi.mocked(api.deleteTodo).mockRejectedValue(new Error('down'));
    render(<TodosPage />, { wrapper: MemoryRouter });
    await screen.findByText('Buy milk');

    await user.click(deleteMilk());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not delete the todo.',
    );
    expect(screen.getByText('Buy milk')).toBeInTheDocument();
  });
});
