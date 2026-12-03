// Package import graph of src/: every relative value import (static, re-export or dynamic) between files, folded
// into packages. A package is a top-level folder of src (src/render, src/levels, ...), except inside src/sim where
// each subfolder is its own package (src/sim/ai, src/sim/world, ...). Root files (Game.ts, main.ts) form `root`.
// Type-only imports (`import type`, `export type`, or every specifier marked `type`) are erased by the compiler and
// do not count. Used by tests/shared/architecture.test.ts and for manual inspection (`npx tsx tests/helpers/packageGraph.ts`).
import ts from 'typescript';

import { existsSync, readdirSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { architectureProgram } from './architectureProgram';

// Resolve TypeScript's predicates once for the hot tree walks.
const {
  SyntaxKind,
  forEachChild,
  isCallExpression,
  isExportDeclaration,
  isImportDeclaration,
  isImportTypeNode,
  isLiteralTypeNode,
  isNamedExports,
  isNamedImports,
  isStringLiteral,
} = ts;

export interface ImportEdge {
  from: string;
  to: string;
  line: number;
  /** Erased by the compiler: `import type`, all-`type` specifiers, `export type` or an `import('…').T` type. */
  typeOnly: boolean;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory()
      ? sourceFiles(`${dir}/${entry.name}`)
      : /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')
        ? [`${dir}/${entry.name}`]
        : [],
  );
}

/** Package of a repo-relative path, e.g. `src/sim/nav/NavGrid.ts` → `sim/nav`, `src/render/x.ts` → `render`, `tests/a.ts` → `tests`. */
export function packageOf(path: string): string {
  const parts = path.split('/');
  if (parts[0] !== 'src') return parts[0];
  if (parts.length === 2) return 'root';
  if (parts[1] === 'sim' && parts.length > 3) return `sim/${parts[2]}`;
  return parts[1];
}

function typeOnly(node: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (isExportDeclaration(node)) {
    if (node.isTypeOnly) return true;
    const clause = node.exportClause;
    return !!clause && isNamedExports(clause) && clause.elements.length > 0 && clause.elements.every(e => e.isTypeOnly);
  }
  const clause = node.importClause;
  if (!clause) return false; // side-effect import
  if (clause.isTypeOnly) return true;
  if (clause.name) return false;
  const named = clause.namedBindings;
  return !!named && isNamedImports(named) && named.elements.length > 0 && named.elements.every(e => e.isTypeOnly);
}

function resolveTarget(file: string, spec: string): string | undefined {
  const base = resolve(dirname(file), spec.replace(/\.js$/, ''));
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`])
    if (existsSync(candidate) && /\.(tsx?|json)$/.test(candidate)) return candidate;
  return undefined;
}

function fileImports(root: string, file: string, program: ts.Program): ImportEdge[] {
  const source = program.getSourceFile(resolve(file));
  if (!source) throw new Error(`Architecture program does not contain ${file}`);
  const edges: ImportEdge[] = [];
  const add = (node: ts.Node, spec: string, typeOnly = false): void => {
    if (!spec.startsWith('.')) return;
    const target = resolveTarget(file, spec);
    if (!target) return;
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    edges.push({ from: relative(root, file), to: relative(root, target), line, typeOnly });
  };
  const walk = (node: ts.Node): void => {
    if ((isImportDeclaration(node) || isExportDeclaration(node)) && node.moduleSpecifier && isStringLiteral(node.moduleSpecifier)) {
      add(node, node.moduleSpecifier.text, typeOnly(node));
    } else if (isCallExpression(node) && node.expression.kind === SyntaxKind.ImportKeyword && isStringLiteral(node.arguments[0])) {
      add(node, node.arguments[0].text);
    } else if (isImportTypeNode(node) && isLiteralTypeNode(node.argument) && isStringLiteral(node.argument.literal)) {
      add(node, node.argument.literal.text, true);
    }
    forEachChild(node, walk);
  };
  walk(source);
  return edges;
}

/** Every import edge from a file under src/ (targets may lie outside src, e.g. tests/); type-only edges on request. */
export function srcImportEdges(root = process.cwd(), types = false): ImportEdge[] {
  const files = sourceFiles(resolve(root, 'src'));
  const program = architectureProgram(root, files);
  return files.flatMap(file => fileImports(root, file, program)).filter(edge => types || !edge.typeOnly);
}

/** Forbidden package dependencies, including type-only sim-to-view edges. */
export function forbiddenImportEdges(edges: ImportEdge[]): ImportEdge[] {
  const forbidden: [RegExp, RegExp, 'all' | 'value'][] = [
    [/^sim\//, /^(render|ui|audio)$/, 'all'],
    [/^data$/, /^sim\//, 'value'],
    [/./, /^tests$/, 'value'],
  ];
  return edges.filter(edge => {
    const from = packageOf(edge.from),
      to = packageOf(edge.to);
    return forbidden.some(([a, b, kind]) => a.test(from) && b.test(to) && (kind === 'all' || !edge.typeOnly));
  });
}

/** Package graph: `from → to → edges`, self-edges dropped. */
export function packageGraph(edges: ImportEdge[]): Map<string, Map<string, ImportEdge[]>> {
  const graph = new Map<string, Map<string, ImportEdge[]>>();
  for (const edge of edges) {
    const from = packageOf(edge.from);
    const to = packageOf(edge.to);
    if (from === to) continue;
    const out = graph.get(from) ?? new Map<string, ImportEdge[]>();
    graph.set(from, out);
    out.set(to, [...(out.get(to) ?? []), edge]);
  }
  return graph;
}

/** Strongly connected components with more than one package (Tarjan). */
export function packageCycles(graph: Map<string, Map<string, ImportEdge[]>>): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components: string[][] = [];
  const connect = (node: string): void => {
    index.set(node, index.size);
    low.set(node, index.get(node)!);
    stack.push(node);
    onStack.add(node);
    for (const next of graph.get(node)?.keys() ?? []) {
      if (!index.has(next)) {
        connect(next);
        low.set(node, Math.min(low.get(node)!, low.get(next)!));
      } else if (onStack.has(next)) low.set(node, Math.min(low.get(node)!, index.get(next)!));
    }
    if (low.get(node) !== index.get(node)) return;
    const component: string[] = [];
    let member: string;
    do {
      member = stack.pop()!;
      onStack.delete(member);
      component.push(member);
    } while (member !== node);
    if (component.length > 1) components.push(component.sort());
  };
  for (const node of graph.keys()) if (!index.has(node)) connect(node);
  return components;
}

/** Edges inside one cycle, as readable lines (`sim/ai → sim/steering: src/sim/ai/x.ts:3 → src/sim/steering/y.ts`). */
export function describeCycle(graph: Map<string, Map<string, ImportEdge[]>>, component: string[]): string[] {
  const members = new Set(component);
  const lines: string[] = [];
  for (const from of component)
    for (const [to, edges] of graph.get(from) ?? [])
      if (members.has(to)) for (const e of edges) lines.push(`${from} → ${to}: ${e.from}:${e.line} → ${e.to}`);
  return lines;
}

if (process.argv[1]?.endsWith('packageGraph.ts')) {
  const graph = packageGraph(srcImportEdges(process.cwd(), process.argv.includes('--types')));
  const cycles = packageCycles(graph);
  for (const cycle of cycles) {
    console.log(`cycle (${cycle.length}): ${cycle.join(', ')}`);
    for (const line of describeCycle(graph, cycle)) console.log(`  ${line}`);
  }
  console.log(`${cycles.length} cycle(s)`);
}
