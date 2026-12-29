import type { Placement } from '../../../content/districts/types';
import type { BedLayout } from '../../../render/district/StreetPlanting';

// Local X at the foundation, local Z at the window, outside the porch stairs.
// The other two houses already have the side bed and veranda planting.
const sills: Readonly<Record<string, readonly [number, number][]>> = {
  'bld.house-a': [[1.82, 1.37]],
  'bld.house-d': [
    [2.21, -1.94],
    [2.21, 1.94],
  ],
};
const halfBed = 0.756;
const depth = 1.19;

export function porchBeds(lots: readonly Placement[]): BedLayout {
  return (plant, shrub, compact, random) => {
    for (const lot of lots) {
      const row = sills[lot.assetId];
      if (!row) continue;
      const [x, , z] = lot.position;
      const c = Math.cos(lot.yaw) * lot.scale[0];
      const s = Math.sin(lot.yaw) * lot.scale[0];
      for (const [front, side] of row) {
        const bloomCount = compact ? 7 : 12;
        for (let i = 0; i < bloomCount; i++) {
          const u = front + depth * random();
          const v = side + (2 * random() - 1) * halfBed;
          plant(x + c * u + s * v, z + c * v - s * u, 0.76 + 0.56 * random(), i % 3 !== 0);
        }
        for (const offset of [-0.544, 0, 0.544]) {
          const u = front + random() * 0.2;
          const v = side + offset;
          const size = 1.024 + random() * 0.393;
          shrub(x + c * u + s * v, size * 0.167, z + c * v - s * u, lot.yaw + random(), size);
        }
      }
    }
  };
}
