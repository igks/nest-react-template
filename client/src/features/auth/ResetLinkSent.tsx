import { useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useBoolean } from '@/hooks/useBoolean';
import { useCountdown } from '@/hooks/useCountdown';
import { serverErrorMessage } from '@/lib/form-errors';
import { requestResetLink } from '@/lib/session';

const maxRequests = 3;
const secondsBetweenRequests = 60;

interface Props {
  email: string;
  onOtherEmail: () => void;
}

export function ResetLinkSent({ email, onOtherEmail }: Props) {
  const [requests, setRequests] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const sending = useBoolean();
  const { secondsLeft, restart } = useCountdown(secondsBetweenRequests);
  const canSendAgain = requests < maxRequests;

  async function sendAgain() {
    sending.setTrue();
    try {
      await requestResetLink({ email });
      setError(null);
      setRequests(requests + 1);
      restart();
    } catch (cause) {
      setError(serverErrorMessage(cause));
    }
    sending.setFalse();
  }

  return (
    <>
      <Alert role="status">
        <AlertDescription>
          If this email has an account, a link is on its way. It works for 10
          minutes. Check your spam folder too.
        </AlertDescription>
      </Alert>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <p role="status">{progress(requests, secondsLeft)}</p>
      <div className="flex flex-wrap items-center gap-2">
        {canSendAgain && (
          <Button
            className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
            disabled={secondsLeft > 0 || sending.value}
            focusableWhenDisabled
            onClick={sendAgain}
          >
            Send again
          </Button>
        )}
        {canSendAgain && secondsLeft > 0 && (
          <span aria-hidden="true" className="text-muted-foreground">
            {secondsLeft} s
          </span>
        )}
        <Button variant="outline" onClick={onOtherEmail}>
          Use another email
        </Button>
      </div>
    </>
  );
}

function progress(requests: number, secondsLeft: number): string {
  if (requests >= maxRequests) {
    return 'No mail? Check your spam folder and the address, or try again in an hour.';
  }
  if (secondsLeft === 0) {
    return 'You can send it again now.';
  }
  return requests > 1 ? 'If there is an account, another link is coming.' : '';
}
