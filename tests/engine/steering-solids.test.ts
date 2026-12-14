import { afterEach, expect, test, vi } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { actorRadius, solidLargeCorpse } from '../../src/sim/world/SolidRegistry';
import { walkNpc } from '../../src/sim/locomotion/walk';
import { freshRoute } from '../../src/sim/steering/route';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

test('steering: a routed body pinned against a solid corpse the route grid does not know walks out', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  w.systems.combat!.damage.god = true;
  for (const enemy of [...w.systems.infected!.active]) w.systems.infected!.release(enemy);
  const player = w.entities.get(1)!;
  Object.assign(player.transform, { x: 12, z: -12 });
  w.physics.playerBody!.setTranslation(player.transform, true);
  w.spatial.set(1, 12, -12);
  // A wall on the route grid forces a route round its east end; a solid Alpha corpse (unknown to every grid) lies on it.
  w.systems.infected!.nav.setBlocker(990001, { x: -1, z: 1, halfX: 3, halfZ: 0.2 } as never, true);
  const body = w.entities.get(w.systems.infected!.spawn('infected.alpha', { x: 2.6, z: 1 }, { state: 'idle' }))!;
  body.health.current = 0;
  Object.assign(body.infected!, { state: 'dead', deadAt: w.tick - 120, recoverAt: -1 });
  w.systems.infected!.settle(body);
  expect(solidLargeCorpse(body)).toBe(true);
  const walker = w.entities.get(w.systems.npcs!.civilians.spawn('cashier', { x: 0, z: -3 }))!,
    goal = { x: 0, z: 4 },
    route = freshRoute(),
    need = actorRadius(walker) + actorRadius(body);
  expect(w.systems.infected!.nav.visible(walker.transform, goal, actorRadius(walker)), 'the goal needs a route').toBe(false);
  vi.spyOn(w.systems.npcs!.civilians, 'update').mockImplementation(() => {
    walkNpc(w, walker, goal, 2, route, 0.2);
  });
  // It walks the route into the wedge between the wall end and the corpse, stalls there and walks out (never into the body).
  let pinnedAt: { x: number; z: number } | undefined,
    walkedOut = 0;
  for (let i = 0; i < 600; i++) {
    w.update();
    if (!pinnedAt && w.solids.pinned(walker.id)) pinnedAt = { x: walker.transform.x, z: walker.transform.z };
    if (pinnedAt) walkedOut = Math.max(walkedOut, Math.hypot(walker.transform.x - pinnedAt.x, walker.transform.z - pinnedAt.z));
    expect(Math.hypot(walker.transform.x - body.transform.x, walker.transform.z - body.transform.z)).toBeGreaterThanOrEqual(need - 0.021);
  }
  expect(pinnedAt, 'the corpse did pin the walker').toBeDefined();
  expect(walkedOut, 'the pinned walker walks out of the wedge').toBeGreaterThan(1.2);
  expect(w.solids.offenders).toEqual([]);
}, 60_000);

// g-threat-main round 3 (L4 collapse replay, seed 1): a native pressed into two downed, turning soldiers at the north breach
// for 5 s with a live route. A downed human never walks away during its down phase and no grid knows it, like a solid corpse.
test('steering: a routed body pinned against downed humans the route grid does not know walks out', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  w.systems.combat!.damage.god = true;
  for (const enemy of [...w.systems.infected!.active]) w.systems.infected!.release(enemy);
  const player = w.entities.get(1)!;
  Object.assign(player.transform, { x: 12, z: -12 });
  w.physics.playerBody!.setTranslation(player.transform, true);
  w.spatial.set(1, 12, -12);
  w.systems.infected!.nav.setBlocker(990001, { x: -1, z: 1, halfX: 3, halfZ: 0.2 } as never, true);
  const civilians = w.systems.npcs!.civilians;
  const downed = [2.4, 3.1].map(x => {
    const e = w.entities.get(civilians.spawn('cashier', { x, z: 1 }))!;
    Object.assign(e.civilian!, { state: 'down', entered: w.tick, until: w.tick + 100_000, downTicks: 100_000 });
    return e;
  });
  const walker = w.entities.get(civilians.spawn('cashier', { x: 0, z: -3 }))!,
    goal = { x: 0, z: 4 },
    route = freshRoute();
  expect(w.systems.infected!.nav.visible(walker.transform, goal, actorRadius(walker)), 'the goal needs a route').toBe(false);
  vi.spyOn(civilians, 'update').mockImplementation(() => {
    walkNpc(w, walker, goal, 2, route, 0.2);
  });
  let pinnedAt: { x: number; z: number } | undefined,
    walkedOut = 0;
  for (let i = 0; i < 600; i++) {
    w.update();
    if (!pinnedAt && w.solids.pinned(walker.id)) pinnedAt = { x: walker.transform.x, z: walker.transform.z };
    if (pinnedAt) walkedOut = Math.max(walkedOut, Math.hypot(walker.transform.x - pinnedAt.x, walker.transform.z - pinnedAt.z));
  }
  expect(downed.map(e => e.civilian!.state)).toEqual(['down', 'down']);
  expect(pinnedAt, 'the downed humans did pin the walker').toBeDefined();
  expect(walkedOut, 'the pinned walker walks out of the wedge').toBeGreaterThan(1.2);
  expect(w.solids.offenders).toEqual([]);
}, 60_000);

test('infected: a downed body that recovers under a living one stands up on the nearest clear spot', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  for (const enemy of [...w.systems.infected!.active]) w.systems.infected!.release(enemy);
  const ai = w.systems.infected!,
    down = w.entities.get(ai.spawn('infected.runner', { x: 6, z: 0 }, { state: 'idle' }))!;
  down.health.current = 0;
  Object.assign(down.infected!, { state: 'dead', deadAt: w.tick - 60, recoverAt: w.tick + 3 });
  // A living body steps onto the lying one (bodies on the ground are not solid).
  const standing = w.entities.get(ai.spawn('infected.runner', { x: 9, z: 0 }, { state: 'idle' }))!;
  w.solids.relocate(standing, { x: 6.2, y: standing.transform.y, z: 0 }, 'test.place', 0.01, false);
  const need = actorRadius(down) + actorRadius(standing),
    gap = () => Math.hypot(down.transform.x - standing.transform.x, down.transform.z - standing.transform.z);
  expect(gap(), 'the living body stands on the lying one').toBeLessThan(need);
  // Measured as it stands up, before the tick's separation pass (which cannot resolve an overlap inside a packed crowd).
  let standingGap = -1;
  w.events.on('infected.recovered', event => {
    if (event.type === 'infected.recovered' && event.sourceId === down.id) standingGap = gap();
  });
  for (let i = 0; i < 6 && down.health.current <= 0; i++) w.update();
  expect(down.health.current, 'it recovered').toBe(down.health.max);
  expect(standingGap, 'it stands up clear of the living body').toBeGreaterThanOrEqual(need - 0.021);
  expect(w.solids.offenders).toEqual([]);
}, 60_000);
