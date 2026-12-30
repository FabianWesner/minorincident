import { clamp, cross, len, qaxis, qconj, qmul, qrot, qslerp, unit, type Vec } from '../../core/math';
import type { Touch } from '../../core/touch';
import { joints, model, pose, type Doll, type ContactModel } from './meeting';

const identity = [0, 0, 0, 1];
/** Depth of the body facing the blow. Rasterize the receiver once per
 * hit. The fingers can then try the arc without re-skinning her. */
function surface(d: Doll, body: ContactModel, sn: number, cs: number) {
  const f = d.figure, skin = joints(f), [x, y, z] = f.skin.hip;
  const scale = 200, width = 400;
  const depth = new Float32Array(width * 480).fill(Infinity);
  const u = (a: number, c: number) => 200 + scale * ((a - x) * cs - (c - z) * sn);
  const v = (b: number) => 240 + scale * (b - y);
  for (const mesh of body.cloth) {
    const p = pose(f, mesh, skin), idx = mesh.index;
    for (let i = 0; i < p.length; i += 3) {
      const a = p[i], c = p[i + 2];
      p[i] = u(a, c); p[i + 1] = v(p[i + 1]); p[i + 2] = a * sn + c * cs;
    }
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const x = p[a], y = p[a + 1], z = p[a + 2], bx = p[b] - x, by = p[b + 1] - y, cx = p[c] - x, cy = p[c + 1] - y;
      const det = bx * cy - by * cx;
      if (Math.abs(det) < 1e-6) continue;
      const left = Math.max(0, Math.ceil(x + Math.min(0, bx, cx))), right = Math.min(width - 1, x + Math.max(0, bx, cx));
      const bottom = Math.min(479, y + Math.max(0, by, cy));
      for (let j = Math.max(0, Math.ceil(y + Math.min(0, by, cy))); j <= bottom; j++) for (let k = left; k <= right; k++) {
        const h = ((k - x) * cy - (j - y) * cx) / det, g = (bx * (j - y) - by * (k - x)) / det;
        if (h >= 0 && g >= 0 && h + g <= 1) {
          const key = j * width + k;
          depth[key] = Math.min(depth[key], z + h * (p[b + 2] - z) + g * (p[c + 2] - z));
        }
      }
    }
  }
  // A swipe may be off the silhouette, or aiming between moving legs.
  // Steer towards the closest patch on the near side in that case.
  function toward([a, b, c]: number[]) {
    const col = u(a, c), row = v(b), z = a * sn + c * cs;
    let best = Infinity, direction = [sn, 0, cs];
    for (let j = Math.max(0, Math.round(row) - 48); j <= Math.min(479, row + 48); j += 2)
      for (let i = Math.max(0, Math.round(col) - 48); i <= Math.min(width - 1, col + 48); i += 2) {
        const d = depth[j * width + i] - z, x = (i - col) / scale, y = (j - row) / scale;
        const r = x * x + y * y + d * d;
        if (r < best) {
          direction = [x * cs + d * sn, y, d * cs - x * sn];
          best = r;
        }
      }
    return { distance: Math.sqrt(best), direction: unit(direction) };
  }
  const gap = (a: number, b: number, c: number) => {
    const i = Math.round(u(a, c)), j = Math.round(v(b));
    return i < 0 || i >= width || j < 0 || j >= 480 ? Infinity : depth[j * width + i] - a * sn - c * cs;
  };
  return { gap, toward };
}

/** The worker aimed at her previous picture. Finish the arc from the
 * visible shoulder or spine, with neither root nor foot leaving the ground. */
export function settle(a: Doll, b: Doll, touch: Touch) {
  const him = model(a), her = model(b);
  if (!him || !her || a.figure.dead || b.figure.dead || b.figure.sheet.unharmed) return;
  const f = a.figure, { s, skin } = f;
  const x = b.figure.skin.hip[0] - skin.hip[0], z = b.figure.skin.hip[2] - skin.hip[2], d = Math.hypot(x, z);
  if (d < 0.1) return;
  const sn = x / d, cs = z / d, { gap, toward } = surface(b, her, sn, cs);
  const bite = touch.kind === 'bite' || touch.kind === 'snap';
  const arms = bite ? [''] : ['L', 'R'].filter((_, h) => touch.hands[h]);
  const start = joints(f);
  const groups = arms.map(side => {
    const want = bite ? /^(head|jaw|neck)/ : new RegExp('^(hand|thumb|index|middle|little|weaponSocket).*' + side + '$');
    const joint = s.joints.indexOf(bite ? 'head' : 'hand' + side);
    const points: number[][] = [], inv = qconj([], start.turn[joint]), base = start.place[joint];
    const matches = s.joints.map(n => want.test(n));
    for (const m of him.cloth) {
      const data = pose(f, m, start, s.carrier[joint]);
      for (let k = 0, i = 0; k < data.length; k += 3, i += 4) {
        if (!matches[m.bone[i]]) continue;
        const p = [data[k] - base[0], data[k + 1] - base[1], data[k + 2] - base[2]];
        qrot(p, inv, p);
        points.push(p);
      }
    }
    return { joint, side, points };
  });
  const before = skin.local.slice(), best = before.slice();
  // At the edge of a sleeve, the next ray may hit a different
  // surface. Bisect the last rotation when it crossed the skin.
  const inside = before.slice(), outside = before.slice();
  let least = Infinity, deep = -Infinity, short = Infinity;
  for (let pass = 0; pass < 12; pass++) {
    const at = joints(f);
    let near = Infinity, tip = touch.at, side = '', distance = Infinity, dir: Vec = [sn, 0, cs];
    for (const group of groups) {
      const base = at.place[group.joint], q = at.turn[group.joint], v = [0, 0, 0];
      const aim = bite ? touch.at : touch.hands[group.side === 'L' ? 0 : 1]!;
      for (const p of group.points) {
        qrot(v, q, p);
        const x = v[0] + base[0], y = v[1] + base[1], z = v[2] + base[2], g = gap(x, y, z);
        if (g < near) {
          near = g; tip = [x, y, z]; side = group.side; dir = [sn, 0, cs];
        } else if (near === Infinity) {
          const d = (aim[0] - x) ** 2 + (aim[1] - y) ** 2 + (aim[2] - z) ** 2;
          if (d < distance) {
            distance = d; tip = [x, y, z]; side = group.side;
            dir = aim.map((x, i) => x - tip[i]); unit(dir);
          }
        }
      }
    }
    if (near > 0.02 && deep === -Infinity && (near < Infinity || distance < Infinity)) {
      const patch = toward(tip);
      if (patch.distance < near) {
        near = patch.distance;
        dir = patch.direction;
      }
    }
    const error = (near === Infinity ? Math.sqrt(distance) : near) - 0.001;
    if (!Number.isFinite(error)) break;
    if (Math.abs(error) < least) {
      least = Math.abs(error);
      best.set(skin.local);
    }
    if (least < 0.003 || pass === 11) break;
    const bracket = deep > -Infinity && short < Infinity;
    if (!bracket && (error > short || error < deep)) {
      // The fingertip slipped off an edge. Try half the rotation.
      for (let j = 0; j < skin.local.length; j += 4) {
        const q = skin.local.subarray(j, j + 4);
        qslerp(q, q, best.subarray(j, j + 4), 0.5);
      }
      continue;
    }
    if (error > 0) {
      short = error; outside.set(skin.local);
    } else {
      deep = error; inside.set(skin.local);
    }
    if (deep > -Infinity && short < Infinity) {
      for (let j = 0; j < skin.local.length; j += 4) {
        qslerp(skin.local.subarray(j, j + 4), inside.subarray(j, j + 4), outside.subarray(j, j + 4), 0.5);
      }
      continue;
    }
    if (pass >= 5) break;
    // The change of reach per radian is the lever arm normal to the blow.
    const axes = (bite ? ['torso', 'chest', 'neck'] : ['torso', 'chest', 'arm' + side, 'foreArm' + side]).flatMap(name => {
      const j = s.joints.indexOf(name);
      if (j < 0) return [];
      const axis = cross([0, 0, 0], tip.map((v, k) => v - at.place[j][k]), dir);
      const lever = len(axis);
      return [{ j, axis: unit(axis), lever }];
    });
    const gain = error / (0.008 + axes.reduce((v, a) => v + a.lever ** 2, 0));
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
    if (t && (this.hit !== t || skin.local.some((x, i) => x !== this.source[i])
      || other.local.some((x, i) => x !== this.target[i])
      || skin.hip.some((x, i) => x !== this.hips[i]) || other.hip.some((x, i) => x !== this.hips[i + 3]))) {
      this.target = other.local.slice();
      this.hips = [...skin.hip, ...other.hip];
      this.source = skin.local.slice();
      this.hit = t;
      this.changes = [];
      const next = settle(a, b, t);
      if (next) for (let j = 0; j < next.length; j += 4) {
        const v = skin.local.subarray(j, j + 4), w = next.subarray(j, j + 4);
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
