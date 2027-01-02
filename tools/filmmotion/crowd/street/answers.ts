import type { Figure } from '../../core/figure';
import { clamp, ease } from '../../core/math';
import { A, P, type Pose } from '../../core/pose';
import { B } from '../../core/skeleton';

// The attack lane provides film.touches.of. Keep the receiver usable on
// builds without that lane and on frames that span two simulation ticks.
type Touch = { by: number; kind: string; body: number; at: number[]; way: number[]; force: number; from: number; until: number };
export type Source = { touches?: { of(id: number): Touch[] } };
type Hit = { sourceId: number; tick: number; amount: number; direction?: { x: number; z: number }; knockback?: number };
/** One number that is none would stay in her body for the rest of the level, and nobody would see her any more. */
const whole = (v: number[]) => v.every(Number.isFinite);

export class Answers {
  private readonly blows: { tick: number; x: number; z: number; down: number; kind: string; side: number }[] = [];
  private readonly pending: Hit[] = [];
  private readonly seen = new WeakSet<Touch>();
  add(hit: Hit) {
    this.pending.push(hit);
    if (this.pending.length > 24) this.pending.shift();
  }
  step(f: Figure, now: number, source: Source) {
    if (f.sheet.unharmed || f.sheet.undead || f.dead) { this.pending.length = 0; return; }
    while (this.blows.length && (now - this.blows[0].tick >= 20 || now < this.blows[0].tick)) this.blows.shift();
    const touches = source.touches?.of(1) ?? [];
    const landed = new Set<number>();
    let held: Touch | undefined;
    for (const t of touches) {
      if (!Number.isFinite(t.force) || t.force <= 0 || !whole(t.at) || !whole(t.way)) continue;
      if (t.until > t.from && (!held || held.force < t.force)) held = t;
      if (this.seen.has(t)) continue;
      this.seen.add(t);
      const event = this.pending.find(e => e.sourceId === t.by && t.from === e.tick);
      if (event) landed.add(this.pending.indexOf(event));
      const force = t.force * (event ? clamp(Math.sqrt(event.amount / 10), 0.55, 1.4) : 1);
      this.push(f, t.from, t.body, t.at, t.way, force, t.kind);
    }
    for (const [k, h] of this.pending.entries()) {
      if (landed.has(k) || !h.direction || now - h.tick > 4) continue;
      const { x, z } = h.direction, X = f.body.X, r = f.s.radius[B.chest];
      this.push(f, h.tick, B.chest, [X[6] - x * r, X[7] + 0.04, X[8] - z * r], [x, 0, z], 0.27 * Math.sqrt(h.amount) + 0.4 * (h.knockback ?? 0));
    }
    this.pending.length = 0;
    f.pressure = held || this.blows.length ? p => {
      if (held) resist(f, p, held, now);
      this.recoil(f, p, now);
    } : undefined;
  }
  /** A brief shoulder and head snap before the longer balancing step.
   * Sum in world space so turning never rotates an earlier blow. */
  private recoil(f: Figure, p: Pose, now: number) {
    let x = 0, z = 0, down = 0, twist = 0, stumble = 0, snapX = 0, snapZ = 0;
    for (const b of this.blows) {
      const t = now - b.tick + 1;
      const k = ease(0, 4, t) * (1 - ease(5, 15, t)) - 0.18 * ease(10, 15, t) * (1 - ease(15, 20, t));
      // Take the shock in the shoulders before the hips catch up. A
      // sustained grip keeps its slower pull and the existing resistance.
      if (b.kind !== 'seize' && b.kind !== 'bite' && b.kind !== 'ankle' && b.kind !== 'snap') {
        const snap = ease(0, 2, t) * (1 - ease(2, 6, t));
        snapX += b.x * snap;
        snapZ += b.z * snap;
      }
      x += b.x * k; z += b.z * k; down += b.down * k;
      const weight = k * Math.min(1, Math.hypot(b.x, b.z, b.down));
      if (b.kind === 'swipe' || b.kind === 'swoop') twist += b.side * weight;
      if (b.kind === 'hammer') down += 0.8 * weight;
      if (b.kind === 'ankle' || b.kind === 'snap') stumble += weight;
    }
    const sn = Math.sin(p[P.yaw]), cs = Math.cos(p[P.yaw]);
    const scale = 1 / Math.max(1, Math.hypot(x, z, down) / 1.25);
    const fore = (x * sn + z * cs) * scale, side = (x * cs - z * sn) * scale;
    const limit = 1 / Math.max(1, Math.hypot(snapX, snapZ));
    const pitch = (snapX * sn + snapZ * cs) * limit, roll = (snapX * cs - snapZ * sn) * limit;
    // Turn the struck shoulder away. A low catch breaks the stride
    // and folds the trunk over the catching knee.
    const trip = Math.min(1, stumble * 2);
    p[P.chest + 2] += 0.48 * clamp(twist, -1, 1);
    p[P.hip + 1] -= 0.095 * trip;
    p[P.belly] += 0.14 * fore + 0.34 * trip;
    p[P.chest] += 0.25 * fore + 0.14 * pitch;
    p[P.belly + 1] -= 0.14 * side;
    p[P.chest + 1] -= 0.25 * side + 0.14 * roll;
    p[P.head + 1] += 0.31 * fore - 0.09 * pitch;
    p[P.head + 2] -= 0.29 * side - 0.09 * roll;
    p[P.hip + 1] -= 0.08 * down * scale;
  }
  private push(f: Figure, tick: number, body: number, at: number[], way: number[], force: number, kind = 'hit') {
    if (!Number.isFinite(force) || force <= 0 || !whole(at) || !whole(way)) return;
    const impulse = Math.min(1.7 * f.s.total, force * 48);
    const speed = impulse / f.s.total;
    let side = 0;
    if (kind === 'swipe' || kind === 'swoop') {
      const x = at[0] - f.skin.hip[0], z = at[2] - f.skin.hip[2];
      side = x * Math.cos(f.intent.yaw) - z * Math.sin(f.intent.yaw) < 0 ? -1 : 1;
    }
    this.blows.push({ tick, kind, side, x: speed * way[0], z: speed * way[2], down: -speed * way[1] });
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
  const wrench = bite ? ease(3, 10, age) * ease(0, 9, left) * (side < 0 ? -1 : 1) : 0;
  const shake = bite ? Math.sin(age * 0.66) * brace : 0;
  if (t.kind === 'seize') {
    // Follow the pull before bracing against the grip.
    p[P.belly] += 0.32 * front * brace;
    p[P.chest + 1] -= 0.32 * side * brace;
    return;
  }
  p[P.chest] -= 0.2 * front * brace;
  p[P.chest + 1] += 0.18 * side * brace + 0.08 * shake;
  p[P.chest + 2] += 0.14 * shake + 0.47 * wrench;
  p[P.head] -= 0.33 * side * brace + 0.18 * shake;
  p[P.head + 1] -= 0.22 * brace;
  if (f.weapon || f.actor.name || front < -0.3 || t.kind === 'ankle') return;
  const arm = P.arm[side > 0 ? 0 : 1];
  p[arm + A.swing] += 1.05 * brace + 0.45 * push;
  p[arm + A.elbow] += 1.3 * brace - 1.1 * push;
  p[arm + A.out] += 0.22 * brace + 0.48 * Math.abs(wrench);
}
