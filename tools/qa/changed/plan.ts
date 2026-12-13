/**
 * Test plan for a change set (pure): which Vitest files to run now, which go to the TEST phase, which fingerprint
 * levels and acceptance rows the change can reach. Used by tools/qa/test-changed.ts and tools/qa/test-phase.sh.
 *
 * Rules (each selected item carries its reason):
 * - a changed test file runs itself;
 * - a changed module selects the tests that import it (shortest import chain shown). Level packages are reached through
 *   the composition root (src/levels/install.ts → registry.ts), which every world-building test loads, so the graph does
 *   not walk through that root: level code selects the tests under tests/levels/LN and the tests that name 'LN';
 * - a broad change (a hub module many tests import) keeps the nearest importers and name-matched tests within the cap;
 *   the rest is the full suite of the TEST phase;
 * - fingerprints: files under src/levels/LN reach LN; files the fingerprint runner reaches without entering a level
 *   package reach every level; files only a level package imports reach that level; everything else reaches none.
 */
import { closure, importChain, type Graph } from './graph';

export type Project = { name: string; include: string[]; exclude: string[] };
/** priority: 0 changed test, 1 name match, 2 direct importer or level folder, n import chain length (lower runs first). */
export type TestChoice = { file: string; project: string; seconds: number; reason: string; priority: number };
export type Plan = {
  base: string;
  changed: string[];
  run: TestChoice[];
  deferred: TestChoice[];
  architecture: { needed: boolean; reason: string };
  fullSuite: { needed: boolean; reason: string };
  fingerprintLevels: { level: string; reason: string }[];
  /** Acceptance rows run only for the fingerprint levels whose hashes actually change (or when listed by the lane). */
  acceptanceCandidates: string[];
  notes: string[];
};

export type PlanInput = {
  base: string;
  changed: string[];
  graph: Graph;
  sources: ReadonlyMap<string, string>;
  /** Every test file Vitest knows, with its project (`none` = matched by no project). */
  testProjects: ReadonlyMap<string, string>;
  /** Runner seconds per test file from the last full run; unknown files count `defaultSeconds`. */
  timings: Readonly<Record<string, number>>;
  levels: readonly string[];
  /** True when the diff adds or removes an import/export-from line (architecture guards see the import graph). */
  importLinesChanged: boolean;
  /** Estimated seconds that may run now (the rest is deferred); also caps a broad change. */
  budgetSeconds?: number;
  maxTestsPerChange?: number;
  defaultSeconds?: number;
};

export const compositionRoots = new Set(['src/levels/install.ts', 'src/levels/registry.ts']);
const fingerprintEntry = 'tools/sim-runner/fingerprint.ts';
/** Projects that never run per change: batch replays real levels for minutes, nightly is the long bot. */
const deferredProjects = new Set(['batch', 'nightly']);
const suiteWide = [/^tests\/setup\//, /^vitest\.config\.ts$/, /^package(-lock)?\.json$/, /^tsconfig[^/]*\.json$/];

export const levelOf = (file: string): string | undefined => /^src\/levels\/(L\d+)\//.exec(file)?.[1];
const isTest = (file: string) => /\.test\.ts$/.test(file);
const isCode = (file: string) => /\.(ts|tsx|mts|js|mjs)$/.test(file);

/** Graph without edges out of the composition roots: a test reaches level code only by naming the level. */
export function withoutCompositionRoots(graph: Graph): Graph {
  return { deps: new Map([...graph.deps].map(([file, deps]) => [file, compositionRoots.has(file) ? [] : deps])) };
}

/** Level ids a source names as string literals ('L7', "L10", `L3`). */
export function levelsNamed(source: string, levels: readonly string[]): string[] {
  const named = new Set<string>();
  for (const match of source.matchAll(/['"`](L\d+)['"`]/g)) if (levels.includes(match[1])) named.add(match[1]);
  return levels.filter(level => named.has(level));
}

/** Lower-case word tokens of a path (camelCase and separators split), three letters or more. */
export function tokens(path: string): string[] {
  return path
    .replace(/\.(test\.)?[a-z]+$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(token => token.length >= 3 && !['src', 'sim', 'tests', 'tools', 'engine', 'shared', 'index', 'test'].includes(token));
}

/** A test whose own name has a word starting with a word of the changed module's name ("navigation" ~ NavGrid's "nav"). */
export function nameMatches(test: string, changed: string): boolean {
  const mine = tokens(test.split('/').pop()!),
    theirs = tokens(changed.split('/').pop()!).filter(token => !commonWords.has(token));
  return mine.some(a => theirs.some(b => a.startsWith(b)));
}
const commonWords = new Set([
  'level',
  'levels',
  'data',
  'types',
  'type',
  'state',
  'system',
  'systems',
  'utils',
  'util',
  'helpers',
  'config',
  'runner',
  'world',
]);

/** Data and asset files (layouts, public/, assets/) are reached through the code that names their stem. */
export function stemOf(file: string): string | undefined {
  const layout = /^layouts\/([^/]+)\//.exec(file)?.[1];
  if (layout) return layout;
  if (!/^(public|assets)\//.test(file)) return undefined;
  const name = file
    .split('/')
    .pop()!
    .replace(/(\.layout)?\.[a-z0-9]+$/i, '');
  return name.length >= 4 ? name : undefined;
}

/** True when a source names the stem as a whole path/string segment ('D-FAIR', "assets/x/stem.glb"). */
export const namesStem = (source: string, stem: string): boolean =>
  new RegExp(`['"\`/]${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[.'"\`/]`).test(source);

export function planTests(input: PlanInput): Plan {
  const budget = input.budgetSeconds ?? 120,
    cap = input.maxTestsPerChange ?? 12,
    fallback = input.defaultSeconds ?? 5;
  const graph = withoutCompositionRoots(input.graph);
  const tests = [...input.testProjects.keys()].filter(file => input.testProjects.get(file) !== 'none');
  const seconds = (file: string) => input.timings[file] ?? fallback;
  // file -> reason and priority (0 changed test, 1 name match, 2 direct importer / level folder, n = import chain length).
  const picks = new Map<string, { reason: string; priority: number }>();
  const notes: string[] = [];
  const pick = (file: string, reason: string, priority: number) => {
    const prior = picks.get(file);
    if (!prior || prior.priority > priority) picks.set(file, { reason, priority });
  };
  let fullSuite = { needed: false, reason: 'no suite-wide file changed and no broad change exceeded the cap' };

  // Non-code files stand for the code files that name them.
  const effective = new Map<string, string>();
  const fingerprintLevels = () => fingerprintReach(input.graph, [...effective.keys()], input.levels);
  for (const file of input.changed) {
    if (isCode(file) || file.endsWith('.json')) effective.set(file, file);
    if (isCode(file)) continue;
    const stem = stemOf(file);
    if (!stem) continue;
    for (const [code, source] of input.sources)
      if (isCode(code) && !isTest(code) && namesStem(source, stem)) effective.set(code, `${code} (names ${stem} of ${file})`);
  }

  for (const file of input.changed) {
    if (suiteWide.some(pattern => pattern.test(file))) fullSuite = { needed: true, reason: `${file} affects every test` };
  }
  for (const [file, label] of effective) {
    if (isTest(file) && input.testProjects.has(file)) {
      pick(file, 'changed test file', 0);
      continue;
    }
    const level = levelOf(file);
    if (level) {
      const levelTests = tests
        .filter(
          test => test.startsWith(`tests/levels/${level}/`) || levelsNamed(input.sources.get(test) ?? '', input.levels).includes(level),
        )
        .map(test => ({ test, named: levelsNamed(input.sources.get(test) ?? '', input.levels).length || 1 }))
        // Most specific first: the level's own folder, then tests naming fewest levels, then cheapest.
        .sort(
          (a, b) =>
            Number(!a.test.startsWith('tests/levels/')) - Number(!b.test.startsWith('tests/levels/')) ||
            a.named - b.named ||
            seconds(a.test) - seconds(b.test),
        );
      const kept = levelTests.slice(0, cap);
      for (const { test, named } of kept)
        pick(
          test,
          test.startsWith(`tests/levels/${level}/`)
            ? `level folder of ${label}`
            : `names '${level}' (${named} level${named > 1 ? 's' : ''}) for ${label}`,
          test.startsWith(`tests/levels/${level}/`) ? 2 : 2 + named,
        );
      if (levelTests.length > cap) {
        fullSuite = { needed: true, reason: `${label}: ${levelTests.length} tests load ${level}, ${cap} most specific run now` };
      }
    }
    const target = new Set([file]);
    const reached = tests
      .map(test => ({ test, chain: importChain(graph, test, target) }))
      .filter((row): row is { test: string; chain: string[] } => !!row.chain && row.test !== file)
      .sort(
        (a, b) =>
          Number(!nameMatches(a.test, file)) - Number(!nameMatches(b.test, file)) ||
          a.chain.length - b.chain.length ||
          seconds(a.test) - seconds(b.test),
      );
    if (!reached.length) continue;
    // Always the direct importers and name matches; then whole distance tiers while they fit the cap.
    const kept = reached.filter(row => row.chain.length <= 2 || nameMatches(row.test, file));
    for (const depth of [...new Set(reached.map(row => row.chain.length))].sort((a, b) => a - b)) {
      const tier = reached.filter(row => row.chain.length === depth && !kept.includes(row));
      if (kept.length + tier.length > cap) break;
      kept.push(...tier);
    }
    for (const row of kept)
      pick(
        row.test,
        `imports ${label}${row.chain.length > 2 ? ` via ${row.chain.slice(1, -1).join(' → ')}` : ''}${nameMatches(row.test, file) ? ' (name match)' : ''}`,
        nameMatches(row.test, file) ? 1 : row.chain.length,
      );
    if (kept.length < reached.length) {
      fullSuite = { needed: true, reason: `${label} is imported by ${reached.length} tests; the ${kept.length} nearest run now` };
    }
  }

  // Budget: most relevant first (then cheapest) within the time budget; batch/nightly projects and the overflow go to the
  // TEST phase.
  const chosen = [...picks]
    .map(([file, { reason, priority }]) => ({ file, reason, priority, project: input.testProjects.get(file)!, seconds: seconds(file) }))
    .sort((a, b) => a.priority - b.priority || a.seconds - b.seconds || a.file.localeCompare(b.file));
  const run: TestChoice[] = [],
    deferred: TestChoice[] = [];
  let spent = 0;
  for (const choice of chosen) {
    if (deferredProjects.has(choice.project) || choice.project.startsWith('architecture'))
      deferred.push({ ...choice, reason: `${choice.reason}; project ${choice.project} runs in the TEST phase` });
    else if (spent + choice.seconds > budget && run.length)
      deferred.push({ ...choice, reason: `${choice.reason}; over the ${budget} s budget` });
    else {
      run.push(choice);
      spent += choice.seconds;
    }
  }
  if (input.changed.some(file => file.startsWith('tests/shared/architecture/'))) notes.push('architecture guard files changed');
  const reach = fingerprintLevels();

  return {
    base: input.base,
    changed: input.changed,
    run,
    deferred,
    architecture: input.importLinesChanged
      ? { needed: true, reason: 'an import/export-from line changed (architecture guards read the import graph)' }
      : { needed: false, reason: 'no import line changed' },
    fullSuite,
    fingerprintLevels: reach,
    acceptanceCandidates: reach.map(row => row.level),
    notes,
  };
}

/** Levels whose fingerprints a set of changed files can move, with the reason per level. */
export function fingerprintReach(graph: Graph, changed: readonly string[], levels: readonly string[]): { level: string; reason: string }[] {
  const inLevel = (file: string) => levelOf(file) !== undefined || compositionRoots.has(file);
  const shared = closure(graph, [fingerprintEntry], inLevel);
  const reasons = new Map<string, string>();
  const allReason = changed.find(file => shared.has(file) && !inLevel(file));
  if (allReason) for (const level of levels) reasons.set(level, `${allReason} is shared simulation code (reached by ${fingerprintEntry})`);
  for (const level of levels) {
    if (reasons.has(level)) continue;
    // The level's simulation package is what src/levels/LN/index.ts reaches; its views/ are render-only.
    const reach = closure(
      graph,
      [`src/levels/${level}/index.ts`],
      file => (levelOf(file) !== undefined && levelOf(file) !== level) || compositionRoots.has(file),
    );
    const own = changed.find(file => levelOf(file) === level && reach.has(file));
    if (own) reasons.set(level, `${own} is in the ${level} simulation package`);
    const via = own ? undefined : changed.find(file => reach.has(file));
    if (via) reasons.set(level, `${via} is imported by the ${level} simulation package`);
  }
  return levels.filter(level => reasons.has(level)).map(level => ({ level, reason: reasons.get(level)! }));
}
