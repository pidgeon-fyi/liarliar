import type { CodeIndex } from './code.js';
import type { Doc } from './markdown.js';
import type { Finding } from './types.js';

/**
 * Names a doc gives in backticks that the code no longer has: `ORDER_WINDOW_MS` after the code dropped it.
 * A name counts when it is SCREAMING_CASE with an underscore (a constant or an env variable). A doc may name
 * a dropped one if it says so close by ("removed", "renamed", "was", …).
 */
export const DEFAULT_GONE = /\b(deleted|removed|killed|retired|gone|dropped|deprecated|not built|was renamed|renamed|replaced|used to|no longer|formerly)\b/i;

/** The sentence holding a span: from the last sentence end before it to the next after it. */
function sentence(text: string, start: number, end: number): string {
  const before = text.slice(Math.max(0, start - 400), start);
  const cut = Math.max(...[...before.matchAll(/[.!?](?=\s)|\n\s*\n/g)].map((m) => m.index + m[0].length), 0);
  const after = text.slice(end, end + 400);
  const stop = /[.!?](?=\s|$)|\n\s*\n/.exec(after);
  return before.slice(cut) + text.slice(start, end) + after.slice(0, stop ? stop.index : after.length);
}

export function checkNames(doc: Doc, index: CodeIndex, allow: Set<string>, gone: RegExp): Finding[] {
  const findings: Finding[] = [];
  const seen = new Set<string>();
  for (const span of doc.spans) {
    const m = /^([A-Z][A-Z0-9]*_[A-Z0-9_]+)(?:\.[\w.]+)?$/.exec(span.code);
    if (!m) continue;
    const name = m[1]!;
    if (seen.has(name) || allow.has(name) || index.words.has(name)) continue;
    if (gone.test(sentence(doc.text, span.start, span.end))) continue;
    seen.add(name);
    findings.push({
      check: 'name',
      severity: 'error',
      file: doc.file,
      line: doc.line(span.start),
      message: `\`${name}\` is not in the code any more.`,
      fix: `Rename it in ${doc.file} as the code did, or say close by that it was removed; if a platform sets it, add it to names.allow.`,
    });
  }
  return findings;
}
