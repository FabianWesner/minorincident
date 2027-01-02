import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l2Of } from '../../../src/levels/L2/access';
import { l2 } from '../../../src/levels/L2/data';

/** When the closing film (views/bridgeFilm.ts) turns from the gate to her face. */
const faceS = 2.2;

test('whoever follows her through the line is down before the film turns to her face, and nobody comes after', async () => {
  for (const seed of [1, 2]) {
    const { world, mission } = await loadMission('L2', seed);
    try {
      if (!world.tick) world.update();
      l2Of(mission)!.completed('doors');
      const s = mission.state.l2!,
        her = world.entities.get(1)!,
        ai = world.systems.infected!,
        { gateX } = l2.checkpoint;
      const hold = (x: number, z: number, n: number) => {
        for (let i = 0; i < n; i++) {
          her.health.current = her.health.max;
          Object.assign(her.transform, { x, z });
          world.spatial.set(1, x, z);
          world.update();
        }
      };
      hold(70, 30, 120);
      const inside = () => ai.active.filter(e => e.health.current > 0 && !e.hidden && e.transform.x > gateX).length;
      // Three by the gate, two by the side way, as they came with her in a played run.
      for (const [x, z] of [[77.2, 29], [77.4, 31], [78.2, 30], [82, 25.6], [81.6, 26.6]])
        ai.spawn('infected.runner', { x, z }, { state: 'chase' });
      hold(78.6, 30, 1);
      expect(s.crossedAt).toBeGreaterThan(0);
      expect(inside()).toBeGreaterThan(2);
      hold(78.6, 30, Math.round(faceS * 60));
      expect(inside()).toBe(0);
      for (let i = 0; i < 60 * 3; i++) {
        hold(78.6, 30, 1);
        expect(inside(), `${i} ticks later`).toBeLessThanOrEqual(1);
      }
    } finally {
      world.dispose();
    }
  }
}, 240_000);
