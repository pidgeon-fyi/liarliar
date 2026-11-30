import { readFileSync } from 'node:fs';

import ts from 'typescript';

/**
 * What the code says: every top-level constant in TypeScript and JavaScript, evaluated without running
 * anything, and every environment variable with the default the code falls back to.
 */

export type Value = number | string | boolean | null | Value[] | { [key: string]: Value };

export interface Definition {
  name: string;
  file: string;
  line: number;
  /** Exported from its module: when a name is defined twice, the exported one is the one docs mean. */
  exported?: boolean;
  /** undefined when the value can't be worked out from the source alone. */
  value: Value | undefined;
}

export interface CodeIndex {
  /** Constants by name; a name defined in several files has several entries. */
  constants: Map<string, Definition[]>;
  /** Environment variables by name, with each default the code gives it (undefined: read with no default). */
  env: Map<string, Definition[]>;
  /** Every identifier-like word in the code, for "is this name still anywhere". */
  words: Set<string>;
}

/** process.env.X, unresolved: the default after `??` or `||` is what counts. */
const ENV = Symbol('env');
type Evaluated = Value | undefined | typeof ENV;

interface Module {
  file: string;
  source: ts.SourceFile;
  /** Top-level const initialisers by name. */
  locals: Map<string, ts.Expression>;
  /** Top-level consts this module exports. */
  exports: Set<string>;
  /** Local name → the name it was imported as. */
  imports: Map<string, string>;
}

const lineOf = (source: ts.SourceFile, node: ts.Node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

function parse(file: string, text: string): Module {
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : file.endsWith('.ts') || file.endsWith('.mts') ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const locals = new Map<string, ts.Expression>();
  const exports = new Set<string>();
  const imports = new Map<string, string>();
  for (const statement of source.statements) {
    if (ts.isVariableStatement(statement) && statement.declarationList.flags & ts.NodeFlags.Const) {
      const exported = statement.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword) ?? false;
      for (const d of statement.declarationList.declarations) {
        if (!ts.isIdentifier(d.name) || !d.initializer) continue;
        locals.set(d.name.text, d.initializer);
        if (exported) exports.add(d.name.text);
      }
    }
    if (ts.isImportDeclaration(statement) && statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)) {
      for (const e of statement.importClause.namedBindings.elements) imports.set(e.name.text, (e.propertyName ?? e.name).text);
    }
  }
  return { file, source, locals, imports, exports };
}

/** The env variable an expression reads, through Number(), .trim(), ?.trim(), parseInt() and the like. */
function envRead(node: ts.Expression): string | undefined {
  let n: ts.Expression = node;
  for (;;) {
    if (ts.isParenthesizedExpression(n) || ts.isNonNullExpression(n) || ts.isAsExpression(n)) n = n.expression;
    else if (ts.isCallExpression(n) && n.arguments.length >= 1 && ts.isIdentifier(n.expression) && /^(Number|parseInt|parseFloat|String|Boolean)$/.test(n.expression.text)) n = n.arguments[0]!;
    else if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && /^(trim|toLowerCase|toUpperCase)$/.test(n.expression.name.text)) n = n.expression.expression;
    else break;
  }
  if (ts.isPropertyAccessExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'env' && ts.isIdentifier(n.expression.expression) && n.expression.expression.text === 'process') return n.name.text;
  if (ts.isElementAccessExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'env' && ts.isStringLiteral(n.argumentExpression)) return n.argumentExpression.text;
  return undefined;
}

const MATH: Record<string, (...a: number[]) => number> = { round: Math.round, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max, abs: Math.abs };

export function indexCode(files: string[], root: string): CodeIndex {
  const modules = files.map((file) => parse(file, readFileSync(`${root}/${file}`, 'utf8')));
  const byName = new Map<string, Module[]>();
  for (const m of modules) for (const name of m.locals.keys()) byName.set(name, [...(byName.get(name) ?? []), m]);

  const memo = new Map<string, Evaluated>();
  const busy = new Set<string>();

  /** A name as seen from a module: its own const, or what it imports, found by its original name wherever it is unique. */
  function lookup(name: string, from: Module): Evaluated {
    if (from.locals.has(name)) return constant(from, name);
    const original = from.imports.get(name);
    const homes = original ? byName.get(original) : undefined;
    if (!original || !homes) return undefined;
    const values = homes.map((h) => constant(h, original));
    const first = values[0];
    return values.every((v) => JSON.stringify(v) === JSON.stringify(first)) ? first : undefined;
  }

  function constant(m: Module, name: string): Evaluated {
    const key = `${m.file}#${name}`;
    if (memo.has(key)) return memo.get(key);
    if (busy.has(key)) return undefined;
    busy.add(key);
    const value = evaluate(m.locals.get(name)!, m);
    busy.delete(key);
    memo.set(key, value);
    return value;
  }

  function evaluate(node: ts.Expression, m: Module): Evaluated {
    if (ts.isNumericLiteral(node)) return Number(node.text.replace(/_/g, ''));
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (node.kind === ts.SyntaxKind.NullKeyword) return null;
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node) || ts.isTypeAssertionExpression(node)) return evaluate(node.expression, m);
    if (envRead(node)) return ENV;
    if (ts.isIdentifier(node)) return lookup(node.text, m);
    if (ts.isPrefixUnaryExpression(node)) {
      const v = evaluate(node.operand, m);
      if (typeof v !== 'number') return undefined;
      return node.operator === ts.SyntaxKind.MinusToken ? -v : node.operator === ts.SyntaxKind.PlusToken ? v : undefined;
    }
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      const left = evaluate(node.left, m);
      if (op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.BarBarToken) return left === ENV || left === undefined ? evaluate(node.right, m) : left;
      const right = evaluate(node.right, m);
      if (op === ts.SyntaxKind.PlusToken && (typeof left === 'string' || typeof right === 'string') && left !== ENV && right !== ENV && left !== undefined && right !== undefined) return `${String(left)}${String(right)}`;
      if (typeof left !== 'number' || typeof right !== 'number') return undefined;
      switch (op) {
        case ts.SyntaxKind.PlusToken: return left + right;
        case ts.SyntaxKind.MinusToken: return left - right;
        case ts.SyntaxKind.AsteriskToken: return left * right;
        case ts.SyntaxKind.SlashToken: return left / right;
        case ts.SyntaxKind.PercentToken: return left % right;
        case ts.SyntaxKind.AsteriskAsteriskToken: return left ** right;
        default: return undefined;
      }
    }
    if (ts.isObjectLiteralExpression(node)) {
      const out: Record<string, Value> = {};
      for (const p of node.properties) {
        const key = p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) || ts.isNumericLiteral(p.name)) ? p.name.text : undefined;
        if (!key) continue;
        const v = ts.isPropertyAssignment(p) ? evaluate(p.initializer, m) : ts.isShorthandPropertyAssignment(p) ? lookup(key, m) : undefined;
        if (v !== undefined && v !== ENV) out[key] = v;
      }
      return out;
    }
    if (ts.isArrayLiteralExpression(node)) {
      const out: Value[] = [];
      for (const e of node.elements) {
        const v = evaluate(e, m);
        if (v === undefined || v === ENV) return undefined;
        out.push(v);
      }
      return out;
    }
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const key = ts.isPropertyAccessExpression(node) ? node.name.text : ts.isStringLiteral(node.argumentExpression) || ts.isNumericLiteral(node.argumentExpression) ? node.argumentExpression.text : undefined;
      const target = evaluate(node.expression, m);
      if (key === 'length' && (typeof target === 'string' || Array.isArray(target))) return target.length;
      if (key === undefined || target === null || typeof target !== 'object') return undefined;
      return (target as Record<string, Value>)[key];
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const args = node.arguments.map((a) => evaluate(a, m));
      if (args.some((a) => a === ENV)) return ENV;
      if (ts.isIdentifier(callee) && args.length >= 1) {
        const [a] = args;
        if (callee.text === 'Number' && (typeof a === 'string' || typeof a === 'number')) return Number(a);
        if (callee.text === 'parseInt' && typeof a === 'string') return Number.parseInt(a, 10);
        if (callee.text === 'parseFloat' && typeof a === 'string') return Number.parseFloat(a);
        if (callee.text === 'String' && a !== undefined) return String(a);
      }
      if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)) {
        const fn = MATH[callee.name.text];
        if (callee.expression.text === 'Math' && fn && args.every((a) => typeof a === 'number')) return fn(...(args as number[]));
        if (callee.expression.text === 'Object' && callee.name.text === 'freeze') return args[0];
      }
      return undefined;
    }
    return undefined;
  }

  const constants = new Map<string, Definition[]>();
  const env = new Map<string, Definition[]>();
  const words = new Set<string>();
  const add = (map: Map<string, Definition[]>, d: Definition) => {
    const known = map.get(d.name) ?? [];
    // `process.env.X?.trim()` reads X once, though two expressions name it.
    const twin = known.findIndex((k) => k.file === d.file && k.line === d.line);
    if (twin >= 0) {
      if (known[twin]!.value === undefined) known[twin] = d;
      return;
    }
    map.set(d.name, [...known, d]);
  };

  for (const m of modules) {
    for (const [name, init] of m.locals) {
      const v = constant(m, name);
      add(constants, { name, file: m.file, line: lineOf(m.source, init), exported: m.exports.has(name), value: v === ENV ? undefined : v });
    }
    const visit = (node: ts.Node) => {
      if (ts.isIdentifier(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) for (const w of node.text.split(/[^\w$]+/)) if (w) words.add(w);
      if (ts.isExpression(node)) {
        const name = envRead(node);
        const parent = node.parent;
        if (name && !(parent && ts.isExpression(parent) && envRead(parent) === name)) {
          // Climb to the ?? or || this read falls back through, if any.
          let outer: ts.Node = node;
          while (outer.parent && (ts.isCallExpression(outer.parent) || ts.isParenthesizedExpression(outer.parent) || ts.isPropertyAccessExpression(outer.parent) || ts.isAsExpression(outer.parent))) outer = outer.parent;
          const fallback = outer.parent && ts.isBinaryExpression(outer.parent) && outer.parent.left === outer && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(outer.parent.operatorToken.kind) ? evaluate(outer.parent.right, m) : undefined;
          add(env, { name, file: m.file, line: lineOf(m.source, node), value: fallback === ENV ? undefined : fallback });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(m.source);
  }
  return { constants, env, words };
}

/** Adds plain words from files that aren't TypeScript (SQL, YAML, JSON, TOML) to the index's word list. */
export function indexWords(index: CodeIndex, files: string[], root: string): void {
  for (const file of files) for (const w of readFileSync(`${root}/${file}`, 'utf8').split(/[^\w$]+/)) if (w) index.words.add(w);
}
