/** Owns the level's evacuation staging, passenger observations and capture fixtures. */
import assert from 'node:assert/strict';
import { ordinaryEvac, type EvacPolicy } from '../evacPolicy';
import { campaignNeighbor } from '../../campaignOrder';
export const evac: EvacPolicy = {
  ...ordinaryEvac,
  selected: review => review !== campaignNeighbor('L8', -5) && review !== campaignNeighbor('L8', -1),
  async run({ session, load, capture }) {
    await load('L8');
    const l8 = await session.page.evaluate(() => {
      const w = window.__EVAC_GAME__!.world,
        zoo = (w.systems.missions!.controller as import('../../../../../src/levels/L8').L8Controller).level,
        id = zoo.state.busId;
      return {
        id,
        at: w.entities.get(id)!.transform,
        roster: zoo.state.roster.map(id => ({ id, hidden: w.entities.get(id)!.hidden })),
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
