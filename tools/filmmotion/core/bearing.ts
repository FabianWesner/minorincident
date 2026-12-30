import { A, P, type Pose } from './pose';
import { clamp, ease, mix } from './math';

/** Five blended responses. For the living these are brave, curious, scared, frozen and angry.
 * For infected they are raging, stalking, timid, slack and following. */
export const responses = ['advance', 'study', 'shrink', 'still', 'react'] as const;
export type Bearing = Record<typeof responses[number], number>;
export const neutral = (): Bearing => ({ advance: 0, study: 0, shrink: 0, still: 0, react: 0 });

/** Before the limb solver, so the usual joint limits and clearance still apply. */
export function carryBody(p: Pose, b: Bearing, ill: boolean, t: number, stride: number, go: number, gaze: number, nod: number, height: number) {
  const { advance: a, study: l, shrink: s, still: d, react: r } = b;
  const total = a + l + s + d + r;
  // Only who goes at somebody carries it that far: fists up before the chest, the weight ahead.
  const fists = ill ? 0 : ease(0.48, 0.7, a);
  const sway = Math.sin(t * 2.4), jerk = Math.sin(t * 18) * Math.max(0, Math.sin(t * 5));
  const bow = ill ? 0.79 * a + 0.65 * l - 0.18 * s - 0.07 * d + 0.16 * r : (-0.08 + 0.42 * fists) * a + 0.52 * l + 0.08 * s - 0.3 * d + 0.26 * r;
  const twist = ill ? -0.85 * s + 0.52 * r * gaze : -0.24 * s + 0.42 * r;
  p[P.belly] = p[P.belly] * (1 - 0.9 * total) + 0.5 * bow;
  p[P.chest] = p[P.chest] * (1 - 0.86 * total) + 0.5 * bow;
  p[P.belly + 2] += twist * 0.4;
  p[P.chest + 2] += twist * 0.6;
  p[P.chest + 1] += ill ? 0.23 * d * sway + 0.16 * l * Math.sin(t * 1.65) : 0.12 * l;
  if (ill) {
    p[P.head] = mix(p[P.head], gaze, l) + a * 0.21 * jerk - 0.38 * s;
    p[P.head + 1] = mix(p[P.head + 1], nod, l) + 0.18 * a * jerk - 0.25 * s;
    p[P.head + 2] = p[P.head + 2] * (1 - total) + 0.54 * d + 0.14 * sway * d - 0.18 * s;
  } else {
    p[P.head + 1] += 0.49 * s - 0.29 * l - 0.1 * a;
    p[P.head + 2] += l * 0.44;
  }
  for (let k = 0; k < 2; k++) {
    const o = P.arm[k], side = k ? -1 : 1, beat = stride * go * side;
    const swing = ill
      ? (2.12 + 0.19 * jerk + 0.16 * beat) * a + (0.35 + 0.21 * beat) * l + 0.72 * s + (0.2 * sway + 0.1 * beat - 0.12) * d + (0.55 + 0.61 * side + 0.23 * beat) * r
      : mix(0.08 + 0.43 * beat, 0.95 + 0.12 * beat + 0.22 * side, fists) * a + (-0.24 + 0.24 * beat) * l + 1.06 * s - 0.16 * d + (1.02 - 0.58 * side) * r;
    const out = ill ? 1.03 * a + 0.1 * l + 0.25 * s + 0.12 * d + (0.47 + 0.23 * side) * r
      : mix(0.86, 0.3, fists) * a + 0.28 * l + 0.28 * s + (0.62 + 0.03 * Math.sin(t * 23)) * d + 0.82 * r;
    const elbow = ill ? 0.48 * a + 1.12 * l + 1.87 * s + 0.1 * d + 0.46 * r
      : mix(0.61, 1.75, fists) * a + 0.32 * l + 2.06 * s + 0.42 * d + 1.46 * r;
    p[o + A.swing] = p[o + A.swing] * (1 - total) + swing;
    p[o + A.out] = p[o + A.out] * (1 - total) + out;
    p[o + A.elbow] = p[o + A.elbow] * (1 - total) + elbow;
    p[o + A.twist] = p[o + A.twist] * (1 - total) - 0.54 * s - 0.23 * r;
    // A wide two-handed grab, or one arm held out towards a neighbour.
    // Aim in the plane of travel so pitching the chest cannot drive the hands down.
    if (ill && (a > 0.01 || r > 0.01)) {
      const both = a / (a + r), sn = Math.sin(p[P.front]), cs = Math.cos(p[P.front]);
      const lead = 0.5 + 0.5 * side * clamp(3 * gaze, -1, 1);
      const across = side * height * mix(0.13 + 0.34 * lead, 0.48, both);
      const forward = height * mix(0.04, 0.33, both);
      const up = height * mix(-0.02 + 0.36 * lead, 0.48 + 0.055 * jerk + 0.04 * beat, both);
      p[o + A.reach] = a + r;
      p[o + A.hand] = p[P.hip] + cs * across + sn * forward;
      p[o + A.hand + 1] = p[P.hip + 1] + up;
      p[o + A.hand + 2] = p[P.hip + 2] - sn * across + cs * forward;
      p[o + A.elbowTo] = side * cs;
      p[o + A.elbowTo + 1] = -1;
      p[o + A.elbowTo + 2] = -side * sn;
    }
    p[o + A.shrug] += 0.34 * s + (ill ? -0.16 : 0.38) * d;
  }
}
