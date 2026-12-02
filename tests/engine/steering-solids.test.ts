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
  w.combat!.damage.god = true;
  for (const enemy of [...w.infected!.active]) w.infected!.release(enemy);
  const player = w.entities.get(1)!;
  Object.assign(player.transform, { x: 12, z: -12 });
  w.physics.playerBody!.setTranslation(player.transform, true);
  w.spatial.set(1, 12, -12);
  // A wall on the route grid forces a route round its east end; a solid Alpha corpse (unknown to every grid) lies on it.
  w.infected!.nav.setBlocker(990001, { x: -1, z: 1, halfX: 3, halfZ: 0.2 } as never, true);
  const body = w.entities.get(w.infected!.spawn('infected.alpha', { x: 2.6, z: 1 }, { state: 'idle' }))!;
  body.health.current = 0;
  Object.assign(body.infected!, { state: 'dead', deadAt: w.tick - 120, recoverAt: -1 });
  w.infected!.settle(body);
  expect(solidLargeCorpse(body)).toBe(true);
  const walker = w.entities.get(w.npcs!.civilians.spawn('cashier', { x: 0, z: -3 }))!,
    goal = { x: 0, z: 4 },
    route = freshRoute(),
    need = actorRadius(walker) + actorRadius(body);
  expect(w.infected!.nav.visible(walker.transform, goal, actorRadius(walker)), 'the goal needs a route').toBe(false);
  vi.spyOn(w.npcs!.civilians, 'update').mockImplementation(() => {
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
