import { levelOnePresentation } from '../../../src/levels/L1/presentation';
import { levelTwoPresentation } from '../../../src/levels/L2/presentation';
import { levelSevenPresentation } from '../../../src/levels/L7/presentation';
import { schedule } from '../../../tools/filmmotion/crowd/street/schedule';
import { expect, it, vi } from 'vitest';
import { levelFivePresentation } from '../../../src/levels/L5/presentation';
import { levelEightPresentation } from '../../../src/levels/L8/presentation';
import { levelNinePresentation } from '../../../src/levels/L9/presentation';
import { levelTenPresentation } from '../../../src/levels/L10/presentation';
import { L10Services } from '../../../src/levels/L10/services';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { figureTable } from '../../../src/render/characters/film/figureTable';
import { castOf, identityOf, looksOf, reserveOpening, restoredCast, restoring } from '../../../tools/filmmotion/crowd/street/appear';
import * as given from '../../../tools/filmmotion/crowd/street/given';
import { filmed, worn } from '../../../tools/filmmotion/crowd/street/who';

function stockOf(files: string[]): given.Given {
  return Object.fromEntries(files.map(file => [file, { motion: { persona: 'bright' }, ill: file.endsWith('-infected'), light: true }]));
}

function scene(presentation = levelEightPresentation) {
  const actors = { nadia: 3, privateReyes: 4, majorHale: 5, 'hangar-sam': 6, 'hangar-voss': 11, 'hangar-ruiz': 12 };
  const states = { 'sam-alive': false, 'twist-bravo': false };
  const missions = { state: { actors, states } };
  const world = { level: { presentation }, systems: { missions }, levelServices: {}, entities: { iterate: () => [] } };
  return { world: world as unknown as SimWorld, states, missions };
}
const actor = (id: number) => ({ id, civilian: { adult: true, model: 'npc.civilian-man-a' } }) as EntitySnapshot;

it('declares both bodies before the named actors spawn and keeps their clothes and IDs through a turn', () => {
  const { world } = scene();
  const { film, casting } = given;
  const files = ['hale', 'hale-infected', 'nadia', 'nadia-infected', 'reyes', 'reyes-infected', 'neighbour-man', 'neighbour-man-infected'];
  const stock = stockOf(files);
  const cast = castOf(looksOf(world, [], figureTable), figureTable, stock);
  expect(cast.sort()).toEqual(files.sort());
  vi.stubGlobal('film', { live: { world }, chosen: new Set(cast) });
  try {
    given.give(stock, { strict: true, table: figureTable });
    for (const [id, file] of [[3, 'nadia'], [4, 'reyes'], [5, 'hale']] as const) {
      const e = actor(id);
      expect(filmed(e)).toBe(file);
      expect(worn(file, false, id, {}, '', e)).toBeUndefined();
      delete e.civilian;
      Object.assign(e, { infected: {} });
      expect(filmed(e)).toBe(file + '-infected');
    }
    expect(identityOf(world, actor(5))).toBe('person.hale');
    expect(identityOf(world, actor(6))).toBeUndefined();
    delete stock['hale-infected'];
    expect(filmed(actor(5))).toBe('neighbour-man');
    delete stock['nadia-infected'];
    expect(filmed(actor(3))).toBe('neighbour-man');
    expect(filmed({ ...actor(3), escort: { child: true } } as EntitySnapshot)).toBeUndefined();
  } finally {
    given.give(film, casting);
    vi.unstubAllGlobals();
  }
});

it('recognizes the replacement guard after a turn without taking the survivor role away from Sam', () => {
  const { world, missions } = scene(levelNinePresentation);
  const state = { samId: 7, soldiers: [8] };
  Object.assign(missions, { controller: { id: 'L9', level: { driving: { state } } } });
  expect(identityOf(world, actor(7))).toBeUndefined();
  expect(identityOf(world, actor(8))).toBeUndefined();
  state.samId = 8;
  expect(identityOf(world, { id: 8, infected: {} } as EntitySnapshot)).toBe('person.reyes');
});

it('reveals only the cured pursuit actor, and only casts Reyes at the hangar if Sam is absent', () => {
  const { world, states } = scene(levelTenPresentation);
  const services = new L10Services();
  Object.assign(services, { pursuitSystem: { state: { id: 9 } } });
  Object.assign(world.levelServices, { L10: services });
  expect(identityOf(world, actor(6))).toBe('person.reyes');
  states['sam-alive'] = true;
  expect(identityOf(world, actor(6))).toBeUndefined();
  expect(identityOf(world, actor(9))).toBeUndefined();
  states['twist-bravo'] = true;
  expect(identityOf(world, { id: 9, infected: {} } as EntitySnapshot)).toBeUndefined();
  expect(identityOf(world, actor(8))).toBeUndefined();
  expect(identityOf(world, actor(9))).toBe('person.bravo-two');
});

it('has the whole cure gathering ready at the console checkpoint without charging the road opening for it', () => {
  const { world, missions } = scene(levelTenPresentation);
  Object.assign(missions, { def: { anchors: { 'cure-console': { x: 0, z: 0 } } } });
  const transform = { x: 1000, z: 0 };
  Object.assign(world.entities, { get: () => ({ transform }) });
  const due = new Map<string, number>();
  reserveOpening(world, due, figureTable);
  expect(due.size).toBe(0);
  transform.x = 2;
  reserveOpening(world, due, figureTable);
  for (const file of [
    'neighbour-man', 'builder', 'skater', 'resident-a', 'clerk', 'office-woman', 'neighbour-woman', 'paramedic', 'soldier', 'soldier-sergeant',
  ]) expect(due.get(file), file).toBe(0);
});

it('rotates adult residents with their own infected twins and never assigns them to children', () => {
  const { world } = scene();
  const { film, casting } = given;
  const roles = [
    ['npc.civilian-man-a', 'builder'],
    ['npc.civilian-adult-m', 'skater'],
    ['npc.civilian-man-b', 'clerk'],
    ['npc.civilian-elderly', 'florist'],
  ];
  const stock = stockOf(['trial-kid', ...roles.flatMap(([, file]) => [file, file + '-infected'])]);
  vi.stubGlobal('film', { live: { world } });
  try {
    given.give(stock, { strict: true, table: figureTable });
    for (const [asset, file] of roles) {
      const e = actor(13);
      Object.assign(e, { appearance: { asset } });
      expect(filmed(e)).toBe(file);
      delete e.civilian;
      Object.assign(e, { infected: {} });
      expect(filmed(e)).toBe(file + '-infected');
      const child = actor(15);
      Object.assign(child, { appearance: { asset }, civilian: { adult: false } });
      expect(filmed(child)).toBe('trial-kid');
    }
  } finally {
    given.give(film, casting);
    vi.unstubAllGlobals();
  }
});

it('reserves the hidden residents and their turned bodies before the search', () => {
  const { world } = scene(levelFivePresentation);
  const due = new Map<string, number>();
  reserveOpening(world, due, figureTable);
  expect(due.get('okafor')).toBe(0);
  expect(due.get('okafor-infected')).toBe(0);
});

it('loads every expected file for a save applied after view creation, even before a mission step completes', () => {
  const { world } = scene();
  const cast = ['heroine', 'builder-infected', 'neighbour-woman-infected'];
  restoring(world, true);
  expect(restoredCast(world, cast)).toEqual(new Map(cast.map(file => [file, 0])));
  restoring(world, false);
  expect(restoredCast(world, cast)).toBeUndefined();
});

it('streams the distant patrol first without postponing a nearby infected', () => {
  const { world } = scene(levelNinePresentation);
  const due = new Map([['screamer', 0], ['brute', 9000]]);
  reserveOpening(world, due, figureTable);
  expect(due.get('screamer')).toBe(0);
  expect(due.get('brute')).toBe(1201);
  expect(due.get('clerk-infected')).toBe(1201);
});

it('varies the evacuation column, preserving each pair on a turn and leaving children alone', () => {
  const { world } = scene(levelSevenPresentation);
  const { film, casting } = given;
  const due = new Map<string, number>();
  reserveOpening(world, due, figureTable);
  for (const name of ['neighbour-man', 'neighbour-woman']) {
    expect(due.get(name)).toBe(0);
    expect(due.get(name + '-infected')).toBe(0);
  }
  const files = [...due.keys(), 'resident-a', 'resident-a-infected', 'office-woman', 'office-woman-infected', 'trial-kid'];
  const order = schedule('test', files, figureTable, new Set(), {}, new Map(files.map(file => [file, 0])));
  vi.stubGlobal('film', { live: { world }, chosen: new Set(files), order });
  try {
    given.give(stockOf(files), { strict: true, table: figureTable });
    const crowd = Array.from({ length: 12 }, (_, slot) => {
      const model = slot % 2 ? 'npc.civilian-man-b.aftermath' : 'npc.civilian-woman-b.aftermath';
      const e = actor(33 + slot);
      Object.assign(e.civilian!, { model });
      Object.assign(e, { transform: { x: slot % 2, z: Math.floor(slot / 2) } });
      return { e, before: filmed(e, true) };
    });
    expect(new Set(crowd.map(o => o.before))).toEqual(new Set(['resident-a', 'office-woman', 'neighbour-man', 'neighbour-woman']));
    for (const { e, before } of crowd) {
      expect(filmed(e)).toBe(before);
      Object.assign(e, { infected: {} });
      expect(filmed(e)).toBe(before + '-infected');
    }
    const child = actor(60);
    Object.assign(child.civilian!, { adult: false, model: 'npc.civilian-kid' });
    Object.assign(child, { transform: { x: 1, z: 1 } });
    expect(filmed(child, true)).toBe('trial-kid');
  } finally {
    given.give(film, casting);
    vi.unstubAllGlobals();
  }
});

it("gives the firefighters whose lines are recorded in a man's voice a man's figure, whatever their ids", () => {
  const at = (presentation: object, state: object) =>
    ({ level: { presentation }, systems: { missions: { state } } }) as unknown as SimWorld;
  const file = (world: SimWorld, id: number) => figureTable[identityOf(world, actor(id))!].file;
  for (const id of [84, 85, 86]) expect(file(at(levelOnePresentation, { l1: { firefighterId: id } }), id)).toBe('firefighter');
  for (const first of [84, 85, 86]) {
    const crewIds = [0, 1, 2, 3, 4].map(n => first + n);
    const crew = crewIds.map(id => file(at(levelTwoPresentation, { l2: { crewIds } }), id));
    // Only the last one, who stays at the hose, never speaks (stationCaptain).
    expect(crew).toEqual(['firefighter', 'firefighter-c', 'firefighter', 'firefighter-c', 'firefighter-b']);
  }
  expect(identityOf(at(levelTwoPresentation, { l2: { crewIds: [] } }), actor(84))).toBeUndefined();
});

it('knows everybody with a name again: no number of the game changes his hair or clothes', () => {
  const { world } = scene(levelTenPresentation);
  const { film, casting } = given;
  const made = { hair: '#5a3a24', top: '#f0f0f0', skin: '#e0b090' };
  const survivors = ['dale', 'rosa', 'mr-okafor', 'mia', 'sam', 'marcus'].map(name => `npc.${name}.aftermath`);
  const files = ['voss', 'soldier', ...survivors.map(look => figureTable[look].file)];
  vi.stubGlobal('film', { live: { world } });
  try {
    given.give(stockOf(files.flatMap(file => [file, file + '-infected'])), { strict: true, table: figureTable });
    for (const [id, file, model] of [[11, 'voss', 'npc.lab-tech-b'], [12, 'soldier', 'npc.national-guard']] as const) {
      const e = actor(id);
      e.civilian!.model = model;
      expect(filmed(e)).toBe(file);
      expect(worn(file, false, id, made, '', e)).toBeUndefined();
    }
    for (const look of survivors)
      for (let id = 20; id < 40; id++) {
        const e = actor(id);
        e.civilian!.model = look;
        const { file, turned } = figureTable[look];
        expect(filmed(e)).toBe(file);
        expect(worn(file, false, id, made, '', e), look).toBeUndefined();
        // Mia is never ill.
        if (turned) expect(worn(turned, true, id, made, '', e), look).toBeUndefined();
      }
  } finally {
    given.give(film, casting);
    vi.unstubAllGlobals();
  }
});
