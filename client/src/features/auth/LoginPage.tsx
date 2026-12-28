import { Link, useLocation } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { logIn } from '../../lib/session';
import { CredentialsForm } from './CredentialsForm';

export function LoginPage() {
  const { state } = useLocation();
  return (
    <PageCard title="Log in">
      <CredentialsForm button="Log in" onSubmit={logIn} />
      <Link
        to="/register"
        state={state}
        className="underline underline-offset-4"
      >
        Create an account
      </Link>
    </PageCard>
  );
}
