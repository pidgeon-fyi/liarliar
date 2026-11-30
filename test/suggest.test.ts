import { describe, expect, it } from 'vitest';

import { suggest } from '../src/index.js';

const root = new URL('./fixtures/shop', import.meta.url).pathname;

describe('suggest', () => {
  it('finds a number stated without its constant, by value, unit and the words of its name', () => {
    const found = suggest({ root, docs: ['docs/refunds.md'], code: ['src/**/*.ts'] });
    expect(found.map((s) => [s.line, s.said, s.names.map((n) => n.name), s.edit])).toEqual([
      // REFUND_WAIT_DAYS, not PAGE_SIZE: same value, but the unit and "refund … wait" say which.
      [3, '30 days', ['REFUND_WAIT_DAYS'], '30 days (`REFUND_WAIT_DAYS`)'],
      // Half of PAGE_SIZE is in "30 orders a page", and the doc names its file; "three people" matches no name.
      [4, '30', ['PAGE_SIZE'], '30 (`PAGE_SIZE`)'],
    ]);
  });

  it('leaves alone a number that already has its name', () => {
    expect(suggest({ root, docs: ['docs/orders.md'], code: ['src/**/*.ts'] }).filter((s) => s.names.some((n) => n.name === 'CART_KEPT_DAYS'))).toEqual([]);
  });
});
