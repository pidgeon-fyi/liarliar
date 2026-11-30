import type { Finding, Report } from './types.js';

const TITLES: Record<Finding['check'], string> = {
  claim: 'Numbers the docs state',
  name: 'Names the docs give',
  owner: 'Docs that own the code',
  generated: 'Text written from the code',
};

/** The report as people and agents read it: every failure with its fix, grouped, then one line of totals. */
export function format(report: Report, options: { all?: boolean } = {}): string {
  const shown = report.findings.filter((f) => f.severity !== 'info' || options.all);
  const lines: string[] = [];
  for (const check of Object.keys(TITLES) as Finding['check'][]) {
    const of = shown.filter((f) => f.check === check);
    if (!of.length) continue;
    lines.push(`\n${TITLES[check]}`);
    for (const f of of) {
      const mark = f.severity === 'error' ? '✗' : f.severity === 'warning' ? '!' : '·';
      lines.push(`  ${mark} ${f.file}:${f.line} ${f.message}`, `      → ${f.fix}`);
    }
  }
  const errors = report.findings.filter((f) => f.severity === 'error').length;
  const warnings = report.findings.filter((f) => f.severity === 'warning').length;
  const { bound, passed, unbound } = report.claims;
  lines.push(
    '',
    `${errors ? '✗' : '✓'} liarliar: ${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}. ${passed} of ${bound} stated numbers match the code; ${unbound} more ${unbound === 1 ? 'mention' : 'mentions'} of a constant ${unbound === 1 ? 'has' : 'have'} no number beside ${unbound === 1 ? 'it' : 'them'}${options.all ? '' : ' (--all lists them)'}.`,
  );
  return lines.join('\n').trimStart();
}

export const failed = (report: Report) => report.findings.some((f) => f.severity === 'error');
