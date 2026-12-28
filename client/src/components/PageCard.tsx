import type { ReactNode } from 'react';
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

interface Props {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
}

export function PageCard({ title, action, children }: Props) {
  return (
    <main className="mx-auto my-8 max-w-md px-4">
      <Card>
        {title && (
          <CardHeader>
            <CardTitle className="text-xl">
              <h1>{title}</h1>
            </CardTitle>
            {action && <CardAction>{action}</CardAction>}
          </CardHeader>
        )}
        <CardContent className="flex flex-col items-start gap-4">
          {children}
        </CardContent>
      </Card>
    </main>
  );
}
