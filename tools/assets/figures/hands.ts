import type { Bone } from 'three';
import type { Point, Sculpt } from '../../../src/render/props/Sculpt';
import type { RigPoints } from './people';

import { fingers } from '../../../src/render/characters/handJoints';
export function fingerJoints(points: RigPoints, side: string, sign: number, add: (name: string, parent: string, at: Point) => Bone) {
  const name = 'hand' + side;
  const [x, y, z] = points[name];
  for (const [finger, offset, length] of fingers) {
    add(finger + side, name, [x + offset, y - 0.056, z]);
    add(finger + 'Tip' + side, finger + side, [x + offset, y - 0.056 - length, z]);
  }
  add('thumb' + side, name, [x + 0.045, y - 0.022, z - sign * 0.009]);
}

export function sculptHand(s: Sculpt, points: RigPoints, side: string, k: number, skin: string) {
  const [a, b, c] = points['hand' + side];
  const n = Math.min(12, s.segments);
  s.profile(
    skin,
    [a, b, c],
    [
      [-0.079, 0.036, 0.018, 0.005],
      [-0.061, 0.052, 0.03, 0.005],
      [-0.043, 0.056, 0.035, 0.004],
      [-0.025, 0.052, 0.038, 0.005],
      [0.002, 0.042, 0.039],
      [0.022, 0.03, 0.031],
    ],
    n,
  );
  for (const [digit, , length, end] of fingers) {
    const tip = points[digit + 'Tip' + side];
    const r = digit === 'little' ? 0.0175 : 0.0195;
    s.joint = digit + side;
    const start = s.bones.length;
    s.profile(
      skin,
      tip,
      [
        [-end - 0.01, 0, 0, 0, -0.006 * k],
        [-end - 0.006, r * 0.68, r * 0.76, 0, -0.005 * k],
        [-end + 0.006, r * 0.9, r, 0, -0.003 * k],
        [-0.007, r, r * 1.09],
        [0, r, r * 1.12],
        [0.009, r, r * 1.16],
        [length, r * 1.07, r * 1.25],
        [length + r, 0, 0],
      ],
      n,
    );
    s.bones.fill(digit + 'Tip' + side, start, start + 1 + 3 * n);
  }
  s.joint = 'thumb' + side;
  s.profile(
    skin,
    points[s.joint],
    [
      [-0.059, 0, 0, 0.023, -k * 0.028],
      [-0.054, 0.016, 0.015, 0.024, -k * 0.025],
      [-0.04, 0.022, 0.022, 0.024, -k * 0.019],
      [-0.021, 0.024, 0.026, 0.016, -k * 0.009],
      [0, 0.021, 0.023],
      [0.016, 0, 0, -0.013],
    ],
    n,
  );
}
