import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { createJiti } from 'jiti';

import type { Config } from './types.js';

export const CONFIG_FILES = ['liarliar.config.ts', 'liarliar.config.mts', 'liarliar.config.js', 'liarliar.config.mjs'];

/** The tsconfig "paths" as jiti aliases, so a config can import the project's own code by "@/lib/x". */
function aliases(root: string): Record<string, string> {
  const file = join(root, 'tsconfig.json');
  if (!existsSync(file)) return {};
  try {
    // tsconfig allows comments and trailing commas.
    const json = JSON.parse(readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|(?<![:"])\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1')) as { compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> } };
    const base = join(root, json.compilerOptions?.baseUrl ?? '.');
    const out: Record<string, string> = {};
    for (const [from, [to]] of Object.entries(json.compilerOptions?.paths ?? {})) if (to) out[from.replace(/\/\*$/, '')] = join(base, to.replace(/\/\*$/, ''));
    return out;
  } catch {
    return {};
  }
}

/** Finds and loads the config from the working directory or a path; its folder is the root unless it says otherwise. */
export async function loadConfig(path?: string): Promise<Config> {
  const file = path ? resolve(path) : CONFIG_FILES.map((f) => resolve(f)).find((f) => existsSync(f));
  if (!file || !existsSync(file)) throw new Error(`No liarliar config found (looked for ${CONFIG_FILES.join(', ')}). Run \`liarliar init\` to write one.`);
  const root = dirname(file);
  const jiti = createJiti(import.meta.url, { alias: aliases(root), interopDefault: true });
  const config = (await jiti.import(file, { default: true })) as Config;
  return { ...config, root: config.root ? resolve(root, config.root) : root };
}
