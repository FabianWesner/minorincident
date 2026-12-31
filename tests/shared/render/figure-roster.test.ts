import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { expect, test, vi } from 'vitest';
import { FigureRoster, type Detail } from '../../../src/render/characters/film/FigureRoster';
import { levelOnePresentation } from '../../../src/levels/L1/presentation';
import { levelTwoPresentation } from '../../../src/levels/L2/presentation';
import { levelEightPresentation } from '../../../src/levels/L8/presentation';
import { levelNinePresentation } from '../../../src/levels/L9/presentation';
import { levelTenPresentation } from '../../../src/levels/L10/presentation';
import { figureTable, filesOf, offered, type FigureTable } from '../../../src/render/characters/film/figureTable';
import manifest from '../../../src/assets/manifest.json' with { type: 'json' };

const table: FigureTable = {
  man: { file: 'man', turned: 'man-infected', stage: 'approved' },
  kid: { file: 'kid', turned: null, stage: 'trial' },
};
function setup() {
  const waiting = new Map<string, { resolve(model: string): void; reject(error: Error): void }>(),
    disposed: string[] = [];
  let epoch = 0;
  const load = vi.fn((file: string, detail: Detail) => new Promise<string>((resolve, reject) => void waiting.set(`${file}:${detail}`, { resolve, reject })));
  const roster = new FigureRoster<string>(table, { load, dispose: model => void disposed.push(model) }, () => epoch);
  const arrive = async (name: string) => {
    waiting.get(name)!.resolve(name);
    await Promise.resolve();
  };
  return { roster, load, disposed, waiting, arrive, restore: () => void epoch++ };
}

test('a person is a film figure only once the twin is there too', async () => {
  const { roster, arrive } = setup();
  const asked = roster.request('man');
  await arrive('man:light');
  expect(roster.fileOf(7, 'man', false, false)).toBeUndefined();
  await arrive('man-infected:light');
  await asked;
  expect(roster.fileOf(7, 'man', false, false)).toBe('man');
  expect(roster.fileOf(7, 'man', true, true)).toBe('man-infected');
});

test('nobody changes sides in view, everybody may out of view', async () => {
  const { roster, arrive } = setup();
  void roster.request('kid');
  expect(roster.fileOf(3, 'kid', false, true)).toBeUndefined();
  await arrive('kid:light');
  expect(roster.fileOf(3, 'kid', false, true)).toBeUndefined();
  // Who only comes into the picture now never was an old figure.
  expect(roster.fileOf(4, 'kid', false, true)).toBe('kid');
  expect(roster.fileOf(3, 'kid', false, false)).toBe('kid');
  expect(roster.fileOf(3, 'kid', false, true)).toBe('kid');
});

test('an id given to another body is decided anew', async () => {
  const { roster, arrive, restore } = setup();
  expect(roster.fileOf(3, 'kid', false, true)).toBeUndefined();
  void roster.request('kid');
  await arrive('kid:light');
  restore();
  expect(roster.fileOf(3, 'kid', false, true)).toBe('kid');
  expect(roster.fileOf(3, 'man', false, true)).toBeUndefined();
});

test('a file that fails leaves the look to the crowd and is told once', async () => {
  const { roster, waiting, load } = setup(),
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const asked = roster.request('kid');
  waiting.get('kid:light')!.reject(new Error('404'));
  await asked;
  await roster.request('kid');
  expect(roster.fileOf(3, 'kid', false, false)).toBeUndefined();
  expect([load.mock.calls.length, warn.mock.calls.length]).toEqual([1, 1]);
});

test('the light body stands in until the full one is there', async () => {
  const { roster, arrive } = setup();
  void roster.request('kid');
  void roster.request('kid', 'full');
  await arrive('kid:light');
  expect(roster.model('kid', 'full')).toBe('kid:light');
  await arrive('kid:full');
  expect([roster.model('kid', 'full'), roster.model('kid', 'light')]).toEqual(['kid:full', 'kid:light']);
});

test('a level change gives memory back, also of what arrives late', async () => {
  const { roster, arrive, disposed } = setup();
  void roster.request('man');
  void roster.request('kid');
  await arrive('kid:light');
  await arrive('man:light');
  roster.keep(['kid']);
  await arrive('man-infected:light');
  expect(disposed).toEqual(['man:light', 'man-infected:light']);
  expect([roster.ready('kid'), roster.ready('man')]).toEqual([true, false]);
  roster.dispose();
  expect(disposed).toContain('kid:light');
});

test('a public build offers approved figures only, and a level loads the twins with them', () => {
  expect(Object.keys(offered(table, false))).toEqual(['man']);
  expect(filesOf(offered(table, true), ['man', 'kid', 'nobody'])).toEqual(['man', 'man-infected', 'kid']);
});

// The child, the brother and Mia are never infected (sim/targeting/vulnerable.ts).
test('the table names looks the game draws, and people keep a twin', () => {
  const known = new Set(manifest.map(asset => asset.id));
  // Named people have no look of their own in the game: a level says who they are.
  // Those marked `first` or `soon` are ordinary looks a level only wants loaded early.
  const nowhere = { entities: new Map(), systems: {} } as unknown as SimWorld;
  const named = [levelOnePresentation, levelTwoPresentation, levelEightPresentation, levelNinePresentation, levelTenPresentation].flatMap(level => level.cast!.looks!(nowhere).filter(person => !person.first && !person.soon).map(person => person.look));
  expect(new Set(Object.keys(figureTable).filter(look => look.startsWith('person.')))).toEqual(new Set(named));
  for (const look of named) known.add(look);
  expect(Object.keys(figureTable).filter(look => !known.has(look) && !known.has(look.replace(/^npc\./, 'skin.')))).toEqual([]);
  expect(Object.entries(figureTable).filter(([look, figure]) => /^(npc|person)\./.test(look) && !figure.turned).map(([look]) => look)).toEqual([
    'person.bravo-two', // He steps out of the cured Mega when nobody is infected any more.
    'npc.civilian-kid',
    'npc.mia.aftermath',
    'npc.brother',
  ]);
});
