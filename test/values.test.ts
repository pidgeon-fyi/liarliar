import { describe, expect, it } from 'vitest';

import { check } from '../src/index.js';

const root = new URL('./fixtures/shop', import.meta.url).pathname;

describe('values the docs may name', () => {
  it('fails a value the code lacks, a labelled value under the wrong key, and an unstated key', async () => {
    const report = await check({
      root,
      docs: ['docs/models.md'],
      code: ['src/**/*.ts'],
      values: [
        { what: 'model', pattern: /`(acme\/[\w.-]+)`/, from: ['MODEL_DEFAULTS', 'EMBED'] },
        { what: 'model', pattern: /\*\*(?<key>\w+)\*\* `(?<value>[^`]+)`/, from: ['MODEL_DEFAULTS'], complete: true },
      ],
    });
    expect(report.findings.filter((f) => f.severity === 'error').map((f) => [f.line, f.message])).toEqual([
      [5, "The doc names `acme/big-1`, a model the code doesn't have (`MODEL_DEFAULTS`, `EMBED`)."],
      [6, "The doc names `acme/old-0`, a model the code doesn't have (`MODEL_DEFAULTS`, `EMBED`)."],
      [5, 'The doc gives `acme/big-1` as the model for **rank**, but `MODEL_DEFAULTS.rank` is `acme/big-2`.'],
    ]);
  });
});
