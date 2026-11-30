import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { check, envExample, type Config } from '../src/index.js';

const fixture = new URL('./fixtures/shop', import.meta.url).pathname;

function copy(): string {
  const root = mkdtempSync(join(tmpdir(), 'liarliar-'));
  cpSync(fixture, root, { recursive: true });
  return root;
}

const config = (root: string): Config => ({
  root,
  docs: ['docs/env.md'],
  code: ['src/**/*.ts'],
  generate: { 'env-table': ({ index }) => [...index.env.keys()].sort().map((n) => `- \`${n}\``).join('\n') },
  files: { '.env.example': envExample({ header: '# Values live elsewhere.' }) },
});

describe('text written from the code', () => {
  it('fails while a region or file is stale, and passes once written', async () => {
    const root = copy();
    const before = await check(config(root));
    expect(before.findings.filter((f) => f.severity !== 'info').map((f) => [f.file, f.message])).toEqual([
      ['docs/env.md', 'The "env-table" region no longer matches the code.'],
      ['.env.example', '.env.example is missing.'],
    ]);
    await check(config(root), { write: true });
    expect((await check(config(root))).findings.filter((f) => f.severity !== 'info')).toEqual([]);
    expect(readFileSync(join(root, '.env.example'), 'utf8')).toBe('# Values live elsewhere.\nMAIL_KEY=\nMAX_ITEMS=\nSEND_TIMEOUT_S=\nSHOP_REGION=\n');
    expect(readFileSync(join(root, 'docs/env.md'), 'utf8')).toContain('<!-- liarliar:generate env-table -->\n- `MAIL_KEY`\n- `MAX_ITEMS`\n- `SEND_TIMEOUT_S`\n- `SHOP_REGION`\n<!-- liarliar:end -->');
  });
});
