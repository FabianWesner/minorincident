// Her own body as she sees it: the whole figure as it stands, runs and strikes, hung under the lens by its neck.
import { Matrix4, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { StagedCourier } from '../../../../src/render/levelView';
import type { Figure } from '../../core/figure';
import { clamp, cross, ease, mix, qaxis, qbasis, qconj, qmul, qrot, qslerp, unit, wrap, type Vec } from '../../core/math';
import { Solved } from '../../core/pose';
import { B, type Skeleton } from '../../core/skeleton';
import { fingerOf, Skinning } from '../../core/skinning';
import { bareFist } from '../../core/bareFist';
import type { Seen } from '../../page/doll';
import { EyeArms, type Around } from './eyeArms';
import { EyeGrip } from './eyeGrip';
import { along, between, isBlow, type Frame } from './eyeStances';
import type { Weapon } from '../../core/weapons';
import { above, ahead, tooNear } from './lensRoom';

const palm = 0.05;
/** A fist that lands is this far before the lens, metres; an arm is never quite straight. */
const reach = 0.62, straight = 0.95;
const at = new Vector3();
const nothing: Seen = { at: [0, 0, 0], turn: [0, 0, 0, 1] };
/** The left fist up beside a weapon for the right hand, as when both are empty, and which arm a body belongs to. */
const freeHand: Frame = { at: [0.19, -0.25, 0.46], turn: qbasis([0, 0, 0, 1], [0.9, 0.288, -0.327], [0, -0.75, -0.6614], [-0.436, 0.595, -0.675]) as number[] };
const xyz = (p: { x: number; y: number; z: number }) => [p.x, p.y, p.z];
const armOf = (body: number) => (body >= B.arm[0] && body <= B.hand[0] ? 0 : body >= B.arm[1] && body <= B.hand[1] ? 1 : -1);
type Take = NonNullable<StagedCourier['hold']>;
type Local = (x: number, y: number, z: number) => Vec;
type Pose = { turns: Float64Array; local: Float64Array; hip: number[]; yaw: number };

export class OwnBody {
  private readonly solve: Solved;
  private readonly skin: Skinning & { slide?: number[][] };
  private readonly turns = new Float64Array(64);
  private readonly free: number[];
  private readonly neck: number;
  private readonly hands: number[];
  private was: Pose; private now: Pose;
  /** What she holds while she fights. */
  readonly arms = new EyeArms();
  private readonly holds: EyeGrip;
  /** The weapon in the picture and how it lies in her hand; nothing: as the figure outside has it. */
  seen?: Seen;
  reachAt = -Infinity;
  private tick = -1;
  private fell = false;
  private time = 0;
  /** How far the empty hands are held for the eye: a blow is her own, and how far the arms give way. */
  private grip = 0;
  private push = [0, 0];
  private duck = 0;
  /** How far she leans back for a kick, radians: under a level look the foot would never come into the picture. */
  private lean = 0;
  /** What she has just lifted off its place, where it was before the lens then, and how far it has come from there to her own hold: it waits a
   * moment, until she has stepped back from the place. */
  private lifted?: { from: Frame; way: number };

  constructor(readonly s: Skeleton) {
    this.solve = new Solved(s);
    this.skin = new Skinning(s);
    this.holds = new EyeGrip(s);
    const pose = (): Pose => ({ turns: new Float64Array(64), local: new Float64Array(s.joints.length * 4), hip: [0, 0, 0], yaw: 0 });
    this.was = pose(); this.now = pose();
    this.free = s.joints.flatMap((n, j) => (fingerOf(n) || n.startsWith('toe') ? [j] : []));
    this.neck = s.joints.indexOf('neck');
    this.hands = [s.joints.indexOf('handL'), s.joints.indexOf('handR')];
  }

  private keep(f: Figure, tick: number) {
    if (tick === this.tick) return;
    const ticks = tick - this.tick, fresh = ticks < 0 || ticks > 5;
    this.tick = tick;
    const p = this.was;
    this.was = this.now; this.now = p;
    p.turns.set(f.drawn); p.local.set(f.skin.local); p.yaw = f.intent.yaw;
    f.skin.hip.forEach((x, k) => (p.hip[k] = x));
    const last = 1 - 1 / ticks;
    if (!fresh && last) {
      // Two ticks in one picture: what was is one tick ago, not two.
      const { was } = this, q: number[] = [];
      for (const k of ['turns', 'local'] as const)
        for (let j = 0; j < was[k].length; j += 4) was[k].set(qslerp(q, was[k].subarray(j, j + 4), p[k].subarray(j, j + 4), last), j);
      was.hip.forEach((x, k) => (was.hip[k] = mix(x, p.hip[k], last)));
      was.yaw += wrap(p.yaw - was.yaw) * last;
    }
    if (fresh) { this.was.turns.set(p.turns); this.was.local.set(p.local); this.was.yaw = p.yaw; p.hip.forEach((x, k) => (this.was.hip[k] = x)); }
  }

  /** Where the hip has to be so that a neck that stands `neck` from it is under the lens. */
  private hang(neck: Vec, y: number, lens: Vec, heading: number) {
    return [lens[0] - neck[0] - ahead * Math.cos(heading), Math.min(y, lens[1] - above - neck[1]), lens[2] - neck[2] - ahead * Math.sin(heading)];
  }
  /** The same for a pose that somebody else solves, and that keeps its heading. */
  under(f: Figure, eye: Vector3, heading: number, y: number) {
    const { place, hip } = f.skin;
    return this.hang(place[this.neck].map((x, k) => x - hip[k]), y, eye.toArray(), heading);
  }

  /** How a body is turned in this picture. */
  turned(body: number) { return Array.from(this.turns.subarray(body * 4, body * 4 + 4)); }
  /** Knocked down she does not see herself lie below her own eyes. */
  gone(f: Figure) {
    this.fell = true;
    this.seen = this.skin.slide = undefined;
    this.skin.local.set(f.skin.local);
    this.skin.hip.splice(0, 3, f.skin.hip[0], f.skin.hip[1] - 50, f.skin.hip[2]);
    return this.skin;
  }

  /** `eye`: where the lens is without the sway of her steps. `fists`: how far she has her hands up, 0 to 1; `around`: whether she needs what she holds;
   * `take`: a tool that she lifts off its place with both hands. */
  draw(f: Figure, tick: number, alpha: number, camera: PerspectiveCamera, eye: Vector3, heading: number, pitch: number, fists: number, around: Around = { fights: fists > 0 }, take?: Take) {
    const { solve, s, skin, turns, hands, arms } = this;
    this.keep(f, tick);
    const { was, now } = this, time = tick + alpha, dt = clamp((time - this.time) / 60, 0, 0.1);
    const elsewhere = this.fell || time < this.time - 1 || time > this.time + 60;
    if (time < this.time || take || f.actor.name) this.reachAt = -Infinity;
    this.time = time; this.fell = false;
    if (take) arms.take(f);
    else if (elsewhere) arms.begin(f, around);
    else arms.step(f, dt, around, (1 - alpha) / 60);
    // Her hands hold it for the eye, or are empty for it; else it is the figure's own.
    const held = arms.level && arms.weapon, weapon = arms.level ? arms.weapon : f.weapon;
    skin.slide = undefined;
    // At rest her arms hang out of the picture with what they hold; a tube on her shoulder would stand at the lens.
    this.seen = arms.level || (weapon && !f.actor.name) ? nothing : undefined;
    // Standing she turns on the spot with the look; walking the game has turned her already.
    const spin = qaxis([], 0, 1, 0, wrap(Math.PI / 2 - heading - (was.yaw + wrap(now.yaw - was.yaw) * alpha)));
    for (let b = 0; b < 64; b += 4) {
      const q = turns.subarray(b, b + 4);
      qslerp(q, was.turns.subarray(b, b + 4), now.turns.subarray(b, b + 4), alpha);
      qmul(q, spin, Array.from(q));
    }
    const { actor } = f, kicks = actor.bareStrike && actor.punchingHand === undefined && actor.toHit > -0.16;
    // The folded knee has no projecting boot. Bring it into the lower
    // edge at contact, then let the ordinary kick recovery take over.
    const knee = actor.name === 'knee' ? ease(0, actor.hitAt, actor.t) * ease(-0.13, -0.025, actor.toHit) : 0;
    const lean = kicks ? 0.62 + 0.32 * knee : 0;
    this.lean += (lean - this.lean) * (1 - Math.exp(-dt * (kicks ? 22 + 36 * knee : 9)));
    if (this.lean > 1e-3) {
      const back = qaxis([], Math.sin(heading), 0, -Math.cos(heading), -this.lean);
      for (let b = 0; b < 64; b += 4) { const q = turns.subarray(b, b + 4); qmul(q, back, Array.from(q)); }
    }
    skin.write(turns, [0, 0, 0], f.solved.collar, [0, 0], [0, 0]);
    // Allow the hips to rise with the tuck, still bounded by the neck below the lens.
    const height = mix(was.hip[1], now.hip[1], alpha);
    const hip = this.hang(skin.place[this.neck], height + s.thigh * knee, eye.toArray(), heading);
    const frame = qaxis([], 0, 1, 0, Math.PI / 2 - heading), local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    // An elbow that a swing brings up before the eye: the whole body gives way below it.
    let low = 0;
    for (const n of ['foreArmL', 'foreArmR']) for (const u of [0, 0.5]) {
      const at = skin.place[s.joints.indexOf(n)], to = skin.place[hands[n === 'foreArmR' ? 1 : 0]];
      low = Math.max(low, tooNear(camera, at.map((x, k) => mix(x, to[k], u) + hip[k]), 0.07));
    }
    if (held) low *= 1 - arms.level;
    this.duck += (Math.min(0.24, low) - this.duck) * (1 - Math.exp(-dt * (low > this.duck ? 40 : 7)));
    hip[1] -= this.duck;
    if (take) {
      // As she reaches the handle her shoulders follow the hands.
      const lean = local(0, 0.015, 0.046);
      for (let k = 0; k < 3; k++) hip[k] += lean[k] * (take.weight ?? 1);
    }
    const place = (j: number) => skin.place[j].map((x, k) => x + hip[k]);
    if (held) return this.armed(f, held, camera, eye, heading, pitch, hip, alpha, dt, take);
    this.lifted = undefined;
    const idle = !f.actor.name;
    this.grip = clamp(this.grip + (!weapon && (idle || f.actor.bareStrike) ? dt / 0.16 : -dt / 0.07), 0, 1);
    // A surprise jab lands before the ordinary guard has finished rising.
    const ready = actor.bareStrike ? Math.max(fists, ease(0, actor.hitAt, actor.t)) : fists;
    const up = weapon ? 0 : take ? take.weight ?? 1 : this.grip * ready * (1 - arms.lowered), w = up * up * (3 - 2 * up);

    const wrists = hands.map(place), shoulders = B.arm.map(b => place(s.joints.indexOf(b === B.arm[0] ? 'armL' : 'armR')));
    const palms = B.hand.map(b => Array.from(turns.subarray(b * 4, b * 4 + 4)));
    // The guard follows the standing height, independent of the tucked leg.
    if (w && !take) this.guard(f, (1 - alpha) / 60, eye, Math.min(hip[1], height + 0.045), local, pitch, wrists, palms, w);
    if (w && take) this.lift(take, eye, hip, local, pitch, wrists, palms, w);
    const slide = w ? [[0, 0, 0], [0, 0, 0]] : undefined;
    if (!take) this.clear(f, camera, wrists, shoulders, spin, place, local, w, dt);
    for (const i of [0, 1]) {
      const arm = B.arm[i], from = place(hands[i]), way = wrists[i].map((x, k) => x - shoulders[i][k]), far = Math.hypot(...way), short = Math.max(0, far - straight * (s.upper + s.fore));
      if (Math.hypot(...from.map((x, k) => x - wrists[i][k])) < 1e-4) continue;
      // A fist that goes out further than her arm takes the shoulder along, which is never in the picture.
      if (slide) slide[i] = way.map(v => (v / far) * short);
      for (let k = 0; k < 3; k++) solve.at[arm][k] = shoulders[i][k] + (slide?.[i][k] ?? 0);
      // The elbow stays on the side where the pose has it, down and out for the guard.
      const elbow = place(s.joints.indexOf(i ? 'foreArmR' : 'foreArmL')), low = local(i ? -1 : 1, -1, -0.3);
      const side = elbow.map((x, k) => mix((x - (shoulders[i][k] + from[k]) / 2) * 8, low[k], w));
      solve.reach(arm, wrists[i], s.upper, s.fore, side, true, 1);
      turns.set(solve.Q[arm], arm * 4); turns.set(solve.Q[arm + 1], (arm + 1) * 4); turns.set(palms[i], (arm + 2) * 4);
    }
    // At rest the complete grip hangs out of sight. Rotate both
    // arms about the line of the shoulders so the hands stay on the handle.
    if (weapon && idle) this.sink(local, pitch);
    const curl = take ? ease(0.7, 1, w) : 0.9 * w;
    const reach = this.reach(hip, eye, heading, pitch, slide);
    skin.write(turns, hip, f.solved.collar, [0, 0], [mix(curl, 0.15, reach), curl]);
    this.fingers(alpha, w);
    if (!weapon && !take) bareFist(skin, w * (1 - reach));
    skin.slide = slide;
    return skin;
  }
  /** The left hand opens and comes up into the bottom of the picture. Keep the right grip and walking pose. */
  private reach(hip: number[], eye: Vector3, heading: number, pitch: number, slide?: number[][]) {
    const age = this.time - this.reachAt;
    if (age < 0 || age >= 30) return 0;
    const w = ease(0, 12, age) * (1 - ease(15, 30, age));
    const { s, solve, turns } = this, arm = B.arm[0];
    const look = qmul([], qaxis([], 0, 1, 0, Math.PI / 2 - heading), qaxis([], 1, 0, 0, pitch));
    const shoulder = this.skin.place[s.joints.indexOf('armL')];
    const target = qrot([], look, [0.12, -0.04, 0.44]).map((v, k) => v + eye.getComponent(k));
    for (let k = 0; k < 3; k++) {
      solve.at[arm][k] = shoulder[k] + hip[k];
      if (slide) slide[0][k] *= 1 - w;
    }
    solve.reach(arm, target, s.upper, s.fore, qrot([], look, [1, -1, -0.3]), true, 1);
    const palm = qmul([], look, qaxis([], 1, 0, 0, 1.4));
    for (let b: number = arm; b <= B.hand[0]; b++) {
      const q = turns.subarray(b * 4, b * 4 + 4);
      qslerp(q, Array.from(q), b === B.hand[0] ? palm : solve.Q[b], w);
    }
    return w;
  }
  /** Toes as the figure has them, fingers between its own and those of the grip. */
  private fingers(alpha: number, w: number) {
    const { s, skin, was, now } = this;
    for (const j of this.free) {
      const q = skin.local.subarray(j * 4, j * 4 + 4), a = qslerp([], was.local.subarray(j * 4, j * 4 + 4), now.local.subarray(j * 4, j * 4 + 4), alpha);
      if (s.joints[j].startsWith('toe') || !w) q.set(a);
      else qslerp(q, a, Array.from(q), w);
    }
  }
  /** What she fights with, at its place in the picture, in her own hands. */
  private armed(f: Figure, weapon: Weapon, camera: PerspectiveCamera, eye: Vector3, heading: number, pitch: number, hip: number[], alpha: number, dt: number, take?: Take) {
    const { skin, turns, s, arms } = this, frame = qaxis([], 0, 1, 0, Math.PI / 2 - heading), local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    const look = qmul([], frame, qaxis([], 1, 0, 0, pitch)), narrow = clamp(camera.aspect / 1.4, 0.4, 1); // It comes up from below the picture in hands that already hold it: between a hanging arm and this one a gun would pass right at the lens.
    const w = 1;
    const out = (o: Frame): Frame => ({ at: qrot([], look, [o.at[0] * narrow, o.at[1], o.at[2]]).map((v, k) => v + eye.getComponent(k)) as number[], turn: Array.from(qmul([], look, o.turn)) });
    const target = f.actor.target, mark = target && Array.from(qrot([], qconj([], look), target.map((v, k) => v - eye.getComponent(k))));
    const place = (joint: string) => skin.place[s.joints.indexOf(joint)].map((x, k) => x + hip[k]);
    const held = arms.frame(f, mark), size = weapon.scale * f.sheet.tool;
    if (take && !this.lifted) {
      // It comes from the place where it hung, blade up, its back towards her.
      const hung = along(xyz(take.right), xyz(take.right).map((v, k) => v - xyz(take.left)[k]), local(0, 0, -1)), [x, y, z] = qrot([], qconj([], look), hung.at.map((v, k) => v - eye.getComponent(k)));
      this.lifted = { from: { at: [x / narrow, y, z], turn: Array.from(qmul([], qconj([], look), hung.turn)) }, way: -0.5 };
    }
    const { lifted } = this;
    if (lifted && (lifted.way += dt / (isBlow(f.actor.name) ? 0.08 : 0.36)) >= 1) this.lifted = undefined;
    const seen = out(lifted ? between(lifted.from, held, ease(0, 1, lifted.way)) : held);
    const { slide, inHand } = this.holds.pose(f, weapon, seen, w, arms, turns, place, local, out(freeHand));
    const reach = this.reach(hip, eye, heading, pitch, slide);
    const curl = weapon.kind === 'pistol' ? 0.75 : weapon.kind === 'long' ? 0.6 : 1;
    skin.write(turns, hip, f.solved.collar, [0, 0], [mix(curl, 0.15, reach), arms.open ? 0.1 : weapon.kind === 'thrown' ? 0.6 : 0.95]);
    this.fingers(alpha, w);
    skin.slide = slide;
    s.joints.forEach((_, j) => { const i = armOf(s.carrier[j]); if (i >= 0) for (let k = 0; k < 3; k++) skin.place[j][k] += slide[i][k]; });
    this.seen = { name: arms.name, ...inHand };
    const right = s.joints.indexOf('handR');
    this.palmAt.fromArray(qrot([], this.turned(B.hand[1]), s.grip[1]).map((v, k) => v + skin.place[right][k]));
    // Seen from the lens as it is in this picture: a flash is asked for after she has turned on.
    const lens = new Matrix4().copy(camera.matrixWorldInverse), from = weapon.kind === 'one' || weapon.kind === 'two' ? this.holds.point.bind(this.holds, weapon, size, out(held)) : this.holds.point.bind(this.holds, weapon, size, arms.steady ? seen : out(arms.ready(f)));
    this.aims = p => at.fromArray(from(p)).applyMatrix4(lens).applyMatrix4(camera.matrixWorld);
    return skin;
  }
  /** A point of what she holds, in metres of its model from its grip; nothing: the figure outside holds it. */
  onWeapon(p: Vec) { return this.seen?.name ? this.aims?.(p) : undefined; }
  private aims?: (p: Vec) => Vector3;
  /** Her right palm before her own eyes; nothing: as the figure outside has it. */
  get palm() { return this.seen && this.arms.level ? this.palmAt : undefined; }
  private readonly palmAt = new Vector3();
  private sink(local: Local, pitch: number) {
    const axis = local(1, 0, 0), lower = qaxis([], axis[0], axis[1], axis[2], 1.45 + Math.max(0, pitch));
    for (const arm of B.arm) for (let joint = arm; joint <= arm + 2; joint++) {
      const q = this.turns.subarray(joint * 4, joint * 4 + 4);
      qmul(q, lower, Array.from(q));
    }
  }
  /** Both hands on the handle of a tool that hangs before her: from low in the picture to it, `w` of the way. */
  private lift({ left, right, weight: contact = 1 }: Take, eye: Vector3, hip: number[], local: Local, pitch: number, wrists: number[][], palms: number[][], w: number) {
    const shaft = xyz(right).map((v, k) => v - xyz(left)[k]), length = Math.hypot(...shaft), axis = unit(local(-0.49, 0.81, 0.32).map((v, k) => mix(v, shaft[k] / length, contact)));
    const low = local(-0.103, 0.396 - Math.sin(pitch - 0.25) * 0.32, 0.39), from = [eye.x, hip[1], eye.z], grip = low.map((v, k) => mix(from[k] + v, xyz(right)[k], contact));
    for (const i of [0, 1]) {
      const z = axis.map(v => (i ? v : -v)), x = unit(cross([], local(0, -0.3, -1), z)), turn = qbasis([0, 0, 0, 1], x, cross([], z, x), z);
      const pad = qrot([], turn, this.s.grip[i]);
      for (let k = 0; k < 3; k++) wrists[i][k] = mix(wrists[i][k], grip[k] - (i ? 0 : axis[k] * length) - pad[k], w);
      qslerp(palms[i], palms[i].slice(), turn, w);
    }
  }
  /** Her closed fists low in the picture. One that strikes goes out to who is hit, and comes back. `late`: seconds this picture is behind the figure. */
  private guard(f: Figure, late: number, eye: Vector3, height: number, local: Local, pitch: number, wrists: number[][], palms: number[][], w: number) {
    const drop = Math.sin(pitch - 0.25) * 0.32;
    for (const i of [0, 1]) {
      const sign = i ? -1 : 1, turn = [0, 0, 0, 1], grip = local(sign * 0.16, 0.355 - drop, i ? 0.405 : 0.475);
      qbasis(turn, local(0.9, 0.288 * sign, -0.327 * sign), local(0, -0.75, -0.6614), local(-0.436 * sign, 0.595, -0.675));
      const pad = qrot([], turn, this.s.grip[i]), from = [eye.x, height, eye.z], at = Array.from(grip, (v, k) => v + from[k]);
      if (f.actor.punchingHand === i) {
        // Use the actual wind-up, then bring the wrist back before the
        // next shoulder leads. Leave a single clear beat at extension.
        const left = f.actor.toHit + late;
        const out = left > 0 ? ease(f.actor.hitAt, 0, left) : ease(-0.18, -0.025, left);
        const hit = this.strikes(f, eye, local, pitch, sign);
        for (let k = 0; k < 3; k++) at[k] = mix(at[k], hit[k], out);
        // Keep the endpoints fixed. Scoop from the ribs or swing across
        // the sightline and clear it on the outside of the return.
        const upper = f.actor.name === 'uppercut';
        if (upper || f.actor.name === 'backfist') {
          const arc = 4 * out * (1 - out);
          const bend = upper ? local(0, left > 0 ? -0.14 : 0.055, -0.045) : local(left > 0 ? -0.16 : 0.12, 0.03, 0);
          for (let k = 0; k < 3; k++) at[k] += bend[k] * arc;
        }
      }
      for (let k = 0; k < 3; k++) wrists[i][k] = mix(wrists[i][k], at[k] - pad[k], w);
      qslerp(palms[i], palms[i].slice(), turn, w);
    }
  }
  /** Where a fist is when it lands: on the line from her eye to who is hit, as far as that is well inside the picture. */
  private strikes(f: Figure, eye: Vector3, local: Local, pitch: number, sign: number) {
    const c = Math.cos(pitch), d = Math.sin(pitch), look = [local(1, 0, 0), local(0, c, d), local(0, -d, c)], { target } = f.actor;
    const way = target?.map((v, k) => v - eye.getComponent(k)), [x, y, z] = way ? look.map(a => a[0] * way[0] + a[1] * way[1] + a[2] * way[2]) : [0, -0.15, 1];
    const deep = Math.max(0.5, z), side = clamp(x / deep, -0.25, 0.25) + 0.07 * sign, up = clamp(y / deep, -0.32, -0.12);
    return [0, 1, 2].map(k => eye.getComponent(k) + reach * (look[0][k] * side + look[1][k] * up + look[2][k]));
  }

  /** A swing, a kick of the gun or a gesture brings a hand so near that nothing else is seen: her arms give way as far as they reach. */
  private clear(f: Figure, camera: PerspectiveCamera, wrists: number[][], shoulders: number[][], spin: Vec, place: (j: number) => number[], local: Local, w: number, dt: number) {
    const { s, hands } = this, { weapon } = f, armed = weapon && !f.loose, both = armed && weapon.kind !== 'one' && weapon.kind !== 'thrown';
    const need = [0, 0], moved = wrists.map((x, i) => x.map((v, k) => v - place(hands[i])[k]));
    for (const i of [0, 1]) s.joints.forEach((_, j) => { if (s.carrier[j] === B.hand[i]) need[i] = Math.max(need[i], tooNear(camera, place(j).map((x, k) => x + moved[i][k]), palm)); });
    if (armed && w < 0.5) {
      const [end, up] = weapon.hit, from = weapon.back ?? -0.1, top = Math.max(0.08, up, weapon.box?.[1] ?? 0), hand = f.skin.place[hands[1]];
      for (let n = 0; n <= 10; n++) for (const y of [-(weapon.edge ?? 0.04), top]) {
        const at = qrot([], spin, f.onWeapon([from + ((end * 1.1 - from) * n) / 10, y, 0]).map((x, k) => x - hand[k]));
        need[1] = Math.max(need[1], tooNear(camera, at.map((x, k) => x + wrists[1][k]), 0));
      }
    }
    if (both) need[0] = need[1] = Math.max(...need);
    const way = unit(local(0, -0.25, 1)), far = (s.upper + s.fore) * 0.985;
    const room = wrists.map((x, i) => {
      const d = x.map((v, k) => v - shoulders[i][k]), b = d[0] * way[0] + d[1] * way[1] + d[2] * way[2], c = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - far * far;
      return c >= 0 ? 0 : -b + Math.sqrt(b * b - c);
    });
    if (both) room[0] = room[1] = Math.min(...room);
    for (const i of [0, 1]) {
      const want = need[i];
      // Out of the way at once, back slowly.
      this.push[i] += (want - this.push[i]) * (1 - Math.exp(-dt * (want > this.push[i] ? 45 : 8)));
      const by = Math.min(room[i], this.push[i]);
      for (let k = 0; k < 3; k++) wrists[i][k] += way[k] * by;
    }
  }
}
