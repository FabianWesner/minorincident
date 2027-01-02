/**
 * Ten seconds after she took the wheel everybody still outside gets in (PO 2026-11-21: the departure must not wait for ever).
 * They used to be put at the door in one tick, before her eyes: whom she can see walks there, whom nobody sees is there already.
 */
import { expect, test } from 'vitest';
import { l8Of } from '../../../src/levels/L8/access';
import { apcBoarding } from '../../../src/levels/L8/zoo/boarding';
import { missionControls } from '../../../src/sim/missions/controls';
import { loadLevel } from '../../../tools/sim-runner/load';

test('who is still outside in her sight walks to the APC, and everybody is aboard', async () => {
  const world = await loadLevel('L8', 1);
  try {
    const mission = world.systems.missions!,
      zoo = l8Of(mission)!;
    mission.begin();
    zoo.advance();
    for (let tick = 0; tick < 60; tick++) world.update();
    const service = apcBoarding(zoo),
      door = world.systems.vehicles!.passengerDoor(zoo.state.carId),
      car = world.entities.get(zoo.state.carId)!.transform,
      { director } = world.systems.infected!,
      length = Math.hypot(door.x - car.x, door.z - car.z),
      out = { x: (door.x - car.x) / length, z: (door.z - car.z) / length },
      ids = zoo.passengers();
    missionControls(world).teleport(1, { x: door.x + out.x * 6, z: door.z + out.z * 6 });
    world.update();
    for (const [i, id] of ids.entries())
      Object.assign(world.entities.get(id)!.transform, { x: door.x + out.x * 9 - out.z * (i - ids.length / 2), z: door.z + out.z * 9 + out.x * (i - ids.length / 2) });
    const before = new Map<number, { x: number; z: number }>(),
      jumps: string[] = [];
    let walked = 0;
    const aboard = () => ids.every(id => world.entities.get(id)!.hidden || service.owns(world.entities.get(id)!));
    for (let tick = 0; tick < 60 * 60 && !ids.every(id => world.entities.get(id)!.hidden); tick++) {
      for (const id of ids) before.set(id, { ...world.entities.get(id)!.transform });
      service.admitAll(ids);
      service.advance();
      for (const id of ids) {
        const e = world.entities.get(id)!,
          was = before.get(id)!,
          m = Math.hypot(e.transform.x - was.x, e.transform.z - was.z);
        if (m > 0.01) walked++;
        if (m > 0.3 && !director.unwatched(was)) jumps.push(`${id}: ${m.toFixed(1)} m`);
      }
      world.tick++;
    }
    expect(ids.length).toBeGreaterThan(1);
    expect(jumps).toEqual([]);
    expect(walked).toBeGreaterThan(60);
    expect(aboard()).toBe(true);
  } finally {
    world.dispose();
  }
}, 180_000);
