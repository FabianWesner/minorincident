// How a body lies on something flat: on its own seat and its own shoulder blades, by its cloth and skin (surface.ts), not by a measure for all.
import { clamp } from './math';
import { B, type Skeleton } from './skeleton';

const slices = 20, behind = 18;
/** How far the back of a body goes behind the hip joint, as [height above that joint, metres behind it], slice by slice, standing. */
function backs(s: Skeleton, b: number): [number, number][] {
  const t = s.rind[b], from = s.at[b], hip = s.at[B.hip], out: [number, number][] = [];
  for (let i = 0; i < slices; i++) {
    let r = 0;
    for (let k = behind - 3; k <= behind + 3; k++) r = Math.max(r, t[2 + i * 36 + k] * Math.cos(((k - behind) * Math.PI) / behind));
    if (r > 0) out.push([from[1] - hip[1] + t[0] + ((i + 0.5) / slices) * (t[1] - t[0]), r - (from[2] - hip[2])]);
  }
  return out;
}
export type Bed = {
  /** How far the trunk goes back beyond lying level, and how high the hip joint then is. */
  tilt: number; hip: number;
  /** How far the neck nods until the head is on a pillow of this height. */
  nod(pillow: number): number;
};
export function bedOf(s: Skeleton): Bed {
  const neck = s.at[B.head][1] - s.at[B.hip][1], tall = s.at[B.chest][1] - s.at[B.hip][1];
  // The seat of the trousers; a skirt gives way.
  const of = (b: number) => backs(s, b).filter(([y]) => y > -0.16 && y < 0.6 * tall), hips = of(B.hip).sort((a, c) => a[1] - c[1]);
  // A pouch at the back of the belt sinks into the bed: nobody lies on that alone.
  const seat = [...hips.slice(0, Math.ceil(hips.length * 0.85)), ...B.leg.flatMap(of)], blades = backs(s, B.chest).filter(([y]) => y > tall && y < 0.92 * neck);
  const deepest = (of: [number, number][]) => of.reduce((a, c) => (c[1] > a[1] ? c : a), [0, 0.1]);
  const low = deepest(seat);
  // The line that touches both, and a little of the bed gives way. The small of the back is soft; of the blades the middle slice counts, for a lock of hair or a
  // hood is thicker than the back in some.
  const blade = blades.sort((a, c) => a[1] - c[1])[Math.floor(blades.length * 0.6)] ?? low, slope = (low[1] - blade[1]) / Math.max(0.2, tall + 0.05 - low[0]);
  const tilt = clamp(Math.atan(slope), 0, 0.35), c = Math.cos(tilt), sn = Math.sin(tilt), hip = low[1] * c + low[0] * sn - 0.012;
  // The back of the head: how far it hangs over that line, and how long the lever is that brings it down or up.
  const skull = deepest(backs(s, B.head)), over = hip - (skull[1] * c + skull[0] * sn), lever = Math.max(0.08, skull[0] - neck + 0.05);
  return { tilt, hip, nod: pillow => clamp((pillow - over) / lever, -0.35, 0.6) };
}
