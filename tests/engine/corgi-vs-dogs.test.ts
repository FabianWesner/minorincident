// PO 12-17 (screenshot: an infected dog lunging at the corgi): "I want Corgi to attack the dogs, with Corgi himself being
// immortal and still attacking relatively weakly. But basically it should be like this: if I do nothing at all, Corgi
// will defeat the dog."
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { registerScenarios } from '../../src/sim/district/loader';
import { dHypot } from '../../src/core/deterministicMath';
import type { GameEvent } from '../../src/sim/world/types';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
registerScenarios({
  'corgi-vs-dogs': {
    name: 'corgi-vs-dogs',
    ground: { width: 60, depth: 60 },
    player: { x: 0, y: 0.705, z: 0 },
    navigationClearance: 0.35,
    survivor: true,
    combat: true,
    infected: true,
  },
});
async function setup() {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('corgi-vs-dogs', 1);
  const ai = w.systems.infected!;
  for (const enemy of [...ai.active]) ai.release(enemy);
  const courier = w.entities.get(1)!;
  const corgi = w.entities.get(w.systems.npcs!.companion.spawn())!;
  expect(w.solids.relocate(corgi, { x: 1.5, y: 0.3, z: 0 }, 'test.corgi-start', 0, false)).toBe(true);
  const events: GameEvent[] = [];
  for (const type of ['corgi.bite', 'corgi.sound', 'infected.attack', 'combat.kill'] as const)
    w.events.on(type, e => void events.push(e));
  return { w, ai, courier, corgi, events };
}

/** Runs until the dog is dead (a corpse that stays down) or the limit; returns the seconds it took. */
function fight(w: SimWorld, dog: { health: { current: number }; infected?: { recoverAt?: number } }, limitS: number): number {
  for (let tick = 0; tick < limitS * 60; tick++) {
    w.update();
    if (dog.health.current <= 0) return tick / 60;
  }
  return Infinity;
}

test('the corgi alone defeats an infected dog within 25 s while the courier stands idle, and stays unhurt', async () => {
  const { w, ai, courier, corgi, events } = await setup();
  const dog = w.entities.get(ai.spawn('infected.dog', { x: 9, z: 4 }, { state: 'chase' }))!;
  const hp = courier.health.current;
  let aggro = 0,
    ticks = 0;
  const seconds = (() => {
    for (let tick = 0; tick < 25 * 60; tick++) {
      w.update();
      ticks++;
      if (dog.noiseTarget?.id === corgi.id) aggro++;
      expect(corgi.companion!.state, 'the corgi never hides').not.toBe('hide');
      if (dog.health.current <= 0) return tick / 60;
    }
    return Infinity;
  })();
  expect(seconds, 'the dog dies within 25 s').toBeLessThan(25);
  expect(seconds, 'the bites stay weak: not a one-bite kill').toBeGreaterThan(8);
  expect(dog.infected!.recoverAt, 'the corgi kill stays down').toBe(-1);
  expect(corgi.companion!.courage, 'immortal: courage untouched').toBe(100);
  expect(corgi.health.current).toBe(corgi.health.max);
  expect(aggro / ticks, 'the dog targets the corgi for most of the fight').toBeGreaterThan(0.6);
  const bites = events.filter(e => e.type === 'corgi.bite');
  expect(bites.length, 'several weak bites').toBeGreaterThanOrEqual(8);
  expect(
    events.some(e => e.type === 'infected.attack' && e.targetId === corgi.id),
    'the dog bites back at the corgi',
  ).toBe(true);
  expect(
    events.some(e => e.type === 'corgi.sound' && e.kind === 'hurt'),
    'the corgi yelps when bitten',
  ).toBe(true);
  expect(courier.health.current, 'the corgi protected her').toBeGreaterThanOrEqual(hp - 20);
  // Back to following once the fight is over.
  for (let tick = 0; tick < 5 * 60; tick++) w.update();
  expect(corgi.companion!.fight).toBeUndefined();
  expect(dHypot(corgi.transform.x - courier.transform.x, corgi.transform.z - courier.transform.z)).toBeLessThan(4);
});

test('the corgi leaves human infected to the courier and lets a far dog go when she walks away', async () => {
  const { w, ai, corgi, courier } = await setup();
  const runner = w.entities.get(ai.spawn('infected.runner', { x: 6, z: 3 }, { state: 'chase' }))!;
  for (let tick = 0; tick < 60; tick++) w.update();
  expect(corgi.companion!.fight, 'no fight with a human infected').toBeUndefined();
  ai.release(runner);
  // A dog 30 m away is no threat: no engagement.
  const far = w.entities.get(ai.spawn('infected.dog', { x: 28, z: 20 }, { state: 'idle' }))!;
  for (let tick = 0; tick < 30; tick++) w.update();
  expect(corgi.companion!.fight).toBeUndefined();
  ai.release(far);
  // Engaged, then the courier teleports 20 m away: the corgi breaks off.
  const dog = w.entities.get(ai.spawn('infected.dog', { x: 6, z: 2 }, { state: 'chase' }))!;
  for (let tick = 0; tick < 30 && !corgi.companion!.fight; tick++) w.update();
  expect(corgi.companion!.fight?.target).toBe(dog.id);
  expect(w.solids.relocate(courier, { x: -20, y: courier.transform.y, z: -6 }, 'test.courier-away', 0, false)).toBe(true);
  for (let tick = 0; tick < 10; tick++) w.update();
  expect(corgi.companion!.fight, 'breaks off beyond 12 m from her').toBeUndefined();
});

test('corgi vs dog is deterministic', async () => {
  const runs: number[] = [];
  for (let i = 0; i < 2; i++) {
    const { w, ai } = await setup();
    const dog = w.entities.get(ai.spawn('infected.dog', { x: 9, z: 4 }, { state: 'chase' }))!;
    runs.push(fight(w, dog, 25));
  }
  expect(runs[0]).toBe(runs[1]);
  expect(runs[0]).toBeLessThan(25);
});
