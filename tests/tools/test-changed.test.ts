// npm run test:changed planner (tools/qa/changed): import graph, test selection, fingerprint reach.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { vitestEntry } from '../../tools/qa/changed/vitestEntry';
import { buildGraph, importChain, importSpecifiers } from '../../tools/qa/changed/graph';
import { fingerprintReach, levelsNamed, nameMatches, planTests, stemOf, type PlanInput } from '../../tools/qa/changed/plan';

test('import scan keeps runtime imports and drops type-only ones', () => {
  const source = [
    "import type { A } from './a';",
    "import { type B, c } from './b';",
    "export * from './c';",
    "export type { D } from './d';",
    "import './e';",
    "const f = await import('./f');",
    "import x from 'vitest';",
  ].join('\n');
  expect(importSpecifiers(source)).toEqual(['./b', './c', './e', './f', 'vitest']);
});

// A tiny repository: shared sim, two levels behind the composition root, a render module and tests.
const repo = new Map<string, string>([
  ['tools/sim-runner/fingerprint.ts', "import './load';"],
  ['tools/sim-runner/load.ts', "import '../../src/levels/install';\nimport { SimWorld } from '../../src/sim/root/SimWorld';"],
  ['src/levels/install.ts', "import { levelPackages } from './registry';"],
  ['src/levels/registry.ts', "import { one } from './L1';\nimport { two } from './L2';"],
  ['src/levels/L1/index.ts', "import { rules } from './rules';"],
  ['src/levels/L1/rules.ts', "import { pen } from '../../sim/pen/Pen';"],
  ['src/levels/L1/views/look.ts', "import { bars } from '../../../render/Bars';"],
  ['src/levels/L2/index.ts', "import { steer } from '../../sim/nav/steer';"],
  ['src/sim/root/SimWorld.ts', "import { NavGrid } from '../nav/NavGrid';"],
  ['src/sim/nav/NavGrid.ts', ''],
  ['src/sim/nav/steer.ts', "import { NavGrid } from './NavGrid';"],
  ['src/sim/pen/Pen.ts', ''],
  ['src/render/Bars.ts', ''],
  ['tests/engine/navigation.test.ts', "import { NavGrid } from '../../src/sim/nav/NavGrid';"],
  ['tests/engine/world.test.ts', "import { loadLevel } from '../../tools/sim-runner/load';\nloadLevel('L2');"],
  ['tests/levels/L1/pen.test.ts', "import { loadLevel } from '../../../tools/sim-runner/load';"],
  ['tests/engine/slow.test.ts', "import { steer } from '../../src/sim/nav/steer';"],
  ['tests/engine/replay.test.ts', "import { steer } from '../../src/sim/nav/steer';"],
  ['tests/render/bars.test.ts', "import { bars } from '../../src/render/Bars';"],
]);
const graph = buildGraph(repo);
const input = (changed: string[], extra: Partial<PlanInput> = {}): PlanInput => ({
  base: 'abc',
  changed,
  graph,
  sources: repo,
  testProjects: new Map([...repo.keys()].filter(f => f.endsWith('.test.ts')).map(f => [f, f.includes('replay') ? 'batch' : 'default'])),
  timings: { 'tests/engine/slow.test.ts': 500 },
  levels: ['L1', 'L2'],
  importLinesChanged: false,
  ...extra,
});

test('import chain explains why a test is reached', () => {
  expect(importChain(graph, 'tests/engine/world.test.ts', new Set(['src/sim/nav/NavGrid.ts']))).toEqual([
    'tests/engine/world.test.ts',
    'tools/sim-runner/load.ts',
    'src/sim/root/SimWorld.ts',
    'src/sim/nav/NavGrid.ts',
  ]);
});

test('a shared module selects its importers by relevance; batch projects and overflow go to the TEST phase', () => {
  const repoPlus = new Map([...repo, ['tests/engine/steer.test.ts', "import { steer } from '../../src/sim/nav/steer';"]]);
  const plan = planTests(
    input(['src/sim/nav/steer.ts'], {
      budgetSeconds: 60,
      sources: repoPlus,
      graph: buildGraph(repoPlus),
      testProjects: new Map([...input([]).testProjects, ['tests/engine/steer.test.ts', 'default']]),
    }),
  );
  // steer.test.ts matches the name and runs first; slow.test.ts (500 s) no longer fits; replay is a batch-project file.
  expect(plan.run.map(t => t.file)).toEqual(['tests/engine/steer.test.ts']);
  expect(plan.deferred.map(t => [t.file, t.reason.split('; ').pop()])).toEqual([
    ['tests/engine/replay.test.ts', 'project batch runs in the TEST phase'],
    ['tests/engine/slow.test.ts', 'over the 60 s budget'],
  ]);
  // Only L2's package imports steer.ts; the fingerprint runner does not reach it outside a level.
  expect(plan.fingerprintLevels.map(r => r.level)).toEqual(['L2']);
});

test('the most relevant test always runs, even when it alone exceeds the budget', () => {
  const plan = planTests(input(['tests/engine/slow.test.ts'], { budgetSeconds: 60 }));
  expect(plan.run.map(t => t.file)).toEqual(['tests/engine/slow.test.ts']);
});

test('level code reaches the tests of its level folder and the tests naming the level, never through the composition root', () => {
  const plan = planTests(input(['src/levels/L1/rules.ts']));
  expect(plan.run.map(t => t.file)).toEqual(['tests/levels/L1/pen.test.ts']);
  expect(plan.fingerprintLevels).toEqual([{ level: 'L1', reason: 'src/levels/L1/rules.ts is in the L1 simulation package' }]);
  const two = planTests(input(['src/levels/L2/index.ts']));
  expect(two.run.map(t => t.file)).toEqual(['tests/engine/world.test.ts']);
});

test('fingerprints: shared simulation reaches every level, level-only modules their level, render code none', () => {
  expect(fingerprintReach(graph, ['src/sim/nav/NavGrid.ts'], ['L1', 'L2']).map(r => r.level)).toEqual(['L1', 'L2']);
  expect(fingerprintReach(graph, ['src/sim/pen/Pen.ts'], ['L1', 'L2']).map(r => r.level)).toEqual(['L1']);
  expect(fingerprintReach(graph, ['src/levels/L1/views/look.ts', 'src/render/Bars.ts'], ['L1', 'L2'])).toEqual([]);
  expect(planTests(input(['src/render/Bars.ts'])).run.map(t => t.file)).toEqual(['tests/render/bars.test.ts']);
});

test('a hub module keeps its nearest importers within the cap and asks for the full suite', () => {
  const plan = planTests(input(['src/sim/nav/NavGrid.ts'], { maxTestsPerChange: 1 }));
  // navigation.test.ts imports NavGrid directly and matches its name; the farther importers are left to the full suite.
  expect(plan.run.map(t => t.file)).toEqual(['tests/engine/navigation.test.ts']);
  expect(plan.fullSuite.needed).toBe(true);
});

test('suite-wide files and import line changes are reported for the TEST phase', () => {
  const plan = planTests(input(['tests/setup/levels.ts'], { importLinesChanged: true }));
  expect(plan.fullSuite).toEqual({ needed: true, reason: 'tests/setup/levels.ts affects every test' });
  expect(plan.architecture.needed).toBe(true);
});

test('helpers: level names, name matches, data stems', () => {
  expect(levelsNamed("loadLevel('L10'); x = \"L3\"; `L7`; 'L11'", ['L3', 'L7', 'L10'])).toEqual(['L3', 'L7', 'L10']);
  expect(nameMatches('tests/engine/navigation.test.ts', 'src/sim/nav/NavGrid.ts')).toBe(true);
  expect(nameMatches('tests/tools/ten-run-mean.test.ts', 'tools/qa/acceptance/levels/L10/runner.ts')).toBe(false);
  expect(stemOf('public/assets/layouts/D-FAIR.layout.json')).toBe('D-FAIR');
  expect(stemOf('layouts/D-FAIR/build.py')).toBe('D-FAIR');
  expect(stemOf('tools/qa/changed/timings.json')).toBeUndefined();
});

test('acceptance outcome keeps machine failures, threat flags and open review rows apart', async () => {
  const { classifyAcceptance } = await import('../../tools/qa/accept/outcome');
  const review = { failing: [], reviewRows: [{}, {}, {}] };
  const reports = [{ level: 'L4', policies: [{ policy: 'complete', tier: 'low' }] }];
  expect(classifyAcceptance(review, reports, []).verdict).toBe('PASS');
  expect(classifyAcceptance(review, reports, []).reviewRows).toBe(3);
  expect(classifyAcceptance(review, reports, ['L4/wave/war-0:WAVE_FIRST_ATTACK_OVER_20_SECONDS']).verdict).toBe('THREAT');
  expect(classifyAcceptance({ failing: ['L4-03'] }, reports, []).verdict).toBe('FAIL');
  expect(
    classifyAcceptance(review, [{ level: 'L4', policies: [{ policy: 'complete', tier: 'low', error: 'boom' }] }], []).policyErrors,
  ).toEqual(['L4 low/complete: boom']);
});

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
/** A fake package `vitest` under <root>/node_modules. */
function fakeVitest(root: string): string {
  mkdirSync(join(root, 'node_modules', 'vitest'), { recursive: true });
  writeFileSync(join(root, 'node_modules', 'vitest', 'package.json'), '{"name":"vitest","version":"0.0.0"}');
  writeFileSync(join(root, 'node_modules', 'vitest', 'vitest.mjs'), '');
  return join(root, 'node_modules', 'vitest', 'vitest.mjs');
}

test('vitest is found from a worktree without node_modules: walking up, else in the main checkout', () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'mi-vitest-entry-')));
  tempDirs.push(base);
  // Agent worktree inside the main checkout (.claude/worktrees/x): Node's lookup walks up to the checkout's node_modules.
  const checkout = join(base, 'checkout');
  const entry = fakeVitest(checkout);
  const agent = join(checkout, '.claude', 'worktrees', 'x');
  mkdirSync(agent, { recursive: true });
  expect(vitestEntry(agent, () => undefined)).toBe(entry);
  // /tmp-style worktree outside the checkout: the main checkout of the same repository.
  const outside = join(base, 'tmp-worktree');
  mkdirSync(outside);
  expect(vitestEntry(outside, () => checkout)).toBe(entry);
  expect(() => vitestEntry(outside, () => join(base, 'nowhere'))).toThrow(/no vitest found/);
});
