import { Link, useLocation } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { requestResetLink } from '@/lib/session';
import { LinkRequest } from './LinkRequest';

const texts = {
  hint: 'We send you a link to choose a new password.',
  sent: 'If this email has an account, a link is on its way. It works for 10 minutes. Check your spam folder too.',
  sentAgain: 'If there is an account, another link is coming.',
};

export function ForgotPasswordPage() {
  const { state } = useLocation();
  return (
    <PageCard title="Forgot your password?">
      <LinkRequest texts={texts} onRequest={requestResetLink} />
      <Link to="/login" state={state} className="underline underline-offset-4">
        Back to the login
      </Link>
    </PageCard>
  );
}
