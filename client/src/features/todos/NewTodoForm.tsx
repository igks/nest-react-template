import { useState, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useBoolean } from '@/hooks/useBoolean';

interface Props {
  disabled: boolean;
  onAdd: (title: string) => Promise<boolean>;
}

export function NewTodoForm({ disabled, onAdd }: Props) {
  const [title, setTitle] = useState('');
  const adding = useBoolean();

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || adding.value) {
      return;
    }
    adding.setTrue();
    if (await onAdd(trimmed)) {
      setTitle('');
    }
    adding.setFalse();
  }

  return (
    <form className="w-full" onSubmit={handleSubmit}>
      <Field>
        <FieldLabel htmlFor="new-todo">New todo</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="new-todo"
            value={title}
            maxLength={200}
            autoComplete="off"
            onChange={(event) => setTitle(event.target.value)}
          />
          <Button type="submit" disabled={disabled || adding.value}>
            Add
          </Button>
        </div>
      </Field>
    </form>
  );
}
