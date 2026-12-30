// Everyday life through the game's own terms: a chat, a seat, and the way down to it and up again. `check.ts calm clerk,mia`
import { restOf, size, Words, write } from './crowd/street/letter';
import type { Rest } from './core/repose';
import { qrot } from './core/math';
import { B } from './core/skeleton';
import { preyOf } from './crowd/street/attacks';
import { deep } from './core/surface';
import { Double, register, Scene } from './life/scene';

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
export function checkCalm(names: string[], say: Say) {
  for (const name of names) {
    register(name);
    for (const seat of [0.29, 0.15, 0.45]) {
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
          if (k > 40 && far > worst && !(n.startsWith('shin') && f.gait.feet.some(g => g.swing))) (worst = far), (what = `${n} at ${(k / 60).toFixed(2)} s, ${cm(far * most)} cm`);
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
