import { levelQa } from '../../tools/qa/acceptance/levels/registry';
import { levelIds } from '../../src/sim/level/level';
import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { clauseDefinitions } from '../helpers/qaClauseDefinitions';
import { voteSharedClauses } from '../../tools/qa/accept/seedClauses';
import type { Clause } from '../../tools/qa/accept/evaluate';
import type { NativeReceipt } from '../../tools/qa/accept/probe';

const before = JSON.parse(readFileSync('tests/fixtures/qa/course-vote-before.json', 'utf8')) as ReturnType<typeof clauseDefinitions>;
const files = [...new Set(before.map(row => row.file))];
const after = files.flatMap(clauseDefinitions);


for (const level of levelIds)
  for (const tier of ['low', 'high'])
    for (const policy of ['complete', 'stationary'])
      test(`voted pairs unchanged for ${level}/${tier}/${policy}`, () => {
        const combatId = levelQa(level).targets.combat?.id;
        const definitions = (rows: typeof before) => rows.filter(row => row.file.includes('/accept/') || row.file.includes(`/levels/${level}/`)).filter(row => row.id !== 'attack.id' || combatId);
        const id = (row: typeof before[number]) => row.id === 'attack.id' ? combatId! : row.id;
        const expected = definitions(before).filter(row => row.course).map(row => `${id(row)}:${row.title}`).sort();
        const clauses = definitions(after).map(row => ({ id: id(row), clause: row.title, tier, policy, status: 'FAIL', value: 0, target: 'unchanged', receipt: 'synthetic', ...(row.course ? { basis: 'course' } : {}) }) as Clause);
        const base = { seed: 1, seedReceipts: [{ seed: 2 }, { seed: 3 }] } as NativeReceipt;
        const results = voteSharedClauses(base, clauses, [clauses.map(row => ({ ...row, status: 'PASS' })), clauses.map(row => ({ ...row, status: 'PASS' }))]);
        expect(results.filter(row => row.value && typeof row.value === 'object' && 'vote' in row.value).map(row => `${row.id}:${row.clause}`).sort()).toEqual(expected);
      });

test('renaming a course title retains its vote; a fixed fact with a former course title does not vote', () => {
  const course = { id: 'row', clause: 'renamed freely', basis: 'course', status: 'FAIL', value: 0 } as Clause;
  const fixed = { id: 'row', clause: 'combat hard rule on actual player windups', status: 'FAIL', value: 0 } as Clause;
  const receipt = { seed: 1, seedReceipts: [{ seed: 2 }, { seed: 3 }] } as NativeReceipt;
  const result = voteSharedClauses(receipt, [course, fixed], [[{ ...course, status: 'PASS' }], [{ ...course, status: 'PASS' }]]);
  expect(result[0].status).toBe('PASS');
  expect(result[1]).toBe(fixed);
});

test('synthetic comparison covers the same clause definition branches', () => {
  const definitions = (rows: typeof before) => rows.map(row => ({ file: row.file, id: row.id, title: row.title }));
  expect(definitions(after)).toEqual(definitions(before));
});
