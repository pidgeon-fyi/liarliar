# liarliar

Docs that can't lie about the code, even with ten agents editing it.

When several people and coding agents change one repository, its docs fall behind. A limit goes from 14 days
to 21 and the doc still says 14. A constant is renamed and the doc names the old one. The next agent reads the
doc, believes it, and builds on it. liarliar fails your build when that happens, in about a second, and says how
to fix each one.

```bash
npx liarliar init      # writes liarliar.config.ts
npx liarliar check     # every failure, with its fix
```

No model is involved. Every check reads your source without running it, and gives the same answer every time,
offline.

## What it looks like

[`examples/shop`](examples/shop) is a small shop whose code moved on while its docs didn't:

```
$ npx liarliar check
Numbers the docs state
  ✗ docs/orders.md:3 The doc says "14 days" for `CART_KEPT_DAYS`, but src/orders/limits.ts:4 makes it 21 days.
      → Change "14 days" to "21 days" in docs/orders.md, or change `CART_KEPT_DAYS` in src/orders/limits.ts.
  ✗ docs/orders.md:4 The doc says "50" for `MAX_ITEMS`, but src/orders/limits.ts:8 makes it 40.
      → Change "50" to "40" in docs/orders.md, or change `MAX_ITEMS` in src/orders/limits.ts.
  ✗ docs/models.md:3 The doc gives `acme/big-1` as the model for **rank**, but `MODEL_DEFAULTS.rank` is `acme/big-2`.
      → Write `acme/big-2` in docs/models.md, or change `MODEL_DEFAULTS.rank`.

Names the docs give
  ✗ docs/orders.md:7 `ORDER_WINDOW_MS` is not in the code any more.
      → Rename it in docs/orders.md as the code did, or say close by that it was removed; if a platform sets it, add it to names.allow.

✗ liarliar: 4 errors, 0 warnings. 4 of 6 stated numbers match the code; 1 more mention of a constant has no number beside it (--all lists them).
```

## The one convention

A number written beside a code name is a claim about that name:

```markdown
A cart is kept 14 days after its last change (`CART_KEPT_DAYS`).
Orders go out in batches of `BATCH` (12).
The shop is open from 09:00 until 21:00 (`OPEN_FROM`, `OPEN_UNTIL`).
```

liarliar finds `CART_KEPT_DAYS` in your code, works out its value (`21`, `15 * MINUTE`,
`Number(process.env.X ?? 40)`), takes its unit from its name, and compares. It reads numbers as people write
them: "fifteen minutes", "a 15-minute hold", "£250k", "$10M", "4 MB", "70%", "07:30". Units come from suffixes:
`_MS`, `_S`, `_MIN`, `_HOURS`, `_DAYS`, `_WEEKS`, `_USD`/`_GBP`/`_EUR`, `_KB`/`_MB`/`_GB`, and `_HOUR`, `_FROM`,
`_UNTIL` for a time of day.

A number without a name beside it isn't checked. `liarliar suggest` finds those (see below).

## What it checks

- **Numbers the docs state**, as above. So that it never cries wolf, it leaves alone anything it isn't sure of:
  loose numbers ("about 45 seconds"), ruled-out ones ("08:30, not 08:00"), a name used inside a sentence
  ("under `DAILY_USD`") rather than beside its number, a pronoun "one", and a name the code defines twice with
  different values, unless the doc names the file it means.
- **Defaults in tables.** A row that names code in its first cell and gives a quoted value under a column
  headed Default, Without, Value or Fallback is held to the constant or to the env variable's fallback.
- **Names the docs give.** A `SCREAMING_CASE` name in backticks that no longer appears anywhere in the code
  fails, unless its sentence says it went ("renamed", "removed", "no longer").
- **Values the docs may name.** You say which: models, plans, regions. Docs may name only values the code has,
  and a labelled one is held to its key: "**rank** `acme/big-1`" fails when `MODEL_DEFAULTS.rank` is
  `acme/big-2`.
- **Docs that own the code** (optional). A doc owns each file it names, by path or name, and each file that
  points to it. A branch that changes an owned file must change one of its docs, or say why in every commit
  that changed it: `Docs-unchanged: <reason>`.
- **Text written from the code.** A region in a doc (`<!-- liarliar:generate NAME -->` …
  `<!-- liarliar:end -->`) or a whole file, such as `.env.example`, is written by a function you give it.
  `liarliar check` fails when it is stale; `liarliar write` writes it again.

## Configuration

```ts
// liarliar.config.ts
import { defineConfig, envExample } from 'liarliar';

export default defineConfig({
  docs: ['README.md', 'docs/**/*.md'],
  code: ['src/**/*.{ts,tsx}'],
  // Other files whose names count as "still in the code".
  words: ['**/*.sql', '.github/**/*.yml'],
  names: { allow: ['VERCEL_ENV'] },
  values: [
    { what: 'model', pattern: /`(acme\/[\w.-]+)`/, from: ['MODEL_DEFAULTS'] },
    { what: 'model', pattern: /\*\*(?<key>\w+)\*\* `(?<value>[^`]+)`/, from: ['MODEL_DEFAULTS'], complete: true },
  ],
  owners: { code: ['src/lib/**/*.ts'], except: ['src/lib/utils.ts'] },
  generate: { 'plans-table': ({ index }) => '| Plan | Price |\n| --- | --- |\n…' },
  files: { '.env.example': envExample({ from: ['src/**'] }) },
});
```

A config may import your own code (tsconfig `paths` work), to write a region from it.

## In CI

Run `npx liarliar check` as a step; it exits 1 on an error. The owners check compares your branch with
`origin/main`, so fetch the history (`fetch-depth: 0` on GitHub Actions). Or call it from your test runner:

```ts
import { check, format } from 'liarliar';
import config from '../liarliar.config';

it('docs hold to the code', async () => {
  const report = await check(config);
  expect(report.findings.filter((f) => f.severity === 'error'), format(report)).toEqual([]);
});
```

Every failure carries its fix in one sentence, so an agent can act on it without reading this page.

## Suggest

```
$ npx liarliar suggest
docs/refunds.md:3 "30 days" may be `REFUND_WAIT_DAYS` (src/orders/limits.ts:14)
    → write "30 days (`REFUND_WAIT_DAYS`)", so liarliar holds it
1 number stated without the constant it comes from.
```

It matches by value, unit and the words of the constant's name, and ranks constants from files the doc names
first. A suggestion is a guess to accept or ignore; nothing fails because of one.

## Limits

- TypeScript and JavaScript only. Constants are read without running anything: literals, arithmetic, other
  constants, objects, arrays and `process.env.X ?? default`. A value computed at run time isn't known.
- Markdown only.
- A claim must sit beside its name. "Everything from the last four days", where four is twice a constant, isn't
  checked.

## Compared with

Swimm links docs to code snippets in the IDE. docdrift hashes the code a doc is linked to and flags the doc
when that code changes. Vale checks style. liarliar checks whether a doc's sentence is still true.

Built at [Pidgeon](https://pidgeon.fyi), where it replaced the hand-written tests that held its docs to its
code one regex at a time. Apache-2.0.
