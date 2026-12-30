import { expect, it } from 'vitest';
import { figureTable } from '../../../src/render/characters/film/figureTable';
import { schedule } from '../../../tools/filmmotion/crowd/street/schedule';

it('reserves named, triggered, opening and early looks including both twins', () => {
  const cast = ['heroine', 'dale', 'dale-infected', 'resident-a', 'resident-a-infected', 'neighbour-man', 'neighbour-man-infected'];
  const look = 'npc.civilian-man-b';
  for (const tick of [0, 10800]) {
    const row = schedule('test', cast, figureTable, new Set(['npc.civilian-man-a']), { test: { [look]: { healthy: tick } } });
    expect(row.later).toEqual([]);
  }
});
it('every late look has a film body, keeps it after loading and turns with the matching twin', () => {
  const cast = [
    'heroine',
    ...new Set(Object.values(figureTable).flatMap(e => [e, ...(e.also ?? [])].flatMap(p => (p.turned ? [p.file, p.turned] : [p.file])))),
  ];
  const row = schedule('test', cast, figureTable, new Set(['npc.civilian-man-a']), { test: {} });
  const first = new Set(row.first);
  let id = 2;
  for (const entry of Object.values(figureTable))
    for (const pair of [entry, ...(entry.also ?? [])]) {
      const used = row.choose(id, pair, false);
      expect(first.has(used)).toBe(true);
      const twin = row.choose(id, pair, true);
      expect(first.has(twin)).toBe(true);
      if (pair.file === 'resident-a') expect([used, twin]).toEqual(['neighbour-man', 'neighbour-man-infected']);
      id++;
    }
  expect(row.substitutions.length).toBeGreaterThan(0);
  for (const who of row.later) row.ready.add(who);
  for (const event of row.substitutions) expect(row.choose(event.id, { file: event.requested, turned: null }, false)).toBe(event.used);
  expect(row.choose(id, figureTable['npc.civilian-man-b'], false)).toBe('resident-a');
});
