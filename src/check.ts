import { existsSync } from 'node:fs';
import { join, resolve as resolvePath } from 'node:path';

import { checkClaims } from './claims.js';
import { indexCode, indexWords, type CodeIndex } from './code.js';
import { list } from './files.js';
import { checkGenerated } from './generated.js';
import { readDoc } from './markdown.js';
import { checkNames, DEFAULT_GONE } from './names.js';
import { checkOwners } from './owners.js';
import { suggestFor, type Suggestion } from './suggest.js';
import { checkTables } from './tables.js';
import { checkValues } from './values.js';
import type { Config, Report } from './types.js';

const CODE = /\.(m|c)?[jt]sx?$/;

/** The repository as a config describes it: its root, its docs and what its code holds. */
function load(config: Config): { root: string; docFiles: string[]; index: CodeIndex } {
  const root = resolvePath(config.root ?? process.cwd());
  const ignore = ['**/*.d.ts', 'dist/**', '.next/**', ...(config.ignore ?? [])];
  const codeFiles = list(root, config.code, ignore).filter((f) => CODE.test(f));
  const docFiles = list(root, config.docs, config.ignore).filter((f) => existsSync(join(root, f)));
  const index = indexCode(codeFiles, root);
  indexWords(index, list(root, config.words ?? [], config.ignore), root);
  return { root, docFiles, index };
}

/** Every check on a repository: claims, names, owners and generated text. With write, generated text is written instead of checked. */
export async function check(config: Config, options: { write?: boolean } = {}): Promise<Report> {
  const { root, docFiles, index } = load(config);
  const generated = await checkGenerated({ root, index }, config, docFiles, options.write ?? false);
  const report: Report = { findings: [...generated], claims: { bound: 0, passed: 0, unbound: 0 } };
  const allow = new Set(config.names?.allow ?? []);
  const gone = config.names?.gone ?? DEFAULT_GONE;
  for (const file of docFiles) {
    const doc = readDoc(file, root);
    const claims = checkClaims(doc, index);
    const tables = checkTables(doc, index, config.tables?.column);
    report.findings.push(...claims.findings, ...tables.findings, ...checkNames(doc, index, allow, gone));
    report.claims.bound += claims.bound + tables.bound;
    report.claims.passed += claims.passed + tables.passed;
    report.claims.unbound += claims.unbound;
  }
  report.findings.push(...checkValues(root, config, index, docFiles));
  report.findings.push(...checkOwners(root, config, docFiles));
  return report;
}

/** Numbers the docs state without their constant's name, each with the constants it may be. */
export function suggest(config: Config): Suggestion[] {
  const { root, docFiles, index } = load(config);
  return docFiles.flatMap((file) => suggestFor(readDoc(file, root), index));
}
