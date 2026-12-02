/** Owns the level's threat audit counterexamples and policy contract checks. */
import assert from 'node:assert/strict';

import { l9Groups, l9Encounters } from '../../../../../src/levels/L9/data';
import { crossing } from '../../../../../src/content/districts/crossing';

export function proveThreat(): void {
  const riskGroups = l9Groups.filter(group => group.runners + group.alphas > 1);
  assert.equal(
    riskGroups.length,
    crossing.routes.reduce((count, route) => count + route.risks.length, 0),
    'every authored risk group remains covered',
  );
  for (const group of riskGroups) {
    const detour = crossing.routes.find(route => route.id === group.route)!.detour;
    for (let i = 1; i < detour.length; i++) {
      const a = detour[i - 1],
        b = detour[i],
        dx = b[0] - a[0],
        dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((group.at[0] - a[0]) * dx + (group.at[1] - a[1]) * dz) / (dx * dx + dz * dz)));
      assert(
        Math.hypot(group.at[0] - a[0] - t * dx, group.at[1] - a[1] - t * dz) >= l9Encounters.avoidM,
        `${group.id}: preserve the authored safe detour`,
      );
    }
  }
}
