const maxCharacters = 255;

export function cleanName(name: string): string | null {
  const clean = name
    .split(/[/\\]/)
    .at(-1)!
    .replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu, '')
    .normalize('NFC')
    .trim();
  const { length } = [...clean];
  return length > 0 && length <= maxCharacters ? clean : null;
}
