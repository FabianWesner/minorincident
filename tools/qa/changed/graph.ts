/**
 * Static runtime import graph of the repository (src, tools, tests), used by `npm run test:changed` and the TEST-phase
 * driver to pick the tests and fingerprint levels a change can reach. Pure functions over file contents; no TypeScript
 * program, so a whole-repo scan takes well under a second. Type-only imports are ignored: Vitest and the simulation never
 * execute them.
 */
import { dirname, join, normalize } from 'node:path';

export type Graph = { deps: ReadonlyMap<string, readonly string[]> };

const typeOnlyImport = /^\s*(?:import|export)\s+type\s/;
const specifierPatterns = [
  // import x from '...'; import { a } from '...'; export * from '...'; export { a } from '...'
  /^\s*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/gm,
  // import '...'  (side-effect import)
  /^\s*import\s*['"]([^'"]+)['"]/gm,
  // import('...')  (dynamic import with a literal)
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

/** Runtime module specifiers of one source file, in source order, without duplicates. */
export function importSpecifiers(source: string): string[] {
  const found = new Map<number, string>();
  for (const pattern of specifierPatterns) {
    for (const match of source.matchAll(pattern)) {
      if (typeOnlyImport.test(match[0])) continue;
      found.set(match.index, match[1]);
    }
  }
  return [...new Set([...found.entries()].sort((a, b) => a[0] - b[0]).map(([, spec]) => spec))];
}

const extensions = ['', '.ts', '.tsx', '.mts', '.js', '.mjs', '.json', '/index.ts', '/index.js'];

/** Repository-relative path of a relative specifier, or undefined for packages and files outside the scanned set. */
export function resolveSpecifier(from: string, spec: string, has: (path: string) => boolean): string | undefined {
  if (!spec.startsWith('.')) return undefined;
  const base = normalize(join(dirname(from), spec.split('?')[0]));
  const candidates = /\.(m?js)$/.test(base)
    ? [base.replace(/\.(m?)js$/, '.$1ts'), ...extensions.map(ext => base + ext)]
    : extensions.map(ext => base + ext);
  return candidates.find(has);
}

export function buildGraph(sources: ReadonlyMap<string, string>): Graph {
  const has = (path: string) => sources.has(path);
  const deps = new Map<string, string[]>();
  for (const [file, source] of sources) {
    const out: string[] = [];
    for (const spec of importSpecifiers(source)) {
      const target = resolveSpecifier(file, spec, has);
      if (target && target !== file && !out.includes(target)) out.push(target);
    }
    deps.set(file, out);
  }
  return { deps };
}

/** Every file reachable from the roots (roots included). `stop(file)` files are included but not expanded. */
export function closure(graph: Graph, roots: Iterable<string>, stop: (file: string) => boolean = () => false): Set<string> {
  const seen = new Set<string>();
  const pending = [...roots];
  while (pending.length) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (stop(file)) continue;
    for (const next of graph.deps.get(file) ?? []) if (!seen.has(next)) pending.push(next);
  }
  return seen;
}

/** Shortest import chain from `from` to any of `targets` (both ends included), or undefined when unreachable. */
export function importChain(graph: Graph, from: string, targets: ReadonlySet<string>): string[] | undefined {
  const parent = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const file = queue[i];
    if (targets.has(file)) {
      const chain: string[] = [];
      for (let at: string | null = file; at !== null; at = parent.get(at)!) chain.unshift(at);
      return chain;
    }
    for (const next of graph.deps.get(file) ?? []) {
      if (parent.has(next)) continue;
      parent.set(next, file);
      queue.push(next);
    }
  }
  return undefined;
}
