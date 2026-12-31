// Everyday life through the game's own terms: a chat, a seat, and the way down to it and up again. `check.ts calm clerk,mia`
import { restOf, size, Words, write } from './crowd/street/letter';
import { type Rest, things } from './core/repose';
import { qrot } from './core/math';
import { B } from './core/skeleton';
import { preyOf } from './crowd/street/attacks';
import { deep } from './core/surface';
import { Double, register, Scene } from './life/scene';
import { type BufferGeometry, InstancedMesh, Matrix4, Vector3 } from 'three/webgpu';
import { RoutineProps } from '../../src/render/npc/RoutineProps';
import { Held } from './crowd/street/things';
import { poseOf, Portrait } from './life/portrait';
import { find } from './recipes';
import { mouthBlocked } from './crowd/street/rest';
import { load } from './load';
import { pixar } from '../filmlab/root';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Say = (ok: boolean, text: string) => void;
const up = Math.PI / 2, cm = (x: number) => (x * 100).toFixed(1);
/** Joints that show a jump first, and how far each may go in a tick when nobody hurries, metres; the knees while both feet stand. */
const quick: [string, number][] = [['hip', 0.03], ['head', 0.035], ['handL', 0.065], ['handR', 0.065], ['shinL', 0.05], ['shinR', 0.05]];
/** The lowest point of the skin of a foot above the ground. */
const sole = (o: Scene, i: number) => {
  const f = o.body.figure, { s, drawn: q } = f, b = B.foot[i], list = s.points[b], at = f.skin.place[s.joints.indexOf(i ? 'footR' : 'footL')];
  let low = 9;
  for (let n = 0; n < list.length; n += 3) low = Math.min(low, at[1] + qrot([0, 0, 0], q.subarray(b * 4, b * 4 + 4), [0, 1, 2].map(m => list[n + m] + s.com[b][m]))[1]);
  return low;
};
/** Points all over a thing, not only its corners. */
const cloud = (g: BufferGeometry) => {
  const x = g.getAttribute('position').array, all = g.index ? g.index.array : Array.from({ length: x.length / 3 }, (_, i) => i), out: number[] = [];
  for (let t = 0; t < all.length; t += 3) for (const [a, b] of [[1, 0], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.25, 0.25], [0.75, 0], [0.25, 0.75], [0.33, 0.33]]) for (let k = 0; k < 3; k++) out.push(x[all[t] * 3 + k] * a + x[all[t + 1] * 3 + k] * b + x[all[t + 2] * 3 + k] * (1 - a - b));
  return out;
};
const clouds: Record<string, number[]> = {};
/** These faces must still be free to drink, even when only a blocked figure was requested. */
function checkDrinkers(say: Say) {
  for (const [name, feature] of [['resident-a', 'beard'], ['soldier', 'chin strap'], ['okafor', 'glasses']]) {
    const file = join(pixar, 'figures', name, name);
    if (!existsSync(file + '.glb') || !existsSync(file + '.json')) {
      console.warn('n/a ', name + ' missing, cannot check ' + feature);
      continue;
    }
    register(name);
    say(!mouthBlocked(load(name).s), `${name} can drink with ${feature}`);
  }
}
export function checkCalm(names: string[], say: Say) {
  for (const name of names) {
    register(name);
      // On the sill of a car, in or out: both soles lie on it.
    for (const sill of [0.42, 0.55]) {
      const o = new Scene(name), e = o.me, was = e.transform.y;
      let off = 0;
      for (let k = 0; k < 220; k++) {
        const up = sill * Math.min(1, Math.max(0, k - 90) / 24);
        if (k > 90) { e.passengerOf = 77; e.civilian!.floorY = up; }
        e.transform.y = was + up;
        o.tick({});
        if (k > 140) for (const i of [0, 1]) off = Math.max(off, Math.abs(sole(o, i) - sill));
      }
      say(off < 0.035, `${name} stands on a sill of ${sill} m: soles up to ${cm(off)} cm off it`);
    }
  for (const seat of [0.29, 0.15, 0.45, 0.39]) {
      const o = new Scene(name), e = o.me, c = e.civilian!, t = e.transform;
      t.z = 0.9;
      const was = new Map<string, number[]>();
      let worst = 0, what = '', gap = 0, feet = 0, held = 9, folds = 0;
      for (let k = 0; k < 900; k++) {
        const sits = k > 60 && k < 600;
        c.scheduleStep = 0; c.activityUntil = 99999; c.activityStarted = sits ? 60 : 0;
        c.schedule = [{ activity: sits ? 'sit' : 'stand', anchor: '', target: { x: 0, z: 0.9 }, ticks: 1, seat: { x: 0, z: 0 }, facing: { x: 0, z: 3 }, seatLift: seat - 0.31 }];
        o.tick({});
        const f = o.body.figure, { s } = f;
        for (const [n, most] of quick) {
          const p = [...f.skin.place[s.joints.indexOf(n)]], q = was.get(n);
          was.set(n, p);
          const far = q ? Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / most : 0;
          // A child that starts at something does so faster on purpose.
          if (k > 40 && f.gait.habit.name !== 'startle' && far > worst && !(n.startsWith('shin') && f.gait.feet.some(g => g.swing))) { worst = far; what = `${n} at ${(k / 60).toFixed(2)} s, ${cm(far * most)} cm`; }
        }
        if (k < 260 || k > 590) continue;
        const drawn = preyOf(f), hip = f.skin.place[s.joints.indexOf('legL')];
        // The cloth under the hip joints, on the seat: one side may bear more than the other.
        const in_ = Math.max(...['L', 'R'].map((side, i) => {
          const a = f.skin.place[s.joints.indexOf('leg' + side)], b = f.skin.place[s.joints.indexOf('shin' + side)], p = [a[0] + (b[0] - a[0]) * 0.12, seat, a[2] + (b[2] - a[2]) * 0.12];
          return Math.max(deep(drawn, B.leg[i], p), deep(drawn, B.hip, p));
        }));
        if (Math.abs(in_) > Math.abs(gap)) gap = in_;
        // Whoever's legs reach the ground stands on it.
        const reach = s.shin + s.ankle + 0.35 * s.thigh > hip[1];
        if (reach) for (const i of [0, 1]) feet = Math.max(feet, Math.abs(sole(o, i)));
        for (const i of [0, 1]) {
          const h = f.skin.place[s.joints.indexOf(i ? 'handR' : 'handL')];
          let on = -9;
          // The wrist, or the hand below it, whichever lies closer.
          const palm = h.map((x, m) => x + qrot([0, 0, 0], f.drawn.subarray(B.hand[i] * 4, B.hand[i] * 4 + 4), [0, -0.05 * s.height, 0])[m]);
          for (const b of [B.hip, B.belly, B.chest, ...B.leg, ...B.shin]) on = Math.max(on, deep(drawn, b, h), deep(drawn, b, palm));
          held = Math.min(held, on); folds = Math.max(folds, on);
        }
      }
      say(worst < 1, `${name} sits down on ${seat} m and gets up: most ${worst.toFixed(2)} of what is smooth (${what})`);
      say(Math.abs(gap) < 0.03, `${name} on ${seat} m: ${cm(gap)} cm of the thigh in the seat (below 0: above it)`);
      say(feet < 0.02, `${name} on ${seat} m: soles up to ${cm(feet)} cm off the ground`);
      say(held > -0.09 && folds < 0.02, `${name} on ${seat} m: hands between ${cm(-held)} cm over the clothes and ${cm(folds)} cm in them`);
    }
    // First seen on the seat: there at once.
    const there = new Scene(name), c = there.me.civilian!;
    there.me.transform.z = 0.9;
    c.scheduleStep = 0; c.activityUntil = 9999; c.activityStarted = -500;
    c.schedule = [{ activity: 'sit', anchor: '', target: { x: 0, z: 0.9 }, ticks: 1, seat: { x: 0, z: 0 }, facing: { x: 0, z: 3 }, seatLift: 0 }];
    for (let k = 0; k < 3; k++) there.tick({});
    const h = there.body.figure.skin.hip;
    say(Math.hypot(h[0], h[2]) < 0.06 && h[1] < 0.31 + 0.25, `${name} first seen on a seat: hip ${cm(Math.hypot(h[0], h[2]))} cm beside it, ${cm(h[1])} cm high`);
  }
  // Whoever lies on a cot lies on it with the own seat, back and head, by the points of the clothes themselves.
  const temp = mkdtempSync(join(tmpdir(), 'calm-'));
  for (const name of names) {
    const o = new Scene(name), top = 0.96;
    o.me.civilian!.story = { clip: 'death-side', start: 0 } as never;
    (o.props.stagedPoses as Map<number, object>).set(40, { x: 0, y: top + 0.7, z: 0, yaw: -up });
    for (let k = 0; k < 400; k++) o.tick({});
    const f = o.body.figure, picture = new Portrait(find(name).file, temp), pose = poseOf(f, o.body.shown.life), bare = picture.points(pose), hairy = picture.points(pose, true);
    const over = (of: typeof bare, ...js: string[]) => { const ys = js.flatMap(j => of.get(f.s.joints.indexOf(j)) ?? []).map(p => p[1] - top).sort((a, b) => a - b); return ys[Math.floor(ys.length * 0.02)]; };
    const seat = over(bare, 'hip', 'torso'), blades = over(bare, 'chest'), head = over(bare, 'head'), hair = Math.min(head, over(hairy, 'head')), heels = over(bare, 'footL', 'footR');
    // A skirt lies through the cloth, and the cot is soft.
    say(seat < 0.03 && seat > -0.07 && Math.abs(blades) < 0.03 && head > 0.01 && hair < 0.1 && heels > -0.06 && heels < 0.02, `${name} lies: seat ${cm(seat)}, shoulders ${cm(blades)}, head ${cm(head)}, with its hair ${cm(hair)} (pillow 8), heels ${cm(heels)} cm over the cot`);
  }
  rmSync(temp, { recursive: true });
  // What somebody holds is in the grip and not in the body, standing, drinking, pouring and walking.
  const props = new RoutineProps(), held = new Held(), m = new Matrix4(), v = new Vector3();
  for (const name of names) for (const thing of things) {
    const o = new Scene(name), c = o.me.civilian!, f = o.body.figure, { s } = f;
    const blocked = thing === 'coffee' && mouthBlocked(s);
    let lifted = false, tilt = 0, clear = Infinity;
    let off = 0, in_ = -9, low = -9, mouth = 9;
    for (let k = 0; k < 700; k++) {
      c.scheduleStep = 0; c.activityUntil = 9999; c.activityStarted = 100;
      const walks = k > 560;
      c.schedule = [{ activity: walks ? 'walk' : thing === 'watering-can' ? 'water' : 'look', anchor: '', target: { x: 0, z: 0 }, ticks: 1, facing: { x: 0, z: 0.8 }, prop: thing }];
      if (walks) o.me.transform.z += 1.2 / 60;
      o.tick({});
      const sample = k >= 90 && k % 5 === 0;
      if (!sample && !blocked) continue;
      const pose = poseOf(f, o.body.shown.life), rest = o.moves.all.get(40)!.rest!;
      props.begin();
      held.lay({ skeleton: s, figure: f, visible: true, joint(j: number, p: { fromArray(a: ArrayLike<number>, n: number): unknown }, q: typeof p) { p.fromArray(pose.place[j], 0); q.fromArray(pose.turn[j], 0); } } as never, rest, 40, props);
      const mesh = props.children.find(x => x instanceof InstancedMesh && x.count) as InstancedMesh;
      if (!mesh) { off = 9; break; }
      mesh.getMatrixAt(0, m);
      if (blocked) {
        lifted ||= (rest.lift ?? 0) !== 0;
        // Held.lay builds an unsipped cup with world up as its local Y axis.
        const e = m.elements;
        tilt = Math.max(tilt, Math.atan2(Math.hypot(e[4], e[6]), e[5]));
      }
      const at = (clouds[thing] ??= cloud(mesh.geometry)), drawn = preyOf(f), hands = (thing === 'parcel' ? [0, 1] : [thing === 'coffee' ? 0 : 1]).map(i => { const j = s.joints.indexOf(i ? 'handR' : 'handL'), p = pose.place[j], g = qrot([0, 0, 0], f.drawn.subarray(B.hand[i] * 4, B.hand[i] * 4 + 4), s.grip[i]); return [p[0] + g[0], p[1] + g[1], p[2] + g[2]]; }), near = hands.map(() => 9);
      for (let n = 0; n < at.length; n += 3) {
        v.fromArray(at, n).applyMatrix4(m);
        if (blocked) for (const b of [B.head, B.chest]) clear = Math.min(clear, -deep(drawn, b, [v.x, v.y, v.z]));
        if (!sample) continue;
        for (const [i, g] of hands.entries()) near[i] = Math.min(near[i], Math.hypot(v.x - g[0], v.y - g[1], v.z - g[2]));
        for (const b of [B.belly, B.chest, B.head]) in_ = Math.max(in_, deep(drawn, b, [v.x, v.y, v.z]));
        for (const b of [B.hip, ...B.leg]) low = Math.max(low, deep(drawn, b, [v.x, v.y, v.z]));
        if (rest.lift! > 0.97 && thing === 'coffee') { const h = pose.place[s.joints.indexOf('head')]; mouth = Math.min(mouth, Math.hypot(v.x - h[0], v.z - h[2]) - s.radius[B.head]); }
      }
      if (sample) off = Math.max(off, ...near);
    }
    say(off < (thing === 'parcel' ? 0.09 : 0.055), `${name} holds ${thing}: at most ${cm(off)} cm from the grip`);
    say(in_ < 0.035, `${name} holds ${thing}: ${cm(in_)} cm in the body`);
    say(low < 0.065, `${name} holds ${thing}: ${cm(low)} cm in hip and thighs`);
    if (blocked) {
      if (lifted) say(false, `${name} lifts the cup with something before the mouth`);
      else console.warn('n/a ', name + ' does not drink, something before the mouth');
      say(Number.isFinite(clear) && clear >= 0.03, `${name} cup clears face, gear and chest by ${cm(clear)} cm`);
      say(tilt === 0, `${name} keeps the cup upright, tilt ${(tilt * 180 / Math.PI).toFixed(2)} degrees`);
      checkDrinkers(say);
    } else if (thing === 'coffee') say(mouth < 0.05, `${name} drinks: the cup ${cm(mouth)} cm before the face`);
  }
  if (names.length < 2) return;
  const o = new Scene(names[0]), other = o.add(47, 'civilian', 0, 1.1, { civilian: { state: 'calm' } }), d = new Double(names[1]), said = new Set<number>(), data = new Float64Array(size);
  o.moves.enter(other, names[1], d);
  other.transform.yaw = up;
  let beside = 0, still = 0, both = 0;
  const last = [[0, 0, 0], [0, 0, 0]];
  for (let k = 0; k < 1800; k++) {
    for (const e of [o.me, other]) Object.assign(e.civilian!, { scheduleStep: 0, activityUntil: 99999, activityStarted: 0, schedule: [{ activity: 'chat', anchor: '', target: { x: e.transform.x, z: e.transform.z }, ticks: 1, facing: { x: 0, z: 0.55 } }] });
    o.tick({});
    const all = [o.moves.all.get(40)!, o.moves.all.get(47)!], talks = all.filter(a => a.rest?.does === 'talk');
    if (talks.length !== 1) both++;
    for (const [i, a] of all.entries()) {
      const { place } = a.d.figure.skin, { joints } = a.d.figure.s, h = place[joints.indexOf('handR')], l = place[joints.indexOf('handL')], now = [h[0] + l[0], h[1] + l[1], h[2] + l[2]];
      if (k > 60 && a === talks[0]) { said.add(a.e.id); if (Math.hypot(...now.map((n, m) => n - last[i][m])) < 2e-4) still++; }
      last[i] = now;
      if (k > 90 && a.rest?.does === 'listen') { const life = a.d.shown.life, w = life.mood?.watch; if (!w) beside++; }
    }
    if (k === 600) {
      write(o.me, data, 0, new Words(), undefined, undefined, all[0].rest as Rest);
      const back = restOf(data, 0)!;
      say(back.does === all[0].rest!.does && back.turn === all[0].rest!.turn && back.nature.wits === all[0].rest!.nature.wits && !back.seat, 'the letter to the worker brings the rest as it is');
    }
  }
  say(!both && said.size === 2, `${names[0]} and ${names[1]} chat: ${both} ticks without exactly one speaker, ${said.size} of them speak in half a minute`);
  say(!beside, `${names[0]} and ${names[1]} chat: ${beside} ticks in which who listens looks at nobody`);
  say(still < 360, `${names[0]} and ${names[1]} chat: ${still} ticks of 1800 in which the speaker's hands stand still`);
}
