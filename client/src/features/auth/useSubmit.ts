import { useState, type SubmitEvent } from 'react';
import { HttpError } from '../../lib/http';

export function useSubmit(action: (form: FormData) => Promise<void>) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    const form = event.currentTarget;
    setSubmitting(true);
    setError(null);
    try {
      await action(new FormData(form));
      form.reset();
    } catch (cause) {
      setError(describe(cause));
    }
    setSubmitting(false);
  }

  return { submitting, error, onSubmit };
}

function describe(error: unknown): string {
  if (!(error instanceof HttpError) || error.status >= 500) {
    return 'The server cannot be reached. Try again later.';
  }
  if (error.details.length === 0) {
    return error.message;
  }
  return error.details
    .map((detail) => detail.replace(/^\w+/, fieldName))
    .join('. ');
}

function fieldName(property: string): string {
  return property === 'email' ? 'The email' : 'The password';
}
