import { Link } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface Props {
  message: string;
  to: string;
  linkText?: string;
}

export function LinkProblem({
  message,
  to,
  linkText = 'Ask for a new link',
}: Props) {
  return (
    <>
      <Alert variant="destructive">
        <AlertDescription>{message}</AlertDescription>
      </Alert>
      <Link to={to} className="underline underline-offset-4">
        {linkText}
      </Link>
    </>
  );
}

export function IncompleteLink({ to }: { to: string }) {
  return (
    <LinkProblem
      message="This link is not complete. Open it from the mail again, or ask for a new one."
      to={to}
    />
  );
}
