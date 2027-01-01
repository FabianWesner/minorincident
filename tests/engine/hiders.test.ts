import { afterEach, expect, test } from 'vitest';
import { characterOf } from '../../src/sim/character/character';
import { hiders, hidersStep, type HidingPlaces } from '../../src/sim/outbreak/hiders';
import { Outbreak } from '../../src/sim/outbreak/Outbreak';
import { SimWorld } from '../../src/sim/root/SimWorld';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
async function arena() {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 7);
  w.systems.infected!.configureHumanBrain();
  const outbreak = (w.systems.npcs!.civilians.outbreak = new Outbreak(w, { refuges: [] }));
  const her = w.entities.get(1)!.transform;
  w.tick = 100;
  return { w, outbreak, her, spawn: (x: number, z = 0) => w.systems.infected!.spawn('infected.runner', { x: her.x + x, z: her.z + z }, { state: 'idle' }) };
}
/** A house between her and the place. */
function corner(w: SimWorld, her: { x: number; z: number }) {
  const { nav } = w.systems.infected!;
  (nav.walls as { x: number; y: number; z: number; halfX: number; halfY: number; halfZ: number }[]).push({ x: her.x + 8, y: 1.5, z: her.z, halfX: 1, halfY: 1.5, halfZ: 4 });
  nav.rebake();
}
const people = (w: SimWorld) => [...w.entities.iterate()].filter(e => e.civilian?.panic);

test('a place on her way is filled once, with the natures it asks for, near one or two infected only', async () => {
  const { w, outbreak, her, spawn } = await arena();
  const places: HidingPlaces = { most: 1, places: [her.z, her.z + 1].map(z => ({ at: [her.x + 16, z] as const, who: ['bold', 'sociable', 'timid'] as const })) },
    used: number[] = [];
  hidersStep(w, outbreak, places, used);
  expect(people(w)).toHaveLength(0); // nobody to hide from
  spawn(26);
  hidersStep(w, outbreak, places, used);
  expect(people(w)).toHaveLength(0); // from her own height she would see them come out of nothing
  corner(w, her);
  hidersStep(w, outbreak, places, used);
  hidersStep(w, outbreak, places, used);
  const [bold, sociable, timid] = people(w);
  expect(people(w)).toHaveLength(3);
  expect(used).toEqual([0]);
  expect(characterOf(bold).courage).toBeGreaterThan(0.6);
  expect(characterOf(sociable).company).toBeGreaterThan(0.6);
  expect(characterOf(timid).courage).toBeLessThan(0.4);
  expect([bold.mind?.intent, timid.mind?.intent]).toEqual(['hide', 'freeze']);
  expect(people(w).every(e => e.civilian!.adult && !e.civilian!.ordered)).toBe(true);
});

test('a place stays empty beside a crowd, right under an infected, and while she could see it filled', async () => {
  for (const [infected, away] of [[[24, 25, 26], 16], [[21], 16], [[24], hiders.fromM - 2]] as const) {
    const { w, outbreak, her, spawn } = await arena(),
      used: number[] = [];
    corner(w, her);
    for (const x of infected) spawn(x);
    hidersStep(w, outbreak, { most: 1, places: [{ at: [her.x + away, her.z], who: ['bold'] }] }, used);
    expect(used).toEqual([]);
  }
});
