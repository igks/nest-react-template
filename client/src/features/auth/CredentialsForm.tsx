import { useId, useState, type SubmitEvent } from 'react';
import { HttpError } from '../../lib/http';
import './auth.css';

interface Props {
  button: string;
  isNew?: boolean;
  onSubmit: (credentials: { email: string; password: string }) => Promise<void>;
}

export function CredentialsForm({ button, isNew = false, onSubmit }: Props) {
  const id = useId();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        email: String(form.get('email')),
        password: String(form.get('password')),
      });
    } catch (cause) {
      setError(describe(cause));
    }
    setSubmitting(false);
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <div className="field">
        <label htmlFor={`${id}-email`}>Email</label>
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="username"
          required
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-password`}>Password</label>
        <input
          id={`${id}-password`}
          name="password"
          type="password"
          autoComplete={isNew ? 'new-password' : 'current-password'}
          minLength={isNew ? 12 : undefined}
          aria-describedby={isNew ? `${id}-hint` : undefined}
          required
        />
        {isNew && (
          <small id={`${id}-hint`}>
            12 to 128 characters. A few unrelated words work well.
          </small>
        )}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button type="submit" disabled={submitting}>
        {button}
      </button>
    </form>
  );
}

function describe(error: unknown): string {
  if (!(error instanceof HttpError) || error.status >= 500) {
    return 'The server cannot be reached. Try again later.';
  }
  if (error.details.length === 0) {
    return error.message;
  }
  return error.details
    .map((detail) => detail.replace(/^(email|password)\b/, 'The $1'))
    .join('. ');
}
