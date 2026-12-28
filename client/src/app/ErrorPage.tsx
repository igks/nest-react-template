import { PageCard } from '@/components/PageCard';
import { Alert, AlertDescription } from '@/components/ui/alert';

export function ErrorPage() {
  return (
    <PageCard title="Something went wrong">
      <Alert variant="destructive">
        <AlertDescription>The page could not be shown.</AlertDescription>
      </Alert>
      {/* A full page load, so the app starts again from a clean state. */}
      <a href="/" className="underline underline-offset-4">
        Reload the app
      </a>
    </PageCard>
  );
}
