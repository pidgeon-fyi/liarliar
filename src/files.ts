import { globSync } from 'node:fs';
import { matchesGlob } from 'node:path';

/** Files under root matching any of the globs and none of the ignores, as sorted paths relative to root. */
export function list(root: string, globs: string[], ignore: string[] = []): string[] {
  const skip = ['**/node_modules/**', ...ignore];
  const found = new Set<string>();
  for (const g of globs) for (const f of globSync(g, { cwd: root })) if (!skip.some((s) => matchesGlob(f, s))) found.add(f.split('\\').join('/'));
  return [...found].sort();
}

export const matches = (file: string, globs: string[]) => globs.some((g) => matchesGlob(file, g));
