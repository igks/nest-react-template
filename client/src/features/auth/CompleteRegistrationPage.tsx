import { PageCard } from '@/components/PageCard';
import { useLinkSecrets } from '@/hooks/useLinkSecrets';
import { CompleteRegistration } from './CompleteRegistration';
import { IncompleteLink } from './LinkProblem';

export function CompleteRegistrationPage() {
  const secrets = useLinkSecrets();
  const token = secrets.get('token');
  const email = secrets.get('email');
  return (
    <PageCard title="Create your account">
      {token && email ? (
        <CompleteRegistration key={token} token={token} email={email} />
      ) : (
        <IncompleteLink to="/register" />
      )}
    </PageCard>
  );
}
