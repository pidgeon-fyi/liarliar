import type { CodeIndex, Value } from './code.js';
import type { Doc } from './markdown.js';
import { resolve } from './resolve.js';
import type { Finding } from './types.js';

/**
 * Claims in Markdown tables: a row that names code in its first cell and gives a value in a column headed
 * "Default", "Without it" or "Value", as quoted code and nothing else (bar a note in brackets):
 *
 *   | Variable          | What              | Default   |
 *   | `SHOP_REGION`     | Where orders live | `eu-west` |
 *   | `MIN_A`, `MIN_B`  | Two floors        | `2`, `5`  |
 *
 * One value for the row, or one per name in order. An env variable is held to the defaults the code gives it;
 * a constant to its value. A name the code doesn't know is left to the names check.
 */
export const VALUE_COLUMN = /default|without|value|fallback/i;

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
const same = (said: string, value: Value) => (typeof value === 'number' ? Number(said) === value : typeof value === 'string' || typeof value === 'boolean' ? said === String(value) : false);

export function checkTables(doc: Doc, index: CodeIndex, column: RegExp = VALUE_COLUMN): { findings: Finding[]; bound: number; passed: number } {
  const findings: Finding[] = [];
  let bound = 0;
  let passed = 0;
  const lines = doc.text.split('\n');
  let header: string[] | undefined;
  let offset = 0;
  for (let i = 0; i < lines.length; offset += lines[i]!.length + 1, i++) {
    const line = lines[i]!;
    if (!line.trim().startsWith('|')) {
      header = undefined;
      continue;
    }
    if (!header) {
      header = cells(line);
      continue;
    }
    if (/^\|?\s*:?-{3,}/.test(line.trim())) continue;
    const row = cells(line);
    const names = [...(row[0] ?? '').matchAll(/`([A-Z][A-Z0-9_]+(?:\.\w+)*)`/g)].map((m) => m[1]!);
    if (!names.length) continue;
    header.forEach((title, c) => {
      if (c === 0 || !column.test(title)) return;
      const cell = row[c] ?? '';
      if (!/^`[^`]+`(?:,\s*`[^`]+`)*(?:\s*\(.*\))?$/.test(cell)) return;
      const said = [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
      names.forEach((name, n) => {
        const value = said.length === 1 ? said[0]! : said[n];
        if (value === undefined) return;
        const env = (index.env.get(name) ?? []).filter((d) => d.value !== undefined);
        const resolved = env.length ? undefined : resolve(index, name);
        const candidates = env.length ? env : resolved?.kind === 'value' ? [resolved.where] : [];
        const values: Value[] = env.length ? env.map((d) => d.value!) : resolved?.kind === 'value' ? [resolved.value] : [];
        if (!values.length) return;
        bound += 1;
        if (values.some((v) => same(value, v))) {
          passed += 1;
          return;
        }
        const code = [...new Set(values.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))))].join(' or ');
        const where = candidates.map((d) => `${d.file}:${d.line}`).join(', ');
        findings.push({
          check: 'claim',
          severity: 'error',
          file: doc.file,
          line: doc.line(offset),
          message: `The table gives \`${value}\` for \`${name}\`, but ${where} ${env.length ? 'falls back to' : 'makes it'} \`${code}\`.`,
          fix: `Write \`${code}\` in that cell of ${doc.file}, or change the code.`,
        });
      });
    });
  }
  return { findings, bound, passed };
}
