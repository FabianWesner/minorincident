// A feeling shows in the whole body: back, neck, shoulders, arms and fists, as small turns on top of whatever the body does.
import type { Figure } from '../core/figure';
import { ease, qmul, qrot } from '../core/math';
import type { Mood } from './moods';
import type { Expression } from './face';

/** Radians: back forward, chest forward, sideways, neck forward, shoulders up, arms out, arms forward, elbows bent; fists 0 to 1. */
const postures: Partial<Record<Expression | 'hurt', readonly number[]>> = {
  /** A real wound: the arms belong to the hand that goes there (core/wounds.ts). */
  hurt: [0.2, 0.16, 0.1, 0.05, 0.1, 0, 0, 0, 0.35],
  happy: [-0.05, -0.1, 0.05, 0, 0.06, 0.1, 0, 0.2, 0],
  curious: [0.1, 0.06, 0.1, 0.06, 0, 0, 0.05, 0.12, 0],
  determined: [0.05, -0.05, 0, 0.05, 0, 0.14, 0, 0.3, 0.7],
  angry: [0.14, 0.08, 0, 0.1, 0.12, 0.26, 0, 0.55, 1],
  effort: [0.16, 0.1, 0.04, 0.05, 0.14, 0.1, 0.1, 0.6, 1],
  pain: [0.26, 0.2, 0.12, 0.05, 0.14, -0.06, 0.4, 1.15, 0.6],
  scared: [-0.14, -0.04, -0.05, -0.04, 0.28, -0.06, 0.55, 1.6, 0.5],
  surprised: [-0.13, -0.1, 0, 0, 0.16, 0.2, 0.2, 0.7, -0.2],
  sad: [0.12, 0.2, 0.04, 0.16, -0.08, -0.03, 0.34, 0.05, 0],
  relieved: [-0.03, -0.05, 0, -0.05, -0.16, 0.02, 0, 0, 0],
  tired: [0.2, 0.22, 0.12, 0.16, -0.34, 0.16, 0.46, -0.15, -0.1],
  roar: [-0.1, -0.14, 0, 0.06, 0.12, 0.42, 0, 0.6, 1],
};
const n = 9, zero = new Array<number>(n).fill(0), v = [0, 0, 0], q = [0, 0, 0, 1];
export class Posture {
  private readonly x = new Float64Array(n); private readonly speed = new Float64Array(n); private readonly want = new Float64Array(n);
  /** How fists close, for the fingers. */
  get fist() { return this.x[8]; }
  private readonly parts: { j: number; /** Forward, up and sideways axes, seen from the joint's bind pose. */ fore: number[]; roll: number[] }[];
  private readonly below: number[] = [];
  constructor(private readonly f: Figure) {
    const { s } = f, J = (name: string) => s.joints.indexOf(name);
    this.parts = ['torso', 'spine', 'chest', 'neck', 'clavicleL', 'clavicleR', 'armL', 'armR', 'foreArmL', 'foreArmR'].map(name => {
      const j = J(name), t = s.toStand[j], back = [-t[0], -t[1], -t[2], t[3]];
      return { j, fore: qrot([0, 0, 0], back, [1, 0, 0]) as number[], roll: qrot([0, 0, 0], back, [0, 0, 1]) as number[] };
    });
    const top = J('torso');
    s.joints.forEach((_, j) => { let up = j; while (up >= 0 && up !== top) up = s.parents[up]; if (up === top) this.below.push(j); });
  }
  private add(name: Expression | 'hurt' | undefined, k: number) {
    const p = (name && postures[name]) ?? zero;
    for (let i = 0; i < n; i++) this.want[i] += p[i] * k;
  }
  /** `acted`: the played expression and how much of it; the rest are the figure's own states, 0 to 1. */
  tick(dt: number, acted: Expression | undefined, much: number, scared: number, tired: number, pain: number, stagger: number, undead: boolean, bow: number, mood?: Mood) {
    const { f, x, speed, want } = this, up = f.mode === 'up' && !f.dead, i = f.intent, act = f.actor.name && f.actor.name !== 'aim' ? 0.2 : 1, own = 1 - 0.8 * Math.min(1, much);
    want.fill(0);
    if (up) {
      const run = Math.min(1, Math.sqrt(i.vx * i.vx + i.vz * i.vz) / 3.2);
      // The gait stoops by itself when tired.
      this.add(acted, much); this.add('scared', scared * own * (1 - 0.6 * pain)); this.add('tired', tired * own * (undead ? 0.15 : 0.45) * (1 - 0.6 * run)); this.add('hurt', pain * own * (undead ? 0.4 : 0.85));
      if (mood?.anger !== undefined) {
        const free = own * (1 - pain), dull = (mood.slow ?? 0) * free, hot = mood.anger * free;
        this.add('tired', 0.7 * dull);
        if (undead) {
          const low = (mood.lurk ?? 0) * free;
          want[0] += 0.36 * hot + 0.28 * low;
          want[3] -= 0.09 * low;
          want[2] += -0.105 * low + 0.14 * dull * Math.sin(2.8 * f.time);
          want[6] += 0.85 * hot;
          want[7] += 0.72 * hot;
          want[4] += 0.14 * hot - 0.13 * low;
          want[5] += 0.36 * low;
        } else {
          const stand = mood.resolve * free;
          this.add('determined', stand);
          this.add('angry', hot);
          want[0] -= 0.11 * stand;
          want[3] -= 0.12 * stand;
          want[6] += 0.16 * hot;
          want[4] += 0.06 * scared * Math.sin(f.time * 17);
          want[8] = Math.min(1, want[8]);
        }
      }
      for (let k = 0; k < n; k++) want[k] *= act * (k >= 5 && k < 8 ? (undead ? 0.5 : 1) * (1 - 0.75 * run) * (1 - Math.min(1, 1.5 * stagger)) : (k < 2 || k === 3) && want[k] > 0 ? bow : 1);
    }
    let any = false;
    for (let k = 0; k < n; k++) {
      // Critically damped, arms a little later than the back.
      const w = k < 5 ? 11 : 9, a = w * w * (want[k] - x[k]) - 2 * w * speed[k];
      speed[k] += a * dt; x[k] += speed[k] * dt;
      if (Math.abs(x[k]) > 1e-4) any = true;
    }
    if (any && up) this.write();
  }
  /** Turns a joint forward and sideways, seen from standing at attention. */
  private by(p: { j: number; fore: number[]; roll: number[] }, fore: number, roll: number) {
    const { local } = this.f.skin, a = Math.sqrt(fore * fore + roll * roll);
    if (a < 1e-6 || !this.f.body.alive[this.f.s.carrier[p.j]]) return;
    const k = Math.sin(a / 2) / a, at = p.j * 4, w = Math.cos(a / 2), bx = (p.fore[0] * fore + p.roll[0] * roll) * k, by = (p.fore[1] * fore + p.roll[1] * roll) * k, bz = (p.fore[2] * fore + p.roll[2] * roll) * k;
    const ax = local[at], ay = local[at + 1], az = local[at + 2], aw = local[at + 3];
    local[at] = aw * bx + ax * w + ay * bz - az * by; local[at + 1] = aw * by - ax * bz + ay * w + az * bx; local[at + 2] = aw * bz + ax * by - ay * bx + az * w; local[at + 3] = aw * w - ax * bx - ay * by - az * bz;
  }
  private write() {
    const { f, parts, x } = this, { skin, s } = f, { world, place, local } = skin;
    this.by(parts[0], x[0] * 0.4, x[2] * 0.4); this.by(parts[1], x[0] * 0.6, x[2] * 0.6); this.by(parts[2], x[1], 0); this.by(parts[3], x[3], 0);
    for (let k = 0; k < 2; k++) {
      // Hands that are up already, rubbing each other for example, keep doing that.
      const w = Math.min(1, Math.abs(local[parts[8 + k].j * 4 + 3])), free = (1 - f.busy[k]) * (1 - ease(0.6, 1.3, 2 * Math.acos(w))), side = k ? -1 : 1;
      this.by(parts[4 + k], 0, side * x[4] * free); this.by(parts[6 + k], -x[6] * free, side * x[5] * free); this.by(parts[8 + k], -x[7] * free, 0);
    }
    // Everything above the hips again, so that hair and cloth hang on the body as it is shown.
    for (const j of this.below) {
      const up = s.parents[j];
      for (let k = 0; k < 4; k++) q[k] = local[j * 4 + k];
      qmul(world[j], world[up], q);
      for (let k = 0; k < 3; k++) v[k] = s.bind[j][k] - s.bind[up][k];
      qrot(v, world[up], v);
      for (let k = 0; k < 3; k++) place[j][k] = place[up][k] + v[k];
    }
  }
}
