import type { Figure } from '../../core/figure';
import { clamp, ease } from '../../core/math';
import { A, P, type Pose } from '../../core/pose';
import { B } from '../../core/skeleton';

// The attack lane provides film.touches.of. Keep the receiver usable on
// builds without that lane and on frames that span two simulation ticks.
type Touch = { by: number; kind: string; body: number; at: number[]; way: number[]; force: number; from: number; until: number };
export type Source = { touches?: { of(id: number): Touch[] } };
type Hit = { sourceId: number; tick: number; amount: number; direction?: { x: number; z: number }; knockback?: number };
type Place = { x: number; z: number };
/** One number that is none would stay in her body for the rest of the level, and nobody would see her any more. */
const whole = (v: number[]) => v.every(Number.isFinite);

export class Answers {
  private readonly pending: Hit[] = [];
  private readonly seen = new WeakSet<Touch>();
  /** `from`, `to`: where the attacker and she stand, for a blow whose direction the game does not know. */
  add(hit: Hit, from?: Place, to?: Place) {
    const { direction: d } = hit;
    if (d && from && to && !Number.isFinite(d.x + d.z)) {
      const x = to.x - from.x, z = to.z - from.z, far = Math.hypot(x, z);
      hit = { ...hit, direction: far ? { x: x / far, z: z / far } : undefined };
    }
    this.pending.push(hit);
    if (this.pending.length > 24) this.pending.shift();
  }
  step(f: Figure, now: number, source: Source) {
    if (f.sheet.unharmed || f.sheet.undead || f.dead) { this.pending.length = 0; return; }
    const touches = source.touches?.of(1) ?? [];
    const landed = new Set<number>();
    let held: Touch | undefined;
    for (const t of touches) {
      if (!whole(t.at) || !whole(t.way)) continue;
      if (t.until > t.from && (!held || held.force < t.force)) held = t;
      if (this.seen.has(t)) continue;
      this.seen.add(t);
      const event = this.pending.find(e => e.sourceId === t.by && t.from === e.tick);
      if (event) landed.add(this.pending.indexOf(event));
      const force = t.force * (event ? clamp(Math.sqrt(event.amount / 10), 0.55, 1.4) : 1);
      this.push(f, t.body, t.at, t.way, force);
    }
    for (const [k, h] of this.pending.entries()) {
      if (landed.has(k) || !h.direction || now - h.tick > 4) continue;
      const { x, z } = h.direction, X = f.body.X, r = f.s.radius[B.chest];
      this.push(f, B.chest, [X[6] - x * r, X[7] + 0.04, X[8] - z * r], [x, 0, z], 0.27 * Math.sqrt(h.amount) + 0.4 * (h.knockback ?? 0));
    }
    this.pending.length = 0;
    f.pressure = held ? p => resist(f, p, held, now) : undefined;
  }
  private push(f: Figure, body: number, at: number[], way: number[], force: number) {
    if (!(force > 0) || !whole(at) || !whole(way)) return;
    const impulse = Math.min(1.7 * f.s.total, force * 48);
    f.gait.catchStep(way[0] * impulse / f.s.total, way[2] * impulse / f.s.total);
    f.hit(body, at, way.map(n => n * impulse));
  }
}

/** Resist a hold with the shoulder and a free forearm. Pull away from teeth,
 * twist twice and straighten the elbow on release, without owning an action. */
function resist(f: Figure, p: Pose, t: Touch, now: number) {
  const age = now - t.from, left = t.until - now, bite = t.kind === 'bite' || t.kind === 'snap';
  const brace = ease(0, 5, age) * ease(-1, 5, left), push = ease(10, 4, left) * brace;
  const x = t.at[0] - f.skin.hip[0], z = t.at[2] - f.skin.hip[2], d = Math.hypot(x, z) || 1;
  const side = (x * Math.cos(f.intent.yaw) - z * Math.sin(f.intent.yaw)) / d;
  const front = (x * Math.sin(f.intent.yaw) + z * Math.cos(f.intent.yaw)) / d;
  const shake = bite ? Math.sin(age * 0.66) * brace : 0;
  p[P.chest] -= 0.2 * front * brace;
  p[P.chest + 1] += 0.18 * side * brace + 0.08 * shake;
  p[P.chest + 2] += 0.14 * shake;
  p[P.head] -= 0.33 * side * brace + 0.18 * shake;
  p[P.head + 1] -= 0.22 * brace;
  if (f.weapon || f.actor.name || front < -0.3 || t.kind === 'ankle') return;
  const arm = P.arm[side > 0 ? 0 : 1];
  p[arm + A.swing] += 1.05 * brace + 0.45 * push;
  p[arm + A.elbow] += 1.3 * brace - 1.1 * push;
  p[arm + A.out] += 0.22 * brace;
}
