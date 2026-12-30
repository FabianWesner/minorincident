import { clamp, cross, len, qaxis, qconj, qmul, qrot, qslerp, unit, type Vec } from '../../core/math';
import type { Touch } from '../../core/touch';
import { joints, type Doll } from './meeting';
import { prepare, project } from './cloud';

const frames = new WeakMap<object, ReturnType<typeof joints>>();
function update(f: Doll['figure']) {
  const prior = frames.get(f.s);
  const next = joints(f, prior);
  if (!prior) frames.set(f.s, next);
  return next;
}
const identity = [0, 0, 0, 1];
// A small depth map in the plane of the strike. Reuse it between hits.
const width = 144,
  height = 160,
  scale = 64;
const depth = new Float32Array(width * height);
function surface(d: Doll, body: Float32Array, sn: number, cs: number) {
  const f = d.figure,
    skin = update(f),
    [x, y, z] = f.skin.hip;
  depth.fill(Infinity);
  const u = (a: number, c: number) => 72 + scale * ((a - x) * cs - (c - z) * sn);
  const v = (b: number) => 80 + scale * (b - y);
  const samples = project(body, skin);
  for (let k = 0; k < body.length / 3; k += 3) {
    const a = samples[k],
      b = samples[k + 1],
      c = samples[k + 2];
    const col = u(a, c),
      row = v(b);
    const i = (col + 0.5) | 0,
      j = (row + 0.5) | 0;
    if (i < 1 || i >= width - 1 || j < 1 || j >= height - 1) continue;
    const at = j * width + i,
      z = a * sn + c * cs;
    if (!Number.isFinite(z)) continue;
    depth[at] = Math.min(depth[at], z);
    const across = at + (col > i ? 1 : -1),
      up = at + (row > j ? width : -width);
    depth[across] = Math.min(depth[across], z + 0.006);
    depth[up] = Math.min(depth[up], z + 0.006);
  }
  // A swipe may be off the silhouette, or aiming between moving legs.
  // Steer towards the closest patch on the near side in that case.
  function toward([a, b, c]: number[]) {
    const col = u(a, c),
      row = v(b),
      z = a * sn + c * cs;
    let best = Infinity,
      direction = [sn, 0, cs];
    for (let j = Math.max(0, Math.round(row) - 12); j <= Math.min(height - 1, row + 12); j++)
      for (let i = Math.max(0, Math.round(col) - 12); i <= Math.min(width - 1, col + 12); i++) {
        const d = depth[j * width + i] - z,
          x = (i - col) / scale,
          y = (j - row) / scale;
        const r = x * x + y * y + d * d;
        if (r < best) {
          direction = [x * cs + d * sn, y, d * cs - x * sn];
          best = r;
        }
      }
    return { distance: Math.sqrt(best), direction: unit(direction) };
  }
  const gap = (a: number, b: number, c: number) => {
    const i = Math.round(u(a, c)),
      j = Math.round(v(b));
    return i < 0 || i >= width || j < 0 || j >= height ? Infinity : depth[j * width + i] - a * sn - c * cs;
  };
  return { gap, toward };
}

/** The worker aimed at her previous picture. Finish the arc from the
 * visible shoulder or spine, with neither root nor foot leaving the ground. */
export function settle(a: Doll, b: Doll, touch: Touch) {
  const him = prepare(a),
    her = prepare(b);
  if (!him || !her || a.figure.dead || b.figure.dead || b.figure.sheet.unharmed) return;
  const f = a.figure,
    { s, skin } = f;
  const x = b.figure.skin.hip[0] - skin.hip[0],
    z = b.figure.skin.hip[2] - skin.hip[2],
    d = Math.hypot(x, z);
  if (d < 0.1) return;
  const sn = x / d,
    cs = z / d,
    { gap, toward } = surface(b, her.body, sn, cs);
  const bite = touch.kind === 'bite' || touch.kind === 'snap';
  const arms = bite ? [''] : ['L', 'R'].filter((_, h) => touch.hands[h]);
  const start = update(f);
  const groups = arms.map(side => {
    const joint = s.joints.indexOf(bite ? 'head' : 'hand' + side);
    const points = side === 'R' ? him.right : him.left,
      inv = qconj([], start.turn[joint]),
      base = start.place[joint];
    const relative = [0, 0, 0];
    const data = bite ? him.head : side === 'L' ? him.L : him.R;
    project(data, start, points);
    const count = data.length / 3;
    for (let k = 0; k < count; k += 3) {
      relative[0] = points[k] - base[0];
      relative[1] = points[k + 1] - base[1];
      relative[2] = points[k + 2] - base[2];
      qrot(relative, inv, relative);
      points[k] = relative[0];
      points[k + 1] = relative[1];
      points[k + 2] = relative[2];
    }
    return { joint, side, points, count };
  });
  const moving = (bite ? ['torso', 'spine', 'chest', 'neck', 'head'] : ['torso', 'chest', ...arms.flatMap(side => ['arm' + side, 'foreArm' + side])])
    .map(name => s.joints.indexOf(name) * 4)
    .filter(j => j >= 0);
  const { before, best, inside, outside } = him;
  before.set(skin.local);
  best.set(before);
  // At the edge of a sleeve, the next ray may hit a different
  // surface. Bisect the last rotation when it crossed the skin.

  let least = Infinity,
    deep = -Infinity,
    short = Infinity;
  for (let pass = 0; pass < 9; pass++) {
    const at = pass ? update(f) : start;
    const tip = [0, 0, 0];
    let near = Infinity,
      side = '',
      distance = Infinity,
      dir: Vec = [sn, 0, cs];
    for (const group of groups) {
      const base = at.place[group.joint],
        q = at.turn[group.joint],
        v = [0, 0, 0];
      const aim = bite ? touch.at : touch.hands[group.side === 'L' ? 0 : 1]!;
      for (let k = 0; k < group.count; k += 3) {
        v[0] = group.points[k];
        v[1] = group.points[k + 1];
        v[2] = group.points[k + 2];
        qrot(v, q, v);
        const x = v[0] + base[0],
          y = v[1] + base[1],
          z = v[2] + base[2],
          g = gap(x, y, z);
        if (g < near) {
          near = g;
          tip[0] = x;
          tip[1] = y;
          tip[2] = z;
          side = group.side;
          dir[0] = sn;
          dir[1] = 0;
          dir[2] = cs;
        } else if (near === Infinity) {
          const d = (aim[0] - x) ** 2 + (aim[1] - y) ** 2 + (aim[2] - z) ** 2;
          if (d < distance) {
            distance = d;
            tip[0] = x;
            tip[1] = y;
            tip[2] = z;
            side = group.side;
            dir[0] = aim[0] - x;
            dir[1] = aim[1] - y;
            dir[2] = aim[2] - z;
          }
        }
      }
    }
    if (near > 0.02 && deep === -Infinity && (near < Infinity || distance < Infinity)) {
      const patch = toward(tip);
      if (patch.distance < near * (bite && pass < 3 ? 0.85 : 1) || (bite && pass >= 3 && least > 0.02 && patch.distance < Infinity)) {
        near = patch.distance;
        dir = patch.direction;
      }
    }
    if (near === Infinity) unit(dir);
    const error = (near === Infinity ? Math.sqrt(distance) : near) - (bite ? 0.006 : 0.003);
    if (!Number.isFinite(error)) break;
    if (Math.abs(error) < least) {
      least = Math.abs(error);
      best.set(skin.local);
    }
    if (least < 0.005 || pass === 8) break;
    const bracket = deep > -Infinity && short < Infinity;
    if (!bracket && (error > short || error < deep) && pass < 2) {
      // The fingertip slipped off an edge. Try half the rotation.
      for (const j of moving) {
        const q = skin.local.subarray(j, j + 4);
        qslerp(q, q, best.subarray(j, j + 4), 0.5);
      }
      continue;
    }
    if (error > 0) {
      short = Math.min(short, error);
      outside.set(skin.local);
    } else {
      deep = Math.max(deep, error);
      inside.set(skin.local);
    }
    if (deep > -Infinity && short < Infinity) {
      for (const j of moving) {
        qslerp(skin.local.subarray(j, j + 4), inside.subarray(j, j + 4), outside.subarray(j, j + 4), 0.5);
      }
      continue;
    }

    // The change of reach per radian is the lever arm normal to the blow.
    const axes = (
      bite
        ? pass >= 3 && least > 0.02
          ? ['torso', 'spine', 'chest', 'neck', 'head']
          : ['torso', 'chest', 'neck']
        : ['torso', 'chest', 'arm' + side, 'foreArm' + side]
    ).flatMap(name => {
      const j = s.joints.indexOf(name);
      if (j < 0) return [];
      const axis = cross(
        [0, 0, 0],
        tip.map((v, k) => v - at.place[j][k]),
        dir,
      );
      const lever = len(axis);
      return [{ j, axis: unit(axis), lever }];
    });
    // When the limb is nearly straight, a forward rotation can send the
    // fingertip sideways past the sleeve. Penalise that sideways travel.
    let gain = error / (0.008 + axes.reduce((v, a) => v + a.lever ** 2, 0));
    if ((error > 0.015 && !bite) || (!bite && error < -0.035 && pass > 2)) {
      let xx = 0.02,
        yy = 0.02,
        zz = 0.02,
        xy = 0,
        xz = 0,
        yz = 0;
      for (const { j } of axes) {
        const r = at.place[j],
          x = tip[0] - r[0],
          y = tip[1] - r[1],
          z = tip[2] - r[2];
        xx += y * y + z * z;
        yy += x * x + z * z;
        zz += x * x + y * y;
        xy -= x * y;
        xz -= x * z;
        yz -= y * z;
      }
      const a = yy * zz - yz * yz,
        b = xz * yz - xy * zz,
        c = xy * yz - xz * yy;
      const d = xx * zz - xz * xz,
        e = xy * xz - xx * yz,
        g = xx * yy - xy * xy;
      gain = error / (xx * a + xy * b + xz * c);
      const target = [a * dir[0] + b * dir[1] + c * dir[2], b * dir[0] + d * dir[1] + e * dir[2], c * dir[0] + e * dir[1] + g * dir[2]];
      for (const j of axes) {
        cross(
          j.axis,
          tip.map((v, k) => v - at.place[j.j][k]),
          target,
        );
        j.lever = len(j.axis);
        unit(j.axis);
      }
    }
    for (const { j, axis, lever } of axes) {
      const v = qrot([0, 0, 0], qconj([], at.turn[s.parents[j]]), axis);
      const q = qaxis([], v[0], v[1], v[2], clamp(gain * lever, -0.13, 0.13));
      const local = skin.local.subarray(j * 4, j * 4 + 4);
      qmul(local, q, local);
    }
  }
  skin.local.set(before);
  return best;
}

/** Carry the joint correction over the following worker pictures. Only
 * the delta fades, so the attacker continues to move throughout. */
export class FollowThrough {
  private hit?: Touch;
  private source = new Float64Array(0);
  private target = new Float64Array(0);
  private hips: number[] = [];
  private changes: { j: number; q: number[] }[] = [];
  private local = new Float64Array(0);
  pose(a: Doll, b: Doll, tick: number, t?: Touch) {
    const { skin } = a.figure;
    // Either participant can get a new worker pose between renders
    // of one tick, even when the attacker's arm has not moved.
    const other = b.figure.skin;
    if (
      t &&
      (this.hit !== t ||
        skin.local.some((x, i) => x !== this.source[i]) ||
        other.local.some((x, i) => x !== this.target[i]) ||
        skin.hip.some((x, i) => x !== this.hips[i]) ||
        other.hip.some((x, i) => x !== this.hips[i + 3]))
    ) {
      this.target = other.local.slice();
      this.hips = [...skin.hip, ...other.hip];
      this.source = skin.local.slice();
      this.hit = t;
      this.changes = [];
      const next = settle(a, b, t);
      if (next)
        for (let j = 0; j < next.length; j += 4) {
          if (next[j] === skin.local[j] && next[j + 1] === skin.local[j + 1] && next[j + 2] === skin.local[j + 2] && next[j + 3] === skin.local[j + 3])
            continue;
          const v = skin.local.subarray(j, j + 4),
            w = next.subarray(j, j + 4);
          if (w.some((x, k) => Math.abs(x - v[k]) > 1e-6)) this.changes.push({ j, q: Array.from(qmul([], w, qconj([], v))) });
        }
    }
    const age = tick - (this.hit?.from ?? -100);
    if (!this.changes.length || age < 0 || age > 7 || a.figure.dead) return;
    if (this.local.length !== skin.local.length) this.local = skin.local.slice();
    else this.local.set(skin.local);
    for (const { j, q } of this.changes) {
      const v = this.local.subarray(j, j + 4);
      qmul(v, qslerp([], identity, q, Math.min(1, (8 - age) / 7)), v);
    }
    return this.local;
  }
}
