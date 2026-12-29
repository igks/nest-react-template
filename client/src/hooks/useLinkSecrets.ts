import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

export function useLinkSecrets(): URLSearchParams {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [secrets, setSecrets] = useState('');

  if (hash && hash !== secrets) {
    setSecrets(hash);
  }

  useEffect(() => {
    if (hash) {
      void navigate({ hash: '' }, { replace: true });
    }
  }, [hash, navigate]);

  return new URLSearchParams(secrets.slice(1));
}
