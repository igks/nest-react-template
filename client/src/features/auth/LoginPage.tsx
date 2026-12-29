import { Link, useLocation } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { logIn } from '../../lib/session';
import { CredentialsForm } from './CredentialsForm';
import { loginSchema } from './schemas';

export function LoginPage() {
  const { state } = useLocation();
  return (
    <PageCard title="Log in">
      <CredentialsForm button="Log in" schema={loginSchema} onSubmit={logIn} />
      <Link
        to="/forgot-password"
        state={state}
        className="underline underline-offset-4"
      >
        Forgot your password?
      </Link>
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
