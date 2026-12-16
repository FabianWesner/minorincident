import { l4PerimeterSegments, l4WallSlots } from '../../src/levels/L4/perimeter';
import { expect, test, vi } from 'vitest';
import { loadMission } from '../../tools/sim-runner/load';

/**
 * g-vehicle-campaign (L4 tank collisionM/198, collisionM/282): a barricade vault must survive the whole tick.
 * Cleanup separation grounded the airborne body and the contact commit then rolled every crossing pose back
 * into the wire; the body stood at the near face for ~20 ticks and finally popped ~2 m across (127 m/s).
 */
test('a wire vault crosses on its arc through separation and the contact commit, without a pop', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('turn');
    const ai = world.systems.infected!;
    vi.spyOn(ai.director, 'update').mockImplementation(() => {});
    for (const e of [...ai.active]) ai.release(e);
    // PO 2026-12-16: L4 has no wall any more; the shared barricade vault is tested on one of its old wire slots placed by hand.
    const slot = l4WallSlots[7],
      rail = world.entities.get(world.systems.barricades!.spawn(slot))!;
    rail.archetype = 'l4.wire-wall';
    const seg = l4PerimeterSegments[7];
    world.solids.setBarrier(slot.id, { x: seg.x, z: seg.z, y: 0.56, halfY: 0.56, halfX: seg.length / 2 + 0.01, halfZ: 0.2 });
    expect(rail?.barricade?.intact).toBe(true);
    const climber = world.entities.get(ai.spawn('infected.butcher', { x: rail.transform.x, z: rail.transform.z - 1.1 }))!;
    world.update();
    expect(world.systems.barricades!.vault(climber, rail)).toBe(true);
    const { to } = climber.infected!.vault!;
    let last = { x: climber.transform.x, z: climber.transform.z },
      largestStep = 0,
      highest = 0,
      ticks = 0;
    for (; ticks < 120 && climber.infected!.vault; ticks++) {
      world.update();
      const p = climber.transform;
      largestStep = Math.max(largestStep, Math.hypot(p.x - last.x, p.z - last.z));
      highest = Math.max(highest, p.y);
      last = { x: p.x, z: p.z };
    }
    expect(climber.infected!.vault, 'the vault ends').toBeUndefined();
    // The authored arc crosses 1.8-2.5 m in 24 ticks (<= 0.11 m per tick); a rollback-then-projection pop moved 2 m at once.
    expect(largestStep, 'no single-tick pop across the wire').toBeLessThan(0.2);
    expect(highest, 'the committed body is airborne over the wire').toBeGreaterThan(1.7);
    expect(Math.hypot(climber.transform.x - to.x, climber.transform.z - to.z), 'lands on the far side').toBeLessThan(0.3);
    expect(climber.transform.y).toBeLessThan(0.8);
  } finally {
    vi.restoreAllMocks();
  }
}, 120_000);
