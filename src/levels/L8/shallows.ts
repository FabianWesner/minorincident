import { dSin, dCos } from '../../core/deterministicMath';

// The same world-space outline drives the painted bed, surface and audio.
export const crossings = [
  [-42, -32, 0],
  [42, 32, 0],
  [60, -14, Math.PI / 2],
  [-60, -14, Math.PI / 2],
  [60, 14, Math.PI / 2],
] as const;
export const halfDeck = 3.12;
export const channelCenter = (z: number) => 0.24 * dSin(z * 1.52);
export const channelWidth = (z: number) => 1.893 + 0.308 * dSin(z * 1.13) + 0.334 * dCos(z * 0.824);

const lagoon: [number, number][] = [];
let x = 150,
  y = 428;
for (const [a, b, c, d, u, v] of [
  [192, 354, 221, 358, 291, 260],
  [361, 162, 445, 184, 578, 193],
  [711, 202, 815, 88, 901, 324],
  [987, 560, 735, 543, 799, 721],
  [815, 876, 545, 902, 484, 816],
  [423, 730, 256, 831, 182, 706],
  [110.6667, 643.3333, 100, 550.6667, 150, 428],
]) {
  for (let i = 0; i < 20; i++) {
    const t = i / 20,
      s = 1 - t;
    lagoon.push([
      ((s * s * s * x + 3 * s * s * t * a + 3 * s * t * t * c + t * t * t * u) / 1024 - 0.5) * 28,
      ((s * s * s * y + 3 * s * s * t * b + 3 * s * t * t * d + t * t * t * v) / 1024 - 0.5) * 28 - 32,
    ]);
  }
  x = u;
  y = v;
}
export const pond = lagoon;
export function waterHeight(x: number, z: number) {
  if (Math.abs(x) < 14 && Math.abs(z + 32) < 14) {
    let inside = false;
    for (let i = 0, j = pond.length - 1; i < pond.length; j = i++) {
      const a = pond[i],
        b = pond[j];
      if (a[1] > z !== b[1] > z && x < a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1])) inside = !inside;
    }
    if (inside) return 0.29;
  }
  for (let i = 0; i < crossings.length; i++) {
    const p = crossings[i],
      dx = x - p[0],
      dz = z - p[1],
      across = p[2] ? -dx : dz,
      along = p[2] ? dz : dx;
    if (Math.abs(across) > halfDeck && Math.abs(across) < 13.24 && Math.abs(along - channelCenter(across)) < channelWidth(across))
      return 0.22;
  }
  return 0;
}
