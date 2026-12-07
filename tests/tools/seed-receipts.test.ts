import { expect, test } from 'vitest';
import type { NativeReceipt } from '../../tools/qa/accept/probe';
import { addFollowerSeeds } from '../../tools/qa/acceptance/levels/followerSeeds';
import { followerPaceVerdict } from '../../tools/qa/threat/followerPace';

const receipt = (seed: number, slow = false) => ({
  seed, run: { completed: true }, error: null,
  observation: { corgi: { ids: [] } },
  threat: { phases: [{ key: 'step/walk', followerSpeeds: [
    { id: 1, samples: 12, median: slow ? 3 : 4 },
    { id: 2, samples: 12, median: 4 },
    { id: 3, samples: 12, median: 4 },
  ] }] },
}) as unknown as NativeReceipt;

for (const [passing, expected] of [[3, true], [2, true], [1, false]] as const)
  test(`full receipts supply ${passing} of three pace votes without replay`, async () => {
    const base = receipt(1, passing < 1);
    base.seedReceipts = [receipt(2, passing < 2), receipt(3, passing < 3)];
    await addFollowerSeeds(base);
    expect(followerPaceVerdict(base.followerPaceSeeds!).pass).toBe(expected);
  });

test('a missing full seed remains unmeasured', async () => {
  const base = receipt(1);
  base.seedReceipts = [];
  await addFollowerSeeds(base);
  expect(followerPaceVerdict(base.followerPaceSeeds!).pass).toBeUndefined();
});

import { evaluateReceipt } from '../../tools/qa/acceptance/levels/L5/evaluateSeeds';
import type { Clause } from '../../tools/qa/accept/evaluate';

for (const [statuses, expected] of [
  [['PASS', 'PASS', 'PASS'], 'PASS'],
  [['PASS', 'PASS', 'NOT CHECKED'], 'PASS'],
  [['PASS', 'NOT CHECKED', 'NOT CHECKED'], 'NOT CHECKED'],
] as const)
  test(`waiting bounds ${statuses.join('/')} preserve inconclusive seeds`, () => {
    const base = receipt(1);
    base.seedReceipts = [receipt(2), receipt(3)];
    const checks = evaluateReceipt(base, 'synthetic', seed => [
      { basis: 'course', id: 'G-13', clause: 'stationary far-follower time upper bound', status: statuses[seed.seed - 1], target: 'waiting ≤10%', value: null } as Clause,
      { id: 'G-05', clause: 'native concurrent infected peak', status: 'FAIL', target: 'cap', value: 201 } as Clause,
    ]);
    expect(checks[0].status).toBe(expected);
    expect(checks[1].status).toBe('FAIL');
    expect(checks[1].value).toBe(201);
  });

import { voteSharedClauses } from '../../tools/qa/accept/seedClauses';
for (const [statuses, expected] of [
  [['PASS', 'PASS', 'PASS'], 'PASS'],
  [['PASS', 'FAIL', 'PASS'], 'PASS'],
  [['PASS', 'FAIL', 'FAIL'], 'FAIL'],
  [['PASS', 'NOT CHECKED', 'NOT CHECKED'], 'NOT CHECKED'],
] as const)
  test(`shared combat votes ${statuses.join('/')}`, () => {
    const base = receipt(1);
    base.seedReceipts = [receipt(2), receipt(3)];
    const clauses = statuses.map(status => [{ basis: 'course', id: 'combat', clause: 'real player/group windups per minute', status, value: 3, target: '≥3' } as Clause]);
    const fixed = { id: 'cap', clause: 'concurrent cap', status: 'FAIL', value: 201 } as Clause;
    const result = voteSharedClauses(base, [...clauses[0], fixed], clauses.slice(1));
    expect(result[0].status).toBe(expected);
    expect(result[1]).toBe(fixed);
  });

test('native wave timing and route pressure vote while census clauses stay single-run', () => {
  const base = receipt(1);
  base.seedReceipts = [receipt(2), receipt(3)];
  for (const clause of [
    'first physical breach level clock',
    'sustained plaza living minimum after +45 s',
    'stationary player windups/min after doors open',
    'visible infected encountered per30m of actual bridge route',
    'route duration near fifteen-minute target',
    'line1 actual beat after first turn',
    'observed native survivor crossing prior rocket footprint',
    'first ordinary visible actor outlet start window',
    'actual infected hits on animal',
  ]) {
    const check = { basis: 'course', id: 'course', clause, status: 'FAIL', value: 0, target: 'unchanged' } as Clause;
    const pass = { ...check, status: 'PASS' } as Clause;
    expect(voteSharedClauses(base, [check], [[pass], [pass]])[0].status, clause).toBe('PASS');
  }
  const count = { id: 'count', clause: 'actual Alpha identity count', status: 'FAIL', value: 4, target: '5' } as Clause;
  expect(voteSharedClauses(base, [count], [[{ ...count, status: 'PASS' }], [{ ...count, status: 'PASS' }]])[0]).toBe(count);
});
