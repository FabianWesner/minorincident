import { crossing } from '../../../content/districts/crossing';
import { lineDistance } from '../../../render/NightAccents';
import { l9Course } from '../data';
import { Sculpt } from '../../../render/props/Sculpt';
import { Rng } from '../../../core/Rng';
import type { Point } from '../../../content/districts/types';
import { railPose } from './roadway';
import { railDistance } from '../driving/trainLoop';

type Route = (typeof crossing.routes)[number];
const iron = '#433d48';
const cream = '#f7e3ab',
  gold = '#ffa546';

// The road opening grows about the centre in EntityAssets. The mast
// and sleeper ends on the outer panels translate by the same amount.
/** The kit's four signal lenses at a route's crossing on leg `x` (l9-train: lit only while the train comes, TrainView). */
export function signals(route: Route, x: number) {
  const pose = railPose(route, x),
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

/** The painted box junction either side of a crossing; the track itself is the loop (TrainView's railbed). */
export function railway(route: Route) {
  const s = new Sculpt(7),
    verge = route.width / 2;
  for (const side of [-1, 1]) {
    const z = (side * verge) / 2;
    // The departure side carries the painted box junction.
    for (const inset of [0, 0.28]) s.box(cream, [-4 - inset, 0.041, z], [0.142, 0.016, verge * 0.86]);
    for (const yaw of [-0.69, 0.69]) s.box(cream, [-10.42, 0.042, z], [3.59, 0.015, 0.248], 0, yaw);
    for (let j = 0; j < 7; j++)
      s.box(j % 2 ? gold : iron, [-4.8 - j * 0.327, 0.044, side * (verge - 0.48)], [0.258, 0.023, 0.764], 0, -side * 0.43);
  }
  return s;
}

export function guide(s: Sculpt, x: number, z: number, angle: number, k: number) {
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
        railDistance(x, z) < 9 ||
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
