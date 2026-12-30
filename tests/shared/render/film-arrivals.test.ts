import { expect, it, vi } from 'vitest';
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

it('keeps the early story cast and schedules residents who enter after the cure', () => {
  const cast = ['heroine', 'neighbour-man', 'neighbour-man-infected', 'resident-a', 'resident-a-infected', 'voss', 'voss-infected'];
  const row = schedule('L10', cast, figureTable, new Set());
  expect(row.later).toEqual(['resident-a', 'resident-a-infected']);
  expect(row.first).toContain('voss');
  expect(row.choose(30, figureTable['npc.civilian-man-b'], false)).toBe('neighbour-man');
});

it('a cured anonymous infected gets a healthy body', () => {
  const cast = ['heroine', 'clerk-infected', 'driver-infected', 'neighbour-man', 'neighbour-man-infected'];
  const row = schedule('test', cast, figureTable, new Set(['inf.common-worker']), { test: {} });
  expect(row.choose(84, figureTable['inf.delivery-driver'], true)).toBe('clerk-infected');
  expect(row.choose(84, figureTable['npc.civilian-man-a'], false)).toBe('neighbour-man');
});

it('strict drawing selects a loaded film stock even when the real one is late', async () => {
  const given = await import('../../../tools/filmmotion/crowd/street/given');
  const { filmed } = await import('../../../tools/filmmotion/crowd/street/who');
  const { film, casting } = given;
  const cast = ['heroine', 'neighbour-man', 'neighbour-man-infected', 'resident-a', 'resident-a-infected'];
  const order = schedule('test', cast, figureTable, new Set(['npc.civilian-man-a']), { test: {} });
  const actor = { id: 42, archetype: 'npc.resident', civilian: { adult: true, model: 'npc.civilian-man-b' } };
  const stocks = new Set(order.first);
  vi.stubGlobal('film', { order, chosen: new Set(cast), live: { world: {} } });
  try {
    given.give(Object.fromEntries(cast.map(who => [who, {}])) as typeof film, { strict: true, table: figureTable });
    const look = () => filmed(actor as unknown as Parameters<typeof filmed>[0]);
    expect(look()).toBe('neighbour-man');
    expect(stocks.has(look()!)).toBe(true);
    for (const who of order.later) order.ready.add(who);
    expect(look()).toBe('neighbour-man');
    Object.assign(actor, { infected: {} });
    expect(look()).toBe('neighbour-man-infected');
    expect(stocks.has(look()!)).toBe(true);
    expect(order.substitutions).toEqual([{ id: 42, requested: 'resident-a', used: 'neighbour-man' }]);
  } finally {
    given.give(film, casting);
    vi.unstubAllGlobals();
  }
});

it('reserves named pairs and fixes a late resident only at admission, through a later turn', () => {
  const cast = ['nadia', 'nadia-infected', 'neighbour-man', 'neighbour-man-infected', 'builder', 'builder-infected'];
  const approach = new Map([['neighbour-man', 0], ['neighbour-man-infected', 0]]);
  const row = schedule('test', cast, figureTable, new Set(), {}, approach);
  expect(row.later).toEqual(['builder', 'builder-infected']);
  const role = figureTable['npc.civilian-man-a'];
  const builder = role.also![0];
  expect(row.choose(3, builder, false)).toBe('builder');
  expect(row.choose(3, builder, false, role)).toBe('neighbour-man');
  row.complete('builder');
  row.complete('builder-infected');
  expect(row.choose(3, builder, false)).toBe('neighbour-man');
  expect(row.choose(3, builder, true)).toBe('neighbour-man-infected');
  expect(row.choose(5, builder, false, role)).toBe('builder');
  expect(row.substitutions).toEqual([{ id: 3, requested: 'builder', used: 'neighbour-man' }]);
});
