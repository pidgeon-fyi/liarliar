import { readFileSync } from 'node:fs';

import type { CodeIndex, Value } from './code.js';
import { list } from './files.js';
import { resolve } from './resolve.js';
import type { Config, Finding } from './types.js';

/**
 * Values docs may only name if the code has them: the models a doc names are models the code uses, the
 * plans it lists are plans the code sells. With a `key` group, a labelled value is held to that key:
 * "**rank** `acme/big-2`" fails when `MODEL_DEFAULTS.rank` is another model.
 */
export interface ValuesRule {
  /** What the values are, for messages: "model". */
  what: string;
  /** Docs to search (default: config.docs). */
  docs?: string[];
  /** Finds a value in a doc: a `value` group (or the first group), and optionally a `key` group. */
  pattern: RegExp;
  /** Constants whose values the code has; an object or array counts by its values. */
  from: string[];
  /** With a `key` group: every key of the `from` objects must be stated somewhere (default false). */
  complete?: boolean;
}

function flatten(v: Value | undefined): string[] {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) return v.flatMap(flatten);
  if (typeof v === 'object') return Object.values(v).flatMap(flatten);
  return [String(v)];
}

/** Fenced code blocks, which state nothing. */
const fences = (text: string) => [...text.matchAll(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm)].map((m) => [m.index, m.index + m[0].length] as const);

export function checkValues(root: string, config: Config, index: CodeIndex, docFiles: string[]): Finding[] {
  const findings: Finding[] = [];
  for (const rule of config.values ?? []) {
    const sources = rule.from.map((name) => ({ name, r: resolve(index, name) }));
    for (const { name, r } of sources) {
      if (r.kind !== 'value') findings.push({ check: 'claim', severity: 'error', file: 'liarliar.config', line: 1, message: `values "${rule.what}" reads \`${name}\`, which the code ${r.kind === 'missing' ? 'does not have' : 'gives no single value'}.`, fix: `Name a constant the code defines in values.from.` });
    }
    const values = sources.map(({ name, r }) => ({ name, value: r.kind === 'value' ? r.value : undefined }));
    const allowed = new Set(values.flatMap((v) => flatten(v.value)));
    const keyed = values.filter((v): v is { name: string; value: Record<string, Value> } => v.value !== null && typeof v.value === 'object' && !Array.isArray(v.value));
    const stated = new Set<string>();
    const pattern = new RegExp(rule.pattern.source, rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`);
    for (const file of rule.docs ? list(root, rule.docs, config.ignore) : docFiles) {
      const text = readFileSync(`${root}/${file}`, 'utf8');
      const code = fences(text);
      for (const m of text.matchAll(pattern)) {
        if (code.some(([a, b]) => m.index >= a && m.index < b)) continue;
        const value = m.groups?.value ?? m[1];
        const key = m.groups?.key;
        if (value === undefined) continue;
        const line = text.slice(0, m.index).split('\n').length;
        const home = key ? keyed.find((k) => key in k.value) : undefined;
        if (home && key) {
          stated.add(key);
          const expected = flatten(home.value[key]).join(', ');
          if (expected !== value) findings.push({ check: 'claim', severity: 'error', file, line, message: `The doc gives \`${value}\` as the ${rule.what} for **${key}**, but \`${home.name}.${key}\` is \`${expected}\`.`, fix: `Write \`${expected}\` in ${file}, or change \`${home.name}.${key}\`.` });
        } else if (!allowed.has(value)) {
          findings.push({ check: 'claim', severity: 'error', file, line, message: `The doc names \`${value}\`, a ${rule.what} the code doesn't have (${rule.from.map((n) => `\`${n}\``).join(', ')}).`, fix: `Name a ${rule.what} the code has, or say close by that it went.` });
        }
      }
    }
    if (rule.complete) {
      for (const k of keyed) {
        const missing = Object.keys(k.value).filter((key) => !stated.has(key));
        if (missing.length) findings.push({ check: 'claim', severity: 'error', file: rule.docs?.[0] ?? docFiles[0] ?? '', line: 1, message: `The docs give no ${rule.what} for ${missing.map((m) => `**${m}**`).join(', ')} (\`${k.name}\`).`, fix: `State it as the pattern for "${rule.what}" expects.` });
      }
    }
  }
  return findings;
}
