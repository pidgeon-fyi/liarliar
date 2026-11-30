import type { CodeIndex, Definition, Value } from './code.js';

/** What a doc's code name stands for in the code, if exactly one thing. */
export type Resolved =
  | { kind: 'value'; value: Value; where: Definition }
  | { kind: 'ambiguous'; where: Definition[] }
  | { kind: 'unknown'; where: Definition[] }
  | { kind: 'missing' };

const same = (a: Value | undefined, b: Value | undefined) => JSON.stringify(a) === JSON.stringify(b);

function pick(defs: Definition[], path: string[]): Resolved {
  const values = defs.map((d) => {
    let v: Value | undefined = d.value;
    for (const key of path) v = v !== null && typeof v === 'object' && !Array.isArray(v) ? v[key] : Array.isArray(v) && /^\d+$/.test(key) ? v[Number(key)] : undefined;
    return v;
  });
  const known = defs.map((d, i) => ({ d, v: values[i] })).filter((x) => x.v !== undefined);
  if (known.length === 0) return { kind: 'unknown', where: defs };
  if (!known.every((x) => same(x.v, known[0]!.v))) return { kind: 'ambiguous', where: known.map((x) => x.d) };
  return { kind: 'value', value: known[0]!.v!, where: known[0]!.d };
}

/**
 * `CART_KEPT_DAYS`, `RULE.days`, or an env var's default. A name defined in several files is settled by the
 * file paths the doc names (`hints`, closest first), then by which definitions are exported.
 */
export function resolve(index: CodeIndex, name: string, hints: string[][] = []): Resolved {
  const [head, ...path] = name.split('.');
  let defs = index.constants.get(head!) ?? [];
  for (const hint of hints) {
    if (defs.length < 2) break;
    const named = defs.filter((d) => hint.some((h) => d.file.endsWith(h) || h.endsWith(d.file)));
    if (named.length) defs = named;
  }
  if (defs.length > 1 && defs.some((d) => d.exported)) defs = defs.filter((d) => d.exported);
  if (defs.length) return pick(defs, path);
  if (path.length === 0) {
    const env = (index.env.get(head!) ?? []).filter((d) => d.value !== undefined);
    if (env.length) return pick(env, []);
    if (index.env.has(head!)) return { kind: 'unknown', where: index.env.get(head!)! };
  }
  return { kind: 'missing' };
}
