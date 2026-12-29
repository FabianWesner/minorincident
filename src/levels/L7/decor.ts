/**
 * Render-only refugee and military remnants along the Northgate approach of the retained Fairhaven district (D-FAIR with the
 * level's own placements), between its existing wrecks and outside the 10 m road (src/sim/district/decor.ts).
 */
import { decorPlacement, type DecorSpot } from '../../sim/district/decor';
import type { DistrictId, Placement } from '../../content/districts/types';

/** The Northgate decor (undefined unless the district carries this level's placements). */
export function northgateDecor(district: DistrictId, placements: readonly Placement[]): Placement[] | undefined {
  if (district !== 'D-FAIR' || !placements.some(p => p.id.startsWith('l7-'))) return undefined;
  const themes = [
    ['prop.crates', 'decay.dropped-belongings', 'decay.broken-glass'],
    ['prop.sandbag-pallet', 'decay.broken-glass', 'decay.dropped-belongings'],
    ['prop.crates', 'prop.bench', 'decay.broken-glass'],
    ['prop.sandbag-pallet', 'decay.furniture-barricade', 'decay.dropped-belongings'],
  ];
  const list: Placement[] = [],
    occupied = placements.filter(p => p.minTier <= 6 && p.maxTier >= 6);
  const ground = (x: number) => Math.min(3.9, Math.max(0, ((Math.floor((x - 85) / 5) * 5) / 130) * 3.9));
  const blocked = (p: Placement) => {
    const a = p.visualAabb;
    return [...occupied, ...list].some(q => {
      const b = q.visualAabb;
      return !(a.min[0] >= b.max[0] + 0.5 || a.max[0] <= b.min[0] - 0.5 || a.min[2] >= b.max[2] + 0.5 || a.max[2] <= b.min[2] - 0.5);
    });
  };
  // Four varied refugee and military remnants fill the long Northgate approach
  // between its existing wrecks. Their full AABBs stay outside the 10 m road.
  for (const [i, x] of [233, 195, 157, 119].entries()) {
    const side = i % 2 ? -1 : 1,
      theme = themes[i];
    for (const [j, asset] of theme.entries()) {
      const debris = asset === 'decay.broken-glass';
      const px = x + (j ? (j === 1 ? 1 : -1) * (debris ? 3.3 : 2.4) : 0);
      const spot: DecorSpot = {
        asset,
        x: px,
        z: 15 + side * (debris ? 6.4 : 6.8 + (j ? 2.3 : 0)),
        y: ground(px),
        yaw: i * 0.63 + j * 0.8,
        scale: j ? 0.82 : 1,
      };
      const p = decorPlacement('D-FAIR', list.length + i * 2, spot);
      // Keep the whole footprint on one terrace, including rotated bedrolls
      // and pallets: sampling only the centre can leave an edge over a riser.
      if (p.position[1] < 3.9) {
        const tile = 85 + Math.floor((px - 85) / 5) * 5;
        const half = (p.visualAabb.max[0] - p.visualAabb.min[0]) / 2;
        const dx = Math.max(tile + half + 0.03, Math.min(tile + 5 - half - 0.03, px)) - px;
        p.position[0] += dx;
        p.visualAabb.min[0] += dx;
        p.visualAabb.max[0] += dx;
      }
      p.id = `decor-l7-northgate-${i}-${j}`;
      if (j === 0) p.roadLife = true;
      if (!blocked(p)) list.push(p);
    }
  }
  return list;
}
