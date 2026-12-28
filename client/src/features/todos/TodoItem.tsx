import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { Todo } from './api';

interface Props {
  todo: Todo;
  onToggle: (todo: Todo) => void;
  onDelete: (todo: Todo) => void;
}

export function TodoItem({ todo, onToggle, onDelete }: Props) {
  return (
    <li className="flex items-center gap-3 border-b py-2 last:border-b-0">
      <Label className="min-w-0 flex-1 items-start leading-snug font-normal">
        <Checkbox checked={todo.done} onCheckedChange={() => onToggle(todo)} />
        <span
          className={
            todo.done
              ? 'min-w-0 wrap-anywhere text-muted-foreground line-through'
              : 'min-w-0 wrap-anywhere'
          }
        >
          {todo.title}
        </span>
      </Label>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Delete ${todo.title}`}
        onClick={() => onDelete(todo)}
      >
        Delete
      </Button>
    </li>
  );
}
