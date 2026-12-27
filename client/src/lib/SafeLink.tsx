import type { ReactNode } from 'react';

const allowedProtocols = ['http:', 'https:', 'mailto:'];

interface Props {
  url: string;
  children: ReactNode;
}

export function SafeLink({ url, children }: Props) {
  const parsed = URL.canParse(url) ? new URL(url) : undefined;
  if (!parsed || !allowedProtocols.includes(parsed.protocol)) {
    return <>{children}</>;
  }
  return (
    <a href={parsed.href} rel="noopener noreferrer">
      {children}
    </a>
  );
}
