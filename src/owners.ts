import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';

import { list, matches } from './files.js';
import type { Config, Finding } from './types.js';

/**
 * Which doc owns which code, inferred: a doc owns a file it names (its path, its last two parts, or its bare
 * name when that isn't generic) and a file owns up to a doc it points to in a comment. Then:
 * - every owned file has a doc (requireDoc);
 * - a branch that changes an owned file changes one of its docs too, unless every commit that changed the file
 *   says why not in a trailer: `Docs-unchanged: <reason>`.
 */

const GENERIC = /^(index|route|page|types|layout|main|mod|__init__)\.\w+$/;
const TESTS = ['**/*.test.*', '**/*.spec.*', '**/__tests__/**', 'test/**', 'tests/**'];

/** The ways a doc names a file: its path, any tail of it two parts or longer, its bare name unless generic, and any aliases. */
export function namesOf(file: string, aliases?: (file: string) => string[]): string[] {
  const parts = file.split('/');
  const bare = basename(file);
  const tails = parts.slice(0, -1).map((_, i) => parts.slice(i).join('/'));
  return [...new Set([...tails, ...(GENERIC.test(bare) ? [] : [bare]), ...(aliases?.(file) ?? [])].filter((n) => n.length > 0))];
}

/** Does a doc's text name this file? As code, a link, or a path in a list. */
function names(text: string, name: string): boolean {
  const e = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:\`|\\(|/|\\s)${e}(?:\`|\\)|,|:|\\s|$)`, 'm').test(text) || text.includes(`\`${name}`);
}

export function docsOf(file: string, root: string, docs: { path: string; text: string }[], aliases?: (file: string) => string[]): string[] {
  const own = existsSync(`${root}/${file}`) ? readFileSync(`${root}/${file}`, 'utf8') : '';
  const pointed = docs.filter((d) => own.includes(d.path)).map((d) => d.path);
  const named = docs.filter((d) => namesOf(file, aliases).some((n) => names(d.text, n))).map((d) => d.path);
  return [...new Set([...pointed, ...named])];
}

export function checkOwners(root: string, config: Config, docFiles: string[]): Finding[] {
  const o = config.owners;
  if (!o) return [];
  const except = [...(o.except ?? []), ...TESTS];
  const trailer = o.trailer ?? 'Docs-unchanged';
  const docs = (o.docs ? list(root, o.docs, config.ignore) : docFiles).map((path) => ({ path, text: readFileSync(`${root}/${path}`, 'utf8') }));
  const owned = list(root, o.code, config.ignore).filter((f) => !matches(f, except));
  const findings: Finding[] = [];

  if (o.requireDoc !== false) {
    for (const f of owned) {
      if (docsOf(f, root, docs, o.aliases).length) continue;
      findings.push({ check: 'owner', severity: 'error', file: f, line: 1, message: `${f} has no doc that names it.`, fix: `Name it in the doc for its area (\`${basename(f)}\`), or point to that doc in its header comment; if no doc would say anything about it, add it to owners.except.` });
    }
  }

  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  let base: string;
  try {
    base = git('merge-base', 'HEAD', o.base ?? 'origin/main');
  } catch {
    return findings; // no base branch here (a shallow checkout): nothing to compare
  }
  if (!base) return findings;
  const changed = git('diff', '--name-only', '--diff-filter=AMR', base).split('\n').filter(Boolean);
  const touched = new Set(changed);
  // A trailer speaks for its own commit; a file is excused only when every commit that changed it says why.
  const unexcused = new Set<string>();
  const pattern = new RegExp(`^${trailer}:\\s*\\S`, 'm');
  for (const sha of git('rev-list', `${base}..HEAD`).split('\n').filter(Boolean)) {
    if (pattern.test(git('log', '-1', '--format=%B', sha))) continue;
    for (const f of git('diff-tree', '--no-commit-id', '--name-only', '-r', sha).split('\n').filter(Boolean)) unexcused.add(f);
  }
  // Uncommitted changes have no trailer yet.
  for (const f of git('diff', '--name-only', 'HEAD').split('\n').filter(Boolean)) {
    unexcused.add(f);
    touched.add(f);
  }
  const ownedSet = new Set(owned);
  for (const f of [...touched].filter((f) => ownedSet.has(f) && unexcused.has(f))) {
    const own = docsOf(f, root, docs, o.aliases);
    if (!own.length || own.some((d) => touched.has(d))) continue;
    findings.push({ check: 'owner', severity: 'error', file: f, line: 1, message: `${f} changed but ${own.join(' or ')} did not.`, fix: `Update ${own.join(' or ')} in this branch, or end each commit that changed ${f} with a trailer "${trailer}: <why>".` });
  }
  return findings;
}
