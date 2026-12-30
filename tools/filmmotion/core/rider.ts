// The bicycle points along its X, the standing skeleton along its Z.
// All five sockets come from one presented frame, including steer, pitch and roll.
import { cross, ease, mix, qaxis, qbasis, qmul, qrot, qslerp, unit, type Vec } from './math';
import { Solved } from './pose';
import { B, type Skeleton } from './skeleton';
import { Skinning } from './skinning';

export type Cycle = { eyes?: boolean; landing?: number; seat: number[]; orientation: number[]; grips: number[][]; pedals: number[][] };
const forward = qaxis([], 0, 1, 0, Math.PI / 2);
const add = (a: Vec, b: Vec) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const minus = (a: Vec, b: Vec) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export class Rider {
  private readonly solve: Solved;
  private readonly skin: Skinning;
  private readonly turns = new Float64Array(64);

  constructor(readonly s: Skeleton) {
    this.solve = new Solved(s);
    this.skin = new Skinning(s);
  }

  ride({ eyes, seat, orientation, grips, pedals }: Cycle, weight = 1, approach = 1) {
    const { solve: t, s, skin, turns } = this, { Q, at } = t;
    const frame = qmul(Q[B.hip], orientation, forward);
    const local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    // The saddle node is the top of the cushion. Support the underside of the pelvis.
    const off = ease(1, 0.4, weight), lift = ease(1, 0.68, weight) * ease(0.23, 0.64, weight);
    const step = 0.48 * (s.thigh + s.shin);
    at[B.hip] = add(seat, local(approach * step * off, s.radius[B.hip] + lift * s.thigh * 0.58, -s.hipSide * lift));
    // In the arm-only view sit back below the lens. The same bar sockets
    // still set both wrists and the elbows bend to meet them.
    if (eyes) at[B.hip] = add(at[B.hip], local(0, -0.17, -0.1));
    const across = unit(minus(grips[0], grips[1])), up = local(0, 1, 0);
    const ahead = unit(cross([], across, up));
    const wrists = grips.map((grip, i) => {
      // Fingers wrap down over the bar, with the thumbs facing one another.
      const sign = i ? -1 : 1, z = Array.from(across, x => -sign * x);
      const y = Array.from(up, (x, k) => 0.8 * x - 0.6 * ahead[k]);
      const palm = qbasis(Q[B.hand[i]], cross([], y, z), y, z);
      return minus(grip, qrot([], palm, s.grip[i]));
    });
    // Lean only as far as the more distant hand needs to keep a soft elbow.
    t.put(B.belly);
    let low = 0, high = Math.PI / 3;
    for (let n = 0; n < 9; n++) {
      const tilt = (low + high) / 2;
      for (const b of [B.belly, B.chest]) qmul(Q[b], frame, qaxis(Q[b], 1, 0, 0, tilt));
      t.put(B.chest);
      for (const b of B.arm) t.put(b);
      if (wrists.some((p, i) => Math.hypot(...minus(p, at[B.arm[i]])) > (s.upper + s.fore) * 0.93)) low = tilt;
      else high = tilt;
    }
    qslerp(Q[B.head], frame, Q[B.chest], 0.18);
    for (const i of [0, 1]) {
      const side = i ? -1 : 1, leg = B.leg[i];
      t.reach(B.arm[i], wrists[i], s.upper, s.fore, local(side * 0.8, -0.5, -1), true, 1);
      t.put(leg);
      // The named pedal is at platform centre. Put the sole just above it,
      // under the arch, and lead the knee forward outside the frame tubes.
      const ankle = add(pedals[i], local(0, s.ankle + 0.01, -s.mid));
      // Around the back of the saddle, above the rack. The near foot
      // supports the step while the other crosses, then finds its pedal.
      const far = side !== approach;
      const swing = ease(1, 0.73, weight) * ease(0.13, 0.49, weight);
      if (far && weight < 0.49) {
        const start = local(approach * (step - s.hipSide), s.ankle - s.at[B.hip][1], 0);
        for (let k = 0; k < 3; k++) ankle[k] = seat[k] + start[k];
      }
      const over = far ? swing : off;
      if (over > 0) {
        const path = far
          ? local(approach * step * mix(0.82, -0.95, ease(0.4, 0.8, weight)), s.ankle * 1.65, -s.shin * 1.15 * ease(0.23, 0.53, weight))
          : local(approach * (step + s.hipSide), s.ankle - s.at[B.hip][1], 0);
        for (let k = 0; k < 3; k++) ankle[k] = mix(ankle[k], seat[k] + path[k], over);
      }
      t.reach(leg, ankle, s.thigh, s.shin, local(side * (0.52 + (far ? swing : 0)), far ? swing * 0.35 : 0, 1), false, 1);
      Q[B.foot[i]] = Array.from(frame);
    }
    Q.forEach((q, b) => turns.set(q, b * 4));
    skin.write(turns, at[B.hip], t.collar, [0, 0], [0.82, 0.82]);
    return skin;
  }
}

/** Capture the last standing pose before the game moves the rider capsule.
 * On the way down, both the parked frame and the walking pose stay live. */
export class Transfer {
  private readonly from: Float64Array;
  private readonly hip = [0, 0, 0];
  private readonly result: Skinning;
  private reversing = 0;
  private ready = false;
  private mounted = false;
  private approach = 0;
  private readonly rider: Rider;

  constructor(readonly s: Skeleton) {
    this.result = new Skinning(s);
    this.from = this.result.local.slice();
    this.rider = new Rider(s);
  }

  draw(walk: Skinning, hip: number[], mounted: boolean, weight: number, cycle?: Cycle) {
    const { from, result } = this;
    if (mounted !== this.mounted) {
      this.mounted = mounted;
      this.reversing = !mounted && weight < 0.56 ? weight : 0;
      if (weight === 0 || weight === 1) this.approach = cycle?.landing ?? 0;
    }
    if (this.reversing && weight === 0) this.reversing = 0;
    if ((!mounted && !this.reversing) || !cycle || !this.ready) {
      this.ready = true;
      from.set(walk.local);
      for (let k = 0; k < 3; k++) this.hip[k] = hip[k];
    }
    if (!cycle) return;
    const left = qrot([], cycle.orientation, [0, 0, -1]);
    if (!this.approach && weight < 1) {
      const distance = minus(this.hip, cycle.seat).reduce((sum, x, k) => sum + x * left[k], 0);
      this.approach = Math.sign(distance) || 1;
    }
    if (weight === 0) {
      result.local.set(from);
      for (let k = 0; k < 3; k++) result.hip[k] = this.hip[k];
      return result;
    }
    const ride = this.rider.ride(cycle, weight, this.approach || 1);
    const u = ease(0, 0.56, weight);
    if (u === 1) return ride;
    const back = this.reversing ? ease(this.reversing, 0, weight) : 0;
    for (let j = 0; j < from.length; j += 4) {
      const out = result.local.subarray(j, j + 4);
      qslerp(out, from.subarray(j, j + 4), ride.local.subarray(j, j + 4), u);
      if (back) qslerp(out, out, walk.local.subarray(j, j + 4), back);
    }
    for (let k = 0; k < 3; k++) result.hip[k] = mix(mix(this.hip[k], ride.hip[k], u), hip[k], back);
    // A front or rear approach can put the interpolated stance astride
    // the frame. Step beside it before lifting the crossing foot.
    const side = this.approach || 1;
    const distance = minus(result.hip, cycle.seat).reduce((sum, x, k) => sum + x * left[k], 0);
    // During the turn the heel sweeps across the seat tube before the
    // ankle does. Allow for the shoe behind the ankle until it is above it.
    const space = (this.s.thigh + this.s.shin) * 0.62 + this.s.rear;
    const step = Math.max(0, space - side * distance) * ease(0, 0.23, weight) * ease(0.56, 0.32, weight);
    for (let k = 0; k < 3; k++) result.hip[k] += side * step * left[k];
    return result;
  }
}
