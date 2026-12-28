import type { ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface Props {
  title?: string;
  children: ReactNode;
}

export function PageCard({ title, children }: Props) {
  return (
    <main className="mx-auto my-8 max-w-md px-4">
      <Card>
        {title && (
          <CardHeader>
            <CardTitle className="text-xl">
              <h1>{title}</h1>
            </CardTitle>
          </CardHeader>
        )}
        <CardContent className="flex flex-col items-start gap-4">
          {children}
        </CardContent>
      </Card>
    </main>
  );
}
