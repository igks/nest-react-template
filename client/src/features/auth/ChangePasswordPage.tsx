import { useState } from 'react';
import { Link } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ChangePasswordForm } from './ChangePasswordForm';

export function ChangePasswordPage() {
  const [changed, setChanged] = useState(false);
  return (
    <PageCard title="Change your password">
      {changed ? (
        <Alert role="status">
          <AlertDescription>
            Your password has been changed. Your other devices have to log in
            again.
          </AlertDescription>
        </Alert>
      ) : (
        <ChangePasswordForm onChanged={() => setChanged(true)} />
      )}
      <Link to="/" className="underline underline-offset-4">
        Back to the todos
      </Link>
    </PageCard>
  );
}
