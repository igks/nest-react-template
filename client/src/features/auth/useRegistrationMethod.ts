import { useEffect, useState } from 'react';
import { loadRegistrationMethod, type RegistrationMethod } from '@/lib/session';

export function useRegistrationMethod() {
  const [method, setMethod] = useState<
    RegistrationMethod | 'loading' | 'unreachable'
  >('loading');
  const [attempt, setAttempt] = useState(1);

  useEffect(() => {
    let active = true;
    const show = (result: RegistrationMethod | 'unreachable') => {
      if (active) {
        setMethod(result);
      }
    };
    loadRegistrationMethod().then(show, () => show('unreachable'));
    return () => {
      active = false;
    };
  }, [attempt]);

  function tryAgain() {
    setMethod('loading');
    setAttempt(attempt + 1);
  }

  return { method, tryAgain };
}
