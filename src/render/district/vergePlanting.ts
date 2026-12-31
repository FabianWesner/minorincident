import { Quaternion, Vector3 } from 'three';
import { Sculpt, type Point } from '../props/Sculpt';

const axis = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
const tilt = (a: number, b: number) => new Quaternion().setFromAxisAngle(up, a).multiply(new Quaternion().setFromAxisAngle(axis, b));

/** Fleshy blades, curling out from a dark centre. */
export function rosette(random: () => number, flower: string, count: number) {
  const s = new Sculpt(6);
  const compact = count < 12;
  const greens = ['#7ca532', '#4b8b45', '#b5ca48', '#3c7855', '#669434'];
  for (let i = 0; i < count; i++) {
    const angle = 2.4 * i;
    const h = 0.16 + random() * 0.22,
      w = h * (0.1 + random() * 0.14);
    const reach = 0.16 + random() * 0.26;
    if (compact) {
      s.profile(
        greens[i % greens.length],
        [0, -0.013, 0],
        [
          [0, 0, 0],
          [h * 0.71, w * 1.12, 0.044, 0, reach * 0.43],
          [h * 0.95, 0, 0, 0, reach],
        ],
        3,
        tilt(angle, 0),
      );
      continue;
    }
    s.profile(
      greens[i % greens.length],
      [0, -0.014, 0],
      [
        [0, 0.02, 0.019],
        [h * 0.68, w, 0.034, 0, reach * 0.43],
        [h, w * 0.65, 0.022, 0, reach * 0.81],
        [h * 0.93, 0, 0, 0, reach],
      ],
      4,
      tilt(angle, 0),
    );
  }
  if (flower)
    for (let j = 0; j < (count < 12 ? 3 : 4); j++) {
      const a = 2.4 * j + random();
      const p: Point = [Math.cos(a) * 0.166, 0.285 + random() * 0.23, Math.sin(a) * 0.166];
      s.rod('#65913b', [0, 0, 0], p, 0.011, 0.008, compact ? 3 : 4);
      const q = tilt(a, 0.87);
      for (let i = 0; i < 5; i++) {
        const v = new Vector3(0, 0, 0.044).applyAxisAngle(up, i * 1.257).applyQuaternion(q);
        if (compact) {
          s.profile(
            flower,
            [p[0] + v.x, p[1] + v.y, p[2] + v.z],
            [
              [-0.009, 0.044, 0.044],
              [0.021, 0, 0],
            ],
            4,
            q,
          );
          continue;
        }
        s.profile(
          flower,
          [p[0] + v.x, p[1] + v.y, p[2] + v.z],
          [
            [-0.012, 0.037, 0.037],
            [0.015, 0.029, 0.029],
          ],
          5,
          q,
        );
      }
      const v = new Vector3(0, 0.021, 0).applyQuaternion(q);
      s.egg('#ffbc28', [p[0] + v.x, p[1] + v.y, p[2] + v.z], [0.027, 0.024, 0.027], compact ? 3 : 6);
    }
  return s.geometry();
}

/** Paper-thin fallen blossom and paired maple leaves, curled along the vein. */
export function drift(random: () => number, pink: boolean, compact = false) {
  const s = new Sculpt();
  const colors = pink ? ['#ffd6b9', '#fff1db', '#fa9495', '#ffbd97'] : ['#da802b', '#ebac37', '#b29638', '#bd6330'];
  for (let i = 0; i < 16; i++) {
    const a = random() * 6.28,
      r = random() ** 1.7;
    const p: Point = [Math.sin(a) * r, 0.005, Math.cos(a) * r * 0.48];
    const radius = (pink ? 0.032 : 0.049) * (0.55 + random());
    if (compact) {
      s.profile(
        colors[i % 4],
        p,
        [
          [0, radius, radius * 0.61],
          [0.013, 0, 0],
        ],
        4,
        tilt(random() * 6.28, 0.05),
      );
      continue;
    }
    s.profile(
      colors[i % 4],
      p,
      [
        [0, radius, radius * 0.53],
        [0.007, radius * 0.69, radius * 0.44],
        [0.014, 0, 0],
      ],
      5,
      tilt(random() * 6.28, 0.05),
    );
  }
  const geometry = s.geometry();
  geometry.name = 'street-drift';
  return geometry;
}

export function verge(random: () => number, compact = false) {
  const s = new Sculpt();
  for (let i = 0; i < 26; i++) {
    const x = random() * 0.92 - 0.46,
      z = random() * 0.215 - 0.105,
      h = 0.06 + random() * 0.168;
    if (compact) {
      const q = tilt(random() * 6.28, 0);
      if (i % 2 === 0)
        s.profile(
          i % 3 ? '#8aaf3e' : '#c6cd5b',
          [x, -0.015, z],
          [
            [0, 0.039, 0.023],
            [h, 0, 0, 0, h * 0.53],
          ],
          3,
          q,
        );
      continue;
    }
    s.profile(
      i % 3 ? '#8aaf3e' : '#c6cd5b',
      [x, -0.015, z],
      [
        [0, 0.024, 0.012],
        [h * 0.7, 0.012, 0.006, 0, h * 0.29],
        [h, 0, 0, 0, h * 0.62],
      ],
      3,
      tilt(random() * 6.28, 0),
    );
  }
  return s.geometry();
}
