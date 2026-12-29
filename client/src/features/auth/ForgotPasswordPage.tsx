import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { useBoolean } from '@/hooks/useBoolean';
import { ForgotPasswordForm } from './ForgotPasswordForm';
import { ResetLinkSent } from './ResetLinkSent';

export function ForgotPasswordPage() {
  const { state } = useLocation();
  const [email, setEmail] = useState('');
  const sent = useBoolean();

  function showSent(sentTo: string) {
    setEmail(sentTo);
    sent.setTrue();
  }

  return (
    <PageCard title="Forgot your password?">
      {sent.value ? (
        <ResetLinkSent email={email} onOtherEmail={sent.setFalse} />
      ) : (
        <ForgotPasswordForm email={email} onSent={showSent} />
      )}
      <Link to="/login" state={state} className="underline underline-offset-4">
        Back to the login
      </Link>
    </PageCard>
  );
}
