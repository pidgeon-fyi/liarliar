import type { CodeIndex, Definition } from './code.js';
import type { Doc } from './markdown.js';
import { MS, quantities, type Quantity, type TimeUnit, type Unit } from './numbers.js';
import { resolve } from './resolve.js';
import type { Finding } from './types.js';

/**
 * Bound claims: a number written next to a code name is a claim about that name.
 * "a cart is kept 14 days (`CART_KEPT_DAYS`)", "orders go out in batches of `BATCH` (12)",
 * "open from 09:00 until 21:00 (`OPEN_FROM`, `OPEN_UNTIL`)". The number is held to the constant's value,
 * in the unit its name gives (`_MS`, `_DAYS`, …). Anything unsure is left unbound, never failed.
 */

/** A code name in backticks: CART_KEPT_DAYS, BATCH, RULE.days. */
export const CODE_NAME = /^[A-Z][A-Z0-9_]{2,}(?:\.[A-Za-z_]\w*)*$/;

/** A time unit, money, an hour of the day, or a size's scale in bytes (`_MB` → 1e6). */
type NameUnit = TimeUnit | 'money' | 'hour' | number | null;

/** The unit a name says its value is in: HOLD_MS → ms, RULE.days → day, OPEN_FROM_HOUR → hour of day. */
export function nameUnit(name: string): NameUnit {
  const last = name.split(/[._]/).at(-1)!.toUpperCase();
  if (/_PER_[A-Z]+$/i.test(name)) return null;
  if (/^(MS|MILLIS|MILLISECONDS)$/.test(last)) return 'ms';
  if (/^(S|SEC|SECS|SECONDS)$/.test(last)) return 's';
  if (/^(MIN|MINS|MINUTES)$/.test(last)) return 'min';
  if (/^(H|HRS|HOURS)$/.test(last)) return 'h';
  if (/^(HOUR|FROM|UNTIL|TIME|AT)$/.test(last)) return 'hour';
  if (last === 'DAYS') return 'day';
  if (last === 'WEEKS') return 'week';
  if (/^(USD|GBP|EUR)$/.test(last)) return 'money';
  if (/^(BYTES|KB|MB|GB)$/.test(last)) return { BYTES: 1, KB: 1e3, MB: 1e6, GB: 1e9 }[last]!;
  return null;
}

const TIME = new Set<string>(['ms', 's', 'min', 'h', 'day', 'week']);
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const plural = (n: number, unit: TimeUnit) => {
  const words: Record<TimeUnit, string> = { ms: 'ms', s: 'second', min: 'minute', h: 'hour', day: 'day', week: 'week' };
  const r = Math.round(n * 1e6) / 1e6;
  return unit === 'ms' ? `${r} ms` : `${r} ${words[unit]}${r === 1 ? '' : 's'}`;
};

type Verdict = { kind: 'equal' } | { kind: 'differs'; expected: string; sure: boolean } | { kind: 'incompatible' };

/** Is the number a doc wrote the value the code holds? */
export function compare(value: number, unit: NameUnit, q: Quantity): Verdict {
  const u = q.unit;
  if (u === 'clock') {
    if (unit !== 'hour') return { kind: 'incompatible' };
    return near(value, q.value) ? { kind: 'equal' } : { kind: 'differs', expected: `${String(Math.floor(value)).padStart(2, '0')}:${String(Math.round((value % 1) * 60)).padStart(2, '0')}`, sure: unit === 'hour' };
  }
  if (u === 'percent') {
    if (unit !== null) return { kind: 'incompatible' };
    if (near(value, q.value / 100) || near(value, q.value)) return { kind: 'equal' };
    return { kind: 'differs', expected: value <= 1 ? `${Math.round(value * 1e8) / 1e6}%` : `${value}%`, sure: true };
  }
  if (u === 'bytes') {
    // A size: the name may say its scale (`UPLOAD_LIMIT_MB`), or hold bytes or characters.
    const scale = unit === null ? 1 : typeof unit === 'number' ? unit : undefined;
    if (scale === undefined) return { kind: 'incompatible' };
    return near(value * scale, q.value) ? { kind: 'equal' } : { kind: 'differs', expected: `${(value * scale) / (q.value >= 1e9 ? 1e9 : q.value >= 1e6 ? 1e6 : 1e3)} ${q.value >= 1e9 ? 'GB' : q.value >= 1e6 ? 'MB' : 'KB'}`, sure: true };
  }
  if (typeof unit === 'number') return { kind: 'incompatible' };
  if (u === 'money') {
    if (unit !== null && unit !== 'money') return { kind: 'incompatible' };
    return near(value, q.value) ? { kind: 'equal' } : { kind: 'differs', expected: String(value), sure: true };
  }
  if (u !== null && TIME.has(u)) {
    const docUnit = u as TimeUnit;
    if (unit !== null && TIME.has(unit)) {
      const said = q.value * MS[docUnit];
      const holds = value * MS[unit as TimeUnit];
      return near(said, holds) ? { kind: 'equal' } : { kind: 'differs', expected: plural(holds / MS[docUnit], docUnit), sure: true };
    }
    if (unit !== null) return { kind: 'incompatible' };
    // No unit in the name: the value may be in the doc's unit, in ms, or in seconds.
    if (near(value, q.value) || near(value, q.value * MS[docUnit]) || near(value, (q.value * MS[docUnit]) / 1000)) return { kind: 'equal' };
    return { kind: 'differs', expected: plural(value, docUnit), sure: false };
  }
  // A bare number.
  if (unit === 'money' || unit === 'hour') return { kind: 'incompatible' };
  if (unit !== null && TIME.has(unit)) return q.value === 0 ? (value === 0 ? { kind: 'equal' } : { kind: 'differs', expected: plural(value, unit as TimeUnit), sure: true }) : { kind: 'incompatible' };
  return near(value, q.value) ? { kind: 'equal' } : { kind: 'differs', expected: String(Math.round(value * 1e6) / 1e6), sure: true };
}

interface Group {
  names: { name: string; start: number; end: number }[];
  start: number;
  end: number;
}

/** Code names side by side: "(`OPEN_FROM`, `OPEN_UNTIL`)" is one group of two. */
function groups(doc: Doc): Group[] {
  const out: Group[] = [];
  for (const span of doc.spans) {
    if (!CODE_NAME.test(span.code)) continue;
    const last = out.at(-1);
    const between = last ? doc.text.slice(last.end, span.start) : '';
    if (last && /^\s*(?:,|and|&|\/)?\s*$/.test(between)) {
      last.names.push({ name: span.code, start: span.start, end: span.end });
      last.end = span.end;
    } else out.push({ names: [{ name: span.code, start: span.start, end: span.end }], start: span.start, end: span.end });
  }
  return out;
}

/** Where the clause holding a group begins: the sentence, list item, table cell or previous group, at most 160 characters back. */
function clauseStart(doc: Doc, at: number, floor: number): number {
  const from = Math.max(floor, at - 160);
  const before = doc.prose.slice(from, at);
  let cut = 0;
  for (const m of before.matchAll(/[.!?](?=\s)|;|\n\s*\n|\||\n\s*[-*+]\s/g)) cut = m.index + m[0].length;
  return from + cut;
}

/** File paths a doc names close to a group, to settle a name the code defines twice. */
function hints(doc: Doc, start: number, end: number): string[][] {
  const paths = (text: string) => [...text.matchAll(/[\w./-]+\.(?:ts|tsx|js|mjs|cjs|py)\b/g)].map((m) => m[0]);
  return [paths(doc.text.slice(Math.max(0, start - 200), end + 200)), paths(doc.text)];
}

const where = (d: Definition) => `${d.file}:${d.line}`;

/** How far before an annotating name its number may be, in characters. */
const NEAR = 100;

/** A value a doc can state as a number: a number, or a clock time the code keeps as text ("08:00"). */
function numeric(value: unknown): number | undefined {
  if (typeof value === 'number') return value;
  const clock = typeof value === 'string' ? /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value) : null;
  return clock ? Number(clock[1]) + Number(clock[2]) / 60 : undefined;
}

export function checkClaims(doc: Doc, index: CodeIndex): { findings: Finding[]; bound: number; passed: number; unbound: number } {
  const findings: Finding[] = [];
  let bound = 0;
  let passed = 0;
  let unbound = 0;
  let floor = 0;
  for (const g of groups(doc)) {
    const hint = hints(doc, g.start, g.end);
    // The names in the group that stand for one number.
    const targets = g.names
      .map((n) => {
        const resolved = resolve(index, n.name, hint);
        const value = resolved.kind === 'value' ? numeric(resolved.value) : undefined;
        const clockText = resolved.kind === 'value' && typeof resolved.value === 'string';
        return { ...n, resolved, value, unit: clockText ? ('hour' as const) : nameUnit(n.name) };
      })
      .filter((t): t is typeof t & { value: number; resolved: { kind: 'value'; where: Definition } } => t.value !== undefined);
    const ambiguous = g.names.filter((n) => resolve(index, n.name, hint).kind === 'ambiguous');
    for (const n of ambiguous) {
      const r = resolve(index, n.name, hint);
      if (r.kind === 'ambiguous') findings.push({ check: 'claim', severity: 'info', file: doc.file, line: doc.line(n.start), message: `\`${n.name}\` has different values in ${r.where.map(where).join(' and ')}.`, fix: 'Name the file it means close by, so the claim can be checked.' });
    }
    if (targets.length === 0) {
      floor = g.end;
      continue;
    }
    // A number right after the group: "(`DAILY_USD`, $5)", "`BATCH` (12)", "(`GRACE_DAYS` 0)".
    // A colon after the name starts a breakdown ("`SEATS_PER_TEAM`: one owner, two editors"), not the value.
    const afterText = doc.prose.slice(g.end, g.end + 48);
    const lead = /^[\s,=(]*/.exec(afterText)![0].length;
    const after = quantities(afterText).filter((q) => q.start <= lead + 1).map((q) => ({ ...q, start: q.start + g.end, end: q.end + g.end }));
    // Numbers in the clause before, only when the names annotate it: "a cart is kept 14 days (`CART_KEPT_DAYS`)".
    // A name used in a sentence ("under `DAILY_USD`", "at most `MAX_ITEMS`") states nothing before it.
    const annotates = /\(\s*$/.test(doc.prose.slice(Math.max(0, g.start - 8), g.start));
    const from = Math.max(clauseStart(doc, g.start, floor), g.start - NEAR);
    const before = annotates ? quantities(doc.prose.slice(from, g.start)).map((q) => ({ ...q, start: q.start + from, end: q.end + from })) : [];

    const pairs: { t: (typeof targets)[number]; q: Quantity | undefined }[] = [];
    if (targets.length === 1) {
      const t = targets[0]!;
      const fits = (q: Quantity) => compare(t.value, t.unit, q).kind !== 'incompatible';
      const a = after.find((q) => fits(q));
      // A unit in the name lets us skip numbers that can't be about it; without one, only the nearest counts.
      const b = t.unit !== null ? [...before].reverse().find((q) => fits(q)) : before.at(-1);
      pairs.push({ t, q: a ?? b });
    } else {
      // Several names, several numbers: in order, from the numbers just before (or just after) the group.
      const pool = (after.length >= targets.length ? after.slice(0, targets.length) : before.slice(-targets.length));
      targets.forEach((t, i) => pairs.push({ t, q: pool.length === targets.length ? pool[i] : undefined }));
    }

    for (const { t, q } of pairs) {
      const { value } = t;
      const def = t.resolved.where;
      if (!q || q.approx) {
        unbound += 1;
        findings.push({ check: 'claim', severity: 'info', file: doc.file, line: doc.line(t.start), message: q ? `\`${t.name}\` follows "${q.text}", which the doc gives as approximate.` : `\`${t.name}\` has no number beside it.`, fix: `Write its value (${value}) beside it if the doc means to state it.` });
        continue;
      }
      const verdict = compare(value, t.unit, q);
      if (verdict.kind === 'incompatible') {
        unbound += 1;
        continue;
      }
      bound += 1;
      if (verdict.kind === 'equal') {
        passed += 1;
        continue;
      }
      const said = doc.text.slice(q.start, q.end);
      findings.push({
        check: 'claim',
        severity: verdict.sure ? 'error' : 'warning',
        file: doc.file,
        line: doc.line(q.start),
        message: `The doc says "${said}" for \`${t.name}\`, but ${where(def)} makes it ${verdict.expected}${verdict.sure ? '' : ' (if the value is in the doc’s unit)'}.`,
        fix: `Change "${said}" to "${verdict.expected}" in ${doc.file}, or change \`${t.name}\` in ${def.file}.`,
      });
    }
    floor = g.end;
  }
  return { findings, bound, passed, unbound };
}
