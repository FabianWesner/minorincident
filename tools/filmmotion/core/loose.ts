// A weapon that no hand holds any more: falls, turns onto its flat side and stays there, beside whoever dropped it.
import { clamp, qaxis, qmul, qrot, type Vec } from './math';
import type { Weapon } from './weapons';
import type { World } from './world';

const v = [0, 0, 0], n = [0, 0, 0], q = [0, 0, 0, 1];
export class Loose {
  /** On the ground, and nothing pushes it. */
  rests = false;
  private since = 0;
  private readonly speed: number[];
  private readonly corners: number[][] = [];
  private readonly ends: [number[], number[]];
  /** `at`: the grip; `turn`: X along the barrel, Y up; `speed`: of the hand that lets go. */
  constructor(readonly at: number[], readonly turn: number[], speed: number[], w: Weapon, size: number) {
    const back = w.butt?.[0] ?? (w.second ?? -0.02) - 0.12, [low, high, half] = w.box ?? [-(w.edge ?? 0.05), w.kind === 'pistol' ? 0.14 : 0.05, w.kind === 'thrown' ? 0.06 : 0.025], front = Math.max(w.hit[0], 0.12);
    for (const a of [back, front]) for (const b of [low, high]) for (const c of [-half, half]) this.corners.push([a * size, b * size, c * size]);
    this.ends = [[back * size, 0, 0], [front * size, 0, 0]];
    this.speed = speed.map(s => clamp(s, -1.6, 1.6));
  }
  private point(p: Vec, o: number[]) { qrot(o, this.turn, p); for (let c = 0; c < 3; c++) o[c] += this.at[c]; return o; }
  /** `bodies`: middle and radius of each part it must not lie in. */
  tick(dt: number, world: World, bodies: Iterable<[number, number, number, number]>) {
    if (this.rests) return;
    this.since += dt;
    const { at, speed, turn } = this;
    speed[1] -= 9.81 * dt;
    for (let c = 0; c < 3; c++) at[c] += speed[c] * dt;
    // Aside from trunk and limbs, along the ground.
    const a = this.point(this.ends[0], [0, 0, 0]), b = this.point(this.ends[1], [0, 0, 0]), d = b.map((x, c) => x - a[c]), l = d[0] * d[0] + d[2] * d[2] || 1;
    let px = 0, pz = 0, most = 0;
    for (const [x, y, z, r] of bodies) {
      const t = clamp(((x - a[0]) * d[0] + (z - a[2]) * d[2]) / l, 0, 1), dx = a[0] + d[0] * t - x, dz = a[2] + d[2] * t - z, far = Math.hypot(dx, dz) || 1e-3, into = r + 0.03 - far;
      if (into > most && a[1] + d[1] * t < y + r) (most = into), (px = dx / far), (pz = dz / far);
    }
    const go = Math.min(most, 2.2 * dt);
    at[0] += px * go; at[2] += pz * go;
    // Its flat side turns down, whichever is nearer.
    qrot(n, turn, [0, 0, 1]);
    const side = n[1] < 0 ? -1 : 1, axis = [n[2] * -side, 0, n[0] * side], lean = Math.acos(clamp(Math.abs(n[1]), 0, 1)), s = Math.hypot(axis[0], axis[2]);
    if (lean > 1e-3 && s > 1e-6) qmul(turn, qaxis(q, axis[0] / s, 0, axis[2] / s, Math.min(lean, 6 * dt)), turn);
    let under = -Infinity;
    for (const p of this.corners) { this.point(p, v); under = Math.max(under, world.top(v[0], v[2], v[1] + 0.2) - v[1]); }
    if (under >= 0) {
      at[1] += under;
      speed[1] = speed[1] < -1 ? -0.25 * speed[1] : Math.max(0, speed[1]);
      speed[0] *= 0.8; speed[2] *= 0.8;
      if (lean < 0.02 && most <= 0.002 && this.since > 0.8 && Math.hypot(speed[0], speed[1], speed[2]) < 0.2) this.rests = this.since > 2;
    }
  }
}
