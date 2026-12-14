/** g-l9-rails (PO 2026-12-14: "This stop at the railway situaiton in L9 is not fun. Far too hard"): the rail stall is a 15 s hold,
 * nothing climbs aboard in its first 3 s, it gets one reinforcement wave instead of one every 6 s, the HUD names the climber to
 * shoot, and a leaper that lands on the hull climbs for 3 s before it bites (L9-11), like every other boarder. */
import { expect, test } from 'vitest';
import { loadLevel } from '../../../tools/sim-runner/load';
import { preset } from '../../../src/sim/progression/Campaign';
import { l9Of } from '../../../src/levels/L9/access';
import { l9Course, l9SetPieceTuning } from '../../../src/levels/L9/data';
import { placeCar } from '../../../src/levels/L9/driving/course';
import { busRoadTarget } from '../../../src/levels/L9/driving/bus';
import { objectiveText } from '../../../src/presentation/objectiveText';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import type { L9ScriptedAlpha } from '../../../src/levels/L9/LevelNineSetPieces';

test('L9 rail stall: 15 s hold, a 3 s boarding grace, one wave, and a landed leaper climbs 3 s before it bites', async () => {
  const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
  try {
    const l9 = l9Of(world.systems.missions!)!,
      d = l9.driving,
      s = d.state;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    world.systems.combat!.damage.god = true;
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!,
      at = busRoadTarget(d, l9Course.railX - 1);
    placeCar(d, car, at.x, at.z, 0);
    world.update();
    expect(s.stallAt, 'the APC stalls on the rails').not.toBeNull();
    const stallAt = s.stallAt!;
    expect(car.entity.vehicle!.nextBoardAt, 'nothing climbs aboard in the first 3 s').toBe(stallAt + l9SetPieceTuning.stall.firstBoardTicks);
    expect(objectiveText(world.systems.missions!, '')).toContain('hold out (0:15)');
    const firstWave = s.waves.length;
    expect(firstWave, 'one wave at the stall start').toBeGreaterThan(0);

    // A leaper pounce lands beside the hull: it clings at the rail and climbs for 3 s before its first bite.
    const p = car.entity.transform,
      id = world.systems.infected!.spawn('infected.alpha', { x: p.x, z: p.z + 6 }, { state: 'chase', alphaType: 'leaper' }),
      e = world.entities.get(id)!;
    Object.assign(e.transform, { x: p.x, z: p.z + car.physics.def.width / 2 + 0.3 });
    while (world.tick < stallAt + l9SetPieceTuning.stall.firstBoardTicks) world.update();
    const alpha: L9ScriptedAlpha = { id, role: 'leaper', piece: 'test', phase: 'air', at: world.tick, post: { x: p.x, z: p.z }, uses: 1 };
    (d.setPieces as unknown as { leaperLand(a: L9ScriptedAlpha, e: EntitySnapshot): void }).leaperLand(alpha, e);
    expect(alpha.phase, 'the leaper clings to the hull').toBe('hull');
    const climb = car.entity.vehicle!.apcBoarders![id]!;
    expect(climb.startedAt, 'its climb starts on landing').toBe(world.tick);
    expect(climb.nextHit - world.tick, 'L9-11: first bite after the 3 s climb').toBe(180);
    world.update();
    expect(objectiveText(world.systems.missions!, '')).toContain('climbing the hull');

    while (world.tick < stallAt + 15 * 60 - 1) world.update();
    expect(s.waves.length, 'no second wave during the stall').toBe(firstWave);
    expect(s.restarted).toBe(false);
    world.update();
    world.update();
    expect(s.restarted, 'the engine restarts after 15 s').toBe(true);
  } finally {
    world.dispose();
  }
}, 120_000);
