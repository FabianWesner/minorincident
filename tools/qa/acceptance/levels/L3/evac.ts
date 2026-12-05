/** Owns the level's evacuation staging, passenger observations and capture fixtures. */
import assert from 'node:assert/strict';
import { ordinaryEvac, type EvacPolicy } from '../evacPolicy';
import { l3Dressing } from '../../../../../src/levels/L3/layout';
import { campaignNeighbor } from '../../campaignOrder';
export const evac = {
  ...ordinaryEvac,
  selected: (review, negative) => !negative && review !== campaignNeighbor('L3', 4),
  outputPrefix: review => (review === 'L3' ? 'l3-recheck-' : ''),
  async run({ session, load, capture }) {
    await load('L3');
    const coaches = l3Dressing.filter(d => d.assetId === 'veh.evac-bus');
    for (const [index, coach] of coaches.entries()) {
      // Keep the courier in front of the subject: behind it, the normal
      // foreground-occlusion system legitimately cuts the coach out of the shot.
      await session.page.evaluate(async coach => {
        window.__SS__!.teleport('player', { x: coach.x + 6, z: coach.z + 5 });
        await window.__SS__!.step(1);
      }, coach);
      await capture(`l3-bus${index}`, [coach.x, 1.4, coach.z]);
    }
  },
  read: game => {
    const passengers = game.view.diagnostics().levels.flatMap(level => level.passengers ?? []);
    return { staticPassengers: passengers.filter(p => p.visible).length };
  },
  verifyCapture(name, actual) {
    if (name.startsWith('l3-')) assert.equal(actual.staticPassengers, 12, 'both L3 coaches retain six passengers');
  },
} satisfies EvacPolicy;
declare module '../evacPolicy' {
  interface EvacFields {
    staticPassengers: ReturnType<typeof evac.read>['staticPassengers'];
  }
}
