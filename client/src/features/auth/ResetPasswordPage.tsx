import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { PageCard } from '@/components/PageCard';
import { ResetLinkProblem } from './ResetLinkProblem';
import { ResetPassword } from './ResetPassword';

export function ResetPasswordPage() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [token, setToken] = useState<string | null>(null);
  const linkToken = new URLSearchParams(hash.slice(1)).get('token');

  if (linkToken && linkToken !== token) {
    setToken(linkToken);
  }

  useEffect(() => {
    if (hash) {
      void navigate({ hash: '' }, { replace: true });
    }
  }, [hash, navigate]);

  return (
    <PageCard title="Choose a new password">
      {token ? (
        <ResetPassword key={token} token={token} />
      ) : (
        <ResetLinkProblem message="This link is not complete. Open it from the mail again, or ask for a new one." />
      )}
    </PageCard>
  );
}
