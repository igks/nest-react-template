import { useState } from 'react';
import { useNavigate } from 'react-router';
import { HttpError, isLinkRefused } from '@/lib/http';
import { completeRegistration } from '@/lib/session';
import { CompleteRegistrationForm } from './CompleteRegistrationForm';
import { LinkProblem } from './LinkProblem';

interface Props {
  token: string;
  email: string;
}

export function CompleteRegistration({ token, email }: Props) {
  const navigate = useNavigate();
  const [refusal, setRefusal] = useState<HttpError | null>(null);

  async function createAccount(password: string) {
    try {
      await completeRegistration({ token, email, password });
    } catch (error) {
      if (isLinkRefused(error) || hasAccount(error)) {
        setRefusal(error);
        return;
      }
      throw error;
    }
    await navigate('/', { replace: true });
  }

  if (!refusal) {
    return <CompleteRegistrationForm email={email} onSubmit={createAccount} />;
  }
  return refusal.status === 409 ? (
    <LinkProblem message={refusal.message} to="/login" linkText="Log in" />
  ) : (
    <LinkProblem message={refusal.message} to="/register" />
  );
}

function hasAccount(error: unknown): error is HttpError {
  return error instanceof HttpError && error.status === 409;
}
