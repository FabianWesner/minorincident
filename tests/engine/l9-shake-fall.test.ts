import { expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { preset } from '../../src/sim/progression/Campaign';
import { l9Of } from '../../src/levels/L9/access';
import { dCos, dSin } from '../../src/core/deterministicMath';

/**
 * g-vehicle-campaign (L9 hatch/214, P3 queue note): a boarder shaken off the APC rail fell 1.1 m and moved 1.5 m
 * sideways in the tick after the throw. It now starts its knockdown on the rail and falls outward under gravity.
 */
test('L9: a boarder thrown off the APC rail falls from it in its knockdown, without a one-tick drop', async () => {
  const world = await loadLevel('L9', 1, preset('L9-default'));
  const id = l9Of(world.systems.missions!)!.state.carId,
    car = world.systems.vehicles!.cars.get(id)!,
    p = car.entity.transform;
  const leaper = world.entities.get(world.systems.infected!.spawn('infected.runner', { x: p.x, z: p.z + 4 }, { state: 'chase' }))!;
  // Cling at the side rail exactly as LevelNineSetPieces.leaperLand poses it.
  const side = 1,
    reach = car.physics.def.width / 2 + 0.12,
    along = -car.physics.def.length * 0.25;
  const c = dCos(p.yaw),
    s = dSin(p.yaw);
  Object.assign(leaper.transform, { x: p.x + c * along + s * side * reach, z: p.z - s * along + c * side * reach, y: p.y + 0.8 });
  world.spatial.set(leaper.id, leaper.transform.x, leaper.transform.z);
  const vehicle = car.entity.vehicle!;
  vehicle.attached.push(leaper.id);
  leaper.attachedTo = id;
  (vehicle.apcBoarders ??= {})[leaper.id] = { startedAt: world.tick - 180, nextHit: world.tick + 60, side };
  const rail = { ...leaper.transform };
  world.systems.vehicles!.release(car);
  expect(leaper.attachedTo).toBeUndefined();
  expect(leaper.transform.y, 'the knockdown starts at the rail height').toBeCloseTo(rail.y, 5);
  expect(Math.hypot(leaper.transform.x - rail.x, leaper.transform.z - rail.z), 'no sideways release step').toBeLessThan(1e-6);
  expect(leaper.combat!.reaction?.heavy, 'the knockdown starts on the rail').toBe(true);
  let last = { ...leaper.transform },
    largestStep = 0,
    largestDrop = 0,
    ticks = 0;
  for (; ticks < 90 && leaper.infected!.thrownBy !== undefined; ticks++) {
    world.update();
    const q = leaper.transform;
    largestStep = Math.max(largestStep, Math.hypot(q.x - last.x, q.z - last.z));
    largestDrop = Math.max(largestDrop, last.y - q.y);
    last = { ...q };
  }
  expect(leaper.infected!.thrownBy, 'the fall lands').toBeUndefined();
  expect(ticks, 'a fall of about half a second').toBeGreaterThan(15);
  expect(ticks).toBeLessThan(45);
  expect(largestStep, 'no one-tick sideways pop').toBeLessThan(0.15);
  expect(largestDrop, 'no one-tick drop to the floor').toBeLessThan(0.35);
  const floor = (world.systems.districts?.groundHeight(leaper.transform.x, leaper.transform.z) ?? 0) + 0.7;
  expect(leaper.transform.y).toBeCloseTo(floor, 3);
  const outward = (leaper.transform.x - rail.x) * s + (leaper.transform.z - rail.z) * c;
  expect(outward, 'lands clear of the rail, outward').toBeGreaterThan(1);
}, 120_000);
