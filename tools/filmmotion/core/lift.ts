// The end of the carried tool clears the ground. Tip it out to the side at the wrist,
// leading with the shoulder if necessary to keep the butt off the body.
import { clamp, qaxis, qbetween, qmul, qrel, qrot, unit } from './math';
import { Solved, swingTwist } from './pose';
import { B } from './skeleton';
import type { World } from './world';

export function lift(t: Solved, pose: Solved, shown: Float64Array, hip: number[], world: World, extent: [number, number], scale: number, home: number) {
  const { s, Q, at } = t, a = B.arm[1], h = B.hand[1], length = extent[0] * scale, radius = extent[1] * scale;
  t.sticks[1] = true;
  const turn = (b: number) => shown.subarray(4 * b, 4 * b + 4);
  for (const b of [0, 1, 2, 3, 7, 8, 9]) {
    for (let c = 0; c < 4; c++) Q[b][c] = turn(b)[c];
    if (b) t.put(b, b === a ? pose.shoulder[1] : undefined);
    else for (let c = 0; c < 3; c++) at[0][c] = hip[c];
  }
  const along = () => qrot([0, 0, 0], Q[h], [0, 0, 1]) as number[];
  const palm = () => (qrot([0, 0, 0], Q[h], s.grip[1]) as number[]).map((x, c) => x + at[h][c]);
  // The head spans the end of the handle. On a slope its low corner can
  // be over higher ground than the centre, or one stair further up.
  const floor = (p: number[], d: number[]) => {
    const x = p[0] + length * d[0], z = p[2] + length * d[2];
    let y = world.top(x, z, p[1], -radius);
    if (!world.flat) for (const a of [-radius, radius]) for (const b of [-radius, radius])
      y = Math.max(y, world.land(x + a, z + b), world.land(x - 0.2 * d[0] + a, z - 0.2 * d[2] + b));
    return y;
  };
  // Do not chase each bob of the hand. Allow for the bottom of the stride
  // from the height of the shoulder less the reach, then check the actual pose.
  const hanging = s.at[a][1] - s.upper - s.fore - Math.hypot(...s.grip[1]);
  const pitch = (height: number) => Math.sin(Math.atan2(radius, length) - Math.asin(clamp((height - 0.05) / Math.hypot(length, radius), -0.5, 1)));
  const from = palm(), axis = along(), low = floor(from, axis);
  const target = Math.max(pitch(from[1] - low), axis[1] + Math.max(0, pitch(hanging + 0.015) - axis[1]) * home);
  if (target <= axis[1]) return;
  const gap = (p: number[], d: number[]) => p[1] + length * d[1] - radius * Math.sqrt(Math.max(0, 1 - d[1] ** 2)) - floor(p, d);
  for (const b of [10, 11, 12, 13, 14, 15]) t.put(b);
  const body = [0, 1, 2, 3, 10, 11, 12, 13, 14, 15].map(b => at[b]);
  const away = (v: number[], p: number[], d: number[]) => {
    const x = v[0] - p[0], y = v[1] - p[1], z = v[2] - p[2];
    const l = clamp(x * d[0] + y * d[1] + z * d[2], -0.19 * scale, length);
    return Math.hypot(x - d[0] * l, y - d[1] * l, z - d[2] * l);
  };
  const old = body.map(v => away(v, from, axis));
  const right = qrot([0, 0, 0], Q[2], [-1, 0, 0]), up = Math.min(1, target - axis[1]);
  const angles = [0, 0, 0], best = new Float64Array(12);
  let cost = Infinity;
  for (const lead of [0, 0.25, 0.55, 0.9]) {
    const swing = qaxis([0, 0, 0, 1], right[0], right[1], right[2], lead * up);
    qmul(Q[a], swing, turn(a));
    t.numbers(a, qrel([0, 0, 0, 1], Q[2], Q[a]), angles);
    qmul(Q[a], Q[2], swingTwist(swing, angles[0], angles[1], angles[2]));
    qmul(Q[8], Q[a], qrel(swing, turn(a), turn(8)));
    t.put(8); t.put(9);
    for (const side of [0, 0.6, 1.3, 2.2, 3.5]) {
      const out = unit([axis[0] + right[0] * up * side, 0, axis[2] + right[2] * up * side]);
      let y = target, clearance = 0.052;
      for (let k = 0; k < 5; k++) {
        y = Math.min(0.65, y + (0.052 - clearance) / length);
        const flat = Math.sqrt(1 - y * y);
        const tilt = qbetween([0, 0, 0, 1], axis, [flat * out[0], y, flat * out[2]]);
        qmul(Q[h], tilt, turn(h));
        t.numbers(h, qrel(tilt, Q[8], Q[h]), angles);
        qmul(Q[h], Q[8], swingTwist(tilt, angles[0], angles[1], angles[2]));
        clearance = gap(palm(), along());
        if (clearance >= 0.044) break;
      }
      const p = palm(), d = along();
      let loss = 0;
      for (let i = 0; i < body.length; i++) loss = Math.max(loss, old[i] - away(body[i], p, d));
      const score = 100 * Math.max(0, 0.043 - clearance) + loss + up * (0.06 * lead + 0.025 * Math.abs(side - 1.3));
      if (score < cost) {
        cost = score;
        for (let b = a; b <= h; b++) best.set(Q[b], 4 * (b - a));
      }
    }
  }
  shown.set(best, 4 * a);
}
