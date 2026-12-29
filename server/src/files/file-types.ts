import { fileTypeFromFile } from 'file-type';

const png = { type: 'image/png', contents: ['image/png', 'image/apng'] };
const jpeg = { type: 'image/jpeg', contents: ['image/jpeg'] };

const allowed = new Map([
  ['jpg', jpeg],
  ['jpeg', jpeg],
  ['png', png],
  ['webp', { type: 'image/webp', contents: ['image/webp'] }],
  ['pdf', { type: 'application/pdf', contents: ['application/pdf'] }],
]);

export function hasAllowedExtension(name: string): boolean {
  return allowedFor(name) !== undefined;
}

export async function readFileType(
  name: string,
  path: string,
): Promise<string | null> {
  const expected = allowedFor(name);
  const found = await fileTypeFromFile(path);
  return expected && found && expected.contents.includes(found.mime)
    ? expected.type
    : null;
}

function allowedFor(name: string) {
  const extension = /\.([^.]+)$/.exec(name)?.[1];
  return allowed.get(extension?.toLowerCase() ?? '');
}
