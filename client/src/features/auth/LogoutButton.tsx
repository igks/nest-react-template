import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { logOut } from '../../lib/session';

interface Props {
  onFailure: (message: string) => void;
}

export function LogoutButton({ onFailure }: Props) {
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleClick() {
    setLoggingOut(true);
    try {
      await logOut();
    } catch {
      onFailure('Could not log out. Try again.');
    }
    setLoggingOut(false);
  }

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={loggingOut}
      onClick={handleClick}
    >
      Log out
    </Button>
  );
}
