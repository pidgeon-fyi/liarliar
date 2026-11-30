export { check, suggest } from './check.js';
export type { Suggestion } from './suggest.js';
export { loadConfig } from './config.js';
export { envExample } from './generated.js';
export { format, failed } from './report.js';
export type { Config, Context, Finding, Generator, Report } from './types.js';
export type { CodeIndex, Definition, Value } from './code.js';
export type { ValuesRule } from './values.js';

import type { Config } from './types.js';

/** Types a config file: `export default defineConfig({ docs: [...], code: [...] })`. */
export const defineConfig = (config: Config): Config => config;
