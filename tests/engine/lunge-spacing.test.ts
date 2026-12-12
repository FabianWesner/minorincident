import { expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { SimPhase } from '../../src/core/SimPhase';

test('active ordinary lunges retain their approach through soft crowd spacing, with physical clearance', async () => {
  for (const active of [false, true]) {
    const world = new SimWorld();
    await world.init();
    world.loadScenario('horde-arena', 1);
    try {
      const ai = world.systems.infected!;
      const runner = world.entities.get(ai.spawn('infected.runner', { x: 3, z: 0 }, { state: 'chase' }))!;
      const neighbor = world.entities.get(ai.spawn('infected.runner', { x: 2.2, z: 0 }, { state: 'chase' }))!;
      world.events.on('sim.tick', () => {
        Object.assign(runner.transform, { x: 3, z: 0 });
        Object.assign(neighbor.transform, { x: 2.2, z: 0 });
        for (const e of [runner, neighbor]) world.spatial.set(e.id, e.transform.x, e.transform.z);
        Object.assign(runner.infected!, { state: 'attack', special: 'lunge', until: world.tick + (active ? 0 : 1), activeUntil: world.tick + 30 });
      }, SimPhase.missions);
      let separatedX = 0;
      world.events.on('sim.tick', () => { separatedX = runner.transform.x; }, SimPhase.cleanup + 0.1);
      world.update();
      if (active) expect(separatedX).toBe(3);
      else expect(separatedX).toBeGreaterThan(3);
      expect(Math.hypot(runner.transform.x - neighbor.transform.x, runner.transform.z - neighbor.transform.z)).toBeGreaterThanOrEqual(0.7);
    } finally { world.dispose(); }
  }
});
