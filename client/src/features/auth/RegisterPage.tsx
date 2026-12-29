import { Link, useLocation } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { register, requestRegistrationLink } from '../../lib/session';
import { CredentialsForm } from './CredentialsForm';
import { LinkRequest } from './LinkRequest';
import { registerSchema } from './schemas';
import { useRegistrationMethod } from './useRegistrationMethod';

const texts = {
  hint: 'We send you a link to choose a password.',
  sent: 'If this email can be used, a mail is on its way. Its link works for 10 minutes. Check your spam folder too.',
  sentAgain: 'If this email can be used, another mail is coming.',
};

export function RegisterPage() {
  const { state } = useLocation();
  return (
    <PageCard title="Create an account">
      <Registration />
      <Link to="/login" state={state} className="underline underline-offset-4">
        Log in instead
      </Link>
    </PageCard>
  );
}

function Registration() {
  const { method, tryAgain } = useRegistrationMethod();
  switch (method) {
    case 'loading':
      return <p>Loading…</p>;
    case 'link':
      return <LinkRequest texts={texts} onRequest={requestRegistrationLink} />;
    case 'password':
      return (
        <CredentialsForm
          button="Create account"
          schema={registerSchema}
          isNew
          onSubmit={register}
        />
      );
    case 'closed':
      return <p>Registration is closed.</p>;
    case 'unreachable':
      return (
        <>
          <Alert variant="destructive">
            <AlertDescription>The server cannot be reached.</AlertDescription>
          </Alert>
          <Button variant="outline" onClick={tryAgain}>
            Try again
          </Button>
        </>
      );
  }
}
