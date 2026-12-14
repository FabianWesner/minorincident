import { crossing } from '../../../content/districts/crossing';
import { lineDistance } from '../../../render/NightAccents';
import { l9Course } from '../data';
import { Sculpt } from '../../../render/props/Sculpt';
import { Rng } from '../../../core/Rng';
import type { Point } from '../../../content/districts/types';
import { railPose } from './roadway';

type Route = (typeof crossing.routes)[number];
const chrome = '#c6c2b6',
  iron = '#433d48',
  wood = ['#805138', '#966046', '#644839'],
  grit = ['#867977', '#615558', '#454255'];
const cream = '#f7e3ab',
  gold = '#ffa546';
const gauge = 0.791,
  pitch = 0.714;

// The road opening grows about the centre in EntityAssets. The mast
// and sleeper ends on the outer panels translate by the same amount.
export function signals(route: Route) {
  const pose = railPose(route),
    { yaw } = pose;
  const shift = route.width / 2 - 2.15;
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const bulbs = [];
  for (const k of [-1, 1])
    for (const phase of [0, 1]) {
      const u = k * 2.569,
        v = k * (2.862 + shift) + (phase - 0.5) * 0.464;
      bulbs.push({ x: pose.x + u * c + v * s, z: pose.z - u * s + v * c, y: 2.001, yaw, seed: phase });
    }
  return bulbs;
}

function railbed(s: Sculpt, side: number, start: number, low: boolean) {
  const rng = new Rng(142 + side, 'siding');
  const end = 41,
    length = end - start,
    centre = (side * (end + start)) / 2;
  s.box('#544850', [0, 0.036, centre], [3.18, 0.082, length]);
  for (const k of [-1, 1]) {
    const x = k * gauge;
    s.box('#87614e', [x, 0.157, centre], [0.09, 0.169, length]);
    s.box(chrome, [x, 0.242, centre], [0.133, 0.033, length]);
    s.box(iron, [x, 0.154, centre], [0.231, 0.028, length]);
  }
  for (let i = 0; start + pitch * (i + 0.5) < end; i++) {
    const z = side * (start + pitch * (i + 0.5));
    s.box(wood[i % wood.length], [0, 0.099, z], [2.645, 0.133, 0.281], 0, (rng.next() - 0.5) * 0.057);
    for (const k of [-1, 1]) {
      s.box(iron, [k * gauge, 0.172, z], [0.39, 0.036, 0.191]);
      if (!low) for (const offset of [-0.135, 0.135]) s.box(chrome, [k * gauge + offset, 0.21, z], [0.065, 0.044, 0.065]);
      for (let j = 0; j < (low ? 2 : 4); j++) {
        const r = 0.092 + 0.121 * rng.next();
        s.profile(
          grit[(i + j) % 3],
          [k * (1.231 + rng.next() * 0.644), 0.046, z + pitch * (rng.next() - 0.5)],
          [
            [-0.05, r, r],
            [r * 0.24, r, r * 0.995],
            [r * 0.55, r * 0.57, r * 0.62],
          ],
          5,
        );
      }
    }
  }
}

export function railway(route: Route, low: boolean) {
  const s = new Sculpt(7),
    verge = route.width / 2;
  for (const side of [-1, 1]) {
    railbed(s, side, verge + 3.25, low);
    const z = (side * verge) / 2;
    // The departure side carries the painted box junction.
    for (const inset of [0, 0.28]) s.box(cream, [-4 - inset, 0.041, z], [0.142, 0.016, verge * 0.86]);
    for (const yaw of [-0.69, 0.69]) s.box(cream, [-10.42, 0.042, z], [3.59, 0.015, 0.248], 0, yaw);
    for (let j = 0; j < 7; j++)
      s.box(j % 2 ? gold : iron, [-4.8 - j * 0.327, 0.044, side * (verge - 0.48)], [0.258, 0.023, 0.764], 0, -side * 0.43);
  }
  return s;
}

function guide(s: Sculpt, x: number, z: number, angle: number, k: number) {
  s.profile(
    iron,
    [x, 0, z],
    [
      [-0.04, 0.205, 0.205],
      [0.056, 0.219, 0.219],
      [0.166, 0.112, 0.112],
    ],
  );
  s.rod(cream, [x, 0.103, z], [x, 1.012, z], 0.101, 0.088, 7);
  s.box(iron, [x, 0.916, z], [0.198, 0.248, 0.197], 0.027, angle);
  s.box(k === 1 ? '#f67642' : '#e9ead3', [x, 0.914, z], [0.212, 0.139, 0.129], 0, angle);
}
export function verge(a: Point, b: Point, width: number, seed: number, low: boolean) {
  const s = new Sculpt(6),
    r = new Rng(seed, 'reflector');
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    length = Math.hypot(dx, dz),
    yaw = -Math.atan2(dz, dx);
  const interval = 27;
  for (let at = 14; at < length - 9; at += interval) {
    for (const k of [-1, 1]) {
      const u = at + k * 3.1,
        v = k * (width / 2 + 1.35);
      const x = a[0] + (u * dx - v * dz) / length,
        z = a[1] + (u * dz + v * dx) / length;
      if (
        Math.abs(x - l9Course.railX) < 9 ||
        x > l9Course.gate.x - 3 ||
        crossing.routes.some(t => lineDistance([x, z], t.points) < t.width / 2 + 1.09)
      )
        continue;
      guide(s, x, z, yaw, k);
      for (let j = 0; j < (low ? 4 : 9); j++) {
        const px = x + r.next() * 1.14 - 0.57,
          pz = z + r.next() * 0.91 - 0.455;
        const h = 0.16 + r.next() * 0.41;
        s.rod(j % 2 ? '#b69855' : '#849446', [px, 0.013, pz], [px + 0.152, h, pz - 0.062 * k], 0.053, 0.009, 4);
        if (j === 0) s.egg(gold, [px + 0.152, h, pz - 0.062 * k], [0.066, 0.084, 0.063], 5);
      }
    }
  }
  return s;
}
