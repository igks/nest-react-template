import { Link } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';

export function ResetLinkProblem({ message }: { message: string }) {
  return (
    <>
      <Alert variant="destructive">
        <AlertDescription>{message}</AlertDescription>
      </Alert>
      <Link to="/forgot-password" className="underline underline-offset-4">
        Ask for a new link
      </Link>
    </>
  );
}
