import { Link, useLocation } from 'react-router';
import { register } from '../../lib/session';
import { CredentialsForm } from './CredentialsForm';

export function RegisterPage() {
  const { state } = useLocation();
  return (
    <main>
      <h1>Create an account</h1>
      <CredentialsForm button="Create account" isNew onSubmit={register} />
      <p>
        <Link to="/login" state={state}>
          Log in instead
        </Link>
      </p>
    </main>
  );
}
