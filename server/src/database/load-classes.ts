import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

type Class = new () => object;

// TypeORM can search for files itself, but its way of importing them breaks
// when Jest runs several test files in one process.
export async function loadClasses(
  folder: string,
  fileName: RegExp,
): Promise<Class[]> {
  const files = await readdir(folder, { recursive: true });
  const modules: object[] = await Promise.all(
    files
      .filter((file) => fileName.test(file))
      .map((file) => import(pathToFileURL(join(folder, file)).href)),
  );
  return modules
    .flatMap((module) => Object.values(module))
    .filter((exported) => typeof exported === 'function');
}
