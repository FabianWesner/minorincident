import { afterEach, expect, test, vi } from 'vitest';
import { SimWorld } from '../../src/sim/world/SimWorld';
import { actorRadius, solidLargeCorpse } from '../../src/sim/world/SolidRegistry';
import { walkNpc } from '../../src/sim/npc/walk';
import { freshRoute } from '../../src/sim/steering/route';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

test('steering: a body pinned against a solid corpse the route grid does not know walks out and round it', async () => {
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
  const body = w.entities.get(w.infected!.spawn('infected.alpha', { x: 0, z: 0 }, { state: 'idle' }))!;
  body.health.current = 0;
  Object.assign(body.infected!, { state: 'dead', deadAt: w.tick - 120, recoverAt: -1 });
  w.infected!.settle(body);
  expect(solidLargeCorpse(body)).toBe(true);
  // A walker straight behind the corpse, its goal straight ahead beyond it: the grid sees an open line, and every step is
  // pushed straight back out of the body.
  const walker = w.entities.get(w.npcs!.civilians.spawn('cashier', { x: 0, z: -1.4 }))!,
    goal = { x: 0, z: 3.5 },
    route = freshRoute(),
    need = actorRadius(walker) + actorRadius(body);
  expect(w.infected!.nav.visible(walker.transform, goal, actorRadius(walker))).toBe(true);
  vi.spyOn(w.npcs!.civilians, 'update').mockImplementation(() => {
    walkNpc(w, walker, goal, 2, route, 0.2);
  });
  let pinnedTicks = 0;
  for (let i = 0; i < 600 && Math.hypot(walker.transform.x - goal.x, walker.transform.z - goal.z) > 0.3; i++) {
    w.update();
    if (w.solids.pinned(walker.id)) pinnedTicks++;
    expect(Math.hypot(walker.transform.x - body.transform.x, walker.transform.z - body.transform.z)).toBeGreaterThanOrEqual(need - 0.021);
  }
  expect(pinnedTicks, 'the corpse did pin the walker').toBeGreaterThan(0);
  expect(Math.hypot(walker.transform.x - goal.x, walker.transform.z - goal.z), 'walked out and round the corpse').toBeLessThan(0.3);
  expect(w.solids.offenders).toEqual([]);
}, 60_000);
