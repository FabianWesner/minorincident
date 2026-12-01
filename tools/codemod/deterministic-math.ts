/**
 * Codemod: replaces host transcendental math (Math.sin/cos/tan/atan/atan2/asin/acos/hypot/exp/log/pow and `**` with an
 * exponent other than the literal 2) in simulation-feeding code with src/core/deterministicMath.ts, and renames the old
 * deterministicSin/Cos/Atan2/AngleDelta imports to the short names. Idempotent.
 *   npx tsx tools/codemod/deterministic-math.ts [--check]   (--check: list remaining sites, exit 1 if any)
 * Scope = the ESLint `determinism/no-host-math` file set (eslint.config.js).
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(dirname(new URL(import.meta.url).pathname), '../..');
const target = join(root, 'src/core/deterministicMath.ts');
const roots = ['src/sim', 'src/levels', 'src/core', 'src/data', 'src/content', 'src/physics', 'src/debug/bot', 'tools/sim-runner'];
const excluded = (f: string) => /\/views\//.test(f) || f.endsWith('src/levels/views.ts') || f === target;

const mapped: Record<string, string> = {
  sin: 'dSin',
  cos: 'dCos',
  tan: 'dTan',
  atan: 'dAtan',
  atan2: 'dAtan2',
  asin: 'dAsin',
  acos: 'dAcos',
  exp: 'dExp',
  log: 'dLog',
  pow: 'dPow',
};
const renamed: Record<string, string> = {
  deterministicSin: 'dSin',
  deterministicCos: 'dCos',
  deterministicAtan2: 'dAtan2',
  deterministicAngleDelta: 'dAngleDelta',
};

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') && !excluded(path) ? [path] : [];
  });

type Edit = { start: number; end: number; text: string };
const problems: string[] = [];

/** One pass: outermost matches only (nested ones are caught by the next pass on the rewritten text). */
function pass(file: ts.SourceFile, used: Set<string>): Edit[] {
  const edits: Edit[] = [];
  const text = (n: ts.Node) => n.getText(file);
  const where = (n: ts.Node) => `${relative(root, file.fileName)}:${file.getLineAndCharacterOfPosition(n.getStart(file)).line + 1}`;
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Math') {
      const fn = node.name.text,
        call = ts.isCallExpression(node.parent) && node.parent.expression === node ? node.parent : undefined;
      if (fn === 'hypot' && call) {
        const n = call.arguments.length;
        if (call.arguments.some(ts.isSpreadElement) || (n !== 2 && n !== 3)) problems.push(`${where(node)} Math.hypot with ${n} arguments`);
        else {
          const name = n === 2 ? 'dHypot' : 'dHypot3';
          used.add(name);
          edits.push({ start: node.getStart(file), end: node.end, text: name });
        }
        return;
      }
      if (fn in mapped) {
        if (!call) problems.push(`${where(node)} Math.${fn} used as a value`);
        else {
          used.add(mapped[fn]);
          edits.push({ start: node.getStart(file), end: node.end, text: mapped[fn] });
        }
        return;
      }
    }
    if (ts.isIdentifier(node) && node.text in renamed && !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)) {
      used.add(renamed[node.text]);
      edits.push({ start: node.getStart(file), end: node.end, text: renamed[node.text] });
      return;
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AsteriskAsteriskToken) {
      const right = node.right;
      if (ts.isNumericLiteral(right) && right.text === '2') return ts.forEachChild(node, visit);
      if (ts.isNumericLiteral(right) && Number(right.text) === 0.5)
        edits.push({ start: node.getStart(file), end: node.end, text: `Math.sqrt(${text(node.left)})` });
      else {
        used.add('dPow');
        edits.push({ start: node.getStart(file), end: node.end, text: `dPow(${text(node.left)}, ${text(right)})` });
      }
      return;
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AsteriskAsteriskEqualsToken)
      problems.push(`${where(node)} **= needs a manual rewrite`);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return edits;
}

/** Rewrites the deterministicMath import of a file to exactly the names it uses (keeps `x as y` aliases). */
function fixImport(path: string, source: string, used: Set<string>): string {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  let spec = relative(dirname(path), target).replace(/\.ts$/, '');
  if (!spec.startsWith('.')) spec = './' + spec;
  const existing = file.statements.find(
    (s): s is ts.ImportDeclaration =>
      ts.isImportDeclaration(s) &&
      ts.isStringLiteral(s.moduleSpecifier) &&
      /(^|\/)core\/deterministicMath$|^\.\/deterministicMath$/.test(s.moduleSpecifier.text),
  );
  const names = new Map<string, string>();
  const bindings = existing?.importClause?.namedBindings;
  if (bindings && ts.isNamedImports(bindings))
    for (const el of bindings.elements) {
      const name = el.propertyName?.text ?? el.name.text,
        now = renamed[name] ?? name;
      names.set(now, el.propertyName ? `${now} as ${el.name.text}` : now);
    }
  for (const name of used) if (![...names.keys()].includes(name)) names.set(name, name);
  if (!names.size) return source;
  const line = `import { ${[...names.values()].join(', ')} } from '${existing && ts.isStringLiteral(existing.moduleSpecifier) ? existing.moduleSpecifier.text : spec}';`;
  if (existing) return source.slice(0, existing.getStart(file)) + line + source.slice(existing.end);
  const imports = file.statements.filter(ts.isImportDeclaration);
  const at = imports.length ? imports[imports.length - 1].end : 0;
  return imports.length ? source.slice(0, at) + '\n' + line + source.slice(at) : line + '\n\n' + source.slice(at);
}

const check = process.argv.includes('--check');
let changed = 0,
  sites = 0;
for (const path of roots.flatMap(r => files(join(root, r)))) {
  let source = readFileSync(path, 'utf8');
  const original = source,
    used = new Set<string>();
  for (;;) {
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
    const edits = pass(file, used).sort((a, b) => b.start - a.start);
    if (!edits.length) break;
    sites += edits.length;
    if (check) {
      for (const e of edits)
        problems.push(
          `${relative(root, path)}:${file.getLineAndCharacterOfPosition(e.start).line + 1} ${source.slice(e.start, e.end).slice(0, 60)}`,
        );
      break;
    }
    for (const e of edits) source = source.slice(0, e.start) + e.text + source.slice(e.end);
  }
  if (!check && source !== original) {
    writeFileSync(path, fixImport(path, source, used));
    changed++;
  }
}
console.log(`${check ? 'remaining' : 'replaced'} ${sites} sites${check ? '' : ` in ${changed} files`}`);
for (const p of problems) console.log(p);
if (check && (sites || problems.length)) process.exit(1);
