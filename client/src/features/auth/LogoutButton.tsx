import { Button } from '@/components/ui/button';
import { useBoolean } from '@/hooks/useBoolean';
import { logOut } from '../../lib/session';

interface Props {
  onFailure: (message: string) => void;
}

export function LogoutButton({ onFailure }: Props) {
  const loggingOut = useBoolean();

  async function handleClick() {
    loggingOut.setTrue();
    try {
      await logOut();
    } catch {
      onFailure('Could not log out. Try again.');
    }
    loggingOut.setFalse();
  }

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={loggingOut.value}
      onClick={handleClick}
    >
      Log out
    </Button>
  );
}
