// Falling, lying, getting up. A fall is not played: the body loses its hold on the world and only its muscles remain, which try to
// tuck the chin, reach for the ground and bend the knees. Getting up is planned from wherever the body lies: hands and feet are
// put on the ground that is there, and the body follows with growing strength.
import { clamp, ease, mix, qaxis, qbasis, qeuler, qrot, wrap, type Vec } from './math';
import { Keys } from './keys';
import { A, L, newPose, P, Solved, type Pose } from './pose';
import { handy, onHead } from './habit';
import { B, type Skeleton } from './skeleton';
import type { World } from './world';

/** Pose the muscles aim for in a fall. `fore` and `right`: where it goes, seen from the figure, -1 to 1. `t` seconds since the start; `life` 0: dead. */
export function fallPose(p: Pose, fore: number, right: number, t: number, life: number, seed: number, flail = 1, faint = 0, tuck = 1, /** Fainting, the leg that gives way first (-1 left, 1 right, 0 both alike). */ lead = 0, /** And the arm that still reaches for the ground, if any. */ catches = -1) {
  const back = Math.max(0, -fore), front = Math.max(0, fore), side = Math.abs(right), land = ease(0.42, 1.1, t), wild = 1 - land, late = ease(0.1, 0.3, t), curl = (1 - 0.95 * faint) * tuck, buckle = faint * ease(0, 0.22, t) * wild;
  p[P.headFree] = 1;
  p[P.head] = 0.25 * right * land + 0.35 * land * Math.sign(Math.sin(seed * 7.3)); p[P.head + 1] = (0.55 * back - 0.45 * front) * life * (1 - 0.5 * land); p[P.head + 2] = -0.35 * right * wild * life;
  p[P.belly] = (0.4 * back + 0.05 * front) * (wild + 0.15) * life * curl - 0.12 * buckle; p[P.belly + 1] = -0.2 * right * wild * life; p[P.belly + 2] = 0.12 * Math.sin(seed * 3.1);
  p[P.chest] = (0.4 * back - 0.12 * front) * (wild + 0.1) * life * curl; p[P.chest + 1] = -0.2 * right * wild * life; p[P.chest + 2] = 0.1 * Math.sin(seed * 5.3);
  for (const i of [0, 1]) {
    const o = P.arm[i], l = P.leg[i], sg = i ? 1 : -1, near = clamp(right * sg, 0, 1), other = Math.sin(seed * 4.7 + i * 2.6), gives = buckle * (1 - 0.6 * Math.max(0, -lead * sg)), limp = i === catches ? 0.1 : faint;
    // Arms: ahead in a fall forwards, behind the back in a fall backwards, out on the side it falls to.
    const reach = wild * (i === catches ? 1 : (front > 0.5 ? clamp(flail, 0.6, 1) : flail) * life) * (1 - 0.8 * limp);
    p[o + A.reach] = p[o + A.hold] = 0;
    p[o + A.swing] = reach * (1.75 * front - 0.75 * back + 0.35 * side) + land * 0.12 * other;
    p[o + A.out] = reach * (0.35 * front + 0.65 * back + 1.15 * near + 0.45 * side) + land * (0.55 + 0.25 * other) + 0.12 + 0.5 * (1 - life) * wild;
    p[o + A.twist] = -0.2 * front; p[o + A.elbow] = reach * (0.55 * front + 0.35 * back + 0.5 * side) + land * (0.4 + 0.3 * other) + 0.1;
    p[o + A.roll] = -0.9 * front * wild; p[o + A.wrist] = -0.8 * (front + back + near) * reach + 0.2 * land; p[o + A.cock] = 0; p[o + A.shrug] = 0.12 * wild * life;
    p[P.curl + i] = 0.35 * (1 - reach) + 0.05;
    p[l + L.free] = 1;
    p[l + L.lift] = wild * late * (0.95 * back + 0.35 * front + 0.5 * side) * (0.1 + 0.9 * life) + land * (0.3 * life + 0.05 + 0.2 * other) * (1 - 0.8 * front) + (i ? 0.08 : -0.05) + 0.75 * gives;
    p[l + L.out] = 0.1 + 0.12 * land * (1 + other) - 0.15 * near * wild; p[l + L.twist] = 0.15 + 0.25 * land;
    p[l + L.knee] = wild * mix(0.35, 1, late) * (0.85 * back + 0.75 * front + 0.8 * side) + land * mix((0.6 + 0.4 * other) * (0.3 + 0.7 * life), 0.12 + 0.12 * other, front) + 0.08 + 1.35 * gives; p[l + L.foot] = mix(0.35, 0.95, front) * land + 0.2 * wild; p[l + L.toe] = 0;
  }
}
/**
 * How it comes to lie: the last posture of a dead body, another one for every `fate`. One knee bent, one arm across the body and one thrown out,
 * head and trunk turned: without it straight legs fall side by side like a board. The muscles hold it only while the body goes down. Returns the arm that goes across.
 */
export function lastPose(p: Pose, fore: number, right: number, t: number, fate: number, belly: boolean) {
  const k = ease(0.12, 0.5, t), of = (n: number) => { const x = Math.sin(fate * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); }, side = ease(0.35, 0.75, Math.abs(right));
  // On its side the upper leg comes forward, drawn up a little or far (not against a big belly); on back or belly either one falls outwards.
  const up = side > 0.5 ? (right > 0 ? 0 : 1) : of(1) < 0.5 ? 0 : 1, across = of(2) < 0.5 ? 0 : 1, turn = of(3) < 0.5 ? -1 : 1;
  const to = (i: number, x: number) => { p[i] += (x - p[i]) * k; };
  to(P.head, turn * (0.15 + 0.75 * of(4))); to(P.head + 1, 0.2 * of(5) - 0.1); to(P.head + 2, -0.2 * turn * of(6));
  to(P.belly, 0.05 + 0.2 * of(7)); to(P.belly + 2, (of(8) - 0.5) * 0.7); to(P.chest, 0.05 + 0.15 * of(9)); to(P.chest + 2, (of(10) - 0.5) * 0.6);
  for (const i of [0, 1]) {
    const o = P.arm[i], l = P.leg[i], bent = i === up ? 1 : 0, x = i === across ? 1 : 0;
    to(l + L.knee, bent ? (belly ? mix(0.9, 1, side) + 0.6 * of(11) : mix(0.9, 0.95, side) + mix(0.6, 1.05, side) * of(11)) + (fore < 0 ? 0.3 * (1 - side) : 0) : 0.1 + 0.65 * of(12));
    to(l + L.lift, bent ? mix(fore < 0 ? 0.7 : 0.25, 0.85, side) + 0.35 * of(13) : 0.02 + 0.15 * of(14));
    to(l + L.out, bent ? mix(0.75, 0.05, side) + 0.2 * of(15) : 0.08 + 0.15 * of(16)); to(l + L.twist, bent ? mix(1.1, 0.1, side) : 0.3 * of(17) + 0.1);
    to(o + A.swing, x ? 0.55 + 0.4 * of(18) : (of(19) - 0.4) * 1.1); to(o + A.out, x ? 0.05 : 0.5 + 0.9 * of(20)); to(o + A.twist, x ? -0.9 : 0.2);
    to(o + A.elbow, x ? 0.95 + 1.05 * of(21) : 0.1 + 1.5 * of(22));
  }
  return across;
}
/** Flat hand on the ground, fingers along `yaw`, palm down. */
export function flatHand(o: Vec, side: number, yaw: number) {
  const y = [-Math.sin(yaw), 0, -Math.cos(yaw)], x = [0, side ? -1 : 1, 0], z = [x[1] * y[2], 0, -x[1] * y[0]];
  return qbasis(o, x, y, z);
}
export type Rise = { keys: Keys; seconds: number; feet: number[][]; yaw: number; x: number; z: number; prone: boolean; /** Sits there dazed, from this second on and so long. */ dazed: number[] };
/** Where a hand found its place, by skeleton: on the same ground a body of the same build finds the same one, however it lies on the map. Heights count to half a centimetre. */
export type Holds = [string, { spot: number[]; a: number; b: number; least: number }][];
const found = new WeakMap<Skeleton, Map<string, Holds[number][1]>>();
export function handholds(s: Skeleton, saved?: Holds): Holds {
  if (saved) found.set(s, new Map(saved));
  return [...(found.get(s) ?? [])];
}
/**
 * The way up. `hip`, `head`: where they lie; `belly`: which way the front of the chest looks (its height decides the side).
 * The last key is left to the caller: the living, standing pose on `feet`.
 */
export function planRise(s: Skeleton, world: World, hip: number[], chest: number[], front: number[], seconds: number, stance: number, seed: number, daze = 0, heavy = false, /** From the back over the left hand: the right one lies under it. */ left = false): Rise {
  const prone = front[1] < 0.1, dx = chest[0] - hip[0], dz = chest[2] - hip[2], along = Math.atan2(dx, dz), yaw = Math.hypot(dx, dz) < 0.05 ? Math.atan2(front[0], front[2]) : prone ? along : wrap(along + Math.PI);
  const leg = s.thigh + s.shin + s.ankle, k = leg / 0.66, sn = Math.sin(yaw), cs = Math.cos(yaw), trunk = s.at[2][1] - s.at[0][1], seat = Math.max(0.05 * k, ...[0].map(() => -Math.min(...s.points[0].filter((_, i) => i % 3 === 1)) - s.com[0][1]));
  // All that follows is told for the right hand; over the left one it is the same the other way round.
  const m = left && !prone ? -1 : 1, own = (i: number) => (m < 0 ? 1 - i : i);
  /** Place from the figure's side (left +), height over the ground there, forward. */
  const at = (x: number, y: number, z: number) => {
    x *= m;
    const wx = hip[0] + cs * x + sn * z, wz = hip[2] - sn * x + cs * z;
    return [wx, world.top(wx, wz, hip[1] + leg * 0.35) + y, wz];
  };
  const make = (h: number[], pitch: number, turn = 0, roll = 0, belly = 0.1, bust = 0.1, nod = 0): Pose => {
    const p = newPose(), a = at(h[0], h[1], h[2]);
    p.set(a, P.hip);
    p[P.yaw] = yaw + turn * m; p[P.pitch] = pitch; p[P.roll] = roll * m; p[P.belly] = belly; p[P.chest] = bust; p[P.front] = yaw; p[P.head + 1] = nod;
    for (const i of [0, 1]) { p[P.arm[i] + A.swing] = 0.3; p[P.arm[i] + A.out] = 0.3; p[P.arm[i] + A.elbow] = 0.5; p[P.curl + i] = 0.25; }
    return p;
  };
  const foot = (p: Pose, i: number, x: number, z: number, pitch = 0, lift = 0, knee = [0, 0.4, 1], point = 0) => {
    i = own(i); knee = [knee[0] * m, knee[1], knee[2]];
    const o = P.leg[i], g = at(x, 0, z), q = qeuler([0, 0, 0, 1], yaw + (i ? -1 : 1) * 0.14, pitch, 0);
    // Heel up: the foot stands on its ball.
    const b = qrot([0, 0, 0], q, [0, s.ballHeight - s.ankle, s.ball]);
    p[o] = pitch > 0 ? g[0] + sn * s.ball - b[0] : g[0]; p[o + 1] = pitch > 0 ? g[1] + s.ballHeight + lift - b[1] : g[1] + s.ankle + lift; p[o + 2] = pitch > 0 ? g[2] + cs * s.ball - b[2] : g[2];
    p.set(q, o + L.turn);
    p[o + L.toe] = clamp(pitch - point, 0, 1.1); p[o + L.free] = 0;
    p[o + L.kneeTo] = cs * knee[0] + sn * knee[2]; p[o + L.kneeTo + 1] = knee[1]; p[o + L.kneeTo + 2] = -sn * knee[0] + cs * knee[2];
  };
  const hand = (p: Pose, i: number, x: number, z: number, turn = 0, height = 0.045 * k, flat = 1, elbow = [0, 0.1, -1]) => {
    i = own(i); turn *= m; elbow = [elbow[0] * m, elbow[1], elbow[2]];
    const o = P.arm[i], g = at(x, height, z);
    p.set(g, o + A.hand);
    p.set(flatHand([0, 0, 0, 1], i, yaw + turn), o + A.turn);
    p[o + A.reach] = 1; p[o + A.hold] = flat; p[P.curl + i] = flat ? 0.02 : 0.3;
    p[o + A.elbowTo] = cs * elbow[0] + sn * elbow[2]; p[o + A.elbowTo + 1] = elbow[1]; p[o + A.elbowTo + 2] = -sn * elbow[0] + cs * elbow[2];
    if (flat) able(p, i, yaw + turn);
  };
  const roam = !prone;
  const arms = new Solved(s), shifted = [[0, 0], [0, 0]], missed = [0, 0], held = [[0, 0], [0, 0]], began = [false, false];
  /**
   * A hand that carries stands where shoulder and wrist can put it: the elbow swings about the line from shoulder to hand, and the fingers
   * point another way, as little as it takes and not over to the other side from one pose to the next. Asked for more, the arm would end at its limits somewhere in the air.
   */
  let then: Pose | undefined, lets = false, asked = prone ? 'belly' : m < 0 ? 'elbow, left' : 'elbow';
  let known = found.get(s);
  if (!known) found.set(s, (known = new Map()));
  const able = (p: Pose, i: number, fingers: number) => {
    const o = P.arm[i], from = held[i], elbow = [0, 1, 2].map(c => p[o + A.elbowTo + c]), line = [0, 0, 0], turn = [0, 0, 0, 1], to = [0, 0, 0];
    arms.props = true;
    arms.solve(p);
    const ground = p[o + A.hand + 1], home = [p[o + A.hand], p[o + A.hand + 2]];
    let l = 1;
    /** Another place for the hand: so far to its side and ahead. */
    const move = (x: number, z: number) => {
      const d = i ? -x : x;
      p[o + A.hand] = home[0] + cs * d + sn * z; p[o + A.hand + 2] = home[1] - sn * d + cs * z;
      for (let c = 0; c < 3; c++) line[c] = p[o + A.hand + c] - arms.at[B.arm[i]][c];
      l = Math.hypot(line[0], line[1], line[2]) || 1;
    };
    move(shifted[i][0], shifted[i][1]);
    const set = (a: number, b: number) => {
      qrot(to, qaxis([0, 0, 0, 1], line[0] / l, line[1] / l, line[2] / l, a), elbow);
      for (let c = 0; c < 3; c++) p[o + A.elbowTo + c] = to[c];
      p.set(flatHand(turn, i, fingers + b), o + A.turn);
    };
    const cost = (a: number, b: number) => {
      set(a, b);
      arms.missed(p, i, missed);
      // An elbow stays out of the ground too.
      return 9 * missed[0] ** 2 + missed[1] ** 2 + 0.6 * arms.strain(i) + 40 * (Math.max(0, ground - arms.at[B.fore[i]][1]) / (s.upper + s.fore)) ** 2 + 0.03 * (a * a + b * b) + (began[i] ? 0.15 * ((a - from[0]) ** 2 + (b - from[1]) ** 2) : 0);
    };
    let a = 0, b = 0, least = Infinity;
    asked += ` ${Math.round((ground - p[P.hip + 1]) * 200)}`;
    const before = known.get(asked), arm = s.upper + s.fore, spots = began[i] || !roam ? [shifted[i]] : [0.24, 0.12, 0.36, 0].flatMap(x => [0.6, 0.45, 0.75, 0.3, 0.15, 0.9, 1.05].map(z => [x * arm, z * arm]));
    let spot = spots[0];
    // On other ground the place that serves on level ground is tried first, and does if it is about as good there.
    const like = known.get(asked.replace(/ -?\d+/g, ' ~'));
    if (before) ({ a, b, spot } = before);
    else for (const to of like ? [like.spot, ...spots.filter(o => o !== like.spot)] : spots) {
      if (like && least < like.least + 0.1) break;
      move(to[0], to[1]);
      const far = spots.length > 1 ? 0.5 * ((to[0] / arm - 0.2) ** 2 + (to[1] / arm - 0.55) ** 2) : 0;
      let best = Infinity, ba = 0, bb = 0;
      const search = () => { best = Infinity; for (let m = -7; m <= 7; m++) for (let n = -3; n <= 3; n++) { const e = cost(m * 0.4, n * 0.5); if (e < best - 1e-9) { best = e; ba = m * 0.4; bb = n * 0.5; } } };
      let later = 0;
      if (spots.length > 1 && then) { arms.solve(then); for (let c = 0; c < 3; c++) line[c] = p[o + A.hand + c] - arms.at[B.arm[i]][c]; l = Math.hypot(line[0], line[1], line[2]) || 1; search(); later = best; arms.solve(p); move(to[0], to[1]); }
      if (later + far >= least) continue;
      search();
      if (best + later + far < least) { least = best + later + far; a = ba; b = bb; spot = to; }
    }
    const worth = least;
    // Searched for or remembered: the shoulder follows the hand, so it is looked up again with the hand in its place, or the first to get up would lean otherwise than all after him.
    move(spot[0], spot[1]); arms.solve(p); move(spot[0], spot[1]); shifted[i] = spot; least = cost(a, b);
    if (!before) for (const by of [0.2, 0.1]) for (const [x, y] of [[by, 0], [-by, 0], [0, by], [0, -by]]) { const e = cost(a + x, b + y); if (e < least - 1e-9) { least = e; a += x; b += y; } }
    if (!before) for (const as of [asked, asked.replace(/ -?\d+/g, ' ~')]) if (!known.has(as)) known.set(as, { spot, a, b, least: worth });
    set(a, b);
    held[i] = [a, b]; began[i] = true;
    // Out of reach: the hand lets go and hangs where the arm ends.
    cost(a, b);
    if (missed[0] > 0.1 && !then && lets) { for (let c = 0; c < 3; c++) p[o + A.hand + c] = arms.at[B.hand[i]][c]; p[o + A.hold] = 0; p[P.curl + i] = 0.25; }
  };
  /**
   * The other way to be propped: on the elbow. The forearm lies on the ground, thick as it is with its sleeve, and points to where the hand will push from;
   * the shoulder stands over the elbow as high as `trunks`, tried one after the other, bring it. Gives the one that costs the joints least.
   */
  const onElbow = (trunks: Pose[], i: number, spot: number[]) => {
    const o = P.arm[i], long = s.upper + s.fore, thick = arms.sleeve[i], as = `${asked}, propped`, before = known.get(as), turns = [0, 0.5, -0.5, 1, -1];
    let least = Infinity, best = trunks[0], found = [0, 0, 0];
    arms.props = true;
    for (const [n, p] of trunks.entries()) {
      if (before && before.spot[0] !== n) continue;
      p[o + A.reach] = 1; p[o + A.hold] = 1; p[P.curl + i] = 0.02;
      p.set(spot, o + A.hand);
      arms.solve(p);
      const from = arms.at[B.arm[i]].slice(), ground = world.top(from[0], from[2], from[1]), over = from[1] - ground - thick, r = Math.sqrt(Math.max(0, s.upper ** 2 - over ** 2));
      const lay = (m: number, turn: number) => {
        const a = yaw + (m * Math.PI) / 12, e = [from[0] + r * Math.sin(a), ground + thick, from[2] + r * Math.cos(a)], dx = spot[0] - e[0], dz = spot[2] - e[2], l = Math.hypot(dx, dz) || 1, g = [e[0] + (dx / l) * s.fore, spot[1], e[2] + (dz / l) * s.fore];
        // One long, as every other direction it is mixed with.
        const to = e.map((v, c) => v - (from[c] + g[c]) / 2), far = Math.hypot(to[0], to[1], to[2]) || 1;
        p.set(g, o + A.hand);
        for (let c = 0; c < 3; c++) p[o + A.elbowTo + c] = to[c] / far;
        p.set(flatHand([0, 0, 0, 1], i, Math.atan2(dx, dz) + turn), o + A.turn);
        arms.missed(p, i, missed);
        return 9 * missed[0] ** 2 + 0.3 * missed[1] ** 2 + 0.6 * arms.strain(i) + 40 * ((arms.at[B.fore[i]][1] - e[1]) / long) ** 2 + 1.5 * ((l - s.fore) / long) ** 2 + 0.02 * n;
      };
      if (before) { lay(before.a, before.b); return p; }
      for (let m = 0; m < 24; m++) for (const turn of turns) {
        const cost = lay(m, turn);
        if (cost < least - 1e-9) { least = cost; best = p.slice() as Pose; found = [n, m, turn]; }
      }
    }
    known.set(as, { spot: [found[0], 0], a: found[1], b: found[2], least });
    return best;
  };
  const free = (p: Pose, swing: number, out: number, elbow: number) => {
    const o = P.arm[own(0)];
    p[o + A.swing] = swing; p[o + A.out] = out; p[o + A.elbow] = elbow; p[o + A.roll] = -0.5;
  };
  const keys = new Keys(yaw), w = s.hipSide * stance, bone = s.thigh + s.shin, T = seconds;
  let end: number;
  /** Sits as in `sit` for a while: rubs its head, or a knee, with one hand, shakes it off, looks to both sides. */
  const sits = (from: number, sit: () => Pose, i: number, knees: boolean, long = daze) => {
    if (!daze) return [from, 0];
    const look = new Solved(s), key = (at: number, rub: number, turn: number, nod: number, tilt: number, back: number) => {
      const p = sit(), o = P.arm[i], sg = i ? -1 : 1;
      p[P.head] = turn; p[P.head + 1] = nod; p[P.head + 2] = tilt; p[P.belly] += back; p[P.chest] += back;
      look.solve(p);
      let to = [0, 0, 0];
      if (knees) {
        const b = B.shin[i], ahead = s.radius[b] * (0.7 + 0.5 * rub);
        to = [look.at[b][0] + sn * ahead, look.at[b][1] + s.radius[b] * 0.9 + 0.02 * k, look.at[b][2] + cs * ahead];
      } else onHead(to, look, i, 0.55 * handy(s) + 0.2 * rub);
      for (let c = 0; c < 3; c++) p[o + A.hand + c] = to[c];
      const el = [sg * (knees ? 0.9 : 0.6), knees ? 0.1 : 0, knees ? -0.5 : 1];
      p[o + A.reach] = 1; p[o + A.hold] = 0; p[P.curl + i] = 0.3; p[o + A.wrist] = 0.2;
      p[o + A.elbowTo] = cs * el[0] + sn * el[2]; p[o + A.elbowTo + 1] = el[1]; p[o + A.elbowTo + 2] = -sn * el[0] + cs * el[2];
      keys.add(from + at * long, p);
    }, d = i ? -1 : 1;
    // Head low and tilted into the hand; three rubs; a shake; then who was that, left and right.
    key(0, 0, 0.1 * d, 0.2, 0.1 * d, 0.06); key(0.14, 1, 0.12 * d, 0.24, 0.16 * d, 0.08); key(0.25, 0, 0.1 * d, 0.2, 0.18 * d, 0.08); key(0.36, 1, 0.14 * d, 0.24, 0.16 * d, 0.08);
    key(0.46, 0.2, -0.22, 0.1, 0.06 * d, 0.02); key(0.53, 0.2, 0.22, 0.08, 0.04 * d, 0); key(0.68, 0.4, 0.75 * d, -0.08, 0, -0.03); key(0.76, 0.4, 0.75 * d, -0.08, 0, -0.03); key(0.92, 0.3, -0.7 * d, -0.08, 0, -0.03); key(1, 0.3, -0.7 * d, -0.08, 0, -0.03);
    return [from, daze];
  };
  if (!prone) {
    // Sit up over one hand, pull the feet in, tip over them, stand.
    const near = 0.78 * bone, under = 0.5 * bone;

    end = near * 0.62;
    // Unless there is hardly time, from the back nobody folds up like a knife: the head comes first, a hand goes down behind and pushes the trunk up over one side.
    const slow = daze ? Math.max(T, 1.8) : T < 1.2 ? T : Math.max(T, 1.7), away = Math.sqrt(Math.max(0.01 * k * k, (0.74 * (s.upper + s.fore)) ** 2 - (0.5 * trunk) ** 2)), beside = -Math.abs(s.offset[4][0]) - 1.0 * away, behind = -0.62 * trunk - 0.35 * away, out = -0.6;
    // A round body tips up further by itself.
    const props = [-1.45, -1.35, -1.25, -1.15, ...(s.rocks ? [] : [-1.05])].map(pitch => { const p = make([0, seat, 0], pitch, 0.22, 0.16, 0.14, 0.14, 0.5); p[P.belly + 1] = 0.12 * m; p[P.chest + 1] = 0.16 * m; foot(p, 0, w, near * 1.08); foot(p, 1, -w * 1.1, near * 1.05); return p; });
    // First it leans back on that hand; from there it swings forward over its feet.
    const leans = (pitch: number) => { const p = make([0, seat, -0.01 * k], pitch, 0.18, 0.1, 0.16, 0.14, 0.3); foot(p, 0, w, near); foot(p, 1, -w * 1.1, near * 0.92); return p; };
    let lean = leans(-0.74);
    lets = true;
    // A little further back if its arm needs that to reach the ground: a short one would let go.
    for (const pitch of [-0.74, -0.81, -0.88]) {
      if (pitch < -0.74) { lean = leans(pitch); asked += ' further'; }
      hand(lean, 1, beside, behind, out, undefined, 1, [-0.6, 0.2, -1]);
      if (missed[0] < 0.05) break;
    }
    const pushes = P.arm[own(1)], prop = onElbow(props, own(1), [0, 1, 2].map(c => lean[pushes + A.hand + c]));
    free(prop, 0.15, 0.3, 0.5);
    // The higher the trunk comes for it, the longer that takes.
    keys.add((0.17 + 0.2 * (prop[P.pitch] + 1.45)) * slow, prop);
    free(lean, 0.3, 0.25, 0.6);
    keys.add(0.43 * slow, lean);
    const sit = make([0, seat, -0.02 * k], -0.32, 0.12, 0.05, 0.45, 0.35, 0.05);
    foot(sit, 0, w, near); foot(sit, 1, -w * 1.1, near * 0.92);
    hand(sit, 1, beside * 0.9, behind * 0.75, out, undefined, 1, [-0.6, 0.2, -1]); free(sit, 0.95, 0.25, 0.75);
    sits(0.43 * slow + (daze ? 0.3 : 0.2), () => sit.slice() as Pose, own(0), seed % 2 === 0, daze - 0.25);
    const late = daze ? daze + 0.25 : 0;
    // The pelvis stays back while it is low, the back does the leaning: else no thigh finds room.
    const tip = make([-0.02 * k, seat + 0.24 * leg, 0.18 * near], -0.08, 0.12, -0.06, 0.5, 0.42, -0.1);
    foot(tip, 0, w, near); foot(tip, 1, -w * 1.1, under, 0.55, 0, [heavy ? -0.06 : -0.015, 0.4, 1]);
    hand(tip, 1, Math.min(-0.22 * k, beside * 0.7), -0.02 * k, -0.5, undefined, 1, [-0.8, 0.2, -1]); free(tip, 1.25, 0.3, 0.45);
    keys.add(late + 0.56 * T, tip);
    const squat = make([0, 0.52 * leg, 0.56 * near], 0.42, 0.05, 0, 0.42, 0.28, -0.12);
    foot(squat, 0, w, near); foot(squat, 1, -w * 1.1, under, 0.25);
    squat[P.arm[own(1)] + A.swing] = 0.5; squat[P.arm[own(1)] + A.elbow] = 0.6; free(squat, 1.0, 0.3, 0.6);
    keys.add(late + 0.67 * T, squat);
    const up = make([0, 0.82 * leg, 0.68 * near], 0.42, 0, 0, 0.25, 0.15, -0.05);
    foot(up, 0, w, near); foot(up, 1, -w * 1.1, under);
    keys.add(late + 0.82 * T, up);
    return { dazed: [0.43 * slow, late], keys, seconds: T, feet: [0, 1].map(i => (own(i) ? at(-w * 1.1, 0, under) : at(w, 0, near))), yaw, x: hip[0] + sn * end, z: hip[2] + cs * end, prone };
  }
  // Push the chest up, knees under, one foot forward, stand.
  const reach = trunk + 0.06 * k, /* the foot swings through between the hands */ wide = Math.max(Math.abs(s.offset[4][0]) + 0.05 * k, s.hipSide * stance * 1.25 + s.radius[B.foot[0]] + s.radius[B.hand[0]]), kneeH = s.radius[B.shin[0]] + 0.01, back = -s.shin * 0.96;
  // Toes under, if the shin is long enough to stand on them; long slippers on short legs lie on the instep instead.
  const long = s.ball + s.ankle * 0.3 > s.shin, tuck = (p: Pose, i: number, x: number, z: number, pitch: number, knee: number[]) => foot(p, i, x, z, long ? 2.35 : pitch, 0, knee, long ? 2.35 : 0);
  // It pushes up from where it lies: a thick belly holds the hip higher than the bones would.
  const lies = clamp(hip[1] - world.top(hip[0], hip[2], hip[1]), 0, s.thigh);
  const push = make([0, Math.max(seat * 1.15, lies), 0], 1.32, 0, 0, -0.3, -0.28, -0.25);
  tuck(push, 0, w, -bone * 0.97, 1.35, [0, -1, 0.2]); tuck(push, 1, -w, -bone * 0.97, 1.35, [0, -1, 0.2]);
  hand(push, 0, wide, reach * 0.86, 0.1, undefined, 1, [0.8, 0.3, -1]); hand(push, 1, -wide, reach * 0.86, -0.1, undefined, 1, [-0.8, 0.3, -1]);
  keys.add(0.2 * T, push);
  const four = make([0, s.thigh * 0.93 + kneeH, -0.06 * k], 1.12, 0, 0, 0.12, 0.05, -0.3);
  foot(four, 0, w, back - 0.06 * k, 1.2, 0, [0.1, -1, 0.35]); foot(four, 1, -w, back - 0.06 * k, 1.2, 0, [-0.1, -1, 0.35]);
  hand(four, 0, wide, reach * 0.86, 0.1, undefined, 1, [0.4, 0, -1]); hand(four, 1, -wide, reach * 0.86, -0.1, undefined, 1, [-0.4, 0, -1]);
  keys.add(0.38 * T, four);
  // Sits back on its heels first.
  const heels = () => {
    const p = make([0, Math.max(0.42 * leg, seat * 1.6), back + 0.12 * bone], 0.12, 0, 0, 0.25, 0.2, 0);
    foot(p, 0, w * 1.15, back - 0.06 * k, 1.2, 0, [0.2, -0.25, 1]); foot(p, 1, -w * 1.15, back - 0.06 * k, 1.2, 0, [-0.2, -0.25, 1]);
    p[P.arm[0] + A.swing] = 0.45; p[P.arm[0] + A.elbow] = 0.75; p[P.arm[0] + A.out] = 0.2;
    return p;
  };
  if (daze) { sits(0.38 * T + 0.4, heels, 1, false); keys.add(0.38 * T + 0.4 + daze + 0.4, four.slice() as Pose); }
  const late = daze ? daze + 0.8 : 0;
  // Hips up over the hands, one foot swings through below the chest: with a low hip no leg could come forward.
  const plant = 0.34 * bone, high = 0.6 * leg, pass = make([-0.012 * k, high, -0.1 * bone], 1.05, 0.05, 0, 0.12, 0.1, -0.3);
  foot(pass, 0, w * 1.25, -0.22 * bone, 0.75, 0.07 * leg, [0.25, 0, 1]); foot(pass, 1, -w, back * 0.8, 1.0, 0, [-0.1, -0.5, 1]);
  hand(pass, 0, wide, reach * 0.8, 0.1, undefined, 1, [0.4, 0, -1]); hand(pass, 1, -wide, reach * 0.8, -0.1, undefined, 1, [-0.4, 0, -1]);
  keys.add(late + 0.47 * T, pass);
  const kneel = make([0.01 * k, 0.55 * leg, 0.0], 0.62, 0.08, 0, 0.35, 0.25, -0.2);
  foot(kneel, 0, w, plant, 0, 0, [0.15, 0.2, 1]); foot(kneel, 1, -w, back * 0.8, 1.05, 0, [-0.1, -0.4, 1]);
  free(kneel, 1.15, 0.25, 0.7); hand(kneel, 1, -wide, reach * 0.72, -0.1, undefined, 1, [-0.5, 0, -1]);
  keys.add(late + 0.565 * T, kneel);
  const half = make([0.02 * k, 0.7 * leg, 0.12 * bone], 0.42, 0.05, 0, 0.3, 0.15, -0.15);
  foot(half, 0, w, plant); foot(half, 1, -w, back * 0.6, 0.85, 0, [-0.05, 0, 1]);
  free(half, 0.95, 0.25, 0.6);
  half[P.arm[1] + A.swing] = 0.35; half[P.arm[1] + A.elbow] = 0.55;
  keys.add(late + 0.74 * T, half);
  const up = make([0, 0.88 * leg, 0.2 * bone], 0.5, 0, 0, 0.2, 0.12, -0.05);
  foot(up, 0, w, plant); foot(up, 1, -w, plant * 0.5, 0.15, 0.05 * leg, [0, 0.1, 1]);
  keys.add(late + 0.86 * T, up);
  end = plant * 0.72;
  return { dazed: [0.38 * T, late], keys, seconds: T, feet: [at(w, 0, plant), at(-w, 0, plant * 0.55)], yaw, x: hip[0] + sn * end, z: hip[2] + cs * end, prone };
}
