// Sharded acceptance planning (tools/qa/accept/shards.ts): units, dependencies, scheduling, root comparison.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import type { FixtureReceipt } from '../../tools/qa/accept/fixtures';
import { assemblyOnly, compareRoots, partitionLevels, planShards, simulate, unitsOfLevels } from '../../tools/qa/accept/shards';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('every level gets its stages, complete after its stages, checkpoints after complete, one assembly after all', () => {
  const units = planShards(
    ['L1', 'L4'],
    level => (level === 'L1' ? ['L1/skilled/1', 'L1/passive/1'] : ['L4/skilled/1']),
    () => ['a', 'b'],
    () => [],
    {},
  );
  const byId = new Map(units.map(u => [u.id, u]));
  expect(units.map(u => u.id)).toEqual([
    'stage:L1/skilled/1',
    'stage:L1/passive/1',
    'complete:L1',
    'stationary:L1',
    'fixtures:L1:low:rest',
    'fixtures:L1:high:rest',
    'checkpoints:L1',
    'stage:L4/skilled/1',
    'complete:L4',
    'stationary:L4',
    'fixtures:L4:low:rest',
    'fixtures:L4:high:rest',
    'checkpoints:L4',
    'assemble',
  ]);
  expect(byId.get('complete:L1')!.after).toEqual(['stage:L1/skilled/1', 'stage:L1/passive/1']);
  expect(byId.get('checkpoints:L4')!.after).toEqual(['complete:L4']);
  // Fixtures follow the native receipts, as in the serial run (L6/L7 fixtures read <level>-<tier>-complete.json).
  expect(byId.get('fixtures:L1:high:rest')!.after).toEqual(['complete:L1']);
  expect(byId.get('assemble')!.after).toHaveLength(13);
  expect(byId.get('assemble')!.args).toEqual([
    '--level',
    'L1,L4',
    '--reuse',
    '--stage-cache',
    '--sharded',
    '--skip-browser',
    '--maxWorkers',
    '1',
  ]);
  expect(byId.get('stage:L1/passive/1')!.args).toContain('--stages');
  expect(byId.get('fixtures:L1:low:rest')!.args).toContain('a,b');
  // Seed extras become units the native receipt waits for.
  const seeded = planShards(
    ['L4'],
    () => ['L4/skilled/1'],
    () => [],
    () => ['complete', 'stationary'],
    {},
  );
  expect(seeded.find(u => u.id === 'complete:L4')!.after).toEqual(['stage:L4/skilled/1', 'seed:L4:complete:2', 'seed:L4:complete:3']);
  expect(seeded.find(u => u.id === 'stationary:L4')!.after).toEqual(['seed:L4:stationary:2', 'seed:L4:stationary:3']);
  expect(seeded.find(u => u.id === 'seed:L4:stationary:3')!.args).toEqual([
    '--level',
    'L4',
    '--only',
    'native',
    '--tier',
    'low',
    '--policy',
    'stationary',
    '--seed',
    '3',
    '--maxWorkers',
    '1',
  ]);
  // A measured expensive task gets its own unit; the rest stays grouped.
  const split = planShards(
    ['L1'],
    () => [],
    () => ['a', 'b', 'c'],
    () => [],
    { 'fixtures:L1:low:b': 200 },
  );
  expect(split.filter(u => u.id.startsWith('fixtures:L1:low')).map(u => [u.id, u.args.at(-3)])).toEqual([
    ['fixtures:L1:low:b', 'b'],
    ['fixtures:L1:low:rest', 'a,c'],
  ]);
});

test('scheduling respects dependencies and takes the critical path first', () => {
  const units = [
    { id: 'a', args: [], after: [], cost: 10 },
    { id: 'b', args: [], after: ['a'], cost: 10 },
    { id: 'c', args: [], after: [], cost: 5 },
    { id: 'd', args: [], after: ['b', 'c'], cost: 1 },
  ];
  const run = simulate(units, 2);
  expect(run.seconds).toBe(21);
  expect(run.order[0].id).toBe('a');
  expect(run.order.find(o => o.id === 'b')!.start).toBe(10);
  expect(simulate(units, 1).seconds).toBe(26);
});

test('comparing roots ignores receipt paths and timestamps but reports any row difference', () => {
  const root = () => {
    const dir = mkdtempSync(join(tmpdir(), 'mi-accept-cmp-'));
    dirs.push(dir);
    mkdirSync(join(dir, 'threat'));
    return dir;
  };
  const write = (dir: string, status: string) => {
    writeFileSync(
      join(dir, 'L1.json'),
      JSON.stringify({
        generatedAt: Math.random(),
        policies: [{ policy: 'complete', tier: 'low' }],
        globals: [],
        rows: [
          {
            id: 'L1-01',
            status,
            currentStatus: status,
            value: 'v',
            receipt: [join(dir, 'r.json')],
            checks: [{ clause: 'c', status, value: 1, receipt: join(dir, 'r.json') }],
          },
        ],
      }),
    );
    writeFileSync(join(dir, 'threat/audit.json'), JSON.stringify({ flags: [] }));
  };
  const [a, b] = [root(), root()];
  write(a, 'PASS');
  write(b, 'PASS');
  expect(compareRoots(a, b)).toEqual([]);
  write(b, 'FAIL');
  expect(compareRoots(a, b)).toHaveLength(1);
});

test('machines get whole levels (dependencies never cross machines), balanced by cost per slot', () => {
  const units = planShards(
    ['L1', 'L2', 'L3'],
    level => [`${level}/skilled/1`],
    () => ['a'],
    () => [],
    {
      'stage:L1/skilled/1': 900,
      'stage:L2/skilled/1': 100,
      'stage:L3/skilled/1': 100,
    },
  );
  const split = partitionLevels(['L1', 'L2', 'L3'], units, [
    { name: 'runner', slots: 3 },
    { name: 'mac', slots: 1 },
  ]);
  // L1 (1430 s) and L3 (630 s) on 3 runner slots finish at 687 s; L2 alone on the Mac slot at 630 s.
  expect(split.get('runner')).toEqual(['L1', 'L3']);
  expect(split.get('mac')).toEqual(['L2']);
  const mine = unitsOfLevels(units, new Set(split.get('mac')));
  expect(mine.every(u => u.id.includes('L2') || u.id.includes('L3'))).toBe(true);
  expect(assemblyOnly(units)).toEqual([expect.objectContaining({ id: 'assemble', after: [] })]);
});

test('fixture parts merge like the sequential run: checks in plan order, observations extended or replaced', async () => {
  const { fixtureKeys, mergeFixtureParts } = await import('../../tools/qa/accept/fixtures');
  const plan = fixtureKeys('L1');
  const part = (key: string, extra: Partial<FixtureReceipt> = {}): FixtureReceipt => ({
    version: 1,
    level: 'L1',
    tier: 'low',
    sourceHash: 's',
    fixtureHash: 'f',
    checks: [{ id: key, clause: key, value: null, target: '', status: 'PASS', tier: 'low', policy: 'controlled-fixture', receipt: 'r' }],
    errors: [],
    ...extra,
  });
  const parts = new Map(plan.map(key => [key, part(key)] as const));
  expect(mergeFixtureParts('L1', 'low', new Map([...parts].slice(1)))).toBeUndefined();
  parts.set(plan[0], part(plan[0], { observations: { a: 1 } }));
  parts.set(plan[1], part(plan[1], { observations: { b: 2 } }));
  const extended = mergeFixtureParts('L1', 'low', parts)!;
  expect(extended.checks.map(c => c.id)).toEqual([...plan]);
  expect(extended.observations).toEqual({ a: 1, b: 2 });
  parts.set(plan[1], part(plan[1], { observations: { c: 3 }, observationsReplaced: true }));
  expect(mergeFixtureParts('L1', 'low', parts)!.observations).toEqual({ c: 3 });
  expect('observationsReplaced' in mergeFixtureParts('L1', 'low', parts)!).toBe(false);
});
