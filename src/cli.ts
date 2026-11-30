#!/usr/bin/env node
import { existsSync, writeFileSync } from 'node:fs';

import { check, suggest } from './check.js';
import { loadConfig } from './config.js';
import { failed, format } from './report.js';

const HELP = `liarliar: docs that can't lie about the code.

  liarliar check [--all] [--json] [--config <file>]   check every claim, name, owner and generated text
  liarliar write [--config <file>]                    write generated regions and files from the code
  liarliar suggest [--json] [--config <file>]         list numbers the docs state without their constant, and which it may be
  liarliar init                                       write a starting liarliar.config.ts
`;

const STARTER = `import { defineConfig, envExample } from 'liarliar';

export default defineConfig({
  // Markdown whose numbers and names are held to the code.
  docs: ['README.md', 'docs/**/*.md'],
  // Code whose constants and env defaults are the truth.
  code: ['src/**/*.{ts,tsx,js,mjs}'],
  // Other files whose names count as "still in the code".
  words: ['**/*.sql', '*.json', '*.{yml,yaml,toml}'],
  // Uncomment to make each source file's doc change with it:
  // owners: { code: ['src/**/*.ts'], except: [] },
  // Uncomment to write .env.example from the code:
  // files: { '.env.example': envExample() },
});
`;

async function main(argv: string[]): Promise<number> {
  const [command = 'check', ...rest] = argv;
  const flag = (name: string) => rest.includes(name);
  const value = (name: string) => {
    const i = rest.indexOf(name);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  if (command === 'help' || flag('--help') || flag('-h')) {
    process.stdout.write(HELP);
    return 0;
  }
  if (command === 'init') {
    if (existsSync('liarliar.config.ts')) {
      process.stderr.write('liarliar.config.ts already exists.\n');
      return 1;
    }
    writeFileSync('liarliar.config.ts', STARTER);
    process.stdout.write('Wrote liarliar.config.ts. Run `liarliar check`.\n');
    return 0;
  }
  if (command === 'suggest') {
    const found = suggest(await loadConfig(value('--config')));
    if (flag('--json')) process.stdout.write(`${JSON.stringify(found, null, 2)}\n`);
    else {
      for (const s of found) process.stdout.write(`${s.file}:${s.line} "${s.said}" may be ${s.names.map((n) => `\`${n.name}\` (${n.where})`).join(' or ')}\n    → write "${s.edit}", so liarliar holds it\n`);
      process.stdout.write(`${found.length} number${found.length === 1 ? '' : 's'} stated without the constant ${found.length === 1 ? 'it comes' : 'they come'} from.\n`);
    }
    return 0;
  }
  if (command !== 'check' && command !== 'write') {
    process.stderr.write(HELP);
    return 2;
  }
  const config = await loadConfig(value('--config'));
  const report = await check(config, { write: command === 'write' });
  if (flag('--json')) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else process.stdout.write(`${format(report, { all: flag('--all') })}\n`);
  return failed(report) ? 1 : 0;
}

// exitCode, not exit(): exit() can cut off output still flushing to a pipe.
main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`liarliar: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 2;
  },
);
