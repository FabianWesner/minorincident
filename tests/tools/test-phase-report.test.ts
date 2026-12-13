// TEST-phase bookkeeping (tools/qa/test-phase/report.ts): diverged levels, attribution, failing-test owners, summary.
import { expect, test } from 'vitest';
import { buildGraph } from '../../tools/qa/changed/graph';
import { withoutCompositionRoots } from '../../tools/qa/changed/plan';
import {
  attribute,
  bisectLevels,
  divergedLevels,
  needsMain,
  renderSummary,
  testOwners,
  vitestFailures,
  type BisectRun,
  type Lane,
  type PhaseResult,
} from '../../tools/qa/test-phase/report';

const lane = (branch: string, fingerprintLevels: string[], changed: string[] = [], merged = true): Lane => ({
  branch,
  head: 'f'.repeat(40),
  merged,
  changed,
  fingerprintLevels,
});

test('diverged levels come from DIVERGED lines and missing baseline cases', () => {
  const log = [
    '[fingerprint] DIVERGED L4 high complete: first tick 2040 (120 vs 120 samples)',
    '[fingerprint] DIVERGED L10 low retry: first tick 1',
    '[fingerprint] L9 high empty: no baseline case',
    '[fingerprint] L1 high empty: 16 samples',
  ].join('\n');
  expect(divergedLevels(log)).toEqual(['L4', 'L9', 'L10']);
});

test('attribution: single candidate direct, several candidates re-run alone, interaction, stale baseline, no reach', () => {
  const lanes = [lane('a', ['L1', 'L2']), lane('b', ['L1']), lane('c', ['L3']), lane('d', ['L1', 'L2', 'L3'], [], false)];
  // d did not merge: never a candidate.
  expect(bisectLevels(lanes, 0, ['L1', 'L3'])).toEqual(['L1']);
  expect(bisectLevels(lanes, 2, ['L1', 'L3'])).toEqual([]);
  const runs = new Map<string, BisectRun>([
    ['0', { levels: ['L1'], diverged: [] }],
    ['1', { levels: ['L1'], diverged: ['L1'] }],
  ]);
  const result = attribute(lanes, runs, ['L1', 'L3', 'L5']);
  expect(result.L1.owners).toEqual(['b']);
  expect(result.L3).toEqual({ owners: ['c'], method: 'only lane that can reach this level (not re-run)' });
  expect(result.L5.owners).toEqual([]);
  expect(needsMain(lanes, runs, ['L1', 'L3', 'L5'])).toEqual(['L5']);
  const none = new Map<string, BisectRun>([
    ['0', { levels: ['L1'], diverged: [] }],
    ['1', { levels: ['L1'], diverged: [] }],
  ]);
  expect(attribute(lanes, none, ['L1']).L1.owners).toEqual(['interaction']);
  const all = new Map<string, BisectRun>([
    ['0', { levels: ['L1'], diverged: ['L1'] }],
    ['1', { levels: ['L1'], diverged: ['L1'] }],
  ]);
  expect(needsMain(lanes, all, ['L1'])).toEqual(['L1']);
  all.set('main', { levels: ['L1'], diverged: ['L1'] });
  expect(attribute(lanes, all, ['L1']).L1.owners).toEqual(['main']);
});

test('failing tests are owned by the lanes that changed the test, a module it imports, or a level it names', () => {
  const sources = new Map([
    ['tests/engine/nav.test.ts', "import { g } from '../../src/sim/nav/NavGrid';\nloadLevel('L7');"],
    ['src/sim/nav/NavGrid.ts', ''],
    ['src/levels/L7/index.ts', ''],
  ]);
  const graph = withoutCompositionRoots(buildGraph(sources));
  const failure = { file: 'tests/engine/nav.test.ts', name: 'x', message: 'timeout' };
  const lanes = [
    lane('nav', [], ['src/sim/nav/NavGrid.ts']),
    lane('l7', [], ['src/levels/L7/index.ts']),
    lane('ui', [], ['src/ui/Hud.ts']),
  ];
  expect(testOwners(failure, lanes, graph, sources, ['L7'])).toEqual(['nav', 'l7']);
  const report = {
    testResults: [
      {
        name: '/job/tests/engine/nav.test.ts',
        assertionResults: [
          { status: 'failed', fullName: 'x', failureMessages: ['Error: timeout\n at y'] },
          { status: 'passed', fullName: 'y' },
        ],
      },
    ],
  };
  expect(vitestFailures(report, '/job')).toEqual([{ file: 'tests/engine/nav.test.ts', name: 'x', message: 'Error: timeout' }]);
  const result: PhaseResult = {
    integration: 'abc',
    steps: [{ id: 'unit', exit: 1, seconds: 10 }],
    fingerprintLevels: ['L7'],
    diverged: [],
    attribution: {},
    acceptanceLevels: [],
    failures: [failure],
  };
  const { md } = renderSummary(lanes, result, new Map([[failure, ['nav']]]));
  expect(md).toContain('| nav | ffffffff | CHECK | tests/engine/nav.test.ts › x | — |');
  expect(md).toContain('| ui | ffffffff | PASS | — | — |');
});
