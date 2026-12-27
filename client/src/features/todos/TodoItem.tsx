import type { Todo } from './api';

interface Props {
  todo: Todo;
  onToggle: (todo: Todo) => void;
  onDelete: (todo: Todo) => void;
}

export function TodoItem({ todo, onToggle, onDelete }: Props) {
  return (
    <li className="row">
      <label className={todo.done ? 'done' : undefined}>
        <input
          type="checkbox"
          checked={todo.done}
          onChange={() => onToggle(todo)}
        />
        <span>{todo.title}</span>
      </label>
      <button
        type="button"
        aria-label={`Delete ${todo.title}`}
        onClick={() => onDelete(todo)}
      >
        Delete
      </button>
    </li>
  );
}
