/** Owns the level's evacuation staging, passenger observations and capture fixtures. */
import assert from 'node:assert/strict';
import { ordinaryEvac, type EvacPolicy } from '../evacPolicy';
export const evac: EvacPolicy = {
  ...ordinaryEvac,
  selected: review => review !== 'L3' && review !== 'L7',
  async run({ session, load, capture }) {
    await load('L8');
    const l8 = await session.page.evaluate(() => {
      const w = window.__EVAC_GAME__!.world,
        id = (w.systems.missions!.controller as unknown as { level: import('../../../../../src/levels/L8/LevelEightZoo').LevelEightZoo })
          .level.state.busId;
      return {
        id,
        at: w.entities.get(id)!.transform,
        roster: (
          w.systems.missions!.controller as unknown as { level: import('../../../../../src/levels/L8/LevelEightZoo').LevelEightZoo }
        ).level.state.roster.map(id => ({ id, hidden: w.entities.get(id)!.hidden })),
      };
    });
    assert.ok(
      l8.roster.every(e => !e.hidden),
      'L8 carried group has unloaded',
    );
    await capture('l8-unloaded', [l8.at.x, 1.4, l8.at.z], 0, l8.id);
    assert.deepEqual(session.errors, []);
  },
};
