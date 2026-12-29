const megabyte = 1024 * 1024;

export const maxFileBytes = 10 * megabyte;
export const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];

export function whyRefused({ name, size }: File): string | null {
  const extension = /\.[^.]+$/.exec(name)?.[0].toLowerCase() ?? '';
  if (!allowedExtensions.includes(extension)) {
    return 'Only JPEG, PNG, WebP and PDF files are allowed';
  }
  return size > maxFileBytes ? 'The file is larger than 10 MB' : null;
}

export function formatSize(bytes: number): string {
  const kilobytes = Math.ceil(bytes / 1024);
  return kilobytes < 1024
    ? `${kilobytes} KB`
    : `${Number((bytes / megabyte).toFixed(1))} MB`;
}
