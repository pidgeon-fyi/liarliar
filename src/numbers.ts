/**
 * Numbers as people write them in prose: "15", "1,000", "0.05", "fifteen", "six weeks",
 * "$5", "£250k", "$10M", "70%", "21:00", "8 million", "a 15-minute window", "within an hour".
 */

export type TimeUnit = 'ms' | 's' | 'min' | 'h' | 'day' | 'week';
export type Unit = TimeUnit | 'percent' | 'money' | 'clock' | 'bytes' | null;

export interface Quantity {
  value: number;
  unit: Unit;
  /** "about 960", "~5", "roughly a day": stated loosely, so never held to the code. */
  approx: boolean;
  /** Offsets in the text the quantity was read from. */
  start: number;
  end: number;
  text: string;
}

export const MS: Record<TimeUnit, number> = { ms: 1, s: 1000, min: 60_000, h: 3_600_000, day: 86_400_000, week: 604_800_000 };

const WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90, hundred: 100, twice: 2,
};

const SCALE: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9 };
const SUFFIX: Record<string, number> = { k: 1e3, m: 1e6, bn: 1e9, b: 1e9 };
/** Sizes in bytes (or characters, which is how code usually counts a body). */
export const BYTES: Record<string, number> = { KB: 1e3, kB: 1e3, MB: 1e6, GB: 1e9, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3 };

const TIME_WORDS: [RegExp, TimeUnit][] = [
  [/^(?:ms|milliseconds?)$/i, 'ms'],
  [/^(?:s|secs?|seconds?)$/i, 's'],
  [/^(?:mins?|minutes?)$/i, 'min'],
  [/^(?:h|hrs?|hours?)$/i, 'h'],
  [/^days?$/i, 'day'],
  [/^weeks?$/i, 'week'],
];

export function timeUnit(word: string): TimeUnit | null {
  for (const [pattern, unit] of TIME_WORDS) if (pattern.test(word)) return unit;
  return null;
}

const APPROX = /(?:\babout|\baround|\broughly|\bsome|\bnearly|\balmost|~|≈|\bapprox\.?|\bapproximately)\s*$/i;
const NEGATED = /(?:\bnot|\bnever|\brather than|\binstead of|\bno longer)\s*$/i;
const WORD_NUMBER =Object.keys(WORDS).join('|');
const UNIT_WORD = 'ms|milliseconds?|secs?|seconds?|mins?|minutes?|hrs?|hours?|days?|weeks?|s|h';

/** One pattern for every way a quantity is written. Order matters: clock times and money before bare numbers. */
const QUANTITY = new RegExp(
  [
    String.raw`\b(?<ch>[01]?\d|2[0-3]):(?<cm>[0-5]\d)\b`,
    String.raw`(?<cur>[$£€])\s?(?<amt>\d[\d,]*(?:\.\d+)?)(?:(?<msfx>k|K|M|bn|B)\b|\s+(?<mscale>thousand|million|billion)\b)?`,
    String.raw`(?:(?<![\w.$£€])(?<num>\d[\d,_]*(?:\.\d+)?)(?<nsfx>k|M|bn)?\b|\b(?<word>${WORD_NUMBER})\b)(?:\s+(?<scale>thousand|million|billion)\b)?(?:\s*(?<pct>%)|\s?(?<size>KB|kB|MB|GB|KiB|MiB|GiB)\b|[\s-]+(?<unit>${UNIT_WORD})\b)?`,
    String.raw`(?<=\b(?:within|after|for|in|than|over|under|past|about|every|once|per)\s+)\b(?:an?)\s+(?<aunit>ms|millisecond|sec|second|min|minute|hour|day|week)\b`,
  ].join('|'),
  'gi',
);

/** Every quantity in a stretch of text, in order. Masked spans (code, dates) should already be blanked out. */
export function quantities(text: string): Quantity[] {
  const found: Quantity[] = [];
  for (const m of text.matchAll(QUANTITY)) {
    const g = m.groups!;
    const start = m.index;
    const end = start + m[0].length;
    const approx = APPROX.test(text.slice(Math.max(0, start - 16), start));
    // "At 08:30, not 08:00": a number ruled out is no claim.
    if (NEGATED.test(text.slice(Math.max(0, start - 16), start))) continue;
    const push = (value: number, unit: Unit) => {
      if (Number.isFinite(value)) found.push({ value, unit, approx, start, end, text: m[0] });
    };
    if (g.ch !== undefined) push(Number(g.ch) + Number(g.cm) / 60, 'clock');
    else if (g.amt !== undefined) {
      const scale = g.msfx ? SUFFIX[g.msfx.toLowerCase()]! : g.mscale ? SCALE[g.mscale.toLowerCase()]! : 1;
      push(Number(g.amt.replace(/,/g, '')) * scale, 'money');
    } else if (g.num !== undefined || g.word !== undefined) {
      const unit: Unit = g.pct ? 'percent' : g.size ? 'bytes' : g.unit ? timeUnit(g.unit) : null;
      // "one" is mostly a pronoun ("one whose notes…"); it counts only with a unit or a scale.
      if (g.word?.toLowerCase() === 'one' && unit === null && !g.scale) continue;
      let value = g.num !== undefined ? Number(g.num.replace(/[,_]/g, '')) : WORDS[g.word!.toLowerCase()]!;
      if (g.nsfx) value *= SUFFIX[g.nsfx.toLowerCase()]!;
      if (g.scale) value *= SCALE[g.scale.toLowerCase()]!;
      if (g.size) value *= BYTES[g.size]!;
      push(value, unit);
    } else if (g.aunit !== undefined) push(1, timeUnit(g.aunit));
  }
  return found;
}
