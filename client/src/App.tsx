import { useEffect, useState, type SubmitEvent } from 'react';
import { createTodo, deleteTodo, listTodos, setTodoDone } from './api';
import type { Todo } from './api';
import './App.css';

export function App() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(
    'loading',
  );
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listTodos().then(
      (loaded) => {
        if (active) {
          setTodos(loaded);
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

  async function run(action: () => Promise<void>, failure: string) {
    try {
      await action();
      setError(null);
    } catch {
      setError(failure);
    }
  }

  async function handleAdd(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || adding) {
      return;
    }
    setAdding(true);
    await run(async () => {
      const created = await createTodo(trimmed);
      setTodos((current) => [created, ...current]);
      setTitle('');
    }, 'Could not add the todo.');
    setAdding(false);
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
    <main>
      <h1>Todos</h1>
      <form onSubmit={handleAdd}>
        <label htmlFor="new-todo">New todo</label>
        <div className="row">
          <input
            id="new-todo"
            value={title}
            maxLength={200}
            autoComplete="off"
            onChange={(event) => setTitle(event.target.value)}
          />
          <button type="submit" disabled={status !== 'ready' || adding}>
            Add
          </button>
        </div>
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {status === 'loading' && <p>Loading…</p>}
      {status === 'ready' && todos.length === 0 && <p>No todos yet.</p>}
      {todos.length > 0 && (
        <ul>
          {todos.map((todo) => (
            <li key={todo.id} className="row">
              <label className={todo.done ? 'done' : undefined}>
                <input
                  type="checkbox"
                  checked={todo.done}
                  onChange={() => handleToggle(todo)}
                />
                <span>{todo.title}</span>
              </label>
              <button
                type="button"
                aria-label={`Delete ${todo.title}`}
                onClick={() => handleDelete(todo)}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
