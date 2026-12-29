import { useState } from 'react';
import { Link } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useBoolean } from '@/hooks/useBoolean';
import { LinkProblem } from './LinkProblem';
import { ResetPasswordForm } from './ResetPasswordForm';

export function ResetPassword({ token }: { token: string }) {
  const saved = useBoolean();
  const [linkProblem, setLinkProblem] = useState<string | null>(null);

  if (linkProblem) {
    return <LinkProblem message={linkProblem} to="/forgot-password" />;
  }
  if (!saved.value) {
    return (
      <ResetPasswordForm
        token={token}
        onSaved={saved.setTrue}
        onLinkRefused={setLinkProblem}
      />
    );
  }
  return (
    <>
      <Alert role="status">
        <AlertDescription>
          Your new password is saved. All your devices have to log in again.
        </AlertDescription>
      </Alert>
      <Link to="/login" className="underline underline-offset-4">
        Log in
      </Link>
    </>
  );
}
