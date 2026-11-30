import { readFileSync } from 'node:fs';

/**
 * A Markdown file as liarliar reads it: the text, a copy with everything that isn't prose blanked out
 * (code, comments, link targets, dates) so numbers in it aren't mistaken for claims, and the inline-code
 * spans, which is where code names live.
 */
export interface Doc {
  file: string;
  text: string;
  /** Same length as text, newlines kept; code, comments, URLs and dates are spaces. */
  prose: string;
  /** Inline code spans: their content and where they sit in text. */
  spans: { code: string; start: number; end: number }[];
  line: (offset: number) => number;
}

const blank = (s: string) => s.replace(/[^\n]/g, ' ');
const MONTHS = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const DATES = new RegExp(String.raw`\b\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+Z?)?\b|\b\d{1,2}\s+(?:${MONTHS})\b(?:\s+\d{4})?|\b(?:${MONTHS})\s+\d{1,2}\b(?:,?\s+\d{4})?|\b20[12]\d\b(?!\s*(?:ms|s|min|minutes?|hours?|days?|%|characters?|rows?|items?))`, 'g');

export function readDoc(file: string, root: string): Doc {
  return parseDoc(file, readFileSync(`${root}/${file}`, 'utf8'));
}

export function parseDoc(file: string, text: string): Doc {
  let prose = text;
  const keep = (pattern: RegExp) => {
    prose = prose.replace(pattern, (m) => blank(m));
  };
  // Fenced blocks (``` or ~~~), then HTML comments, before inline code so fences aren't read as spans.
  keep(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm);
  keep(/<!--[\s\S]*?-->/g);
  const spans: Doc['spans'] = [];
  prose = prose.replace(/(`+)([^`\n]+?)\1/g, (m, _ticks: string, code: string, offset: number) => {
    spans.push({ code: code.trim(), start: offset, end: offset + m.length });
    return blank(m);
  });
  keep(/\]\([^)\s]*\)/g); // link targets
  keep(/https?:\/\/\S+/g);
  keep(DATES);
  keep(/^\s*\d+\.(?=\s)/gm); // numbered list markers
  keep(/\b[\w-]+\/[\w./-]+/g); // paths: src/lib/x.ts, docs/a.md
  keep(/\b[vV]?\d+\.\d+\.\d+\b/g); // versions
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  const line = (offset: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid]! <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  return { file, text, prose, spans, line };
}
