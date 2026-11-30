import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { check, type Config } from '../src/index.js';

const fixture = new URL('./fixtures/shop', import.meta.url).pathname;

/** The shop as a git repo with main, and a branch to change it on. */
function repo(): { root: string; git: (...args: string[]) => string } {
  const root = mkdtempSync(join(tmpdir(), 'liarliar-owners-'));
  cpSync(fixture, root, { recursive: true });
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'empty');
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'shop');
  git('checkout', '-q', '-b', 'change');
  return { root, git: (...args) => git('-c', 'user.name=t', '-c', 'user.email=t@t', ...args) };
}

const config = (root: string): Config => ({ root, docs: ['docs/**/*.md'], code: ['src/**/*.ts'], owners: { code: ['src/**/*.ts'], except: ['src/time.ts'], base: 'main' } });
const owners = async (root: string) => (await check(config(root))).findings.filter((f) => f.check === 'owner').map((f) => f.message);

describe('docs that own the code', () => {
  it('fails an owned file no doc names or points to', async () => {
    const { root, git } = repo();
    writeFileSync(join(root, 'src/orders/refunds.ts'), 'export const REFUND_DAYS = 30;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'refunds');
    expect(await owners(root)).toContain('src/orders/refunds.ts has no doc that names it.');
  });

  it('fails a change whose doc did not change, unless each commit says why', async () => {
    const { root, git } = repo();
    appendFileSync(join(root, 'src/orders/send.ts'), '// tidy\n');
    git('commit', '-q', '-am', 'tidy');
    expect(await owners(root)).toEqual(['src/orders/send.ts changed but docs/orders.md did not.']);
    git('commit', '-q', '--amend', '-m', 'tidy\n\nDocs-unchanged: a comment only');
    expect(await owners(root)).toEqual([]);
  });

  it('passes a change that changes its doc too', async () => {
    const { root, git } = repo();
    appendFileSync(join(root, 'src/orders/send.ts'), '// tidy\n');
    appendFileSync(join(root, 'docs/orders.md'), '\nMore.\n');
    git('commit', '-q', '-am', 'tidy with doc');
    expect(await owners(root)).toEqual([]);
  });
});
