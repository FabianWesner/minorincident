// Her own body as she sees it: the whole figure as it stands, runs and strikes, hung under the lens by its neck.
import type { PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { StagedCourier } from '../../../../src/render/levelView';
import type { Figure } from '../../core/figure';
import { clamp, cross, ease, mix, qaxis, qbasis, qmul, qrot, qslerp, unit, wrap, type Vec } from '../../core/math';
import { Solved } from '../../core/pose';
import { B, type Skeleton } from '../../core/skeleton';
import { fingerOf, Skinning } from '../../core/skinning';
import { bareFist } from '../../core/bareFist';
import { above, ahead, tooNear } from './lensRoom';

const palm = 0.05;
type Local = (x: number, y: number, z: number) => Vec;
type Pose = { turns: Float64Array; local: Float64Array; hip: number[]; yaw: number };

export class OwnBody {
  private readonly solve: Solved;
  private readonly skin: Skinning;
  private readonly turns = new Float64Array(64);
  private readonly free: number[];
  private readonly neck: number;
  private readonly hands: number[];
  private was: Pose; private now: Pose;
  private tick = -1;
  private time = 0;
  /** How far the hands are held for the eye, on a two-handed weapon or empty: a blow is her own, and how far the arms give way. */
  private grip = 0;
  private liftedAt = -Infinity;
  private push = [0, 0];
  private duck = 0;
  /** How far she leans back for a kick, radians: under a level look the foot would never come into the picture. */
  private lean = 0;

  constructor(readonly s: Skeleton) {
    this.solve = new Solved(s);
    this.skin = new Skinning(s);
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

  /** Knocked down she does not see herself lie below her own eyes. */
  gone(f: Figure) {
    this.skin.local.set(f.skin.local);
    this.skin.hip.splice(0, 3, f.skin.hip[0], f.skin.hip[1] - 50, f.skin.hip[2]);
    return this.skin;
  }

  /** `eye`: where the lens is without the sway of her steps. `fists`: how far she has her hands up, 0 to 1. */
  draw(f: Figure, tick: number, alpha: number, camera: PerspectiveCamera, eye: Vector3, heading: number, pitch: number, fists: number, take?: StagedCourier['hold']) {
    const { solve, s, skin, turns, hands } = this, { weapon } = f;
    this.keep(f, tick);
    const { was, now } = this, time = tick + alpha, dt = clamp((time - this.time) / 60, 0, 0.1);
    this.time = time;
    // Standing she turns on the spot with the look; walking the game has turned her already.
    const spin = qaxis([], 0, 1, 0, wrap(Math.PI / 2 - heading - (was.yaw + wrap(now.yaw - was.yaw) * alpha)));
    for (let b = 0; b < 64; b += 4) {
      const q = turns.subarray(b, b + 4);
      qslerp(q, was.turns.subarray(b, b + 4), now.turns.subarray(b, b + 4), alpha);
      qmul(q, spin, Array.from(q));
    }
    const { actor } = f, kicks = actor.bareStrike && actor.punchingHand === undefined && actor.toHit > -0.16;
    this.lean += ((kicks ? 0.62 : 0) - this.lean) * (1 - Math.exp(-dt * (kicks ? 22 : 9)));
    if (this.lean > 1e-3) {
      const back = qaxis([], Math.sin(heading), 0, -Math.cos(heading), -this.lean);
      for (let b = 0; b < 64; b += 4) { const q = turns.subarray(b, b + 4); qmul(q, back, Array.from(q)); }
    }
    skin.write(turns, [0, 0, 0], f.solved.collar, [0, 0], [0, 0]);
    const hip = this.hang(skin.place[this.neck], mix(was.hip[1], now.hip[1], alpha), eye.toArray(), heading);
    const frame = qaxis([], 0, 1, 0, Math.PI / 2 - heading), local = (x: number, y: number, z: number) => qrot([], frame, [x, y, z]);
    // An elbow that a swing brings up before the eye: the whole body gives way below it.
    let low = 0;
    for (const n of ['foreArmL', 'foreArmR']) for (const u of [0, 0.5]) {
      const at = skin.place[s.joints.indexOf(n)], to = skin.place[hands[n === 'foreArmR' ? 1 : 0]];
      low = Math.max(low, tooNear(camera, at.map((x, k) => mix(x, to[k], u) + hip[k]), 0.07));
    }
    this.duck += (Math.min(0.24, low) - this.duck) * (1 - Math.exp(-dt * (low > this.duck ? 40 : 7)));
    hip[1] -= this.duck;
    if (take) {
      // As she reaches the handle her shoulders follow the hands.
      const lean = local(0, 0.015, 0.046);
      for (let k = 0; k < 3; k++) hip[k] += lean[k] * (take.weight ?? 1);
    }
    const place = (j: number) => skin.place[j].map((x, k) => x + hip[k]);
    const blade = weapon?.kind === 'one', two = !!weapon && (blade || weapon.kind === 'two'), idle = !f.actor.name;
    this.grip = clamp(this.grip + ((two || !weapon) && (idle || (!weapon && f.actor.bareStrike)) ? dt / 0.16 : -dt / 0.07), 0, 1);
    // A newly equipped handle stays up for a beat, then lowers like the end of a fight.
    if (take && two) this.liftedAt = time;
    if (time < this.liftedAt) this.liftedAt = -Infinity;
    if (two) fists = Math.max(fists, 1 - ease(24, 66, time - this.liftedAt));
    const guard = weapon && !two ? 0 : two ? this.grip : this.grip * fists;
    const held = take ? (two ? 1 : take.weight ?? 1) : guard, w = held * held * (3 - 2 * held);

    const wrists = hands.map(place), shoulders = B.arm.map(b => place(s.joints.indexOf(b === B.arm[0] ? 'armL' : 'armR')));
    const palms = B.hand.map(b => Array.from(turns.subarray(b * 4, b * 4 + 4)));
    if (w) this.guard(two ? weapon : undefined, f, eye, hip, local, pitch, wrists, palms, w, take);
    // During the handoff the rack is fixed in the world while she steps
    // back. Bring the whole grip within reach before solving either arm.
    if (two && idle && time - this.liftedAt < 66) {
      const length = (s.upper + s.fore) * 0.995;
      // A second pass accounts for the shift made by the opposite arm.
      for (const i of [1, 0, 1, 0]) {
        const delta = wrists[i].map((x, k) => shoulders[i][k] - x);
        const excess = 1 - length / Math.hypot(...delta);
        if (excess > 0) for (const wrist of wrists) for (let k = 0; k < 3; k++) wrist[k] += delta[k] * excess;
      }
    }
    if (!take) this.clear(f, camera, wrists, shoulders, spin, place, local, w, dt);
    for (const i of [0, 1]) {
      const arm = B.arm[i], from = place(hands[i]);
      if (Math.hypot(...from.map((x, k) => x - wrists[i][k])) < 1e-4) continue;
      for (let k = 0; k < 3; k++) solve.at[arm][k] = shoulders[i][k];
      // The elbow stays on the side where the pose has it, down and out for the guard.
      const elbow = place(s.joints.indexOf(i ? 'foreArmR' : 'foreArmL')), low = local(i ? -1 : 1, -1, -0.3);
      const side = elbow.map((x, k) => mix((x - (shoulders[i][k] + from[k]) / 2) * 8, low[k], w));
      solve.reach(arm, wrists[i], s.upper, s.fore, side, true, 1);
      turns.set(solve.Q[arm], arm * 4); turns.set(solve.Q[arm + 1], (arm + 1) * 4); turns.set(palms[i], (arm + 2) * 4);
    }
    // Lower the complete grip out of sight when the fight ends. Rotate both
    // arms about the line of the shoulders so the hands stay on the handle.
    if (weapon && idle && fists < 1) {
      const axis = local(1, 0, 0);
      const lower = qaxis([], axis[0], axis[1], axis[2], (1 - fists) * (1.45 + Math.max(0, pitch)));
      for (const arm of B.arm) for (let joint = arm; joint <= arm + 2; joint++) {
        const q = turns.subarray(joint * 4, joint * 4 + 4);
        qmul(q, lower, Array.from(q));
      }
    }
    const curl = take ? (two ? 1 : ease(0.7, 1, w)) : (two ? 1 : 0.9) * w;
    skin.write(turns, hip, f.solved.collar, [0, 0], [blade ? 0 : curl, curl]);
    for (const j of this.free) {
      const q = skin.local.subarray(j * 4, j * 4 + 4), a = qslerp([], was.local.subarray(j * 4, j * 4 + 4), now.local.subarray(j * 4, j * 4 + 4), alpha);
      if (s.joints[j].startsWith('toe') || !w || (blade && s.joints[j].endsWith('L'))) q.set(a);
      else qslerp(q, a, Array.from(q), w);
    }
    if (!weapon && !take) bareFist(skin, w);
    return skin;
  }

  /** Both hands low in the picture: closed for the fists, on the handle for a long stick; a blade needs only the right one. */
  private guard(stick: Figure['weapon'], f: Figure, eye: Vector3, hip: number[], local: Local, pitch: number, wrists: number[][], palms: number[][], w: number, take?: StagedCourier['hold']) {
    const blade = stick?.kind === 'one', drop = Math.sin(pitch - 0.25) * 0.32;
    let axis = unit(blade ? local(0.12, 0.62, 0.78) : local(-0.49, 0.81, 0.32));
    let second = stick ? (stick.second ?? 0) * stick.scale * f.sheet.tool : 0;
    const contact = take?.weight ?? 0;
    if (take) {
      const { right, left } = take;
      const shaft = [right.x - left.x, right.y - left.y, right.z - left.z];
      second = mix(second, -Math.hypot(...shaft), contact);
      unit(shaft);
      axis = unit(axis.map((x, k) => mix(x, shaft[k], contact)));
    }
    for (const i of blade ? [1] : [0, 1]) {
      const sign = i ? -1 : 1, turn = [0, 0, 0, 1];
      const grip = blade ? local(-0.24, 0.27 - drop, 0.4) : stick || take ? local(-0.103, 0.396 - drop, 0.39) : local(sign * 0.16, 0.355 - drop, i ? 0.405 : 0.475);
      if (stick || take) {
        if (take) {
          const { right } = take, at = [right.x - eye.x, right.y - hip[1], right.z - eye.z];
          for (let k = 0; k < 3; k++) grip[k] = mix(grip[k], at[k], contact);
        }
        const z = axis.map(v => -sign * v), x = unit(cross([], local(0, -0.3, -1), z));
        qbasis(turn, x, cross([], z, x), z);
        if (!i) for (let k = 0; k < 3; k++) grip[k] += axis[k] * second;
      } else qbasis(turn, local(0.9, 0.288 * sign, -0.327 * sign), local(0, -0.75, -0.6614), local(-0.436 * sign, 0.595, -0.675));
      // Keep the other hand up. The punching hand follows the shared contact
      // pose through impact, then comes back to the same guard.
      const by = !stick && f.actor.punchingHand === i ? w * ease(0.025, 0.1, Math.abs(f.actor.toHit)) : w;
      const pad = qrot([], turn, this.s.grip[i]), from = [eye.x, hip[1], eye.z];
      for (let k = 0; k < 3; k++) wrists[i][k] = mix(wrists[i][k], from[k] + grip[k] - pad[k], by);
      qslerp(palms[i], palms[i].slice(), turn, by);
    }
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
    const way = weapon?.model === 'wpn.rocket-launcher' ? unit(local(-0.8, -0.6, 0.3)) : unit(local(0, -0.25, 1)), far = (s.upper + s.fore) * 0.985;
    const least = weapon?.model === 'wpn.rocket-launcher' ? 0.32 : 0;
    const room = wrists.map((x, i) => {
      const d = x.map((v, k) => v - shoulders[i][k]), b = d[0] * way[0] + d[1] * way[1] + d[2] * way[2], c = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - far * far;
      return c >= 0 ? 0 : -b + Math.sqrt(b * b - c);
    });
    if (both) room[0] = room[1] = Math.min(...room);
    for (const i of [0, 1]) {
      const want = Math.max(least, need[i]);
      // Out of the way at once, back slowly.
      this.push[i] += (want - this.push[i]) * (1 - Math.exp(-dt * (want > this.push[i] ? 45 : 8)));
      const by = Math.min(room[i], this.push[i]);
      for (let k = 0; k < 3; k++) wrists[i][k] += way[k] * by;
    }
  }
}
