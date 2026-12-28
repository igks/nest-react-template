import { useState } from 'react';
import { Link } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useBoolean } from '@/hooks/useBoolean';
import { useSessionStatus } from '@/lib/session';
import { SessionStatus } from '@/lib/session-status';
import { ChangePasswordForm } from './ChangePasswordForm';
import { LogoutButton } from './LogoutButton';

export function ChangePasswordPage() {
  const temporary = useSessionStatus() === SessionStatus.MustChangePassword;
  const changed = useBoolean();
  const [error, setError] = useState<string | null>(null);

  return (
    <PageCard
      title="Change your password"
      action={<LogoutButton onFailure={setError} />}
    >
      {temporary && (
        <p>Your password is temporary. Choose a new one to continue.</p>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {changed.value ? (
        <Alert role="status">
          <AlertDescription>
            Your password has been changed. Your other devices have to log in
            again.
          </AlertDescription>
        </Alert>
      ) : (
        <ChangePasswordForm onChanged={changed.setTrue} />
      )}
      {!temporary && (
        <Link to="/" className="underline underline-offset-4">
          Back to the todos
        </Link>
      )}
    </PageCard>
  );
}
