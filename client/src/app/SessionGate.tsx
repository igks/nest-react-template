import { Navigate, Outlet, useLocation } from 'react-router';
import { restoreSession, useSessionStatus } from '../lib/session';
import { AppHeader } from './AppHeader';

export function LoggedInOnly() {
  const status = useSessionStatus();
  const { pathname } = useLocation();

  if (status === 'logged-in') {
    return (
      <>
        <AppHeader />
        <Outlet />
      </>
    );
  }
  return status === 'logged-out' ? (
    <Navigate to="/login" state={{ from: pathname }} replace />
  ) : (
    <Waiting status={status} />
  );
}

export function LoggedOutOnly() {
  const status = useSessionStatus();
  const { state } = useLocation();

  if (status === 'logged-out') {
    return <Outlet />;
  }
  return status === 'logged-in' ? (
    <Navigate to={state?.from ?? '/'} replace />
  ) : (
    <Waiting status={status} />
  );
}

function Waiting({ status }: { status: 'loading' | 'unreachable' }) {
  if (status === 'loading') {
    return (
      <main>
        <p>Loading…</p>
      </main>
    );
  }
  return (
    <main>
      <p role="alert">The server cannot be reached.</p>
      <button type="button" onClick={restoreSession}>
        Try again
      </button>
    </main>
  );
}
