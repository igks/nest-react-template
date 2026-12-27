import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SafeLink } from './SafeLink';

describe('SafeLink', () => {
  it.each([
    'https://example.com/a?b=c',
    'http://example.com/',
    'mailto:ann@example.com',
  ])('links to %s', (url) => {
    render(<SafeLink url={url}>text</SafeLink>);
    expect(screen.getByRole('link')).toHaveAttribute('href', url);
  });

  it.each([
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '//example.com',
    '',
  ])('shows only the text for %j', (url) => {
    render(<SafeLink url={url}>text</SafeLink>);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(document.querySelector('a')).toBeNull();
    expect(screen.getByText('text')).toBeInTheDocument();
  });
});
