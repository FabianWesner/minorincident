// The life on top of a moving body: hair, cloth, flesh, face, breath and fingers. Call `tick` right after `figure.tick`.
// It writes into the figure's own joints (`skin.local`), and gives shifts of joints and weights of face shapes besides.
import type { Figure } from '../core/figure';
import { mien } from '../core/low';
import { ease, qmul, qrot, wander } from '../core/math';
import { B } from '../core/skeleton';
import { Face, persona, type Feeling } from './face';
import type { Mood } from './moods';
import { Posture } from './posture';
import { Secondary, type Spec } from './secondary';

/** The next joint of a limb and how far towards it the blade goes through: as in tools/filmlab/cut.ts. */
export const stumps: Record<string, [next: string, at: number]> = { arm: ['foreArm', 0.55], foreArm: ['hand', 0.4], leg: ['shin', 0.5], shin: ['foot', 0.35] };
const q = [0, 0, 0, 1], v = [0, 0, 0];
export class Life {
  readonly face: Face;
  readonly parts: Secondary;
  readonly posture: Posture;
  /** Pain that stays: fades over many seconds after a blow or shot, never quite while a limb is missing. */
  ache = 0;
  /** How near and dangerous what it looks at is, 0 to 1; without a number it is taken from the distance. */
  threat?: number;
  /** What the situation does to it, from the game (moods.ts); a tool or a test that gives none leaves face and body to themselves. */
  mood?: Mood;
  /** 0 near, 1 mid (long parts swing without touching the body, the face at a quarter of the rate), 2 far: nothing. */
  private near = 0;
  private count = 0;
  /** How much shoulders and fingers live, 0 to 1: they do not start or stop at once when the level changes. */
  private small = 1;
  private readonly head: number; private readonly neck: number; private readonly eyeL: number; private readonly eyeR: number;
  private readonly collars: number[]; private readonly fingers: { j: number; hand: number; axis: number[]; phase: number }[] = [];
  private readonly ribs: number; private readonly belly: number;
  private readonly alive = new Uint8Array(16).fill(1);
  private readonly said: Feeling = { dt: 0, up: true, unharmed: false, fallen: false, rising: false, crawls: false, heave: 0, since: 0, dead: false, scared: 0, tired: 0, pain: 0, ache: 0, effort: 0, stagger: 0, winded: 0, pant: -1, speed: 0, act: '', t: 0, hit: 0, head: [0, 0, 0, 1], eye: [0, 0, 0], watch: undefined, threat: 0 };
  /** The turn the face has given the head, and the head with it. */
  private readonly added = [0, 0, 0, 1]; private readonly own = [0, 0, 0, 1];
  private readonly eye = [0, 0, 0]; private readonly eyeAt: number[];
  constructor(readonly f: Figure, who: string, spec: Spec, seed = f.seed) {
    const { s, skin } = f, J = (n: string) => s.joints.indexOf(n);
    this.parts = new Secondary(spec, { bind: s.bind, parents: s.parents, world: skin.world, place: skin.place, local: skin.local });
    const sheet = f.sheet as { persona?: string; undead?: boolean; heavy?: boolean; unharmed?: boolean };
    this.said.unharmed = !!sheet.unharmed;
    this.face = new Face(persona(sheet.persona ?? who, sheet.undead, sheet.heavy), seed); this.posture = new Posture(f);
    this.head = J('head'); this.neck = J('neck'); this.eyeL = J('eyeL'); this.eyeR = J('eyeR');
    this.collars = [J('clavicleL'), J('clavicleR')];
    this.eyeAt = [0, 1, 2].map(k => (s.bind[this.eyeL][k] + s.bind[this.eyeR][k]) / 2 - s.bind[this.head][k]);
    this.ribs = this.parts.blob.get('ribs') ?? -1; this.belly = this.parts.blob.get('belly') ?? -1;
    s.joints.forEach((n, j) => {
      const m = /^(index|middle|little|thumb)(Tip)?([LR])$/.exec(n);
      if (!m) return;
      const t = s.toStand[j], side = m[3] === 'L' ? 1 : -1;
      // The axis a finger closes about, seen from its own bind pose.
      this.fingers.push({ j, hand: side > 0 ? 0 : 1, axis: qrot([0, 0, 0], [-t[0], -t[1], -t[2], t[3]], [0, 0, -side * (m[1] === 'thumb' ? 0.4 : 1)]) as number[], phase: ['index', 'middle', 'little', 'thumb'].indexOf(m[1]) * 0.55 + (side > 0 ? 0 : 7) });
    });
  }
  set level(n: number) { this.near = n; this.parts.level = n; }
  get level() { return this.near; }
  /** Whoever only stands there frightens nobody for long: 1 when the one looked at comes closer or strikes, or a blow hurts; falls within seconds. */
  private alarm = 0; private seenX = 0; private seenY = 0; private seenZ = 0; private seen = false;
  private alarmed(dt: number, look: ArrayLike<number> | undefined, at: ArrayLike<number>) {
    this.alarm *= 1 - dt / 2.2;
    if (look) {
      const x = look[0] - this.seenX, y = look[1] - this.seenY, z = look[2] - this.seenZ, l = Math.hypot(look[0] - at[0], look[2] - at[2]) || 1, speed = Math.sqrt(x * x + y * y + z * z) / dt;
      if (!this.seen || speed > 20) this.alarm = Math.max(this.alarm, 0.45);
      // Coming at it counts fully, other quick movement half.
      else this.alarm = Math.max(this.alarm, ease(0.5, 1.8, (x * (at[0] - look[0]) + z * (at[2] - look[2])) / l / dt), 0.5 * ease(1, 3, speed));
      this.seenX = look[0]; this.seenY = look[1]; this.seenZ = look[2];
    }
    this.seen = !!look;
    return Math.max(this.alarm, Math.min(1, 1.2 * this.ache));
  }
  /** Where a limb that is cut ends, bind pose; nothing when all of it is gone. */
  private blade(j: number) {
    const { s, body } = this.f, m = /^(arm|foreArm|leg|shin)([LR])$/.exec(s.joints[j]);
    if (!m || !body.alive[s.carrier[s.parents[j]]]) return;
    const [next, at] = stumps[m[1]], a = s.bind[j], b = s.bind[s.joints.indexOf(next + m[2])];
    return [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * at);
  }
  tick(dt: number) {
    if (this.near > 1) return;
    const { f, face, parts, said } = this, { skin, feel, intent: i, actor } = f, alive = f.body.alive;
    let lost = false;
    for (let b = 0; b < 16; b++) if (!alive[b] !== !this.alive[b]) {
      if (!alive[b] && !f.dead) face.scream();
      this.alive[b] = alive[b] ? 1 : 0; lost = true;
    }
    if (lost) parts.lose(j => !alive[f.s.carrier[j]], j => this.blade(j));
    const slow = this.near === 1;
    let missing = 0;
    for (let b = 0; b < 16; b++) if (!alive[b]) missing = 0.55;
    // Even a light shot is felt for seconds, long after the body has caught itself.
    this.ache = Math.max(feel.pain > 0.05 ? Math.min(1, feel.pain * 1.3 + 0.15) : 0, missing, this.ache * (1 - dt / (this.ache > 0.5 ? 9 : 5)));
    if (!f.dead) this.posture.tick(dt, face.playing, face.acting, this.mood ? this.mood.cower : Math.max(i.scared, face.fear), i.tired, this.ache, feel.stagger, face.p.undead, face.p.bow, this.mood);
    if (alive[B.head] && (!slow || (this.count++ + f.seed) % 4 === 0)) {
      const h = skin.world[this.head], p = skin.place[this.head], look = i.look;
      qrot(v, h, this.eyeAt);
      for (let k = 0; k < 3; k++) this.eye[k] = p[k] + v[k];
      said.dt = slow ? dt * 4 : dt; said.up = f.mode === 'up'; said.fallen = f.mode === 'fall'; said.rising = f.mode === 'rise' || f.mode === 'crawl'; said.crawls = f.mode === 'crawl'; said.heave = said.crawls ? f.arms.heave : 0; said.since = f.since; said.dead = f.dead;
      said.scared = i.scared; said.tired = i.tired; said.pain = feel.pain; said.ache = this.ache; said.effort = feel.effort; said.stagger = feel.stagger; said.winded = f.gait.winded; said.pant = f.gait.habit.name === 'pant' ? f.gait.habit.t : -1; said.speed = f.mode === 'up' ? Math.sqrt(i.vx * i.vx + i.vz * i.vz) : 0;
      const does = f.mode === 'up' ? actor : f.mode === 'crawl' ? f.low : undefined, act = does?.name ?? '';
      said.act = mien[act] ?? act; if (does) { said.t = does.t; said.hit = does.hitAt; }
      // The head as it is drawn: with what the face itself turned it by last time, or the eyes would add that once more and look past the place.
      said.head = qmul(this.own, h, this.added); said.eye = this.eye; said.watch = look;
      said.threat = this.threat ?? this.alarmed(said.dt, look, p) * (look ? 1 - ease(1.6, 4.5, Math.hypot(look[0] - p[0], look[2] - p[2])) : 0);
      said.voice = f.repose?.voice; said.asleep = f.repose?.asleep;
      const m = (said.mood = this.mood);
      // A game's blow may reach the face only as lost health.
      if (m) { said.threat = m.fear; if (!said.unharmed) said.pain = Math.max(said.pain, m.pain); }
      face.step(said);
    }
    if (alive[B.head]) {
      // Head: comes after the eyes.
      const { head: a, eyes, tilt: e } = face, l = skin.local, j = this.head * 4;
      for (let k = 0; k < 4; k++) q[k] = l[j + k];
      const x = -q[0], y = -q[1], z = -q[2], w0 = q[3];
      this.turn(j, a[0] + e[0] + face.shake, a[1] + e[1], a[2] + e[2]);
      const up = skin.world[this.neck], w = skin.world[this.head];
      for (let k = 0; k < 4; k++) q[k] = l[j + k];
      qmul(w, up, q);
      qmul(this.added, [x, y, z, w0], q);
      this.eyeTurn(l, this.eyeL * 4, eyes[0], eyes[1]); this.eyeTurn(l, this.eyeR * 4, eyes[2], eyes[3]);
    }
    const size = f.s.height / 1.45, deep = face.breath * face.depth;
    if (this.ribs >= 0) { parts.push[this.ribs * 3 + 1] = 0.005 * size * deep; parts.push[this.ribs * 3 + 2] = 0.0085 * size * deep; }
    // The belly goes out while the chest falls: heavy ones breathe there.
    if (this.belly >= 0) parts.push[this.belly * 3 + 2] = 0.011 * size * Math.max(-0.6, deep);
    this.small = slow ? Math.max(0, this.small - dt / 0.25) : Math.min(1, this.small + dt / 0.25);
    if (this.small > 0 && !f.dead) {
      const small = this.small * this.small * (3 - 2 * this.small);
      // Shoulders rise with the breath, not while the hands hold on to something.
      for (let s = 0; s < 2; s++) {
        const free = f.mode === 'up' ? 1 - f.busy[s] : 0, a = (0.03 * deep + 0.13 * face.shrug) * free * small;
        if (a) this.about(this.collars[s] * 4, 0, 0, s ? -a : a);
      }
      const t = f.time, nerve = face.puffed * 0.3 + i.scared;
      for (const g of this.fingers) {
        if (!alive[B.hand[g.hand]]) continue;
        const a = (0.07 * wander(t * (0.55 + 0.9 * nerve) - g.phase * 0.35, g.phase * 0.2 + f.seed) + 0.05 * i.scared * Math.sin(t * 9 - g.phase * 2)) * (1 - f.busy[g.hand]) + 0.1 * feel.pain + 0.75 * this.posture.fist * (1 - f.busy[g.hand]);
        this.about(g.j * 4, g.axis[0] * a * small, g.axis[1] * a * small, g.axis[2] * a * small);
      }
    }
    parts.limp = f.dead;
    parts.step(dt, f.world);
  }
  /** After the figure was set somewhere else. */
  reset() { this.parts.reset(); }
  private eyeTurn(l: Float64Array, at: number, yaw: number, pitch: number) {
    const a = Math.sin(yaw / 2), b = Math.cos(yaw / 2), c = Math.sin(pitch / 2), d = Math.cos(pitch / 2);
    l[at] = b * c; l[at + 1] = a * d; l[at + 2] = -a * c; l[at + 3] = b * d;
  }
  /** Adds yaw, pitch and roll to a joint, on top of its own turn. */
  private turn(at: number, yaw: number, pitch: number, roll: number) {
    this.about(at, pitch, yaw, roll);
  }
  /** Adds a small turn (axis times angle, in the joint's own axes). */
  private about(at: number, x: number, y: number, z: number) {
    const l = this.f.skin.local, a = Math.sqrt(x * x + y * y + z * z);
    if (a < 1e-6) return;
    const s = Math.sin(a / 2) / a, bx = x * s, by = y * s, bz = z * s, bw = Math.cos(a / 2), ax = l[at], ay = l[at + 1], az = l[at + 2], aw = l[at + 3];
    l[at] = aw * bx + ax * bw + ay * bz - az * by; l[at + 1] = aw * by - ax * bz + ay * bw + az * bx; l[at + 2] = aw * bz + ax * by - ay * bx + az * bw; l[at + 3] = aw * bw - ax * bx - ay * by - az * bz;
  }
}
