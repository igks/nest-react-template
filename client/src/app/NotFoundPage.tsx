import { Link } from 'react-router';
import { PageCard } from '@/components/PageCard';

export function NotFoundPage() {
  return (
    <PageCard title="Page not found">
      <Link to="/" className="underline underline-offset-4">
        Go to the start page
      </Link>
    </PageCard>
  );
}
