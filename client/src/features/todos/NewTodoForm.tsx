import { useState, type SubmitEvent } from 'react';

interface Props {
  disabled: boolean;
  onAdd: (title: string) => Promise<boolean>;
}

export function NewTodoForm({ disabled, onAdd }: Props) {
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || adding) {
      return;
    }
    setAdding(true);
    if (await onAdd(trimmed)) {
      setTitle('');
    }
    setAdding(false);
  }

  return (
    <form className="new-todo" onSubmit={handleSubmit}>
      <label htmlFor="new-todo">New todo</label>
      <div className="row">
        <input
          id="new-todo"
          value={title}
          maxLength={200}
          autoComplete="off"
          onChange={(event) => setTitle(event.target.value)}
        />
        <button type="submit" disabled={disabled || adding}>
          Add
        </button>
      </div>
    </form>
  );
}
