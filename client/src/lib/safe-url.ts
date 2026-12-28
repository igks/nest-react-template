const allowedProtocols = ['http:', 'https:', 'mailto:'];

export function safeUrl(input: string): string | null {
  try {
    const { href, protocol } = new URL(input);
    return allowedProtocols.includes(protocol) ? href : null;
  } catch {
    return null;
  }
}
