// A thrown object removed while it flies (a living missile released when it dies, a body unloaded with its chunk) ends
// its flight and leaves no spatial entry behind: HitQuery reads every indexed id as a live entity (L7 TypeError, F5d).
import { afterEach, expect, test } from 'vitest';
import { infectedSpecialMoves } from '../../src/data/infected';
import { SimWorld } from '../../src/sim/root/SimWorld';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds) w.dispose();
  worlds.length = 0;
});

test('a living missile released in flight ends its flight without a dangling spatial entry', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  w.systems.combat!.damage.god = true;
  const ai = w.systems.infected!,
    x = 10;
  const alpha = w.entities.get(ai.spawn('infected.alpha', { x, z: 0 }, { alphaType: 'thrower', state: 'chase' }))!;
  const missile = w.entities.get(ai.spawn('infected.runner', { x: x + 0.8, z: 0 }, { state: 'idle' }))!;
  alpha.infected!.specialCooldowns = { 'alpha.grab-throw': Infinity, 'alpha.barrage': Infinity };
  expect(ai.startSpecial(alpha.id, 'alpha.living-missile', { id: 1, x: 0, z: 0 }, { x, z: 0, radius: 1, dx: -1, dz: 0 })).toBe(true);
  const windup = infectedSpecialMoves['alpha.living-missile'].windup;
  for (let i = 0; i < windup + 120 && !alpha.infected!.specialAttack?.projectile; i++) w.update();
  const flight = alpha.infected!.specialAttack!.projectile!;
  expect(flight?.objectId, 'the runner is in flight').toBe(missile.id);
  w.update();
  // The missile dies and returns to the pool mid-flight (its entity and spatial entry are removed).
  missile.health.current = 0;
  ai.release(missile);
  expect(w.entities.get(missile.id)).toBeUndefined();
  for (let i = 0; i < 5; i++) {
    w.update();
    const p = { x: flight.x + flight.dx * flight.distance, z: flight.z + flight.dz * flight.distance };
    expect(w.spatial.query({ x: p.x, z: p.z, r: 3 }), 'no index entry for the removed missile').not.toContain(missile.id);
    expect(() => w.systems.combat!.query.melee(1, p, { x: 1, z: 0 }, 3, 360, 8)).not.toThrow();
  }
  expect(alpha.infected!.specialAttack?.projectile, 'the flight ended with its object').toBeUndefined();
});

// PO 2026-12-17: "When the Mega throws a stone and hits a zombie or a regular civilian, they should also get hurt by it, not
// only the player." A thrown body strikes the first figure on its line, the thrower's own side included.
test('a thrown missile hurts an infected standing in its path', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  w.systems.combat!.damage.god = true;
  const ai = w.systems.infected!,
    x = 10;
  const player = w.entities.get(1)!;
  w.solids.relocate(player, { x: -6, y: player.transform.y, z: 0 }, 'test.thrown', 0, false);
  const alpha = w.entities.get(ai.spawn('infected.alpha', { x, z: 0 }, { alphaType: 'thrower', state: 'chase' }))!;
  const missile = w.entities.get(ai.spawn('infected.runner', { x: x + 0.8, z: 0 }, { state: 'idle' }))!;
  const bystander = w.entities.get(ai.spawn('infected.runner', { x: 3, z: 0 }, { state: 'idle' }))!;
  alpha.infected!.specialCooldowns = { 'alpha.grab-throw': Infinity, 'alpha.barrage': Infinity };
  expect(ai.startSpecial(alpha.id, 'alpha.living-missile', { id: 1, x: -6, z: 0 }, { x, z: 0, radius: 1, dx: -1, dz: 0 })).toBe(true);
  const before = bystander.health.current;
  const hits: number[] = [];
  w.events.on('infected.attack', e => {
    if (e.type === 'infected.attack' && e.sourceId === alpha.id) hits.push(e.targetId);
  });
  for (let i = 0; i < 400 && !hits.length; i++) {
    bystander.transform.x = 3;
    bystander.transform.z = 0;
    w.update();
  }
  void missile;
  expect(hits[0], 'the runner on the line is struck first').toBe(bystander.id);
  expect(bystander.health.current).toBeLessThan(before);
});
