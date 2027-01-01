import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l4Of } from '../../../src/levels/L4/access';
import { l4 } from '../../../src/levels/L4/data';

test('the tank yields to a pedestrian at the front plate and resumes when the lane clears', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('turn');
    const war = l4Of(mission)!,
      person = [...world.entities.iterate()].find(e => e.civilian?.adult && !e.civilian.pet && !e.hidden && !e.infected && e.health.current > 0)!;
    person.civilian!.state = 'calm';
    war.spectacle.startTank();
    war.s.tankS = 17;
    Object.assign(person.transform, { x: -49, z: 47 });
    war.spectacle.updateTank();
    expect(war.s.tankS).toBe(17);
    expect(person.civilian!.vehicleYield?.until).toBeGreaterThan(world.tick);
    Object.assign(person.transform, { x: -49, z: 40 });
    war.spectacle.updateTank();
    expect(war.s.tankS).toBeCloseTo(17 + l4.tank.speedMs / 60);
  } finally {
    world.dispose();
  }
}, 180_000);
