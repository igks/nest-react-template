import { Link, useLocation } from 'react-router';
import { logIn } from '../../lib/session';
import { CredentialsForm } from './CredentialsForm';

export function LoginPage() {
  const { state } = useLocation();
  return (
    <main>
      <h1>Log in</h1>
      <CredentialsForm button="Log in" onSubmit={logIn} />
      <p>
        <Link to="/register" state={state}>
          Create an account
        </Link>
      </p>
    </main>
  );
}
