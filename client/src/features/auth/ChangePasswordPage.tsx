import { useState } from 'react';
import { changePassword } from '../../lib/session';
import { PasswordField } from './PasswordField';
import { useSubmit } from './useSubmit';
import './auth.css';

export function ChangePasswordPage() {
  const [changed, setChanged] = useState(false);
  const form = useSubmit(async (data) => {
    setChanged(false);
    await changePassword({
      currentPassword: String(data.get('currentPassword')),
      newPassword: String(data.get('newPassword')),
    });
    setChanged(true);
  });

  return (
    <main>
      <h1>Change password</h1>
      <form className="auth-form" onSubmit={form.onSubmit}>
        <PasswordField label="Current password" name="currentPassword" />
        <PasswordField label="New password" name="newPassword" isNew />
        {form.error && (
          <p role="alert" className="error">
            {form.error}
          </p>
        )}
        {changed && (
          <p role="status">
            Your password was changed. Other devices were logged out.
          </p>
        )}
        <button type="submit" disabled={form.submitting}>
          Change password
        </button>
      </form>
    </main>
  );
}
