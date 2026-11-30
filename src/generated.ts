import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { matches } from './files.js';
import type { Config, Context, Finding } from './types.js';

/**
 * Text written from the code, so it can't drift: a region inside a doc
 * (<!-- liarliar:generate NAME --> … <!-- liarliar:end -->) or a whole file.
 * `liarliar check` fails when the text and the code disagree; `liarliar write` writes it again.
 */

const REGION = /(<!--\s*liarliar:generate\s+([\w-]+)\s*-->\n)([\s\S]*?)(<!--\s*liarliar:end\s*-->)/g;

const withNewline = (s: string) => (s.endsWith('\n') ? s : `${s}\n`);

export async function checkGenerated(context: Context, config: Config, docFiles: string[], write: boolean): Promise<Finding[]> {
  const findings: Finding[] = [];
  const { root } = context;

  for (const file of docFiles) {
    const text = readFileSync(`${root}/${file}`, 'utf8');
    const parts: { start: number; end: number; next: string; name: string }[] = [];
    for (const m of text.matchAll(REGION)) {
      const name = m[2]!;
      const generator = config.generate?.[name];
      const line = text.slice(0, m.index).split('\n').length;
      if (!generator) {
        findings.push({ check: 'generated', severity: 'error', file, line, message: `No generator called "${name}".`, fix: `Add generate["${name}"] to the liarliar config, or fix the region's name.` });
        continue;
      }
      const next = withNewline(await generator(context));
      if (next === m[3]) continue;
      const start = m.index + m[1]!.length;
      parts.push({ start, end: start + m[3]!.length, next, name });
      if (!write) findings.push({ check: 'generated', severity: 'error', file, line, message: `The "${name}" region no longer matches the code.`, fix: 'Run `liarliar write` and commit the result.' });
    }
    if (write && parts.length) {
      let out = text;
      for (const p of [...parts].reverse()) out = out.slice(0, p.start) + p.next + out.slice(p.end);
      writeFileSync(`${root}/${file}`, out);
    }
  }

  for (const [file, generator] of Object.entries(config.files ?? {})) {
    const next = withNewline(await generator(context));
    const now = existsSync(`${root}/${file}`) ? readFileSync(`${root}/${file}`, 'utf8') : undefined;
    if (now === next) continue;
    if (write) writeFileSync(`${root}/${file}`, next);
    else findings.push({ check: 'generated', severity: 'error', file, line: 1, message: now === undefined ? `${file} is missing.` : `${file} no longer matches the code.`, fix: 'Run `liarliar write` and commit the result.' });
  }
  return findings;
}

/**
 * A generator for .env.example: every environment variable the code reads, one per line, no values.
 * `extra` names variables a library reads for you; `exclude` those the platform sets.
 */
export function envExample(options: { header?: string; extra?: string[]; exclude?: string[]; from?: string[] } = {}) {
  const exclude = new Set(['NODE_ENV', ...(options.exclude ?? [])]);
  return ({ index }: Context) => {
    // `from` limits it to variables read in those files (the app's own code, say, not its scripts).
    const read = [...index.env.entries()].filter(([, defs]) => !options.from || defs.some((d) => matches(d.file, options.from!))).map(([name]) => name);
    const names = [...new Set([...read, ...(options.extra ?? [])])].filter((n) => !exclude.has(n)).sort();
    return `${options.header ? withNewline(options.header) : ''}${names.map((n) => `${n}=`).join('\n')}\n`;
  };
}
