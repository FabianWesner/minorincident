import { fruit, type colors } from '../../../render/loose/scatter';

const inks = ['red', 'gold', 'green', 'plum'] as const;

export interface MarketDrop {
  kind: keyof typeof colors;
  x: number;
  z: number;
  scale: number;
  yaw: number;
}

/** L2 tiled-market spiral, opened just enough for non-overlapping contact discs at rest. */
export function marketSpill(low: boolean): MarketDrop[] {
  const drops: MarketDrop[] = [];
  const count = low ? 17 : 29;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    let x = -46.36 + 0.76 * Math.cos(i * 2.4) - 0.58 * t;
    let z = -43.82 + 2.71 * t * t + 0.21 * Math.sin(i * 3.1);
    const scale = 1 + 0.14 * Math.cos(i * 3);
    for (let n = 0; n < 16; n++) {
      if (drops.every(d => Math.hypot(d.x - x, d.z - z) >= (scale + d.scale) * fruit.radius + 0.005)) break;
      x += 0.047 * Math.sin(n * 1.7);
      z += 0.052;
    }
    drops.push({ x, z, scale, yaw: i * 2.4, kind: inks[i % 4] });
  }
  return drops;
}
