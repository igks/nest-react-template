import { Link, useLocation } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { register } from '../../lib/session';
import { CredentialsForm } from './CredentialsForm';

export function RegisterPage() {
  const { state } = useLocation();
  return (
    <PageCard title="Create an account">
      <CredentialsForm button="Create account" isNew onSubmit={register} />
      <Link to="/login" state={state} className="underline underline-offset-4">
        Log in instead
      </Link>
    </PageCard>
  );
}
