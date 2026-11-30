import { describe, expect, it } from 'vitest';

import { check } from '../src/index.js';
import { quantities } from '../src/numbers.js';

const root = new URL('./fixtures/shop', import.meta.url).pathname;

describe('quantities', () => {
  it('reads numbers as prose writes them', () => {
    const q = (text: string) => quantities(text).map((x) => [x.value, x.unit, x.approx]);
    expect(q('kept 14 days')).toEqual([[14, 'day', false]]);
    expect(q('for fifteen minutes')).toEqual([[15, 'min', false]]);
    expect(q('a 15-minute hold')).toEqual([[15, 'min', false]]);
    expect(q('within an hour')).toEqual([[1, 'h', false]]);
    expect(q('from 21:00 until 07:30')).toEqual([[21, 'clock', false], [7.5, 'clock', false]]);
    expect(q('$5 a day, 70% of it')).toEqual([[5, 'money', false], [70, 'percent', false]]);
    expect(q('£250k, $10M, €1.5 million')).toEqual([[250_000, 'money', false], [10_000_000, 'money', false], [1_500_000, 'money', false]]);
    expect(q('or one whose notes')).toEqual([]);
    expect(q('at 08:30, not 08:00')).toEqual([[8.5, 'clock', false]]);
    expect(q('8 million characters, 1,000 rows')).toEqual([[8e6, null, false], [1000, null, false]]);
    expect(q('about 960 emails')).toEqual([[960, null, true]]);
  });
});

describe('a doc held to its code', async () => {
  const report = await check({ root, docs: ['docs/orders.md'], code: ['src/**/*.ts'] });
  const of = (check: string, severity = 'error') => report.findings.filter((f) => f.check === check && f.severity === severity);

  it('passes every number that matches, in the unit its name gives', () => {
    // CART_KEPT_DAYS, HOLD_MS, RETRY_AFTER_MS, RETRIES, OPEN_FROM_HOUR, DISCOUNT, DAILY_USD, BATCH, RULE.days
    expect(report.claims.passed).toBe(11); // and the table: MAX_ITEMS, SEND_TIMEOUT_S
  });

  it('fails a number the code no longer holds, with the fix', () => {
    const errors = of('claim').filter((f) => !f.message.startsWith('The table')).map((f) => [f.line, f.message, f.fix]);
    expect(errors).toEqual([
      [7, 'The doc says "50" for `MAX_ITEMS`, but src/orders/limits.ts:7 makes it 40.', 'Change "50" to "40" in docs/orders.md, or change `MAX_ITEMS` in src/orders/limits.ts.'],
      [10, 'The doc says "0.9" for `RULE.sure`, but src/orders/limits.ts:12 makes it 0.85.', 'Change "0.9" to "0.85" in docs/orders.md, or change `RULE.sure` in src/orders/limits.ts.'],
    ]);
  });

  it('holds a table of defaults to the code', () => {
    expect(of('claim').filter((f) => f.message.startsWith('The table')).map((f) => [f.line, f.message])).toEqual([
      [24, 'The table gives `eu-central` for `SHOP_REGION`, but src/orders/limits.ts:13 falls back to `eu-west`.'],
    ]);
  });

  it('leaves a loosely stated number unchecked', () => {
    expect(of('claim', 'info').map((f) => f.message)).toContain('`SEND_TIMEOUT_S` follows "45 seconds", which the doc gives as approximate.');
  });

  it('fails a name the code dropped, unless the doc says so', () => {
    expect(of('name').map((f) => f.message)).toEqual(['`LEGACY_LIMIT` is not in the code any more.']);
  });

  it('ignores code blocks and dates', () => {
    expect(report.findings.filter((f) => f.line >= 15 && f.line <= 19)).toEqual([]);
  });
});
