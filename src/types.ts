import type { CodeIndex } from './code.js';
import type { ValuesRule } from './values.js';

export type Check = 'claim' | 'name' | 'owner' | 'generated';

export interface Finding {
  check: Check;
  /** error fails the check; warning is shown but passes; info is only listed with --all. */
  severity: 'error' | 'warning' | 'info';
  file: string;
  line: number;
  /** What is wrong, in one sentence. */
  message: string;
  /** What to do about it, in one sentence an agent can act on. */
  fix: string;
}

export interface Context {
  root: string;
  index: CodeIndex;
}

/** Writes a generated region or file from the code. */
export type Generator = (context: Context) => string | Promise<string>;

export interface Config {
  /** The repository's root; defaults to the config file's folder or the working directory. */
  root?: string;
  /** Markdown files whose claims are held to the code. */
  docs: string[];
  /** TypeScript and JavaScript files whose constants and env defaults are the truth. */
  code: string[];
  /** Other files (SQL, YAML, JSON, TOML, .env.example) whose words count as names the code still has. */
  words?: string[];
  /** Globs left out of every list above. node_modules is always left out. */
  ignore?: string[];
  names?: {
    /** Names a doc may give that the code doesn't have: set by a vendor, a platform or CI. */
    allow?: string[];
    /** Words that, near a name, say it was deliberately dropped ("removed", "renamed"). */
    gone?: RegExp;
  };
  /** Values the docs may name only if the code has them, such as model names (see ValuesRule). */
  values?: ValuesRule[];
  tables?: {
    /** Table columns whose quoted values are held to the code (default: headed Default, Without, Value or Fallback). */
    column?: RegExp;
  };
  owners?: {
    /** The docs that own code (default: config.docs). */
    docs?: string[];
    /** The code that must have an owning doc, and whose changes must change it. */
    code: string[];
    /** Other names a doc may use for a file, such as a route's URL path for its handler. */
    aliases?: (file: string) => string[];
    /** Files with nothing a doc would say: helpers, clients, formatting. */
    except?: string[];
    /** The commit trailer that excuses a commit from changing a doc (default "Docs-unchanged"). */
    trailer?: string;
    /** The branch changes are compared with (default "origin/main"). */
    base?: string;
    /** Fail when an owned file has no doc at all (default true). */
    requireDoc?: boolean;
  };
  /** Regions inside docs, by name: <!-- liarliar:generate NAME --> … <!-- liarliar:end -->. */
  generate?: Record<string, Generator>;
  /** Whole files written from the code, by path. */
  files?: Record<string, Generator>;
}

export interface Report {
  findings: Finding[];
  /** Claims found and how many were checked, for "how much of the docs is held to the code". */
  claims: { bound: number; passed: number; unbound: number };
}
