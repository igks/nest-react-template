import { PageCard } from '@/components/PageCard';
import { useLinkSecrets } from '@/hooks/useLinkSecrets';
import { IncompleteLink } from './LinkProblem';
import { ResetPassword } from './ResetPassword';

export function ResetPasswordPage() {
  const token = useLinkSecrets().get('token');
  return (
    <PageCard title="Choose a new password">
      {token ? (
        <ResetPassword key={token} token={token} />
      ) : (
        <IncompleteLink to="/forgot-password" />
      )}
    </PageCard>
  );
}
