import { expect, test } from 'vitest';
import { loadMission } from '../../tools/sim-runner/load';
import { l4Breaches } from '../../src/levels/L4/perimeter';
import { setArmyApproach } from '../../src/levels/L4/actorState';
import { navFor } from '../../src/sim/steering/grids';
import { l4Of } from '../../src/levels/L4/access';
import { testInternals as l4Internals } from '../../src/levels/L4/LevelFourWar';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';

// g-threat-main round 3: the l4-contact "outside-wire routing" replay found two army-approach natives standing still beside the
// north breach with a live route (seed 1, god mode, after the war-0 opening shift). Both are latent steering defects that the
// shifted timeline exposed; main's code path is the same.
//  #293: its step was rolled back against a downed (turning) soldier, a body that never walks away and that no grid knows.
//        Only dead corpses counted as `pinned`, so a body without its own stall window pressed into it forever
//        (covered in tests/engine/steering-solids.test.ts).
//  #201: its collapse goal snapped (on the main grid) into a sealed pocket of its district grid; every crowd search failed and
//        the body idled. Army approaches now route to the reachable cell nearest the goal, as wide bodies do.

async function northBreachWorld(): Promise<{ world: SimWorld; dispose: () => void }> {
  const { world, mission } = await loadMission('L4', 1);
  mission.loadCheckpoint('turn');
  const state = mission.state.l4!,
    ai = world.systems.infected!;
  for (const e of [...ai.active]) ai.release(e);
  for (const e of world.entities.iterate()) if (e.civilian && e.id !== 1) e.hidden = true;
  for (const segment of l4Breaches.north.segments) {
    const wall = [...world.entities.iterate()].find(e => e.barricade?.slot.id === `l4-wall-${segment}`)!;
    wall.health.current = 0;
    world.solids.setBarrier(`l4-wall-${segment}`, null);
  }
  world.systems.barricades!.update();
  state.breaches = { north: { announcedAt: world.tick, openAt: world.tick } };
  // The replay's phase. Every soldier is hidden, so no retreat order rewrites the test body's goal.
  state.phase = 'collapse';
  l4Internals(l4Of(mission)!).fence.length = 0;
  // The courier waits deep inside the camp: nothing in this test sees or hears her.
  const player = world.entities.get(1)!;
  Object.assign(player.transform, { x: -30, z: 18 });
  world.physics.playerBody!.setTranslation(player.transform, true);
  world.physics.playerBody!.setNextKinematicTranslation(player.transform);
  return { world, dispose: () => world.dispose() };
}

function armyNative(world: SimWorld, at: { x: number; z: number }, goal: { x: number; z: number }): EntitySnapshot {
  const ai = world.systems.infected!;
  const e = world.entities.get(ai.spawn('infected.firefighter', at, { state: 'idle' }))!;
  expect(e.infected!.human, 'the stalled body was a native (archetype brain)').toBeFalsy();
  e.infected!.scripted = { ...goal };
  setArmyApproach(e, true);
  return e;
}

test('L4 collapse: an army approach whose goal lies in a sealed pocket of its grid walks to the nearest reachable cell', async () => {
  const { world, dispose } = await northBreachWorld();
  try {
    const start = { x: -12, z: -22 };
    const probe = armyNative(world, start, start);
    const nav = navFor(world, probe, 'brain');
    world.systems.infected!.release(probe);
    const from = nav.nearestCell(start.x, start.z, 0.35);
    const reach = nav.reachableFrom(from);
    // A free cell this body's grid cannot reach, next to reachable ground (the replay's goal snapped into such a pocket). The
    // replay's own pocket (camp-east, x -6..16, z -12..6) was a hollow building interior that the render-model collision
    // (g-building-collision) fills; the nearest such pocket to the start anywhere in the camp streets is used instead.
    let pocket = -1,
      best = Infinity;
    for (let z = -60; z <= 60; z += 0.5)
      for (let x = -90; x <= 70; x += 0.5) {
        // At least 8 m out, so the walk to it is a real route (a pocket at the start would pass without moving).
        if (Math.hypot(x - start.x, z - start.z) >= best || Math.hypot(x - start.x, z - start.z) < 8) continue;
        const c = nav.nearestCell(x, z, 0.35);
        if (c < 0 || reach[c] || nav.x(c) !== nav.x(nav.cell(x, z)) || nav.z(c) !== nav.z(nav.cell(x, z))) continue;
        let near = false;
        for (let dz = -4; dz <= 4 && !near; dz++)
          for (let dx = -4; dx <= 4 && !near; dx++) {
            const n = nav.cell(x + dx * 0.5, z + dz * 0.5);
            near = n >= 0 && !!reach[n];
          }
        if (near) {
          pocket = c;
          best = Math.hypot(x - start.x, z - start.z);
        }
      }
    expect(pocket, 'the camp streets hold a sealed pocket cell beside reachable ground').toBeGreaterThanOrEqual(0);
    const goal = { x: nav.x(pocket), z: nav.z(pocket) };
    expect(Math.hypot(goal.x - start.x, goal.z - start.z), 'the pocket starts at least 8 m from the body').toBeGreaterThanOrEqual(8);
    const e = armyNative(world, start, goal);
    let closest = Math.hypot(e.transform.x - goal.x, e.transform.z - goal.z);
    for (let tick = 0; tick < 2400 && closest > 3; tick++) {
      world.update();
      closest = Math.min(closest, Math.hypot(e.transform.x - goal.x, e.transform.z - goal.z));
    }
    expect(closest, `the native walks to reachable ground beside the pocket (${goal.x}, ${goal.z})`).toBeLessThanOrEqual(3);
    expect(Math.hypot(e.transform.x - start.x, e.transform.z - start.z), 'the body actually moved').toBeGreaterThan(4);
  } finally {
    dispose();
  }
}, 180_000);
