import { Rng } from '../../core/Rng';
import type { DistrictDecal } from '../districtArt';

// Each sheet occupies its own square decal. Rotating inside a stretched
// pavement atlas would shear print and shadows in different directions.
export function paperScatter(rows: DistrictDecal[], scene: string, height: (x: number, z: number) => number) {
  const rng = new Rng(87, scene);
  const used: [number, number][] = [];
  const diameter = 0.34;
  return (cell: number, x: number, z: number, w: number, d: number, yaw: number, count = 18) => {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (let i = 0; i < count; i++) {
      const a = (rng.next() - 0.5) * w,
        b = (rng.next() - 0.5) * d;
      const u = x + c * a + s * b,
        v = z - s * a + c * b;
      if (used.some(([px, pz]) => (px - u) ** 2 + (pz - v) ** 2 < diameter ** 2)) continue;
      const h = height(u, v);
      let level = true;
      for (const dx of [-0.17, 0, 0.17]) for (const dz of [-0.17, 0, 0.17]) if (Math.abs(height(u + dx, v + dz) - h) > 0.003) level = false;
      if (!level) continue;
      used.push([u, v]);
      rows.push({
        id: 'paper-' + rows.length,
        scene,
        cell,
        position: [u, h + 0.006, v],
        yaw: rng.next() * Math.PI,
        size: [diameter, diameter],
        ground: true,
      });
    }
  };
}
