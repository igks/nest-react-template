import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { HttpError } from './http';

export function showServerError<T extends FieldValues>(
  error: unknown,
  fields: Path<T>[],
  setError: UseFormSetError<T>,
): void {
  if (!(error instanceof HttpError) || error.status >= 500) {
    setError('root.server', {
      type: 'server',
      message: 'The server cannot be reached. Try again later.',
    });
    return;
  }

  const fieldOf = (detail: string) =>
    fields.find((field) => detail.startsWith(`${field} `));
  let shouldFocus = true;
  for (const field of fields) {
    const details = error.details.filter((detail) => fieldOf(detail) === field);
    if (details.length > 0) {
      const message = details
        .map((detail) => `The ${inWords(field)}${detail.slice(field.length)}`)
        .join('. ');
      setError(field, { type: 'server', message }, { shouldFocus });
      shouldFocus = false;
    }
  }

  const others = error.details.filter((detail) => !fieldOf(detail));
  if (others.length > 0 || error.details.length === 0) {
    setError('root.server', {
      type: 'server',
      message: others.join('. ') || error.message,
    });
  }
}

function inWords(field: string): string {
  return field.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
}
