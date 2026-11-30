import { compare, CODE_NAME, nameUnit } from './claims.js';
import type { CodeIndex, Definition } from './code.js';
import type { Doc } from './markdown.js';
import { quantities, type Quantity } from './numbers.js';

/**
 * Numbers a doc states without the constant they come from, and the constant they probably mean: one whose
 * value matches in its unit, ranked by how many words of its name the sentence uses. "exported in batches of 500" with
 * `EXPORT_BATCH = 500` suggests "batches of 500 (`EXPORT_BATCH`)". No model: the same doc gives the same list.
 */
export interface Suggestion {
  file: string;
  line: number;
  /** The number as the doc writes it. */
  said: string;
  /** The constants it may be, best first. */
  names: { name: string; where: string; score: number }[];
  /** The doc's text with the name added, for the best guess. */
  edit: string;
}

/** Words in a name that say nothing about what it is: units, and the small words between them. */
const NOISE = new Set(['for', 'by', 'on', 'with', 'from', 'after', 'before', 'max', 'min', 'most', 'least', 'ms', 's', 'sec', 'second', 'seconds', 'mins', 'minute', 'minutes', 'h', 'hour', 'hours', 'day', 'days', 'week', 'weeks', 'month', 'year', 'usd', 'gbp', 'eur', 'mb', 'kb', 'per', 'of', 'to', 'at', 'the', 'a', 'an', 'in', 'is', 'and', 'n']);
const TIME = new Set(['ms', 's', 'min', 'h', 'day', 'week']);

/** Stricter than the check: a suggestion needs the doc's unit and the name's to agree, not merely to fit. */
function sameKind(name: string, q: Quantity): boolean {
  const unit = nameUnit(name);
  const timed = unit !== null && typeof unit === 'string' && TIME.has(unit);
  if (q.unit !== null && TIME.has(q.unit)) return timed;
  if (q.unit === 'money') return unit === 'money';
  if (q.unit === 'clock') return unit === 'hour';
  if (q.unit === 'bytes') return unit === null || typeof unit === 'number';
  return !timed && unit !== 'money';
}
const stem = (w: string) => w.toLowerCase().replace(/(?:ies)$/, 'y').replace(/(?:es|s|ing|ed)$/, (m) => (w.length > 4 ? '' : m));
const partsOf = (name: string) => name.split(/[._]/).map((p) => p.toLowerCase()).filter((p) => !NOISE.has(p)).map(stem);

/** Sentences, list items and table cells: where one claim lives. */
function clauses(prose: string): [number, number][] {
  const out: [number, number][] = [];
  let start = 0;
  for (const m of prose.matchAll(/[.!?](?=\s)|;|\n\s*\n|\n\s*[-*+]\s|\|/g)) {
    out.push([start, m.index]);
    start = m.index + m[0].length;
  }
  out.push([start, prose.length]);
  return out;
}

export function suggestFor(doc: Doc, index: CodeIndex): Suggestion[] {
  // Every constant with one plain number, once.
  const numbers: { name: string; value: number; def: Definition; parts: string[] }[] = [];
  for (const [name, defs] of index.constants) {
    const values = new Set(defs.map((d) => d.value));
    const [value] = values;
    if (values.size === 1 && typeof value === 'number') numbers.push({ name, value, def: defs[0]!, parts: partsOf(name) });
    // One level into objects: RULE.days.
    if (values.size === 1 && value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [key, v] of Object.entries(value)) if (typeof v === 'number') numbers.push({ name: `${name}.${key}`, value: v, def: defs[0]!, parts: [...partsOf(name), ...partsOf(key)] });
    }
  }
  const out: Suggestion[] = [];
  // Code files the doc names: their constants are the likeliest.
  const paths = [...doc.text.matchAll(/[\w./-]+\.(?:ts|tsx|js|mjs|cjs|py)\b/g)].map((m) => m[0]);
  for (const [a, b] of clauses(doc.prose)) {
    const named = doc.spans.filter((s) => s.start >= a && s.end <= b && CODE_NAME.test(s.code));
    const words = new Set((doc.prose.slice(a, b).match(/[A-Za-z]{2,}/g) ?? []).map(stem));
    for (const q of quantities(doc.prose.slice(a, b)).map((x): Quantity => ({ ...x, start: x.start + a, end: x.end + a }))) {
      // Loose numbers, and "a day" or "one": too common to mean a constant.
      if (q.approx || (q.unit === null && q.value <= 1) || /^an?\s/i.test(q.text)) continue;
      // Already named: a code name follows it, or one in this clause holds this very value.
      if (/^\s*[,(]?\s*`/.test(doc.text.slice(q.end, q.end + 4))) continue;
      const fits = (c: (typeof numbers)[number]) => sameKind(c.name, q) && compare(c.value, nameUnit(c.name), q).kind === 'equal';
      if (named.some((s) => numbers.some((c) => c.name === s.code && fits(c)))) continue;
      // At least half the name's words in the sentence; a small bare number ("three") needs two, or all of a one-word name.
      const small = q.unit === null && q.value <= 12;
      const scored = numbers
        .filter(fits)
        .map((c) => {
          const matched = c.parts.filter((p) => words.has(p)).length;
          const ratio = c.parts.length ? matched / c.parts.length : 0;
          const home = paths.some((p) => c.def.file.endsWith(p) || p.endsWith(c.def.file)) ? 1 : 0;
          return { c, matched, ratio, score: ratio + home };
        })
        // The whole name in the sentence, or half of it from a file the doc names.
        .filter(({ matched, ratio, score }) => matched >= 1 && score >= 1 && (!small || matched >= 2 || ratio === 1))
        .sort((x, y) => y.score - x.score || x.c.name.localeCompare(y.c.name));
      if (!scored.length) continue;
      const best = scored[0]!.score;
      const names = scored.filter((s) => s.score === best).slice(0, 3).map(({ c, score }) => ({ name: c.name, where: `${c.def.file}:${c.def.line}`, score }));
      const said = doc.text.slice(q.start, q.end);
      out.push({ file: doc.file, line: doc.line(q.start), said, names, edit: `${said} (\`${names[0]!.name}\`)` });
    }
  }
  return out;
}
