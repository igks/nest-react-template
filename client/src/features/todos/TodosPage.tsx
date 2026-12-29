import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useBoolean } from '@/hooks/useBoolean';
import { LogoutButton } from '../auth/LogoutButton';
import { createTodo, deleteTodo, listTodos, setTodoDone } from './api';
import type { Todo } from './api';
import { NewTodoForm } from './NewTodoForm';
import { TodoItem } from './TodoItem';

export function TodosPage() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(
    'loading',
  );
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const loadingMore = useBoolean();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listTodos().then(
      (page) => {
        if (active) {
          setTodos(page.items);
          setNextCursor(page.nextCursor);
          setStatus('ready');
        }
      },
      () => {
        if (active) {
          setError('Could not load the todos.');
          setStatus('failed');
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

  async function run(
    action: () => Promise<void>,
    failure: string,
  ): Promise<boolean> {
    try {
      await action();
      setError(null);
      return true;
    } catch {
      setError(failure);
      return false;
    }
  }

  async function handleLoadMore(cursor: string) {
    loadingMore.setTrue();
    await run(async () => {
      const page = await listTodos(cursor);
      setTodos((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    }, 'Could not load more todos.');
    loadingMore.setFalse();
  }

  function handleAdd(title: string) {
    return run(async () => {
      const created = await createTodo(title);
      setTodos((current) => [created, ...current]);
    }, 'Could not add the todo.');
  }

  function handleToggle(todo: Todo) {
    return run(async () => {
      const updated = await setTodoDone(todo.id, !todo.done);
      setTodos((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
    }, 'Could not update the todo.');
  }

  function handleDelete(todo: Todo) {
    return run(async () => {
      await deleteTodo(todo.id);
      setTodos((current) => current.filter((item) => item.id !== todo.id));
    }, 'Could not delete the todo.');
  }

  return (
    <PageCard
      title="Todos"
      action={
        <div className="flex items-center gap-3">
          <Link to="/files" className="underline underline-offset-4">
            Files
          </Link>
          <Link to="/change-password" className="underline underline-offset-4">
            Change password
          </Link>
          <LogoutButton onFailure={setError} />
        </div>
      }
    >
      <NewTodoForm disabled={status !== 'ready'} onAdd={handleAdd} />
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {status === 'loading' && <p>Loading…</p>}
      {status === 'ready' && todos.length === 0 && !nextCursor && (
        <p>No todos yet.</p>
      )}
      {todos.length > 0 && (
        <ul className="w-full">
          {todos.map((todo) => (
            <TodoItem
              key={todo.id}
              todo={todo}
              onToggle={handleToggle}
              onDelete={handleDelete}
            />
          ))}
        </ul>
      )}
      {nextCursor && (
        <Button
          variant="outline"
          disabled={loadingMore.value}
          onClick={() => handleLoadMore(nextCursor)}
        >
          Load more
        </Button>
      )}
    </PageCard>
  );
}
