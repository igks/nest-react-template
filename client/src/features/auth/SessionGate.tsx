import { Navigate, Outlet, useLocation } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { restoreSession, useSessionStatus } from '../../lib/session';

export function Authenticated() {
  const status = useSessionStatus();
  const { pathname } = useLocation();

  if (status === 'logged-in') {
    return <Outlet />;
  }
  return status === 'logged-out' ? (
    <Navigate to="/login" state={{ from: pathname }} replace />
  ) : (
    <Waiting status={status} />
  );
}

export function Unauthenticated() {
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
