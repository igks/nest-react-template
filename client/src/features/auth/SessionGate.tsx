import { Navigate, Outlet, useLocation } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { restoreSession, useSessionStatus } from '../../lib/session';
import { SessionStatus } from '../../lib/session-status';

const changePasswordPath = '/change-password';

export function Authenticated() {
  const status = useSessionStatus();
  const { pathname } = useLocation();

  if (status === SessionStatus.LoggedIn) {
    return <Outlet />;
  }
  if (status === SessionStatus.MustChangePassword) {
    return pathname === changePasswordPath ? (
      <Outlet />
    ) : (
      <Navigate to={changePasswordPath} replace />
    );
  }
  return status === SessionStatus.LoggedOut ? (
    <Navigate to="/login" state={{ from: pathname }} replace />
  ) : (
    <Waiting status={status} />
  );
}

export function Unauthenticated() {
  const status = useSessionStatus();
  const { state } = useLocation();

  if (status === SessionStatus.LoggedOut) {
    return <Outlet />;
  }
  if (status === SessionStatus.MustChangePassword) {
    return <Navigate to={changePasswordPath} replace />;
  }
  return status === SessionStatus.LoggedIn ? (
    <Navigate to={state?.from ?? '/'} replace />
  ) : (
    <Waiting status={status} />
  );
}

function Waiting({
  status,
}: {
  status: typeof SessionStatus.Loading | typeof SessionStatus.Unreachable;
}) {
  if (status === SessionStatus.Loading) {
    return (
      <PageCard>
        <p>Loading…</p>
      </PageCard>
    );
  }
  return (
    <PageCard>
      <Alert variant="destructive">
        <AlertDescription>The server cannot be reached.</AlertDescription>
      </Alert>
      <Button variant="outline" onClick={restoreSession}>
        Try again
      </Button>
    </PageCard>
  );
}
