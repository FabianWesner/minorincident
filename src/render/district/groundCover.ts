import type { PlantingBed } from '../districtArt';
import { Sculpt } from '../props/Sculpt';
import type { Point } from '../props/Sculpt';
import { Quaternion, Vector3 } from 'three';
import { Rng } from '../../core/Rng';

const up = new Vector3(0, 1, 0);

// Ground-hugging trefoils and two buttercups growing up through them.
// Keep the roots, heads and silhouette of the larger leaves on both tiers.
export function clover(compact: boolean) {
  const s = new Sculpt();
  const colors = ['#688d38', '#8eb645', '#b0c951', '#58903a'];
  for (let i = 0; i < (compact ? 5 : 11); i++) {
    const radius = Math.sqrt(i + 0.1) * 0.113;
    const x = Math.cos(2.4 * i) * radius,
      z = Math.sin(2.4 * i) * radius * 0.78;
    const h = 0.051 + 0.019 * Math.cos(i * 5.37);
    for (let j = 0; j < 3; j++) {
      const yaw = 1.05 * i + j * 2.094;
      const color = colors[(j + i) % colors.length];
      s.profile(
        color,
        [x, 0.002, z],
        [
          [0, 0, 0],
          [h * 0.79, 0.038, 0.034, 0, 0.041],
          [h, 0, 0, 0, 0.061],
        ],
        compact ? 3 : 5,
        new Quaternion().setFromAxisAngle(up, yaw),
      );
    }
  }
  for (const [x, h, z] of [
    [-0.085, 0.133, 0.016],
    [0.137, 0.097, -0.084],
  ]) {
    const tip: Point = [x, h, z];
    s.rod('#63983a', [x + 0.026, 0, z - 0.019], tip, 0.009, 0.006, 3);
    if (!compact)
      for (let j = 0; j < 5; j++) {
        const yaw = j * 1.257;
        s.profile(
          '#ffdc58',
          tip,
          [
            [-0.01, 0, 0],
            [0.009, 0.027, 0.02, 0, 0.032],
            [0.018, 0, 0, 0, 0.052],
          ],
          4,
          new Quaternion().setFromAxisAngle(up, yaw),
        );
      }
    const r = compact ? 0.046 : 0.026;
    s.egg(compact ? '#ffe76b' : '#f79d24', tip, [r, 0.024, r], 5);
  }
  return s.geometry();
}

export function patches(
  beds: readonly PlantingBed[],
  root: (x: number, z: number) => boolean,
  add: (x: number, y: number, z: number, yaw: number, scale: number) => void,
) {
  const rng = new Rng(8, 'clover');
  const planted: Point[] = [];
  for (const [left, right, near, far, n] of beds) {
    for (let i = 0; i < n; i++) {
      const x = left + rng.next() * (right - left);
      const z = near + rng.next() * (far - near);
      const scale = 0.57 + 0.58 * rng.next();
      const yaw = rng.next() * Math.PI * 2;
      if (planted.some(([a, , b]) => Math.hypot(a - x, b - z) < 0.68)) continue;
      if (
        ![
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
          [0, 0],
        ].every(([dx, dz]) => root(x + dx * scale * 0.435, z + dz * scale * 0.435))
      )
        continue;
      planted.push([x, 0, z]);
      add(x, 0, z, yaw, scale);
    }
  }
}
