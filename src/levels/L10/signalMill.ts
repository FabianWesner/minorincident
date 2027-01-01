import type { DistrictLayout } from '../../content/districts/types';

/** A burning windmill beside the first bend: seen from the whole crash road, passed on the way to the farms (PO 2026-12-31).
 * `yaw` turns its door and sails towards the camera above; for whoever comes along the road from the river the cap stands at
 * `roadYaw`, or she would see the sails from their edge. Heights and lengths in metres. */
export const signalMill = { x: 616, z: -21, yaw: 0.3, roadYaw: -1.05, halfM: 2.6, hubM: 8, sailM: 5.6, tipM: 13.6 } as const;

/** The work lamp and generator that stood in the yard; the fire lights it now. */
const replaced = new Set(['prop.light-tower:1015', 'prop.cure-generator:1016']);

export function placeSignalMill(layout: DistrictLayout): void {
  const { x, z, halfM, hubM } = signalMill;
  layout.placements = layout.placements.filter(p => !replaced.has(p.id));
  layout.colliders.push({
    id: 'l10-signal-mill/solid',
    minTier: 0,
    maxTier: 6,
    aabb: { min: [x - halfM, 0, z - halfM], max: [x + halfM, hubM, z + halfM] },
  });
}
