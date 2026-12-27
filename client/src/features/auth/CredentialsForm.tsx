import { useId } from 'react';
import { PasswordField } from './PasswordField';
import { useSubmit } from './useSubmit';
import './auth.css';

interface Props {
  button: string;
  isNew?: boolean;
  onSubmit: (credentials: { email: string; password: string }) => Promise<void>;
}

export function CredentialsForm({ button, isNew, onSubmit }: Props) {
  const id = useId();
  const form = useSubmit((data) =>
    onSubmit({
      email: String(data.get('email')),
      password: String(data.get('password')),
    }),
  );

  return (
    <form className="auth-form" onSubmit={form.onSubmit}>
      <div className="field">
        <label htmlFor={id}>Email</label>
        <input
          id={id}
          name="email"
          type="email"
          autoComplete="username"
          required
        />
      </div>
      <PasswordField label="Password" name="password" isNew={isNew} />
      {form.error && (
        <p role="alert" className="error">
          {form.error}
        </p>
      )}
      <button type="submit" disabled={form.submitting}>
        {button}
      </button>
    </form>
  );
}
