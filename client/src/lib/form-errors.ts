import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { HttpError } from './http';

export function serverErrorMessage(error: unknown): string {
  return isRefusal(error)
    ? error.message
    : 'The server cannot be reached. Try again later.';
}

export function showServerError<T extends FieldValues>(
  error: unknown,
  fields: Path<T>[],
  setError: UseFormSetError<T>,
): void {
  if (!isRefusal(error)) {
    setError('root.server', {
      type: 'server',
      message: serverErrorMessage(error),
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

function isRefusal(error: unknown): error is HttpError {
  return error instanceof HttpError && error.status < 500;
}

function inWords(field: string): string {
  return field.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
}
