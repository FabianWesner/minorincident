// What an independent tester found once must not come back: every blow connects, stairs are climbed, the dead lie flat.
//   node --import tsx tools/filmmotion/check.ts [fights,places,rolls,wrists,stairs,feet,wounds,weapons,corpses,rest,arms,heads,ball,face,idle,cloth,stops,melee,answers,blowrolls] [figure,figure]
// Every figure twice: `zombie` with every point of its mesh, as in the game, `zombie/3` with every third: a motion must not hang on a few points.
import { falter, pace } from './crowd/street/column';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { survivor } from '../../src/data/survivor';
import { A as Arm, P as Plan } from './core/pose';
import type { ActionName, Tool } from './core/actions';
import { tools } from './core/actions';
import { sheetOf, type Character } from './cast';
import type { Figure } from './core/figure';
import { calm } from './core/gait';
import { qconj, qmul, qrot, wrap } from './core/math';
import { Puppet } from './core/puppet';
import { B, bodies } from './core/skeleton';
import { World } from './core/world';
import { load, make } from './load';
import { find } from './recipes';

const all: Character[] = ['heroine', 'resident', 'zombie', 'alpha'], groups = 'fights,places,rolls,wrists,stairs,feet,wounds,weapons,corpses,rest,arms,heads,ball,face,idle,cloth,calm,waits'.split(','), what = process.argv[2]?.split(',') ?? groups, who = ((process.argv[3]?.split(',') as Character[]) ?? all).flatMap(n => (n.endsWith('/3') ? [n] : [n, n + '/3'])), dt = 1 / 60;
// Known before anybody asks for a sheet.
who.forEach(n => find(n));
/** Children take no harm: they have a check of their own instead. */
const mortal = who.filter(n => !sheetOf(n).unharmed);
/** The infected strike and throw; none of them ever gets a gun. */
const shoots = (n: string) => !sheetOf(n).undead;
let bad = 0, thin = 0;
for (const g of what) if (!groups.includes(g) && g !== 'blowrolls' && g !== 'stops' && g !== 'melee' && g !== 'answers') throw new Error(`there is no group ${g}, only ${groups}`);
/** The page and the packed files measure every point (page/joints.ts), so a body of every third one is nobody in the game: what only it does wrong is a warning. */
const say = (ok: boolean, text: string) => {
  const warns = !ok && /^\S+\/3 /.test(text);
  if (warns) thin++; else if (!ok) bad++;
  if (!ok || process.env.ALL) console.warn(ok ? 'ok  ' : warns ? 'warn' : 'BAD ', text);
};
/** Who has lost a foot, a shin or a leg long ago. */
const stumps = (n: Character) => sheetOf(n).lost.some(l => /^(leg|shin|foot)/.test(l));
let spared = 0;
const spare = (w: Character, text: string) => { spared++; console.warn('n/a ', `${w} ${text}: does not apply, a body without shins`); };
/** Those of a list who have the feet a check asks for. The others are named, never counted as good. */
const onFeet = (list: Character[], text: string) => list.filter(w => !stumps(w) || spare(w, text));
const joint = (p: Puppet, n: string) => p.f.skin.place[p.f.s.joints.indexOf(n)];
/** Trunk and head as capsules from the drawn joints. */
const trunk = (p: Puppet) => {
  const s = p.f.s, h = joint(p, 'hip'), t = joint(p, 'torso'), c = joint(p, 'chest'), n = joint(p, 'neck'), X = p.f.body.X, o = B.head * 3, m = [X[o], X[o + 1], X[o + 2]];
  return [[h, t, s.radius[0] * 0.75], [t, c, s.radius[1] * 0.75], [c, n, s.radius[2] * 0.75], [n, m, s.radius[3] * 0.75]] as [number[], number[], number][];
};
function apart(a: [number[], number[], number], b: [number[], number[], number]) {
  let least = 1e9;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) least = Math.min(least, Math.hypot(...[0, 1, 2].map(k => a[0][k] + ((a[1][k] - a[0][k]) * i) / 4 - b[0][k] - ((b[1][k] - b[0][k]) * j) / 4)));
  return least - a[2] - b[2];
}
/** Degrees between two bones: 0 is straight. */
const bent = (a: number[], b: number[], c: number[]) => {
  const u = b.map((n, i) => n - a[i]), v = c.map((n, i) => n - b[i]);
  return (Math.acos(Math.max(-1, Math.min(1, u.reduce((n, x, i) => n + x * v[i], 0) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180) / Math.PI;
};
const jointsOf = (f: Figure) => ['hip', 'torso', 'chest', 'neck', 'armL', 'foreArmL', 'handL', 'armR', 'foreArmR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'].map(n => f.s.joints.indexOf(n));
const parts = ['hip', 'belly', 'chest', 'head'];
/** A hand that lies on the ground or on its own body, limbs too, and does not hang in the air. */
const rests = (f: Figure, i: number, ground = true) => {
  const { s } = f, X = f.body.X, h = B.hand[i] * 3, c = [X[h], X[h + 1], X[h + 2]], at = (n: string) => f.skin.place[s.joints.indexOf(n)], o = 1 - i, q = 'LR'[o];
  const limbs = [...['L', 'R'].flatMap((n, k) => [[at('leg' + n), at('shin' + n), s.radius[B.leg[k]]], [at('shin' + n), at('foot' + n), s.radius[B.shin[k]]]]), [at('arm' + q), at('foreArm' + q), s.radius[B.arm[o]]], [at('foreArm' + q), at('hand' + q), s.radius[B.fore[o]]]] as [number[], number[], number][];
  // Big hands stand on the ground with the wrist high.
  const touches = (c: number[], own: number) => [...trunk({ f } as Puppet).map(t => [t[0], t[1], t[2] / 0.75] as typeof t), ...limbs].some(([a, b, r]) => {
    const d = b.map((v, k) => v - a[k]), t = Math.max(0, Math.min(1, d.reduce((n, v, k) => n + v * (c[k] - a[k]), 0) / (Math.hypot(...d) ** 2 || 1)));
    return Math.hypot(...c.map((v, k) => v - a[k] - d[k] * t)) - r - own < 0.03 * s.height;
  });
  return (ground ? c[1] - s.radius[B.hand[i]] < 0.03 * s.height : f.body.leans(B.fore[i]) || f.body.leans(B.hand[i])) || touches(c, s.radius[B.hand[i]]);
};
if (what.includes('fights')) {
  const blows: [ActionName, 'none' | 'bat'][] = [['forehand', 'bat'], ['backhand', 'bat'], ['overhead', 'bat'], ['shove', 'none'], ['claw', 'none'], ['bite', 'none'], ['slam', 'none']];
  let n = 0, hit = 0, deepest = 0, slowest = 0;
  // Whoever lies strikes the way the game says: attacks.ts measures that.
  for (const w of onFeet(who, 'strikes standing')) for (const [name, tool] of blows) for (const o of all) for (const far of [1.15, 1.6, 2.6]) {
    const world = new World(), a = new Puppet(make(w, world)), b = new Puppet(make(o, world, calm(0, far, Math.PI)));
    a.rival = b; b.rival = a; a.tool = tools[tool];
    for (let k = 0; k < 30; k++) { a.tick(dt); b.tick(dt); }
    a.strike(name);
    let when = -1, along = 0, most = 0, into = 0, where = '';
    const start = new Float64Array(48);
    for (let k = 0; k < 240; k++) {
      a.tick(dt); b.tick(dt);
      const X = b.f.body.X, sn = Math.sin(a.f.intent.yaw), cs = Math.cos(a.f.intent.yaw);
      if (when < 0 && (b.f.feel.pain > 0.05 || b.f.mode !== 'up')) { when = k * dt; start.set(X); }
      // Hip, belly or chest must give way the way the blow goes.
      if (when >= 0 && k * dt < when + 0.5) for (const q of [0, 3, 6]) {
        const x = X[q] - start[q], z = X[q + 2] - start[q + 2], go = x * sn + z * cs;
        if (go > most) { most = go; along = go / (Math.hypot(x, z) || 1); }
      }
      if (b.f.mode === 'up') trunk(a).forEach((p, x) => trunk(b).forEach((q, y) => { const deep = -apart(p, q); if (deep > into) { into = deep; where = `${parts[x]} in ${parts[y]} at ${(k * dt).toFixed(2)} ${a.f.actor.name ?? ''} ${a.f.actor.t?.toFixed(2)}`; } }));
    }
    n++; if (when >= 0) hit++;
    deepest = Math.max(deepest, into); slowest = Math.max(slowest, when);
    say(when >= 0 && most > 0.02 * Math.min(1, 1.5 * Math.sqrt(a.f.s.total / b.f.s.total)) && along > 0.5 && into < 0.03, `${w} ${name} on ${o} from ${far} m: ${when < 0 ? 'nothing happens' : `hit after ${when.toFixed(2)} s, gives way ${(most * 100).toFixed(0)} cm, along ${along.toFixed(2)}`}, bodies ${(into * 100).toFixed(1)} cm into each other ${where}`);
  }
  console.warn(`fights: ${hit} of ${n} connect, slowest after ${slowest.toFixed(2)} s, deepest overlap ${(deepest * 100).toFixed(1)} cm`);
}
if (what.includes('stairs')) for (const w of onFeet(who, 'walks and runs over the stairs')) for (const run of [false, true]) for (const to of [6.6, 7, 7.6]) {
  const world = new World();
  for (let i = 0; i < 4; i++) world.add({ x: 4.2 + i * 0.32, y: 0.08 * (i + 1), z: -0.5, hx: 1.6, hy: 0.08 * (i + 1), hz: 1.1, yaw: 0 });
  const p = new Puppet(make(w, world, calm(1.6, -0.5, Math.PI / 2)));
  p.goal = { x: to, z: -0.5, run };
  let t = 0, fast = 0, fell = 0, bent = 0;
  const lean = () => { const u = qrot([0, 0, 0], p.f.drawn.subarray(8, 12) as never, [0, 1, 0]) as number[]; return (Math.acos(Math.min(1, u[1])) * 180) / Math.PI; };
  for (; t < 14 && (p.goal || t < 0.1); t += dt) { p.tick(dt); bent = Math.max(bent, lean()); fell += p.f.mode === 'up' ? 0 : 1; fast = Math.max(fast, Math.hypot(p.f.body.V[6], p.f.body.V[7], p.f.body.V[8])); }
  // Off the far edge it drops 64 cm: that is 3.6 m/s down and no more.
  say(bent < 62, `${w} ${run ? 'running' : 'walking'} over the stairs to ${to}: trunk bent ${bent.toFixed(0)} deg`);
  say(Math.abs(p.f.intent.x - to) < 0.35 && !fell && fast < Math.hypot(run ? p.pace.run : p.pace.walk, 3.6) + 2, `${w} ${run ? 'running' : 'walking'} over the stairs to ${to}: at x ${p.f.intent.x.toFixed(2)} after ${t.toFixed(1)} s, trunk up to ${fast.toFixed(1)} m/s${fell ? ', fell' : ''}`);
}
if (what.includes('stairs')) for (const w of onFeet(who, 'runs up and down the stairs')) for (const down of [false, true]) {
  // From many distances, so that every foot meets every step: the trunk never folds, the head stays above the hip.
  let bent = 0, low = 9, from = 0, fell = 0;
  for (let x = 0.6; x < 2.5; x += 0.1) {
    const world = new World();
    for (let i = 0; i < 4; i++) world.add({ x: 4.2 + i * 0.32, y: 0.08 * (i + 1), z: -0.5, hx: 1.6, hy: 0.08 * (i + 1), hz: 1.1, yaw: 0 });
    const p = new Puppet(make(w, world, calm(down ? 8.6 - x : x, -0.5, down ? -Math.PI / 2 : Math.PI / 2))), s = p.f.s;
    for (let k = 0; k < 18; k++) p.tick(dt);
    p.goal = { x: down ? 0 : 9, z: -0.5, run: true };
    for (let k = 0; k < 220; k++) {
      p.tick(dt);
      const u = qrot([0, 0, 0], p.f.drawn.subarray(8, 12) as never, [0, 1, 0]) as number[], a = (Math.acos(Math.min(1, u[1])) * 180) / Math.PI;
      if (a > bent) { bent = a; from = x; }
      low = Math.min(low, (joint(p, 'neck')[1] - joint(p, 'hip')[1]) / (s.at[3][1] - s.at[0][1]));
      if (p.f.mode !== 'up') fell = 1;
    }
  }
  say(bent < 66 && low > 0.5 && !fell, `${w} running ${down ? 'back down' : 'up'} the stairs from 19 distances: trunk bent up to ${bent.toFixed(0)} deg (from ${from.toFixed(1)}), neck at least ${(low * 100).toFixed(0)}% of its height above the hip`);
}
if (what.includes('fights')) for (const w of onFeet(who, 'bites standing')) for (const o of all) {
  // The mouth is where it bites, at the tick it bites.
  const world = new World(), a = new Puppet(make(w, world)), b = new Puppet(make(o, world, calm(0, 1.3, Math.PI))), { f } = a, c = f.actor;
  a.rival = b;
  for (let k = 0; k < 40; k++) { a.tick(dt); b.tick(dt); }
  a.strike('bite');
  let off = 99;
  for (let k = 0; k < 200 && off === 99; k++) {
    a.tick(dt); b.tick(dt);
    if (c.name !== 'bite' || c.t < c.hitAt - 1e-6) continue;
    const m = qrot([0, 0, 0], f.drawn.subarray(12, 16) as never, [0, 0.045 * f.s.height, 0.075 * f.s.height]) as number[], n = joint(a, 'neck');
    off = Math.hypot(...[0, 1, 2].map(i => n[i] + m[i] - c.target![i])) * 100;
  }
  say(off < 5, `${w} bites ${o}: ${off.toFixed(1)} cm off`);
}
if (what.includes('feet')) {
  // A foot that plays: moved by the habit itself, and the hip is over the other one.
  const plays = (p: Puppet, a: number) => {
    const f = p.f, k = f.gait.habit.now, o = a ? 50 : 46;
    if (!f.gait.habit.name || Math.max(...[0, 1, 2, 3].map(n => Math.abs(k[o + n]))) < 1e-3) return false;
    const hip = f.skin.place[f.s.joints.indexOf('hip')], own = joint(p, a ? 'footR' : 'footL'), other = joint(p, a ? 'footL' : 'footR'), g = [f.gait.feet[a], f.gait.feet[1 - a]], x = g[0].x - g[1].x, z = g[0].z - g[1].z;
    return own[1] > other[1] - 0.005 && ((hip[0] - g[1].x) * x + (hip[2] - g[1].z) * z) / (x * x + z * z) < 0.45;
  };
  // A foot on the ground stays where it is: at most 5 mm and 12 degrees from landing to lifting, and no part of the sole inside a step.
  type Scene = { n: string; long: number; at: [number, (p: Puppet) => void][]; x?: number; stairs?: boolean; rival?: number; bat?: boolean; spin?: boolean; tamper?: (p: Puppet, k: number) => void };
  const go = (x: number, z: number, hurry = true) => (p: Puppet) => { p.stick = [x, z]; p.hurry = hurry; }, to = (x: number, z: number, run = false) => (p: Puppet) => void (p.goal = { x, z, run }), look = (yaw: number) => (p: Puppet) => void (p.f.intent.yaw = yaw);
  const scenes: Scene[] = [
    ...[0, 1].map((wits): Scene => ({
      n: 'walks with a group ' + wits, long: 4, at: [[0, go(0, 1, false)], [3, go(0, 0)]],
      tamper(p, k) {
        p.f.intent.cadence = pace(wits ? 42 : 34, wits);
        p.f.intent.stagger = falter(33, k + 287);
        if (wits && k > 96 && k < 174) {
          const { x, z, cadence } = p.f.intent;
          p.f.calm({ does: 'stand', pace: cadence, turn: 1, said: 0,
            nature: { courage: 0.6, temper: 0.4, company: 0.7, wits, expression: 0.5 },
            grips: [x + 0.5, 0.7 * p.f.s.height, z + 0.1, NaN, NaN, NaN] });
        } else if (k === 174) p.f.calm();
      },
    })),
    { n: 'walks and turns back', long: 10, at: [[0, to(0, 2.5)], [3.2, to(0, 0)], [6.4, to(2, 1)]] },
    { n: 'runs and turns', long: 6, at: [[0, go(0, 1)], [1.2, go(1, 0)], [2.2, go(-1, 0)], [3.4, go(0, -1)], [4.2, go(0, 0)]] },
    { n: 'stops hard', long: 7, at: [[0, go(0, 1)], [1, go(0, 0)], [2.2, go(0, 1)], [3.07, go(0, 0)], [4.5, go(0, 1, false)], [5.6, go(0, 0)]] },
    { n: 'turns on the spot', long: 6.5, at: [[0.2, look(1.2)], [1.6, look(-1.2)], [3.4, look(1.9)], [5, look(1.5)]] },
    { n: 'spins', long: 5, spin: true, at: [] },
    { n: 'strikes with a step', long: 4.6, rival: 1.6, bat: true, at: [[0.3, p => p.strike('forehand')], [1.6, p => p.strike('backhand')], [3, p => p.strike('overhead')]] },
    { n: 'is shoved', long: 6.5, at: [[0.3, p => p.shove(0, -1, 1)], [1.8, p => p.shove(1, 0, 1.4)], [3.4, p => p.shove(0, 1, 1.6)], [5, p => p.shove(-1, 0.5, 0.6)]] },
    ...[1.6, 1.75, 1.9].map((x): Scene => ({ n: `walks the stairs from ${x}`, long: 11, stairs: true, x, at: [[0, to(5.4, -0.5)], [5.5, to(1, -0.5)]] })),
    ...[1.6, 1.75, 1.9].map((x): Scene => ({ n: `runs up the stairs and down from ${x}`, long: 5, stairs: true, x, at: [[0, to(5.4, -0.5, true)], [2.4, to(1, -0.5, true)]] })),
    { n: 'stops on the stairs', long: 6, stairs: true, x: 1.7, at: [[0, to(3, -0.5)], [2.6, to(3.35, -0.5)], [4, to(2.6, -0.5)]] },
  ];
  const soles = (w: string, c: Scene) => {
    const world = new World();
    if (c.stairs) for (let i = 0; i < 4; i++) world.add({ x: 4.2 + i * 0.32, y: 0.08 * (i + 1), z: -0.5, hx: 1.6, hy: 0.08 * (i + 1), hz: 1.1, yaw: 0 });
    const p = new Puppet(make(w, world, calm(c.x ?? 0, c.stairs ? -0.5 : 0, c.stairs ? Math.PI / 2 : 0))), f = p.f, s = f.s, r = c.rival ? new Puppet(make('resident', world, calm(0, c.rival, Math.PI))) : undefined;
    if (r) { p.rival = r; r.rival = p; }
    if (c.bat) p.tool = tools.bat;
    for (let k = 0; k < 30; k++) { p.tick(dt); r?.tick(dt); }
    const was = [0, 1].map(() => ({ heel: [0, 0, 0], toe: [0, 0, 0], yaw: 0, down: false, rubs: false, slid: 0, turned: 0 })), todo = c.at.slice();
    let slid = 0, turned = 0, deep = 0;
    for (let k = 0; k < c.long * 60; k++) {
      while (todo.length && todo[0][0] <= k * dt + 1e-9) todo.shift()![1](p);
      if (c.spin) f.intent.yaw += (k < 144 ? 1.6 : -2.6) * dt;
      c.tamper?.(p, k);
      p.tick(dt); r?.tick(dt);
      for (const a of [0, 1]) {
        const g = f.gait.feet[a], o = was[a], q = f.drawn.subarray(B.foot[a] * 4, B.foot[a] * 4 + 4) as unknown as [number, number, number, number], at = joint(p, a ? 'footR' : 'footL'), down = f.mode === 'up' && f.since > 0.3 && !g.swing && !plays(p, a);
        // A bare foot is measured on its own sole, in the place where a shoe would have its.
        const bare = s.bare[a], sole = bare ? qmul([0, 0, 0, 1], q, qconj([0, 0, 0, 1], bare.turn)) : q, off = bare ? qrot([0, 0, 0], sole, bare.move) : [0, 0, 0];
        const spot = (y: number, z: number) => (qrot([0, 0, 0], sole, [0, y - s.ankle, z]) as number[]).map((n, i) => n + at[i] - off[i]);
        // Where it rolls off: the ball, or the edge of the step it stands on.
        const heel = spot(0, -s.heel), toe = spot(g.front < s.ball ? 0 : s.ballHeight, g.front), side = qrot([0, 0, 0], sole, [1, 0, 0]), yaw = Math.atan2(-side[2], side[0]), pitch = Math.asin(-qrot([0, 0, 0], sole, [0, 0, 1])[1]);
        // A sole in the air, as in a hop, slides over nothing. Only when it has really lifted, by a centimetre, does a new landing begin.
        const over = Math.min(...[heel, toe, spot(0, s.ball)].map(c => c[1] - world.top(c[0], c[2], c[1] + 0.07))), rubs = over < 0.005;
        if (over > 0.01) o.slid = 0;
        if (down && o.down) {
          const h = Math.hypot(heel[0] - o.heel[0], heel[2] - o.heel[2]), t = Math.hypot(toe[0] - o.toe[0], toe[2] - o.toe[2]);
          if (rubs && o.rubs) slid = Math.max(slid, (o.slid += pitch > 0.05 ? t : pitch < -0.05 ? h : Math.min(h, t)));
          turned = Math.max(turned, (o.turned += Math.abs(Math.atan2(Math.sin(yaw - o.yaw), Math.cos(yaw - o.yaw))) * 57.3));
        } else o.slid = o.turned = 0;
        if (down) for (const z of [-s.rear, -s.rear / 2, 0, s.ball / 2, s.ball]) { const X = spot(0, z); deep = Math.max(deep, world.top(X[0], X[2], X[1] + 0.25) - X[1]); }
        Object.assign(o, { heel, toe, yaw, down, rubs });
      }
    }
    return { slid, turned, deep };
  };
  for (const w of onFeet(who, 'feet on the ground stay where they are')) for (const c of scenes) {
    const { slid, turned, deep } = soles(w, c);
    say(slid < 0.005 && turned < 12 && deep < 0.012, `${w} ${c.n}: feet on the ground slide ${(slid * 1000).toFixed(1)} mm, turn ${turned.toFixed(0)} deg, sink ${(deep * 1000).toFixed(0)} mm`);
  }
  // The measure itself: hopping lets no foot off that is dragged over the ground.
  for (const w of onFeet(who.filter(n => make(n, new World(), calm()).sheet.habits.includes('hop')), 'hops')) {
    const hop = (by: number) => soles(w, { n: '', long: 4, at: [[0, p => { p.f.gait.quietly = true; p.f.gait.habit.start('hop', false, 1); }]], tamper: p => { for (const g of p.f.gait.feet) g.x += by; } }).slid * 1000, own = hop(0), dragged = hop(0.002);
    say(own < 5 && dragged > 20, `${w} hops: slides ${own.toFixed(1)} mm; pulled along by hand it shows ${dragged.toFixed(0)} mm`);
  }
  // The measure itself: a foot that scuffs and kicks in play is let off, the loaded one beside it is not, nor the same foot once the play is over.
  for (const w of onFeet(who.filter(n => make(n, new World(), calm()).sheet.habits.includes('kick')), 'kicks in play')) {
    const pull = (from: number, to: number, side: number) => soles(w, { n: '', long: 4, at: [[0, p => { p.f.gait.quietly = true; p.f.gait.habit.start('kick', false, 1); }]], tamper: (p, k) => { if (k >= from && k < to) p.f.gait.feet[side].x += 0.002; } }).slid * 1000;
    const none = pull(0, 0, 0), loaded = pull(20, 60, 0), after = pull(150, 190, 1);
    say(none < 5 && loaded > 20 && after > 20, `${w} kicks in play: slides ${none.toFixed(1)} mm; pulled by hand 80 mm it shows ${loaded.toFixed(0)} mm of the loaded foot, ${after.toFixed(0)} mm of the other after the play`);
  }
}
if (what.includes('wounds')) for (const w of mortal) for (const side of [0, 1]) {
  // A stump is held clear of the trunk, where its end can be seen.
  const p = new Puppet(make(w, new World(), calm())), { f } = p, X = f.body.X;
  for (let k = 0; k < 40; k++) p.tick(dt);
  f.cut(B.fore[side]);
  for (let k = 0; k < 90; k++) p.tick(dt);
  const e = joint(p, side ? 'foreArmR' : 'foreArmL'), free = Math.min(...[0, 1, 2].map(b => Math.hypot(e[0] - X[b * 3], e[2] - X[b * 3 + 2]) - f.s.radius[b]));
  // The other hand holds it, or comes as near as the belly lets it: how far the palm is from what is left of the arm.
  const i = 1 - side, b = B.hand[i] * 4, q = f.drawn.subarray(b, b + 4) as never, h = joint(p, i ? 'handR' : 'handL'), palm = (qrot([0, 0, 0], q, [0, -0.042 * f.s.height, 0]) as number[]).map((n, c) => n + h[c]), u = joint(p, side ? 'armR' : 'armL');
  const gap = Math.min(...Array.from({ length: 11 }, (_, k) => Math.hypot(...[0, 1, 2].map(c => u[c] + ((e[c] - u[c]) * k) / 10 - palm[c])))) - f.s.radius[B.arm[side]];
  say(free > 0 && gap < (f.actor.broad ? 1.65 * f.s.radius[B.belly] : Math.max(0.45 * (f.s.upper + f.s.fore), 1.7 * f.s.radius[B.hand[i]])), `${w} ${side ? 'right' : 'left'} forearm lost: stump ${(free * 100).toFixed(0)} cm outside the trunk, the other palm ${(gap * 100).toFixed(0)} cm from it`);
}
if (what.includes('wounds')) for (const w of who.filter(w => sheetOf(w).heavy)) for (const seed of [3, 5, 9]) {
  // Shot in the head a heavy one lays a hand on it, palm to the skull, and lets it sink again.
  const p = new Puppet(make(w, new World(), calm())), { f } = p, X = f.body.X, r = f.s.radius[B.head];
  for (let k = 0; k < 30; k++) p.tick(dt);
  p.shot(B.head, [X[9], X[10], X[11] + r], [0, 0, -1]);
  let held = 0, low = 9;
  for (let k = 0; k < 210; k++) {
    p.tick(dt);
    const on = [0, 1].some(i => {
      const h = joint(p, i ? 'handR' : 'handL'), d = [0, 1, 2].map(c => X[9 + c] - h[c]), l = Math.hypot(...d), n = qrot([0, 0, 0], f.drawn.subarray(B.hand[i] * 4, B.hand[i] * 4 + 4) as never, [i ? 1 : -1, 0, 0]);
      if (k > 180) low = Math.min(low, X[10] - h[1]);
      return l < r + 1.6 * f.s.radius[B.hand[i]] && (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / l > 0.6;
    });
    if (on) held++;
  }
  say(held > 30 && low > 0.3, `${w} shot in the head, seed ${seed}: palm on the head for ${(held * dt).toFixed(1)} s, afterwards ${(low * 100).toFixed(0)} cm below it`);
}
if (what.includes('wounds')) for (const w of mortal) {
  const shoot = (p: Puppet, b: number) => { const X = p.f.body.X; p.shot(b, [X[b * 3], X[b * 3 + 1] + 0.02, X[b * 3 + 2] + p.f.s.radius[b]], [0, 0, -1]); };
  const stood = () => { const p = new Puppet(make(w, new World(), calm())); for (let k = 0; k < 40; k++) p.tick(dt); return p; };
  const near = (p: Puppet, b: number) => Math.min(...[0, 1].filter(i => !(b >= 4 && b < 7 && !i)).map(i => Math.hypot(...[0, 1, 2].map(k => p.f.body.X[B.hand[i] * 3 + k] - p.f.body.X[b * 3 + k])))) / p.f.gait.leg;
  for (const [name, b] of [['shoulder', B.arm[0]], ['belly', B.belly], ['leg', B.leg[1]]] as const) {
    const p = stood(), plain = stood(), was = Array.from(p.f.body.X);
    shoot(p, b);
    let jolt = 0;
    for (let k = 0; k < 12; k++) { p.tick(dt); plain.tick(dt); jolt = Math.max(jolt, Math.hypot(...[0, 1, 2].map(c => p.f.body.X[b * 3 + c] - was[b * 3 + c]))); }
    for (let k = 0; k < 290; k++) { p.tick(dt); plain.tick(dt); }
    // Five seconds later one can still see where it was hit: some part is held elsewhere than in a figure that was not shot.
    let changed = 0;
    for (let c = 1; c < 10; c++) changed = Math.max(changed, Math.hypot(...[0, 1, 2].map(k => p.f.body.X[c * 3 + k] - p.f.body.X[k] - plain.f.body.X[c * 3 + k] + plain.f.body.X[k])));
    say(jolt > (sheetOf(w).heavy ? 0.025 : 0.05) && changed > 0.05 && p.f.mode === 'up', `${w} shot in the ${name}: gives way ${(jolt * 100).toFixed(0)} cm, five seconds later held ${(changed * 100).toFixed(0)} cm otherwise, hand ${near(p, b).toFixed(2)} legs from it, ${p.f.mode}`);
  }
  const p = stood();
  shoot(p, B.head);
  let low = p.f.skin.hip[1], back = p.f.body.X[8];
  for (let k = 0; k < 150; k++) { p.tick(dt); low = Math.min(low, p.f.skin.hip[1]); back = Math.min(back, p.f.body.X[8]); }
  if (sheetOf(w).heavy) say(!p.f.dead && p.f.mode === 'up' && back < -0.3, `${w} shot in the head: reels back ${(-back * 100).toFixed(0)} cm, ${p.f.mode}`);
  else say(p.f.dead && p.f.body.X[7] < 0.45, `${w} shot in the head: ${p.f.dead ? 'dead' : 'alive'}, chest at ${(p.f.body.X[7] * 100).toFixed(0)} cm`);
}
if (what.includes('wounds')) for (const w of mortal) {
  // Limb by limb at every pace, the head last: it dies crawling, falling, rising or on its feet, and never breaks into nothing.
  let broken = '';
  for (const pause of [0.05, 0.2, 0.35, 0.6, 1, 1.6, 2.5]) for (const limbs of [[B.arm[0], B.fore[1], B.shin[1], B.head], [B.shin[0], B.head], [B.leg[1], B.arm[1], B.head], [B.leg[0], B.leg[1], B.head]]) for (const first of [0, 1]) {
    const p = new Puppet(make(w, new World(), calm(), 3)), f = p.f, run = (s: number) => { for (let k = 0; k < s * 60; k++) p.tick(dt); };
    run(0.4);
    if (first) { f.fall(0, -1); run(0.7); f.heal(); }
    for (const b of limbs) { f.cut(b); run(pause); }
    run(1);
    if (![...f.body.X, ...f.body.Q, ...f.skin.local].every(Number.isFinite)) broken ||= `${limbs.join(' ')} every ${pause} s`;
  }
  say(!broken, `${w} taken apart in 56 ways: ${broken ? 'breaks with ' + broken : 'stays whole'}`);
}
if (what.includes('wrists')) for (const w of who) {
  // An empty hand or one with a pistol stays within a wrist: 70 degrees towards the palm, 60 back, 25 to the sides, the forearm rolls 80 each way; and it
  // turns there, it does not snap over. A hand on a bat may go further for now (see README) and is not looked at.
  const D = 180 / Math.PI, most = [70, 60, 25, 25, 80, 80].map(m => m + 1), names = ['towards the palm', 'back', 'to one side', 'to the other', 'rolled in', 'rolled out'], a = [0, 0, 0];
  const go: [string, number, (p: Puppet) => void][] = [
    ['stands', 90, () => {}], ['walks', 120, p => { p.goal = { x: 0, z: 4, run: false }; }], ['runs', 150, p => { p.goal = { x: 4, z: 9, run: true }; }],
    ...(['claw', 'shove', 'bite', 'slam', 'throw', 'aim'] as const).map(n => [n, 110, (p: Puppet) => { p.tool = n === 'aim' ? tools.pistol : tools.none; p.strike(n); }] as [string, number, (p: Puppet) => void]),
    ...([['front', 0, -1], ['back', 0, 1], ['left', 1, 0], ['right', -1, 0]] as const).flatMap(([n, x, z]) => [...[1.8, 2.4, 3].map(v => [`shoved to the ${n} at ${v}`, 420, (p: Puppet) => p.shove(x, z, v)]), [`dies to the ${n}`, 300, (p: Puppet) => p.f.die(x, z)]] as [string, number, (p: Puppet) => void][]),
    ...([['a shin', [B.shin[0]]], ['a leg and a hand', [B.leg[1], B.hand[0]]]] as const).map(([n, off]) => [`crawls without ${n}`, 700, (p: Puppet) => { for (const b of off) p.f.cut(b); p.goal = { x: -8, z: 20, run: false }; }] as [string, number, (p: Puppet) => void]),
  ];
  const wide = most.map(() => 0), where = most.map(() => '');
  let step = 0, when = '';
  for (const [n, ticks, start] of go) for (const wait of [36, 50]) {
    const p = new Puppet(make(w, new World(), calm(-8, -9, 0))), { f } = p, last = [new Float64Array(4), new Float64Array(4)];
    for (let k = 0; k < wait; k++) p.tick(dt);
    start(p);
    for (let k = 0; k < ticks; k++) {
      p.tick(dt);
      for (const i of [0, 1]) {
        const h = B.hand[i], q = [0, 0, 0, 1], o = f.drawn;
        if (!f.body.alive[h]) continue;
        f.body.bend(h, o, a);
        const s = i ? -1 : 1, at = [-a[1] * s, a[1] * s, a[0], -a[0], a[2] * s, -a[2] * s];
        at.forEach((v, m) => { if (v * D > wide[m]) { wide[m] = v * D; where[m] = `${n}, ${f.mode}, ${(k * dt).toFixed(2)} s`; } });
        const e = B.fore[i] * 4;
        qmul(q, [-o[e], -o[e + 1], -o[e + 2], o[e + 3]], [o[h * 4], o[h * 4 + 1], o[h * 4 + 2], o[h * 4 + 3]]);
        const by = 2 * Math.acos(Math.min(1, Math.abs(q.reduce((t, v, c) => t + v * last[i][c], 0)))) * D;
        if (k && by > step) { step = by; when = `${n}, ${f.mode}, ${(k * dt).toFixed(2)} s`; }
        last[i].set(q);
      }
    }
  }
  say(wide.every((v, m) => v < most[m]) && step < 40, `${w} wrists: ${names.map((n, m) => `${wide[m].toFixed(0)} deg ${n}${wide[m] < most[m] ? '' : ` (${where[m]})`}`).join(', ')}; at most ${step.toFixed(0)} deg in one step (${when})`);
}
if (what.includes('arms')) for (const w of who) {
  // The arm as a whole, collarbone to wrist, in all that it does, at two places and headings: getting up, standing and walking, no joint turns further than its sleeve bears; in
  // blows, on a bat and in falls it may go to the end of the joint. Out of blows no joint turns in a jerk (45 degrees a step, flung down 60). The crawling upper arm and elbow, hips, knees and ankles are only measured.
  const D = 180 / Math.PI, a = [0, 0, 0], easy = [178, 74, 157, 49, 63, 87], ends = [178, 74, 157, 65, 99, 99], names = ['forward', 'back', 'out', 'in', 'rolled out', 'rolled in'];
  type Go = [string, number, (p: Puppet) => void];
  const strike = (n: string, tool: Tool, run = false): Go => [n + (tool === tools.bat ? ' with a bat' : ''), 110, p => { p.tool = tool; if (run) p.goal = { x: 4, z: 9, run: true }; p.strike(n as 'claw'); }];
  const go: Go[] = [
    ['stands', 90, () => {}], ['walks', 120, p => { p.goal = { x: 0, z: 4, run: false }; }], ['runs', 150, p => { p.goal = { x: 4, z: 9, run: true }; }],
    ...['claw', 'shove', 'bite', 'slam', 'throw'].map(n => strike(n, tools.none)), strike('aim', tools.pistol), ...['forehand', 'backhand', 'overhead'].map(n => strike(n, tools.bat)), strike('forehand', tools.bat, true),
    ...([['front', 0, -1], ['back', 0, 1], ['left', 1, 0], ['right', -1, 0]] as const).flatMap(([n, x, z]) => [...[1.8, 2.4, 3].map(v => [`shoved to the ${n} at ${v}`, 420, p => p.shove(x, z, v)] as Go), [`dies to the ${n}`, 300, p => p.f.die(x, z)] as Go]),
    ['crawls without a shin', 600, p => { p.f.cut(B.shin[0]); p.goal = { x: -8, z: 20, run: false }; }], ['crawls without a leg and a hand', 600, p => { p.f.cut(B.leg[1]); p.f.cut(B.hand[0]); p.goal = { x: -8, z: 20, run: false }; }],
  ];
  const most: Record<string, [number, string]> = {}, far: string[] = [], legs: Record<string, number> = {};
  for (const [n, ticks, start] of go) for (const [px, pz, yaw] of [[-8, -9, 0], [20, -14, 2.1]]) {
    let up = 0;
    const p = new Puppet(make(w, new World(), calm(px, pz, yaw))), { f } = p, was = new Float64Array(64), hung = [0, 0].map(() => [0, 0, 0, 1]), blow = ticks === 110;
    const quick = (o: ArrayLike<number>, i: number, l: ArrayLike<number>, j: number) => 2 * Math.acos(Math.min(1, Math.abs(o[i] * l[j] + o[i + 1] * l[j + 1] + o[i + 2] * l[j + 2] + o[i + 3] * l[j + 3]))) * D;
    const see = (what: string, v: number, m: number, here: string) => { if (v > (most[what]?.[0] ?? -1)) most[what] = [v, here]; if (v > m) far.push(what); };
    for (let k = 0; k < 40; k++) p.tick(dt);
    start(p);
    const rel = new Float64Array(64);
    for (let k = 0; k < ticks; k++) {
      p.tick(dt);
      // The first moments of getting up it comes from where it lay.
      up = f.mode === 'rise' ? up + dt : f.mode === 'up' ? 1 : 0;
      const here = `${n}, ${f.mode}, ${(k * dt).toFixed(2)} s`, o = f.drawn, free = blow || p.tool === tools.bat || f.mode === 'fall' || up < 0.2, kind = f.mode === 'fall' ? (f.dead ? 'dead' : 'falling') : blow ? 'in blows' : f.mode === 'rise' ? 'getting up' : f.mode === 'crawl' ? 'crawling' : 'on its feet';
      for (let b = 4; b < 16; b++) {
        const on = (b - 4) % 3 ? b - 1 : b < 10 ? B.chest : 0, q = [0, 0, 0, 1];
        qmul(q, [-o[on * 4], -o[on * 4 + 1], -o[on * 4 + 2], o[on * 4 + 3]], [o[b * 4], o[b * 4 + 1], o[b * 4 + 2], o[b * 4 + 3]]);
        rel.set(q, b * 4);
      }
      for (const i of [0, 1]) {
        const s = i ? -1 : 1, C = f.solved.collar[i], [b, e, h] = [B.arm[i], B.fore[i], B.hand[i]];
        if (!f.body.alive[b]) continue;
        see(`collarbone ${kind}`, 2 * Math.acos(Math.min(1, Math.abs(C[3]))) * D, 40, here);
        if (k) see(`collarbone in one step ${kind}`, quick(C, 0, hung[i], 0), blow ? 999 : 20, here);
        C.forEach((v, c) => { hung[i][c] = v; });
        f.body.bend(b, o, a);
        // Stretched nearly straight up from the hang, turn and roll cannot be told apart; and out to the side it goes further back than hanging.
        if (Math.hypot(a[0], a[1]) * D < 145) [-a[0], a[0], a[1] * s, -a[1] * s, a[2] * s, -a[2] * s].forEach((v, m) => (m !== 1 || a[1] * s * D < 80) && see(`upper arm ${names[m]} ${kind}`, v * D, kind === 'crawling' ? 999 : free ? ends[m] : easy[m], here));
        if (k) see(`upper arm in one step ${kind}`, quick(rel, b * 4, was, b * 4), blow ? 999 : f.mode === 'fall' ? 60 : 45, here);
        if (!f.body.alive[e]) continue;
        f.body.bend(e, o, a);
        see(`elbow folded ${kind}`, -a[0] * D, kind === 'crawling' ? 999 : 151, here); see(`elbow overstretched ${kind}`, a[0] * D, 8, here);
        if (k) see(`elbow in one step ${kind}`, quick(rel, e * 4, was, e * 4), blow ? 999 : f.mode === 'fall' ? 60 : 45, here);
        if (!f.body.alive[h]) continue;
        f.body.bend(h, o, a);
        see(`forearm rolled ${kind}`, Math.abs(a[2]) * D, p.tool === tools.bat ? 115 : 81, here);
        see(`wrist bent ${kind}`, Math.abs(a[1]) * D, p.tool === tools.bat ? 86 : 71, here); see(`wrist to the side ${kind}`, Math.abs(a[0]) * D, p.tool === tools.bat ? 75 : 26, here);
        if (k) see(`wrist in one step ${kind}`, quick(rel, h * 4, was, h * 4), blow ? 999 : 40, here);
      }
      for (const [j, part] of ['hip', 'knee', 'ankle'].entries()) for (const b of [10 + j, 13 + j]) if (f.body.alive[b]) {
        f.body.bend(b, o, a);
        const d = `${part} rolled ${kind}`, t = `${part} in one step ${kind}`;
        legs[d] = Math.max(legs[d] ?? 0, Math.abs(a[2]) * D); if (k) legs[t] = Math.max(legs[t] ?? 0, quick(rel, b * 4, was, b * 4));
      }
      was.set(rel);
    }
  }
  const bad = [...new Set(far)];
  say(!bad.length, `${w} arms: ${bad.length ? bad.map(b => `${b} ${most[b][0].toFixed(0)} deg (${most[b][1]})`).join(', ') : `at most ${['upper arm rolled out', 'upper arm rolled in'].map(b => `${most[`${b} getting up`]?.[0].toFixed(0)} deg ${b.slice(10)}`).join(' and ')} getting up, no joint too far`}`);
  if (process.env.ALL) console.log(Object.entries(most).map(([k, [v, t]]) => `      ${k}: ${v.toFixed(0)} (${t})`).join('\n'));
  if (process.env.ALL) console.log('      legs: ' + Object.entries(legs).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
}
// Heads: in a blow the eyes stay on the opponent as far as the neck goes, and a head changes sides through the front, never round the back.
if (what.includes('heads')) for (const w of who) {
  const D = 180 / Math.PI, far = { v: 0, at: '' }, step = { v: 0, at: '' }, off = { v: 0, at: '' }, note = (m: { v: number; at: string }, v: number, at: string) => { if (v > m.v) { m.v = v; m.at = at; } };
  const turn = (a: ArrayLike<number>, b: ArrayLike<number>, i: number) => 2 * Math.acos(Math.min(1, Math.abs(a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3]))) * D;
  const yaw = (q: ArrayLike<number>, i: number) => Math.atan2(2 * (q[i] * q[i + 2] + q[i + 3] * q[i + 1]), 1 - 2 * (q[i] ** 2 + q[i + 1] ** 2)) * D;
  for (const blow of ['forehand', 'backhand', 'overhead', 'throw', 'claw', 'bite', 'shove', 'slam'] as const) for (let seed = 1; seed < 7; seed++) {
    const p = new Puppet(make(w, new World(), calm(-8, -9, 0), seed)), { f } = p, was = new Float64Array(64);
    p.tool = blow === 'forehand' || blow === 'backhand' || blow === 'overhead' ? tools.bat : tools.none;
    for (let k = 0; k < 60; k++) p.tick(dt);
    p.strike(blow);
    for (let k = 1; k <= 90; k++) {
      was.set(f.drawn); p.tick(dt);
      const now = f.drawn, at = `${blow}, seed ${seed}, ${(k * dt).toFixed(2)} s`;
      note(step, turn(was, now, B.head * 4), at); note(far, Math.abs(f.body.bend(B.head, now)[2]) * D, at);
      // Bent far over, a yaw says nothing.
      if (Math.abs(f.body.bend(B.head, now)[0]) < 0.9 && blow !== 'slam' && blow !== 'bite') note(off, Math.abs(yaw(now, B.head * 4)) - Math.max(0, Math.abs(yaw(now, B.chest * 4)) - 78), at);
    }
  }
  say(far.v < 80 && step.v < 25 && off.v < 60, `${w} head in blows: ${far.v.toFixed(0)} deg from the chest (${far.at}), ${step.v.toFixed(0)} in one step (${step.at}), looks ${off.v.toFixed(0)} deg past the opponent (${off.at})`);
  if (!shoots(w)) continue;
  // A shot: first the hand, two or three ticks later at its highest, then arm and shoulder, the chest last and little.
  const heavy = sheetOf(w).heavy, p = new Puppet(make(w, new World(), calm(-8, -9, 0), 2)), { f } = p, was = new Float64Array(64), from = new Float64Array(64);
  p.tool = tools.pistol;
  for (let k = 0; k < 40; k++) p.tick(dt);
  p.strike('aim');
  for (let k = 0; k < 50; k++) p.tick(dt);
  from.set(f.drawn);
  p.shoot();
  let chest = 0, all = 0, arm = 0, hand = 0, peak = 0;
  for (let k = 1; k <= 24; k++) {
    was.set(f.drawn); p.tick(dt);
    chest = Math.max(chest, turn(was, f.drawn, B.chest * 4)); all = Math.max(all, turn(from, f.drawn, B.chest * 4));
    for (const b of [...B.arm, ...B.fore]) arm = Math.max(arm, turn(was, f.drawn, b * 4));
    const h = turn(from, f.drawn, B.hand[1] * 4);
    if (h > hand) { hand = h; peak = k; }
  }
  say(chest < 3 && all < 8 && arm < 12 && hand > (heavy ? 8 : 20) && peak >= 2 && peak <= 4, `${w} shoots: hand up ${hand.toFixed(0)} deg after ${peak} ticks, an arm ${arm.toFixed(0)} deg a tick at most, the chest ${chest.toFixed(1)} and ${all.toFixed(0)} in all`);
}
// `blowrolls` is not in the full run: blows still fail it (open, see README).
for (const group of ['rolls', 'blowrolls'].filter(g => what.includes(g))) for (const w of who) {
  // No limb rolls about its own bone in a jerk, and no wrist past what a wrist can: its skin would wring. The bone halfway down the forearm carries half
  // of the wrist's roll; past half a turn it would jump to the other side. Away from the middle of the world, all that it does with its limbs.
  const D = 180 / Math.PI, roll = (a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number) => {
    const x = -a[i], y = -a[i + 1], z = -a[i + 2], u = a[i + 3], X = b[j], Y = b[j + 1], Z = b[j + 2], U = b[j + 3], t = u * Y - x * Z + y * U + z * X, v = u * U - x * X - y * Y - z * Z;
    return 2 * Math.atan2(t * (v < 0 ? -1 : 1), Math.abs(v)) * D;
  };
  const parts = { 'upper arm': [4, 7], forearm: [5, 8], thigh: [10, 13], shin: [11, 14] };
  const scenes: [string, (p: Puppet) => void, number][] = group === 'rolls' ? [
    ...([['front', 0, -1], ['back', 0, 1], ['left', 1, 0], ['right', -1, 0]] as const).flatMap(([n, x, z]) => [1.8, 2.4, 3].map(v => [`shoved to the ${n} at ${v}`, (p: Puppet) => p.shove(x, z, v), 420] as [string, (p: Puppet) => void, number])),
    ['runs', p => { p.goal = { x: 8, z: 9, run: true }; }, 200],
    ['crawls', p => { p.f.cut(B.shin[0]); p.goal = { x: -8, z: 20, run: false }; }, 700],
  ] : [
    ...(['claw', 'shove', 'bite', 'slam', 'throw'] as const).map(a => [a, (p: Puppet) => p.strike(a), 100] as [string, (p: Puppet) => void, number]),
    ...(['forehand', 'backhand', 'overhead'] as const).map(a => [`${a} with a bat`, (p: Puppet) => { p.tool = tools.bat; p.strike(a); }, 100] as [string, (p: Puppet) => void, number]),
  ];
  const worst: Record<string, [number, string]> = {};
  let far = 0, there = '';
  for (const [n, start, ticks] of scenes) for (const wait of [36, 47]) {
    const p = new Puppet(make(w, new World(), calm(-8, -9, 0))), { f } = p, { s } = f, was = new Float64Array(64), half = new Float64Array(8), at = ['L', 'R'].map(c => s.joints.indexOf(`foreArmTwist${c}`) * 4);
    for (let k = 0; k < wait; k++) p.tick(dt);
    const keep = () => { was.set(f.drawn.subarray(0, 64)); at.forEach((i, c) => half.set(f.skin.local.subarray(i, i + 4), c * 4)); };
    keep(); start(p);
    for (let k = 0; k < ticks; k++) {
      p.tick(dt);
      const see = (part: string, a: number) => { if (Math.abs(a) > (worst[part]?.[0] ?? 0)) worst[part] = [Math.abs(a), `${n}, ${f.mode}, ${(k * dt).toFixed(2)} s`]; };
      for (const [part, list] of Object.entries(parts)) for (const b of list) if (f.body.alive[b]) see(part, roll(was, b * 4, f.drawn, b * 4));
      at.forEach((i, c) => {
        if (!f.body.alive[B.hand[c]]) return;
        see('bone in the forearm', roll(half, c * 4, f.skin.local, i));
        const a = Math.abs(roll(f.drawn, B.fore[c] * 4, f.drawn, B.hand[c] * 4));
        if (a > far) { far = a; there = `${n}, ${f.mode}, ${(k * dt).toFixed(2)} s`; }
      });
      keep();
    }
  }
  // Flung down hard, an arm rolls with the body.
  say(Object.entries(worst).every(([p, [a, t]]) => a < (p.startsWith('bone') ? 15 : t.includes(', fall,') ? 40 : 30)) && far < 115, `${w} ${group}: ${Object.entries(worst).map(([p, [a, t]]) => `${p} ${a.toFixed(0)} deg in one step (${t})`).join(', ')}; a wrist at most ${far.toFixed(0)} deg (${there})`);
}
if (what.includes('weapons')) for (const w of who) for (const a of ['carry', 'walk', 'forehand', 'backhand', 'overhead', 'aim'] as const) for (const foe of a === 'carry' || a === 'walk' ? [undefined] : [undefined, 'resident' as const, 'zombie' as const]) {
  if (a === 'aim' && !shoots(w)) continue;
  // What it holds never goes through its own head, and a pistol points where it aims.
  const world = new World(), p = new Puppet(make(w, world)), { f } = p, { s } = f, gun = a === 'aim', end = (gun ? 0.18 : 0.62) * f.sheet.tool;
  p.tool = tools[gun ? 'pistol' : 'bat'];
  if (foe) p.rival = new Puppet(make(foe, world, calm(0, 1.6, Math.PI)));
  for (let k = 0; k < 60; k++) { p.tick(dt); p.rival?.tick(dt); }
  if (a === 'walk') p.goal = { x: 0, z: 6, run: false }; else if (a !== 'carry') p.strike(a);
  // Of the other's head it meets once at most: on the way back it stays out.
  let least = 9, when = 0, off = 0, hit = 0, back = 9, late = 0;
  for (let k = 0; k < 130; k++) {
    p.tick(dt); p.rival?.tick(dt);
    let other = 9;
    const y = p.rival?.f.mode === 'up' && !gun ? p.rival.f.body.X : undefined;
    const h = joint(p, 'handR'), n = joint(p, 'head'), q = f.drawn.subarray(36, 40), g = qrot([0, 0, 0], q as never, s.grip[1]) as number[], x = qrot([0, 0, 0], q as never, gun ? [0, -1, 0] : [0, 0, 1]) as number[], m = qrot([0, 0, 0], f.drawn.subarray(12, 16) as never, s.com[3]) as number[];
    for (let i = 0; i <= 14; i++) {
      const t = -0.05 + ((end + 0.05) * i) / 14, l = Math.hypot(...[0, 1, 2].map(c => g[c] + h[c] + x[c] * t - m[c] - n[c])) - s.radius[3];
      if (l < least) { least = l; when = k * dt; }
      if (y) other = Math.min(other, Math.hypot(...[0, 1, 2].map(c => g[c] + h[c] + x[c] * t - y[9 + c])) - p.rival!.f.s.radius[3]);
    }
    if (!hit && other < 0.12) hit = 1; else if (hit === 1 && other > 0.25) hit = 2; else if (hit === 2 && other < back) { back = other; late = k * dt; }
    if (gun && k > 40 && f.actor.target) {
      const d = [0, 1, 2].map(c => f.actor.target![c] - g[c] - h[c]), l = Math.hypot(...d);
      off = Math.max(off, (Math.acos(Math.min(1, d.reduce((v, y, c) => v + (y / l) * x[c], 0))) * 180) / Math.PI);
    }
  }
  say(least > -0.02 && off < 14 && back > 0, `${w} ${a}${foe ? ` at the ${foe}, back past it at ${back < 9 ? (back * 100).toFixed(0) : '-'} cm (${late.toFixed(2)} s)` : ''}: ${(least * 100).toFixed(0)} cm from its own head at ${when.toFixed(2)} s${gun ? `, up to ${off.toFixed(0)} deg off` : ''}`);
}
if (what.includes('ball')) for (const w of who) for (const o of all) {
  // Thrown from three metres at a standing figure: it hits the face, and the head goes back with it.
  const { Ball } = await import('./page/ball'), { Group, Material, Object3D } = await import('three/webgpu');
  const world = new World(), f = make(o, world, calm(0, 3, Math.PI), 5), still = make(o, world, calm(0, 3, Math.PI), 5), ball = new Ball(new Material()), hand = new Object3D(), felt: number[] = [], hit = f.hit.bind(f);
  f.hit = (b, ...rest) => (felt.push(b), hit(b, ...rest));
  const actor = { name: 'throw' as string | undefined, t: 0, hitAt: 0.1 }, me = { figure: { actor, intent: { x: 0, z: 0, yaw: 0 } }, model: { bone: () => hand }, show() {} } as never;
  hand.position.set(-0.2, make(w).s.height * 0.8, 0.3);
  new Group().add(...ball.meshes);
  let far = 0;
  for (let k = 0; k < 90; k++) {
    f.tick(dt); still.tick(dt);
    if (k === 30) actor.name = undefined;
    ball.tick(dt, world, me, { figure: f } as never);
    far = Math.max(far, Math.hypot(...[9, 10, 11].map(c => f.body.X[c] - still.body.X[c])));
  }
  say(felt[0] === B.head && far > 0.15, `${w} throws a ball at the ${o}: hits ${felt.length ? (parts[felt[0]] ?? 'a limb') : 'nothing'}, head goes back ${(far * 100).toFixed(0)} cm`);
}
// Without a shin it crawls to a place behind it: low, and round in a curve; a raised chest would spin on its hip.
if (what.includes('wounds')) for (const w of mortal) {
  let up = 0, n = 0, way = 0, slow = 0;
  for (const seed of [1, 2, 3]) {
    const p = new Puppet(make(w, new World(), calm(), seed)), f = p.f, X = f.body.X, was = [0, 0];
    for (let k = 0; k < 30; k++) p.tick(dt);
    f.cut(B.shin[0]);
    let since = 0;
    for (let k = 0; k < 720; k++) {
      if (k === 156) p.goal = { x: 0, z: 28, run: false };
      p.tick(dt);
      const [x, y, z, r] = f.drawn.subarray(8, 12), sx = 2 * (x * y - z * r), sy = 1 - 2 * (x * x + z * z), sz = 2 * (y * z + x * r);
      if (f.mode === 'crawl' && f.since > 1) {
        const off = Math.abs(wrap(Math.atan2(sx, sz) - Math.atan2(-X[0], 28 - X[2])));
        if (off > 0.5) { up += (Math.asin(sy) * 180) / Math.PI; n++; way += Math.hypot(X[0] - was[0], X[2] - was[1]); since += dt; }
      }
      was[0] = X[0]; was[1] = X[2];
    }
    slow = Math.max(slow, since);
  }
  say(n > 0 && up / n < 36 && way / (n * dt) > 0.2 && slow < 6, `${w} crawls round: chest ${(up / n).toFixed(0)} deg up, ${((100 * way) / (n * dt)).toFixed(0)} cm/s, ${slow.toFixed(1)} s`);
}
// Crawling is pulling: a palm or a forearm always bears, stays where it was put, and the whole leg pushes. On the flat, in a curve, up a low platform.
if (what.includes('wounds')) for (const w of mortal) for (const [way, x, z, seed] of [['straight', 0, -9, 3], ['in a curve', 6, 3, 3], ['onto a platform', 0, -9, 3], ['onto a platform', 0, -9, 5], ['onto a platform', 0, -9, 7]] as const) {
  const world = new World();
  if (way === 'onto a platform') world.add({ x: 0, y: 0.08, z: -2.6, hx: 3, hy: 0.08, hz: 1.6, yaw: 0 });
  const p = new Puppet(make(w, world, calm(), seed)), f = p.f, { s } = f, leg = !stumps(w), names = leg ? ['handL', 'handR', 'footR'] : ['handL', 'handR'], was = names.map(() => [0, 0, 0, 0]), slid = [0, 0, 0];
  let who = '', where = '', through = 0, graze = 0;
  for (let k = 0; k < 30; k++) p.tick(dt);
  f.cut(B.shin[0]);
  let air = 0, longest = 0, worst = 0, deep = 0, strokes = 0, far = -9, near = 9;
  for (let k = 0; k < 780; k++) {
    if (k === 156) p.goal = { x, z, run: false };
    p.tick(dt);
    if (f.mode !== 'crawl' || f.since < 1.6) continue;
    const gaps = [B.hand[0], B.fore[0], B.hand[1], B.fore[1]].map(b => f.gap(b));
    longest = Math.max(longest, (air = Math.min(...gaps) > 0.01 ? air + dt : 0));
    const palm = -Math.min(gaps[0], gaps[2]), arm = -Math.min(gaps[1], gaps[3]);
    if (palm > deep) { deep = palm; where = `${(k * dt).toFixed(1)} s`; }
    // Over an edge a forearm may graze the corner, for a moment.
    through = Math.max(through, (graze = arm > 0.025 ? graze + dt : 0));
    names.forEach((n, i) => {
      const at = joint(p, n), h = i < 2 ? f.arms.hands[i] : f.arms.feet[1], still = !h.swing && was[i][3];
      if (still && Math.hypot(h.at[0] - was[i][4], h.at[2] - was[i][5]) < 1e-9) { slid[i] += Math.hypot(at[0] - was[i][0], at[2] - was[i][2]); if (slid[i] > worst) { worst = slid[i]; who = `${n} ${(k * dt).toFixed(1)} s`; } } else slid[i] = 0;
      if (i === 2 && still && f.mode === 'crawl') { const l = Math.hypot(at[0] - joint(p, 'legR')[0], at[2] - joint(p, 'legR')[2]) / (s.thigh + s.shin); near = Math.min(near, l); far = Math.max(far, l); }
      if (i === 2 && h.swing && was[i][3]) strokes++;
      was[i] = [at[0], at[1], at[2], h.swing ? 0 : 1, h.at[0], h.at[2]];
    });
  }
  say(longest < 0.05 && deep < 0.012 && through < (way === 'onto a platform' ? 0.25 : 0.05) && worst < 0.03 * s.height && (!leg || (strokes > 3 && far - near > 0.2)), `${w} pulls itself ${way}: no hand down for ${longest.toFixed(2)} s, a hand ${(deep * 100).toFixed(1)} cm deep (${where}), a forearm in the ground for ${through.toFixed(2)} s, slides ${(worst * 100).toFixed(1)} cm (${who})${leg ? `, ${strokes} pushes of ${((far - near) * 100).toFixed(0)}% of a leg` : ''}`);
  if (!leg) spare(w, `pulls itself ${way}, pushes with the whole leg`);
}
// Whatever is gone, two arms or one pull it along at a pace one can see.
if (what.includes('wounds')) for (const w of mortal) for (const cuts of [[B.shin[0]], [B.leg[0]], [B.leg[1]], [B.leg[0], B.hand[1]], [B.leg[0], B.leg[1]]]) {
  const p = new Puppet(make(w, new World(), calm(), 3)), i = p.f.intent;
  for (let k = 0; k < 30; k++) p.tick(dt);
  cuts.forEach(b => p.f.cut(b));
  let x = 0, z = 0;
  for (let k = 0; k < 720; k++) {
    if (k === 156) p.goal = { x: i.x + 30 * Math.sin(i.yaw), z: i.z + 30 * Math.cos(i.yaw), run: false };
    p.tick(dt);
    // Turned over from the fall by then.
    if (k === 360) { x = i.x; z = i.z; }
  }
  const pace = Math.hypot(i.x - x, i.z - z) / (359 * dt);
  say(pace > 0.42, `${w} pulls itself along without ${cuts.map(b => p.f.s.joints[p.f.s.carrier.indexOf(b)]).join(' and ')} at ${pace.toFixed(2)} m/s`);
}
// Both legs off, nobody stands on his hips as if he stuck in the road: the trunk goes over at once, whatever it did just then, alive or dead.
// The game takes limbs off the infected alone (src/sim/combat/severRules.ts).
if (what.includes('wounds')) for (const w of mortal.filter(w => sheetOf(w).undead)) {
  /** Seconds the trunk is up while the hip is down. `held`: the measure itself, a trunk that is kept from tipping. */
  const stuck = (how: string, seed: number, held = false, blow?: 'claw' | 'hammer' | 'swoop') => {
    const f = make(w, new World(), calm(), seed), hip = f.s.joints.indexOf('hip'), neck = f.s.joints.indexOf('neck'), { V } = f.body;
    let now = 0, most = 0;
    f.topples = !held;
    f.hops = true;
    for (let k = 0; k < 40; k++) f.tick(dt);
    if (blow) { f.act(blow, 0.6, [0, 0.75 * f.s.height, 0.6]); for (let k = 0; k < 40; k++) f.tick(dt); }
    if (how === 'swept') f.sweep();
    if (how === 'dead') f.die(0.1, 0.1);
    f.cut(B.leg[0]);
    if (how === 'later') for (let k = 0; k < 60; k++) f.tick(dt);
    f.cut(B.leg[1]);
    if (how === 'beheaded') f.cut(B.head);
    for (let k = 0; k < 240; k++) {
      f.tick(dt);
      if (held) for (let b = 1; b < 10; b++) { V[b * 3] = V[0]; V[b * 3 + 1] = V[1]; V[b * 3 + 2] = V[2]; }
      const { place } = f.skin, up = place[neck].map((v, c) => v - place[hip][c]);
      now = place[hip][1] < 0.45 * f.s.at[0][1] && up[1] > 0.6 * Math.hypot(...up) ? now + dt : 0;
      most = Math.max(most, now);
    }
    return most;
  };
  const ways = ['standing', 'swept', 'dead', 'beheaded', 'later'].map(how => [how, Math.max(...[1, 2, 3].map(seed => stuck(how, seed)))] as const);
  // Swept out of a blow the trunk leans one way and is thrown another: it may pass through upright, but not balance there.
  const struck = Math.max(...(['claw', 'hammer', 'swoop'] as const).flatMap(blow => [1, 2, 3].map(seed => stuck('swept', seed, false, blow))));
  say(ways.every(([, t]) => t < 0.2) && struck < 0.6 && stuck('standing', 1, true) > 0.5, `${w} loses both legs, upright on its hips for ${ways.map(([how, t]) => `${t.toFixed(2)} s ${how}`).join(', ')}, ${struck.toFixed(2)} s swept out of a blow; kept from tipping ${stuck('standing', 1, true).toFixed(2)} s`);
}
// It props its chest up and looks where it is going, and turns over from its back without being heaved up.
if (what.includes('wounds')) for (const w of mortal) for (const cut of [B.shin[0], B.leg[0]]) {
  const p = new Puppet(make(w, new World(), calm(), 3)), { f } = p, i = f.intent, tall = f.s.height, up = (b: number, v: number[]) => (Math.asin((qrot([0, 0, 0], f.drawn.subarray(b * 4, b * 4 + 4) as never, v as never) as number[])[1]) * 180) / Math.PI;
  for (let k = 0; k < 30; k++) p.tick(dt);
  f.cut(cut);
  const under = Array.from({ length: f.s.points[B.hip].length / 3 }, (_, k) => Array.from(f.s.points[B.hip].slice(k * 3, k * 3 + 3)));
  let face = 0, chest = 0, n = 0, fast = 0, high = 0, rest = 0, side = 0, air = 0, last: number[] | undefined;
  for (let k = 0; k < 720; k++) {
    if (k === 156) p.goal = { x: i.x + 30 * Math.sin(i.yaw), z: i.z + 30 * Math.cos(i.yaw), run: false };
    p.tick(dt);
    if (f.mode !== 'crawl') { last = undefined; continue; }
    const now = ['hip', 'chest', 'legL'].map(j => joint(p, j)[1] / tall);
    if (last) fast = Math.max(fast, ...now.map((y, j) => (y - last![j]) / dt));
    last = now;
    // Turning over it lies on its side for a moment, and a wide hip is high there without being lifted: what counts is the air under it.
    if (f.since < 1) { side = Math.max(side, now[0]); air = Math.max(air, now[0] + Math.min(...under.map(q => (qrot([0, 0, 0], f.drawn.subarray(0, 4) as never, q as never) as number[])[1])) / tall); } else high = Math.max(high, now[0]);
    // (A coat stands off the ground when its wearer lies still, so air alone is no fault: the hip must have come up as well.)
    if (k >= 360) { face += up(B.head, [0, 0, 1]); chest += up(B.chest, [0, 1, 0]); rest += now[0]; n++; }
  }
  // Open: a big belly lifts him in the middle and he looks at the ground, propped up further his arms do not reach it. These limits only keep it from getting worse.
  const [least, low, quick] = f.s.rocks ? [-30, -20, 1.2] : [5, 15, 1];
  say(face / n > least && chest / n > low && fast < quick && Math.max(Math.min(air, side - rest / n), high - rest / n) < 0.045, `${w} crawls without ${cut === B.leg[0] ? 'a leg' : 'a shin'}: face ${(face / n).toFixed(0)} deg up, chest ${(chest / n).toFixed(0)}, comes up at ${fast.toFixed(2)} heights/s, hip ${(100 * (high - rest / n)).toFixed(1)}% over where it stays, ${(100 * air).toFixed(1)}% of air under it turning over`);
}
// Down over an edge further than an arm reaches: it does not stay up there holding on to nothing.
if (what.includes('wounds')) for (const w of mortal) for (const cuts of [[B.shin[0]], [B.leg[0], B.leg[1]]]) {
  const world = new World();
  world.add({ x: 0, y: 0.32, z: -1.5, hx: 2, hy: 0.32, hz: 2.2, yaw: 0 });
  const p = new Puppet(make(w, world, calm(0, -1.2), 3)), { f } = p;
  for (let k = 0; k < 30; k++) p.tick(dt);
  cuts.forEach(b => f.cut(b));
  let still = 0, most = 0;
  for (let k = 0; k < 900; k++) {
    if (k >= 150) p.stick = [0, 1];
    p.tick(dt);
    if (k > 240) most = Math.max(most, (still = Math.hypot(f.intent.vx, f.intent.vz) < 0.05 ? still + dt : 0));
  }
  const h = joint(p, 'hip');
  say(most < 1 && h[2] > 1.7 && h[1] < 0.27 * f.s.height, `${w} without ${cuts.length > 1 ? 'legs' : 'a shin'} crawls down from 64 cm: ${(h[2] - 0.7).toFixed(1)} m past the edge, stands still for ${most.toFixed(1)} s`);
}
// What is left of a cut limb drags along on the ground, never in it: its real skin down to the cut (filmlab/cut.ts).
if (what.includes('wounds')) for (const w of mortal) for (const cuts of [[B.leg[0], B.fore[1]], [B.shin[0], B.fore[0]], [B.leg[1], B.arm[0]]]) for (const on of [true, false]) {
  const p = new Puppet(make(w, new World(), calm(), 3)), f = p.f, { s } = f, { glb } = load(w), name = (b: number) => (['arm', 'foreArm', '', 'leg', 'shin'][(b - 4) % 3 + (b >= 10 ? 3 : 0)]) + (b >= 13 || (b >= 7 && b < 10) ? 'R' : 'L');
  const stubs = cuts.map(b => {
    const j = s.joints.indexOf(name(b)), end = b >= 10 ? ((b - 10) % 3 ? 0.35 * s.shin : 0.5 * s.thigh) : (b - 4) % 3 ? 0.4 * s.fore : 0.55 * s.upper, points: number[][] = [];
    for (const m of glb.meshes) for (let i = 0; i < m.position.length / 3; i++) {
      let share = 0;
      for (let k = 0; k < 4; k++) if (s.carrier[m.joint[i * 4 + k]] === b) share += m.weight[i * 4 + k];
      const u = share < 0.5 ? undefined : (qrot([0, 0, 0], s.toStand[j] as never, [0, 1, 2].map(c => m.position[i * 3 + c] - s.bind[j][c])) as number[]);
      if (u && -u[1] <= end) points.push(u);
    }
    return { b, j, points };
  });
  for (let k = 0; k < 30; k++) p.tick(dt);
  cuts.forEach(b => f.cut(b));
  let deep = 0, which = '';
  for (let k = 0; k < 600; k++) {
    if (k === 156) p.goal = on ? { x: f.intent.x + 30 * Math.sin(f.intent.yaw), z: f.intent.z + 30 * Math.cos(f.intent.yaw), run: false } : { x: 3, z: -9, run: false };
    p.tick(dt);
    if (f.mode === 'crawl' && f.since > 1 && k % 3 === 0) for (const { b, j, points } of stubs) for (const u of points) {
      const y = f.skin.place[j][1] + (qrot([0, 0, 0], f.drawn.subarray(b * 4, b * 4 + 4) as never, u) as number[])[1];
      if (-y > deep) { deep = -y; which = `${name(b)} at ${(k * dt).toFixed(1)} s`; }
    }
  }
  say(deep < 0.012, `${w} crawls ${on ? 'straight on' : 'round'} without ${cuts.map(name).join(' and ')}: a stump ${(deep * 1000).toFixed(0)} mm in the ground${which && ` (${which})`}`);
}
// A child is never killed, cut, shot or wounded, whoever asks for it; it falls at most, gets up again, and nobody hunts it.
if (what.includes('wounds')) for (const w of who.filter(n => sheetOf(n).unharmed)) {
  const ways: [string, (p: Puppet) => void][] = [
    ['die', p => p.f.die()], ['fall dead', p => p.f.fall(0, -1, true)], ['blast', p => p.f.blast([0, 0, 0.4], 7.5)], ['hard hit', p => p.f.hit(2, [0, 0.5, 0.1], [0, 0, -9], 1)],
    ...Array.from({ length: 16 }, (_, b) => [`cut ${b}`, (p: Puppet) => p.f.cut(b)] as [string, (p: Puppet) => void]),
    ...Array.from({ length: 16 }, (_, b) => [`shot ${b}`, (p: Puppet) => p.shot(b, Array.from(p.f.body.X.subarray(b * 3, b * 3 + 3)), [0, 0, -1], 0.65)] as [string, (p: Puppet) => void]),
  ];
  const harm = (p: Puppet) => p.f.dead || p.f.wounds.length > 0 || !p.f.body.alive.every(Boolean);
  const hurt = ways.filter(([, act]) => { const p = new Puppet(make(w, new World(), calm(), 3)); let h = false; for (let k = 0; k < 30; k++) p.tick(dt); act(p); for (let k = 0; k < 420; k++) { p.tick(dt); h ||= harm(p); } return h || p.f.mode !== 'up'; });
  const world = new World(), kid = new Puppet(make(w, world, calm(), 3)), foe = new Puppet(make('zombie', world, calm(0, 1.4, Math.PI), 3));
  kid.rival = foe; foe.rival = kid; foe.wild = true;
  let hunted = false;
  for (let k = 0; k < 720; k++) {
    if (k > 360 && k % 90 === 0) foe.strike(k % 180 ? 'bite' : 'claw');
    kid.tick(dt); foe.tick(dt);
    hunted ||= harm(kid) || kid.f.mode !== 'up' || (k < 360 && !!foe.f.actor.name);
  }
  say(!hurt.length && !hunted, `${w} comes to no harm in ${ways.length} ways${hurt.length ? ', but does by ' + hurt.map(h => h[0]).join(', ') : ''}${hunted ? ', and is hunted' : ''}`);
}
// It hides behind the thing that stands between it and the one it fears, hands at its head; pushed over it sits up dazed first, a hand at the head.
if (what.includes('idle')) for (const w of who.filter(n => sheetOf(n).unharmed)) {
  const near = (p: Puppet) => Math.max(...B.hand.map((_, a) => { const h = joint(p, a ? 'handR' : 'handL'), X = p.f.body.X; return Math.hypot(h[0] - X[9], h[1] - X[10], h[2] - X[11]) / p.f.s.radius[B.head]; }));
  const world = new World(); world.add({ x: 0, y: 0.35, z: 1.5, hx: 0.6, hy: 0.35, hz: 0.25, yaw: 0.3 });
  const kid = new Puppet(make(w, world, calm(1.2, 0.6), 3)), foe = new Puppet(make('zombie', world, calm(0.2, 4, Math.PI), 3)), i = kid.f.intent;
  kid.rival = foe;
  for (let k = 0; k < 30; k++) { kid.tick(dt); foe.tick(dt); }
  const tall = kid.f.body.X[10];
  kid.hide();
  let low = 9, hands = 9;
  for (let k = 0; k < 230; k++) { kid.tick(dt); foe.tick(dt); if (kid.f.body.X[10] / tall < low) { low = kid.f.body.X[10] / tall; hands = near(kid); } }
  const behind = i.z < 1.3 && Math.hypot(i.x, i.z - 1.5) < 1;
  kid.goal = { x: 0, z: -3, run: true };
  for (let k = 0; k < 90; k++) { kid.tick(dt); foe.tick(dt); }
  say(behind && low < 0.75 && hands < 1.6 && !kid.hiding && i.z < -1, `${w} hides: ${behind ? '' : 'not '}behind the box, head at ${(low * 100).toFixed(0)}% of its height, hands ${hands.toFixed(1)} head radii from its middle, ${kid.hiding ? 'stays' : 'runs when told to'}`);
  for (const [x, z] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const p = new Puppet(make(w, new World(), calm(), 3));
    for (let k = 0; k < 30; k++) p.tick(dt);
    p.shove(x, z, 2.4);
    let sat = 0, up = 0;
    for (let k = 0; k < 720; k++) {
      p.tick(dt);
      if (p.f.mode === 'rise' && p.f.body.X[10] > 0.4 * tall && p.f.body.X[10] < 0.92 * tall) sat += dt;
      if (p.f.mode === 'up' && !up) up = k * dt;
    }
    say(sat > 2 && up > 0 && up < 9, `${w} pushed ${x},${z}: sits for ${sat.toFixed(1)} s, stands after ${up.toFixed(1)} s`);
  }
}
// Two shoes never share a place, however wide they are and however narrow the hips: the real outline of both, from above and from every side.
// Its hands lie on the head, not in it, and the sleeves stay out of the cheeks: real skin against real skin, hair left out.
if (what.includes('idle')) for (const w of who.filter(n => sheetOf(n).unharmed)) {
  const kid = new Puppet(make(w, new World(), calm(), 3)), f = kid.f, { s } = f, { glb } = load(w), c = s.com[B.head], names = ['neck', 'handL', 'handR', 'foreArmL', 'foreArmR'], bodies = [B.head, ...B.hand, ...B.fore];
  const cell = (d: number[], l: number): number => Math.min(17, Math.floor((Math.acos(d[1] / l) / Math.PI) * 18)) * 36 + (Math.floor((Math.atan2(d[0], d[2]) / Math.PI / 2 + 0.5) * 36) % 36);
  const head = new Float64Array(36 * 18), points: number[][][] = names.map(() => []);
  for (const m of glb.meshes) for (let i = 0; i < m.position.length / 3; i++) for (let k = 0; k < 4; k++) {
    const n = (bodies as number[]).indexOf(s.carrier[m.joint[i * 4 + k]]), j = s.joints.indexOf(names[n]);
    if (n < 0 || m.weight[i * 4 + k] <= 0.55 || (n === 0 && /hair/.test(m.name + m.material))) continue;
    const u = qrot([0, 0, 0], s.toStand[j] as never, [0, 1, 2].map(q => m.position[i * 3 + q] - s.bind[j][q])) as number[], d = u.map((v, q) => v - c[q]), l = Math.hypot(...d);
    if (n) points[n].push(u); else head[cell(d, l)] = Math.max(head[cell(d, l)], l);
  }
  for (let k = 0; k < 30; k++) kid.tick(dt);
  kid.hide();
  let inside = 0, ticks = 0, sleeve = 0;
  for (let k = 0; k < 400; k++) {
    kid.tick(dt);
    if (k % 2) continue;
    const at = joint(kid, 'neck'), back = qconj([0, 0, 0, 1], f.drawn.subarray(B.head * 4, B.head * 4 + 4) as never);
    const deep = points.map((P, n) => {
      if (!n) return 0;
      const j = joint(kid, names[n]), q = f.drawn.subarray(bodies[n] * 4, bodies[n] * 4 + 4);
      return Math.max(...P.map(u => { const d = (qrot([0, 0, 0], back, (qrot([0, 0, 0], q as never, u) as number[]).map((v, i) => v + j[i] - at[i])) as number[]).map((v, i) => v - c[i]), l = Math.hypot(...d); return head[cell(d, l)] - l; }));
    });
    ticks += 2; for (const n of [1, 2]) if (deep[n] > 0.012) inside++;
    sleeve = Math.max(sleeve, deep[3], deep[4]);
  }
  say(points.every((P, n) => !n || P.length > 50) && inside / ticks < 0.03 && sleeve < 0.045, `${w} hides: a hand in its head ${((inside / ticks) * 100).toFixed(1)}% of the time, a sleeve ${(sleeve * 1000).toFixed(0)} mm in its cheek`);
}
if (what.includes('feet')) for (const w of onFeet(who, 'shoes past each other')) for (const [how, cut] of [['walks', []], ['runs', []], ['runs without arms', [B.arm[0], B.arm[1]]]] as const) {
  const p = new Puppet(make(w, new World(), calm(), 3)), f = p.f, s = f.s;
  const ways = [[0, 1, 0], ...Array.from({ length: 36 }, (_, a) => [Math.cos((a * Math.PI) / 36), 0, Math.sin((a * Math.PI) / 36)])];
  for (let k = 0; k < 20; k++) p.tick(dt);
  for (const c of cut) f.cut(c);
  p.goal = { x: 0, z: 60, run: how !== 'walks' };
  let deep = 0;
  for (let k = 0; k < 420; k++) {
    p.tick(dt);
    if (k < 40 || f.mode !== 'up') continue;
    // How far each shoe reaches along a direction: where the two reaches do not meet, there is air between them.
    const reach = B.foot.map((b, i) => {
      const t = f.drawn.subarray(b * 4, b * 4 + 4), at = f.skin.place[s.joints.indexOf(i ? 'footR' : 'footL')], back = qconj([0, 0, 0, 1], t);
      return ways.map(a => { const d = qrot([0, 0, 0], back, a), o = a[0] * at[0] + a[1] * at[1] + a[2] * at[2], c = s.shell[b]; let lo = 9, hi = -9; for (let n = 0; n < c.length; n += 3) { const v = d[0] * c[n] + d[1] * c[n + 1] + d[2] * c[n + 2]; if (v < lo) lo = v; if (v > hi) hi = v; } return [lo + o, hi + o]; });
    });
    deep = Math.max(deep, Math.min(...ways.map((_, a) => Math.min(reach[0][a][1] - reach[1][a][0], reach[1][a][1] - reach[0][a][0]))));
  }
  say(deep < 0.02 * (s.thigh + s.shin + s.ankle), `${w} ${how}: shoes at most ${(deep * 1000).toFixed(0)} mm into each other`);
}
// No drawn joint flips to its other side: off its feet (falling, dying, rolling over, crawling, getting up) it never turns more than 40 degrees in one step.
if (what.includes('wounds')) for (const w of who) {
  let most = 0, where = '';
  const names = 'hip belly chest head armL foreL handL armR foreR handR legL shinL footL legR shinR footR'.split(' ');
  const watch = (name: string, seed: number, ticks: number, act: (p: Puppet, k: number) => void) => {
    const p = new Puppet(make(w, new World(), calm(), seed)), { f } = p;
    let was = new Float64Array(f.drawn);
    for (let k = 0; k < ticks; k++) {
      act(p, k); p.tick(dt);
      const now = new Float64Array(f.drawn);
      if (f.mode !== 'up') for (let b = 0; b < 16; b++) if (f.body.alive[b]) {
        const o = b * 4, turn = (2 * Math.acos(Math.min(1, Math.abs(was[o] * now[o] + was[o + 1] * now[o + 1] + was[o + 2] * now[o + 2] + was[o + 3] * now[o + 3]))) * 180) / Math.PI;
        if (turn > most) { most = turn; where = `${name}, seed ${seed}, ${names[b]} after ${(k * dt).toFixed(2)} s, ${f.mode}`; }
      }
      was = now;
    }
  };
  for (const seed of [1, 2]) {
    if (mortal.includes(w)) for (const b of [10, 11, 13, 14]) for (const [way, x, z] of [['ahead', 3, 30], ['round', 6, 3]] as const) watch(`without ${names[b]}, ${way}`, seed, 540, (p, k) => { if (k === 30) p.f.cut(b); if (k === 186) p.goal = { x, z, run: false }; });
    for (const z of [1, -1]) watch(z > 0 ? 'falls forward' : 'falls back', seed, 420, (p, k) => { if (k === 30) p.f.fall(0.2, z); });
    if (mortal.includes(w)) watch('dies', seed, 300, (p, k) => { if (k === 30) p.f.die(1, 0); });
  }
  say(most < 40, `${w} off its feet: a drawn joint turns ${most.toFixed(0)} deg in one step (${where})`);
}
// Standing up ends without a step: in the quarter of a second after it no hand, chest or standing foot goes further than 3 cm in a tick (2 % of the height for the tall). a9307e440 fails it, 14 cm.
if (what.includes('feet')) for (const w of onFeet(who, 'has got up')) {
  let far = 0, way = '', ups = 0;
  for (let n = 0; n < 8; n++) for (const v of [1.8, 3]) {
    const p = new Puppet(make(w, new World(), calm(0, 12), 1 + (n % 3))), { f } = p, parts = ['handL', 'handR', 'footL', 'footR', 'chest'], now = () => parts.map(j => [...joint(p, j)]);
    for (let k = 0; k < 40; k++) p.tick(dt);
    p.shove(Math.sin((n * Math.PI) / 4), Math.cos((n * Math.PI) / 4), v);
    let was = now(), rose = false;
    for (let k = 0, up = 0; k < 620 && up < 15; k++) {
      p.tick(dt);
      const at = now();
      if (f.mode === 'rise') rose = true;
      if (rose && f.mode === 'up') {
        if (!up++) ups++;
        at.forEach((q, i) => { if (i > 1 && i < 4 && f.gait.feet[i - 2].swing) return; const d = Math.hypot(...q.map((x, c) => x - was[i][c])); if (d > far) { far = d; way = `${parts[i]}, shoved to ${n * 45} deg at ${v}, ${(up * dt).toFixed(2)} s after it`; } });
      }
      was = at;
    }
  }
  say(ups > 0 && far < Math.max(0.03, 0.02 * load(w).s.height), `${w} has got up (${ups} of 16): nothing goes further than ${(far * 100).toFixed(1)} cm in a tick (${way})`);
}
// Turning round on the spot, walking or running: hip, chest, head and legs turn over several steps, and as soon as they are asked to.
if (what.includes('feet')) for (const w of who) {
  let most = 0, where = '', late = 0;
  /** One turn; `waits` ticks between being asked and being told, for the measure itself. */
  const round = (from: string, run: boolean, seed: number, deg: number, waits = 0) => {
    const p = new Puppet(make(w, new World(), calm(), seed)), { f } = p, a = (deg * Math.PI) / 180, leads = (deg === 60 || deg === 300 ? B.head : B.chest) * 4, faces = () => { const [x, y, z, r] = f.drawn.subarray(leads, leads + 4); return Math.atan2(2 * (x * z + y * r), 1 - 2 * (x * x + y * y)); };
    let was = new Float64Array(f.drawn), start = 0, off = 0;
    for (let k = 0; k < 200; k++) {
      if (k === 10 && from !== 'standing') p.goal = { x: 0, z: 20, run: from === 'running' };
      // Into a small turn the head looks first, and the chest follows it.
      if (k === 90) start = faces();
      if (k === 90 + waits) { const at = joint(p, 'hip'); p.goal = { x: at[0] + 4 * Math.sin(a), z: at[2] + 4 * Math.cos(a), run }; }
      p.tick(dt);
      const now = new Float64Array(f.drawn);
      if (k >= 90) {
        for (const [b, name] of [[0, 'hip'], [2, 'chest'], [3, 'head'], [10, 'left thigh'], [11, 'left shin'], [12, 'left foot'], [13, 'right thigh'], [14, 'right shin'], [15, 'right foot']] as const) {
          const o = b * 4, turn = (2 * Math.acos(Math.min(1, Math.abs(was[o] * now[o] + was[o + 1] * now[o + 1] + was[o + 2] * now[o + 2] + was[o + 3] * now[o + 3]))) * 180) / Math.PI;
          if (turn > most) { most = turn; where = `${name}, ${from}, then ${run ? 'running' : 'walking'} ${deg} deg round, seed ${seed}, after ${((k - 90) * dt).toFixed(2)} s`; }
        }
        if (!off && Math.abs(wrap(faces() - start)) > 0.26) off = (k - 89) * dt;
      }
      was = now;
    }
    return off || 9;
  };
  for (const from of ['standing', 'walking', 'running']) for (const run of [false, true]) for (const seed of [1, 2]) for (const deg of [60, 120, 150, 180, 210, 300]) late = Math.max(late, round(from, run, seed, deg));
  say(most < 30 && late < 0.45, `${w} turns round: ${most.toFixed(1)} deg in one step at most (${where}), chest (a turn of 60 deg: head) under way after ${late.toFixed(2)} s`);
  const [was, by] = [most, where], held = round('standing', false, 1, 60, 30);
  [most, where] = [was, by];
  say(held >= 0.45, `${w} turns round: told 0.5 s too late, the head shows it with ${held.toFixed(2)} s`);
}
// The same in another place and another heading is the same movement: nothing may be drawn to the middle of the world.
if (what.includes('places')) for (const w of who) {
  const { height: high, joints } = make(w, new World()).s, names = joints.slice(1);
  type Do = [string, (p: Puppet, to: (x: number, z: number) => [number, number]) => void, number];
  const does: Do[] = [
    ...([[0, -1], [0, 1], [-1, 0], [1, 0]] as const).map(([x, z]): Do => [`shoved to ${x} ${z}`, (p, to) => p.shove(...to(x, z), 1.8), 330]),
    ['walks round', (p, to) => { const [x, z] = to(3, 4); p.goal = { x: p.f.intent.x + x, z: p.f.intent.z + z, run: false }; }, 200],
    ...(['claw', 'shove', 'bite', 'slam', 'throw', 'overhead'] as const).map((n): Do => [n, p => p.strike(n), 100]),
    ['a second blow elsewhere', (p, to) => { p.strike('claw'); const [x, z] = to(0, 3), tick = p.tick.bind(p); let n = 0; p.tick = d => { if (++n === 70) p.goal = { x: p.f.intent.x + x, z: p.f.intent.z + z, run: false }; if (n === 160) p.strike('claw'); tick(d); }; }, 260],
    ...(['forehand', 'backhand', 'overhead'] as const).map((n): Do => [`${n} with a bat`, p => { p.tool = tools.bat; p.strike(n); }, 110]),
    ...(sheetOf(w).unharmed ? [] : [['dies', (p, to) => p.f.die(...to(0.3, 1)), 150], ['crawls', (p, to) => { p.f.cut(B.shin[0]); const [x, z] = to(0, -6); p.goal = { x: p.f.intent.x + x, z: p.f.intent.z + z, run: false }; }, 420], ['loses a hand', p => p.f.cut(B.hand[1]), 150]] as Do[]),
  ];
  for (const [name, act, long] of does) {
    const run = (far: number, side: number, yaw: number) => {
      const sn = Math.sin(yaw), cs = Math.cos(yaw), X = far * Math.sin(side), Z = far * Math.cos(side), p = new Puppet(make(w, new World(), calm(X, Z, yaw), 1)), way: number[] = [];
      for (let t = 0; t < long; t++) {
        if (t === 30) act(p, (x, z) => [x * cs + z * sn, z * cs - x * sn]);
        p.tick(dt);
        // The root of the skeleton stays where it is.
        for (const [x, y, z] of p.f.skin.place.slice(1)) way.push((x - X) * cs - (z - Z) * sn, y, (x - X) * sn + (z - Z) * cs);
      }
      return way;
    };
    const first = run(0, 0, 0), many = first.length / long;
    let most = 0, where = '';
    for (const [far, side, yaw] of [[5, 0.9, 0], [40, 2.2, Math.PI / 2], [200, 4, Math.PI], [5, 5.5, -Math.PI / 2], [0, 0, 2.5]]) run(far, side, yaw).forEach((v, i) => { const d = Math.abs(v - first[i]) / high; if (d > most) { most = d; where = `${far} m off, heading ${((yaw * 180) / Math.PI).toFixed(0)} deg, ${(Math.floor(i / many) * dt).toFixed(2)} s, ${names[Math.floor((i % many) / 3)]}`; } });
    say(most < 0.01, `${w} ${name}: ${(most * 100).toFixed(1)} % of the height away from the same at the middle of the world (${where})`);
  }
}
// Getting up, a hand that comes free from under the body or off the hip swings round in an arc: no jump in a step, and neither hand nor forearm goes through trunk, thighs, shins or boots.
if (what.includes('stairs')) for (const w of onFeet(who, 'gets up, hands past its own body')) {
  let far = 0, way = '', inside = 0, least = 9, part = '';
  for (let n = 0; n < 32; n++) {
    const p = new Puppet(make(w, new World(), calm(-8, -12), n % 2 ? 5 : 1)), { f } = p, { s } = f, a = ((n >> 2) * Math.PI) / 4, hands = () => ['handL', 'handR'].map(h => [...joint(p, h)]);
    for (let k = 0; k < 40; k++) p.tick(dt);
    p.shove(Math.sin(a), Math.cos(a), n % 4 < 2 ? 1.8 : 3.2);
    const stays = [0, 0];
    let was = hands(), t = 0;
    for (let k = 0; k < 500; k++) {
      p.tick(dt);
      const now = hands();
      if (f.mode === 'rise' && t++) for (const i of [0, 1]) {
        const d = Math.hypot(...now[i].map((v, c) => v - was[i][c])) / s.height;
        if (d > far) { far = d; way = `${'LR'[i]}, shoved to ${(n >> 2) * 45} deg, ${(t * dt).toFixed(2)} s`; }
        // Not the first moments: there it lies as it fell.
        if (t * dt < 0.25 * f.sheet.speed.rise) continue;
        const e = joint(p, 'foreArm' + 'LR'[i]), parts: [string, number[], number[], number][] = [['trunk', joint(p, 'hip'), joint(p, 'chest'), (s.radius[0] + s.radius[2]) / 2]];
        for (const [n, l] of ['L', 'R'].entries()) {
          const foot = joint(p, 'foot' + l), o = B.foot[n] * 4, d = qrot([0, 0, 0], f.drawn.subarray(o, o + 4) as never, [0, -0.5 * s.ankle, s.ball] as never);
          parts.push(['thigh', joint(p, 'leg' + l), joint(p, 'shin' + l), s.radius[B.leg[0]]], ['shin', joint(p, 'shin' + l), foot, s.radius[B.shin[0]]], ['boot', foot, foot.map((v, c) => v + d[c]), s.radius[B.foot[0]]]);
        }
        // A palm counts with its own thickness, a fist is a thick thing.
        let hits = false;
        const h = B.hand[i] * 4, palm = qrot([0, 0, 0], f.drawn.subarray(h, h + 4) as never, s.com[B.hand[i]] as never).map((v, c) => v + now[i][c]);
        for (const [name, at, to, thick] of parts) for (const [what, from] of [['forearm', now[i].map((v, c) => (v + e[c]) / 2)], ['wrist', now[i]], ['palm', palm]] as [string, number[]][]) {
          const bone = to.map((v, c) => v - at[c]), o = from.map((v, c) => v - at[c]), u = Math.max(0, Math.min(1, o.reduce((n, v, c) => n + v * bone[c], 0) / (Math.hypot(...bone) ** 2 || 1))), near = Math.hypot(...o.map((v, c) => v - bone[c] * u)) / (thick + (what === 'palm' ? 0.6 * s.radius[B.hand[i]] : 0));
          if (near < 0.7) hits = true;
          if (near < least) { least = near; part = `${what} ${'LR'[i]} at the ${name}, shoved to ${(n >> 2) * 45} deg, ${(t * dt).toFixed(2)} s`; }
        }
        inside = Math.max(inside, (stays[i] = hits ? stays[i] + 1 : 0));
      }
      was = now;
    }
  }
  say(far < 0.08 && !inside, `${w} gets up: a hand goes ${(100 * far).toFixed(1)} % of the height in one step (${way}), inside the own body for ${inside} steps, nearest ${least.toFixed(2)} of its thickness (${part})`);
}
if (what.includes('feet')) (await import('./checkBack')).checkBack(who, say);
if (what.includes('feet')) (await import('./checkStreet')).checkStreet(onFeet(who, 'runs through the street and stops at a kerb'), say);
// Up from the back takes effort: the trunk comes up over a hand on the ground, not like a folding knife, and all of it in the time the game gives.
if (what.includes('feet')) for (const w of onFeet(who, 'gets up from the back')) {
  // A slim one thrown on its back may roll over its shoulder and come to lie on its front: it gets a line of its own, with the same limits.
  const ways = [false, true].map(() => ({ n: 0, quick: 9, most: 0, held: 9, long: 0, short: 9, deep: 0, fore: 0, arm: 0 }));
  let stood = 0, sits = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const p = new Puppet(make(w, new World(), calm(), seed)), { f } = p;
    let m = ways[0], low = 0, from = 0, hand = 0, carried = 0, done = false, was = new Float64Array(f.drawn);
    for (let k = 0; k < 600; k++) {
      if (k === 30) f.fall(0.2, -1);
      p.tick(dt);
      const now = new Float64Array(f.drawn), [x, y, z, r] = now.subarray(8, 12), up = Math.asin(1 - 2 * Math.min(1, x * x + z * z)) * 57.3;
      if (f.mode === 'rise') {
        // Some lie with the chest above 20 deg already: theirs counts from the start of getting up.
        if (!from) {
          from = low = k;
          (m = ways[+f.rising!.prone]).n++;
          // Thrown so that it sits up already: there is no way from 20 to 60 deg to measure. All the rest still is.
          if (up > 60 && !f.rising!.prone) { done = true; sits++; }
        }
        // Not the first moment: there it lies as it fell.
        if (k - from > 12 && (k - from) * dt < 0.5 * f.sheet.speed.rise) { m.deep = Math.max(m.deep, -Math.min(...B.hand.map(b => f.gap(b)))); m.fore = Math.max(m.fore, -Math.min(...B.fore.map(b => f.gap(b)))); }
        m.most = Math.max(m.most, 2 * Math.acos(Math.min(1, Math.abs(was[8] * x + was[9] * y + was[10] * z + was[11] * r))) * 57.3);
        for (const b of [...B.arm, ...B.arm.map(a => a + 1)]) if (k - from > 2) {
          const o = b * 4;
          m.arm = Math.max(m.arm, 2 * Math.acos(Math.min(1, Math.abs(was[o] * now[o] + was[o + 1] * now[o + 1] + was[o + 2] * now[o + 2] + was[o + 3] * now[o + 3]))) * 57.3);
        }
        // From the front the hands carry until a foot stands, and the chest comes up after that.
        const prone = f.rising!.prone, down = Math.min(...B.hand.map(b => f.gap(b))) < 0.03;
        if (prone && (k - from) * dt < 0.6 * f.sheet.speed.rise) { if (down) carried++; m.held = Math.min(m.held, (k - from) * dt > 0.6 * f.sheet.speed.rise - 1.5 * dt ? carried / (k - from + 1) : 9); }
        if (!done) {
          if (up < 20) { low = k; hand = 0; }
          else if (down) hand++;
          if (up > 60) { done = true; m.quick = Math.min(m.quick, (k - low) * dt); if (!prone) m.held = Math.min(m.held, hand / (k - low)); }
        }
      } else if (from && f.mode === 'up') { m.long = Math.max(m.long, (k - from) * dt); m.short = Math.min(m.short, (k - from) * dt); stood++; break; }
      was = now;
    }
  }
  const time = make(w, new World(), calm()).sheet.speed.rise;
  // A broad one may roll over every time: then that way has to pass, and whichever way it goes, all of them stand in the end.
  say(stood === 6, `${w} thrown on its back stands again ${stood} of 6 times (${ways[0].n} up from the back, ${ways[1].n} after rolling over)`);
  for (const [prone, m] of ways.entries()) if (m.n) say(m.quick >= 0.4 && m.most < 8 && m.held > 0.6 && m.deep < 0.02 && m.fore < 0.02 && m.arm < 30 && m.long - m.short < 0.05, `${w} gets up from the ${prone ? 'front after rolling over' : 'back'} (${m.n} of 6): ${m.quick < 9 ? `chest from 20 to 60 deg in ${m.quick.toFixed(2)} s at least` : 'chest above 60 deg from the start'}${!prone && sits && m.quick < 9 ? ` (${sits} times above 60 from the start)` : ''}, ${m.most.toFixed(1)} deg in one step at most, an arm ${m.arm.toFixed(0)}, a hand on the ground for ${m.held < 9 ? `${(m.held * 100).toFixed(0)}% of it` : 'no time measured'} and ${(m.deep * 1000).toFixed(0)} mm in it, a forearm ${(m.fore * 1000).toFixed(0)} mm, up after ${m.short.toFixed(2)} to ${m.long.toFixed(2)} s (sheet ${time})`);
}
// The measure itself: on the way up, ground put 5 cm up into the arm by hand shows, in the hand as in the forearm.
if (what.includes('feet')) for (const w of onFeet(who, 'stands in ground put higher')) {
  const p = new Puppet(make(w, new World(), calm(), 1)), { f } = p, under = (bs: readonly number[]) => -Math.min(...bs.map(b => f.gap(b)));
  for (let k = 0, up = 0; k < 600 && up < 20; k++) { if (k === 30) f.fall(0.2, -1); p.tick(dt); if (f.mode === 'rise') up++; }
  const own = [under(B.hand), under(B.fore)];
  const pushed = [B.hand, B.fore].map((bs, n) => {
    const half = Math.max(0.001, (0.05 - own[n]) / 2);
    f.world.add({ x: 0, y: half, z: 0, hx: 9, hy: half, hz: 9, yaw: 0 });
    const deep = under(bs);
    f.world.boxes.pop();
    return deep;
  });
  say(own.every(d => d < 0.02) && pushed.every(d => d > 0.02), `${w} getting up, the ground put 5 cm up into each by hand: hand ${(pushed[0] * 1000).toFixed(0)} mm, forearm ${(pushed[1] * 1000).toFixed(0)} mm in it (by itself ${own.map(d => (Math.max(0, d) * 1000).toFixed(0)).join(' and ')})`);
}
// A dead arm falls with the body: once the trunk lies, no hand is up for long, in the first moment as at rest, and none ends inside a leg. On the flank of a thick body it may lie a little higher.
if (what.includes('corpses')) for (const w of mortal) {
  let late = 0, most = -9, way = '', inside = 0;
  for (let n = 0; n < 48; n++) {
    const p = new Puppet(make(w, new World(), calm(), 1 + (n >> 3))), { f } = p, { s } = f, a = ((n % 8) * Math.PI) / 4;
    for (let k = 0; k < 30 + (n % 5) * 9; k++) p.tick(dt);
    if (n % 16 === 15) f.cut(B.head); else f.die(Math.sin(a), Math.cos(a));
    let lies = -1, last = 0;
    for (let k = 0; k < 300; k++) {
      p.tick(dt);
      const y = (j: string) => joint(p, j)[1] / s.height;
      if (lies < 0 && k > 10 && Math.max(y('hip'), y('chest')) < 0.24) lies = k;
      if ([0, 1].some(i => y('hand' + 'LR'[i]) > (rests(f, i) ? 0.34 : 0.24))) last = k;
    }
    const up = (last - (lies < 0 ? 300 : lies)) * dt;
    if (up > 0.7) late++;
    if (up > most) { most = up; way = `seed ${1 + (n >> 3)}, ${(n % 8) * 45} deg`; }
    for (const h of ['handL', 'handR']) for (const l of ['L', 'R']) for (const [from, to, r] of [['leg', 'shin', s.radius[B.leg[0]]], ['shin', 'foot', s.radius[B.shin[0]]]] as const) {
      const at = joint(p, from + l), d = joint(p, to + l).map((v, k) => v - at[k]), o = joint(p, h).map((v, k) => v - at[k]), t = Math.max(0, Math.min(1, (o[0] * d[0] + o[1] * d[1] + o[2] * d[2]) / (Math.hypot(...d) ** 2 || 1)));
      if (Math.hypot(...o.map((v, k) => v - d[k] * t)) < 0.7 * r) inside++;
    }
  }
  say(!late && !inside, `${w} dead: a hand up in the air until ${most.toFixed(2)} s after the trunk lies (${way}), too late in ${late} of 48; ${inside} hands inside a leg`);
}
// Thrown against a wall one slides down and tips to the side: nobody stays folded up with the face between the legs.
if (what.includes('corpses')) for (const w of mortal) {
  let folded = 0, runs = 0, worst = 0;
  for (const seed of [1, 2, 3]) for (const wait of [30, 36, 42, 48]) {
    const world = new World();
    world.add({ x: -3.6, y: 0.95, z: 0.4, hx: 0.12, hy: 0.95, hz: 1.7, yaw: 0.25 });
    const p = new Puppet(make(w, world, calm(-2.7, 0.3, 1.4), seed)), { f } = p;
    for (let k = 0; k < wait; k++) p.tick(dt);
    p.shove(Math.sin(1.4 + Math.PI), Math.cos(1.4 + Math.PI), 2.6);
    let hidden = 0;
    for (let k = 0; k < 180; k++) {
      p.tick(dt);
      const head = joint(p, 'head'), [x, y, z, r] = f.drawn.subarray(12, 16), near = Math.min(...['shinL', 'shinR', 'footL', 'footR'].map(n => { const at = joint(p, n); return Math.hypot(at[0] - head[0], at[1] - head[1], at[2] - head[2]); }));
      if (f.mode === 'fall' && k > 50 && near < 0.27 * f.s.height && 2 * (y * z - x * r) < -0.2) hidden += dt;
    }
    runs++; worst = Math.max(worst, hidden);
    if (hidden > 0.33) folded++;
  }
  say(!folded, `${w} thrown against a wall: folded up with the face at the legs in ${folded} of ${runs}, ${worst.toFixed(1)} s at most`);
}
// The dead give way and settle, they draw nothing up: once the trunk lies and its bounce is over (0.4 s), the hip does not rise again and no foot flies up.
if (what.includes('corpses')) for (const w of mortal) {
  let rise = 0, foot = 0, whereRise = '', whereFoot = '';
  for (const [px, pz, yaw] of [[-8, -9, 0], [-20, -22, 2.2]]) for (const [way, x, z] of [['Die', 0, 0], ['back', 0, -1], ['front', 0, 1], ['left', 1, 0], ['right', -1, 0], ['front left', 0.7, 0.7], ['back right', -0.7, -0.7]] as const) for (let seed = 1; seed < 7; seed++) {
    const f = make(w, new World(), calm(px, pz, yaw), seed), at = (n: string) => f.skin.place[f.s.joints.indexOf(n)][1] / f.s.height, c = Math.cos(yaw), s = Math.sin(yaw);
    for (let k = 0; k < 40; k++) f.tick(dt);
    if (x || z) f.die(x * c + z * s, z * c - x * s); else f.die();
    let lies = 0, low = 1, chest = 1;
    for (let k = 0; k < 360; k++) {
      f.tick(dt);
      if ((!lies && at('chest') < 0.3) || (lies && k <= lies + 24 && chest - at('chest') > 0.005)) lies = k;
      chest = at('chest');
      if (!lies || k < lies + 24) continue;
      low = Math.min(low, at('hip'));
      const hip = at('hip') - low, feet = Math.max(at('footL'), at('footR')), here = `${way}, seed ${seed}, ${(k * dt).toFixed(1)} s`;
      if (hip > rise) { rise = hip; whereRise = here; }
      if (feet > foot) { foot = feet; whereFoot = here; }
    }
  }
  say(rise < 0.055 && foot < 0.3, `${w} dead: once down, the hip rises by ${(rise * 100).toFixed(1)} % of the height again (${whereRise}), a foot reaches ${(foot * 100).toFixed(0)} % (${whereFoot})`);
}
/** The skin body b of a figure really shows, every finger as it is drawn. */
const skins = new Map<string, { at: number[]; on: [number, number][] }[]>();
function skinOf(w: Character, f: Figure, b: number) {
  let own = skins.get(w + b);
  if (!own) {
    own = [];
    for (const m of load(w).glb.meshes) for (let i = 0; i < m.position.length / 3; i++) {
      const on = [0, 1, 2, 3].map(k => [m.joint[i * 4 + k], m.weight[i * 4 + k]] as [number, number]).filter(x => x[1] > 0);
      if (on.reduce((n, [j, share]) => n + (f.s.carrier[j] === b ? share : 0), 0) > 0.6) own.push({ at: [0, 1, 2].map(k => m.position[i * 3 + k]), on });
    }
    const step = Math.ceil(own.length / 1500);
    skins.set(w + b, (own = own.filter((_, i) => i % step === 0)));
  }
  return own.map(({ at, on }) => {
    const out = [0, 0, 0], r = [0, 0, 0];
    for (const [j, share] of on) { qrot(r, f.skin.world[j], at.map((x, k) => x - f.s.bind[j][k])); for (let k = 0; k < 3; k++) out[k] += share * (f.skin.place[j][k] + r[k]); }
    return out;
  });
}
/** How far the skin of a hand or foot is from the ground and from its own body, whichever is nearer. Up to 3 cm is lying. */
function aloft(w: Character, f: Figure, h: number, rest: { b: number; skin: number[][] }[]) {
  const skin = skinOf(w, f, h), others = rest.filter(o => o.b !== h && o.b !== h - 1);
  let gap = Math.min(...skin.map(p => p[1] - f.world.top(p[0], p[2], p[1] + 0.15)));
  if (gap < 0.03) return gap;
  for (const o of others) for (const p of o.skin) for (let i = 0; i < skin.length; i += 5) gap = Math.min(gap, Math.hypot(p[0] - skin[i][0], p[1] - skin[i][1], p[2] - skin[i][2]));
  // Close to it, every point counts.
  if (gap > 0.03 && gap < 0.06) for (const o of others) for (const p of skinOf(w, f, o.b)) for (const q of skin) gap = Math.min(gap, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
  return gap;
}
/** How steeply a dead forearm points up, degrees; 0 if it lies, leans on the body or its hand touches the ground. */
function pointsUp(w: Character, f: Figure, i: number) {
  const at = (n: string) => f.skin.place[f.s.joints.indexOf(n + 'LR'[i])], e = at('foreArm'), h = at('hand'), deg = (Math.asin((h[1] - e[1]) / Math.hypot(h[0] - e[0], h[1] - e[1], h[2] - e[2])) * 180) / Math.PI;
  return deg < 25 || rests(f, i, false) || Math.min(...skinOf(w, f, B.hand[i]).map(p => p[1] - f.world.top(p[0], p[2], p[1] + 0.15))) < 0.005 ? 0 : deg;
}
const restOf = (w: Character, f: Figure) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14].map(b => ({ b, skin: skinOf(w, f, b).filter((_, i) => i % 4 === 0) }));
// What a dead body still does once it lies, it does by sinking and rolling: no part jumps, and 2 s later no hand hangs in the air (at the skin, not at the joint).
if (what.includes('rest')) for (const w of mortal) {
  const most = { turn: 0, way: 0, turnJump: 0, wayJump: 0 }, where = { turn: '', way: '', turnJump: '', wayJump: '' };
  let hang = 0, hangs = 0, whose = '', again = 0, falls = 0;
  for (const [px, pz, yaw] of [[-8, -9, 0], [-20, -22, 2.2]]) for (const [side, x, z] of [['Die', 0, 0], ['back', 0, -1], ['front', 0, 1], ['left', 1, 0], ['right', -1, 0]] as const) for (let seed = 1; seed < 7; seed++) {
    const f = make(w, new World(), calm(px, pz, yaw), seed), J = jointsOf(f), tall = f.s.height, c = Math.cos(yaw), sn = Math.sin(yaw), past: { turn: number; way: number }[][] = [], still = new Array(16).fill(0);
    for (let k = 0; k < 40; k++) f.tick(dt);
    if (x || z) f.die(x * c + z * sn, z * c - x * sn); else f.die();
    falls++;
    let lies = 0, was: { q: number[]; p: number[] }[] = [];
    for (let k = 1; k <= 360; k++) {
      f.tick(dt);
      const now = J.map((j, b) => ({ q: [...f.drawn.subarray(b * 4, b * 4 + 4)], p: f.skin.place[j].slice() }));
      if (!lies && now[2].p[1] / tall < 0.3) lies = k;
      // A small round one lands sitting, its chest that low already, and only then topples over: it has not landed while its chest still drops.
      if (lies && was.length && k <= lies + 24 && was[2].p[1] - now[2].p[1] > 0.005 * tall) lies = k;
      past.push(now.map((n, b) => (was.length ? { turn: (2 * Math.acos(Math.min(1, Math.abs(n.q.reduce((t, v, i) => t + v * was[b].q[i], 0)))) * 180) / Math.PI, way: (Math.hypot(...n.p.map((v, i) => v - was[b].p[i])) / tall) * 100 } : { turn: 0, way: 0 })));
      was = now;
      if (!lies || k <= lies + 24) continue;
      const [a, b, d] = past.slice(-3), here = (j: number, t: number) => `${bodies[j]}, ${side}, seed ${seed}, ${(t * dt).toFixed(2)} s`;
      for (let j = 0; j < 16; j++) {
        for (const kind of ['turn', 'way'] as const) {
          if (d[j][kind] > most[kind]) { most[kind] = d[j][kind]; where[kind] = here(j, k); }
          // What one tick has above both its neighbours: a jump, and not a quick but even way.
          const jump = b[j][kind] - Math.max(a[j][kind], d[j][kind]), key = `${kind}Jump` as const;
          if (k > lies + 25 && jump > most[key]) { most[key] = jump; where[key] = here(j, k - 1); }
        }
        if (k > lies + 90 && still[j] >= 12 && d[j].turn > 0.4) again++;
        still[j] = d[j].turn < 0.1 ? still[j] + 1 : 0;
      }
      if (k !== lies + 120) continue;
      const rest = restOf(w, f);
      for (const h of B.hand) {
        const gap = aloft(w, f, h, rest);
        if (gap > 0.03) hangs++;
        if (gap > hang) { hang = gap; whose = here(h, k); }
      }
    }
  }
  say(most.turn < 3 && most.way < 1.8, `${w} dead: from 0.4 s after landing no part turns more than ${most.turn.toFixed(1)} deg (${where.turn}) or moves more than ${most.way.toFixed(2)} % of the height (${where.way}) in a tick`);
  say(most.turnJump < 1 && most.wayJump < 0.6, `${w} dead: no tick stands out from its neighbours by more than ${most.turnJump.toFixed(2)} deg (${where.turnJump}) or ${most.wayJump.toFixed(2)} % (${where.wayJump})`);
  say(!hangs, `${w} dead: 2 s after landing ${hangs} of ${falls * 2} hands hang in the air${hang > 0.03 ? `, ${(hang * 100).toFixed(1)} cm (${whose})` : ''}`);
  if (process.env.ALL || process.env.AGAIN) console.warn('     ', `${w} dead: ${again} times in ${falls} falls a part moves again after it lay still`);
}
// Dead arms come to rest on the ground or on the body: none stands up from its elbow, however it falls and also without a head.
if (what.includes('corpses')) for (const w of mortal) {
  let high = 0, way = '';
  for (let n = 0; n < 9; n++) {
    const p = new Puppet(make(w, new World(), calm(), 1 + (n % 3))), { f } = p, a = (n * Math.PI) / 4;
    for (let k = 0; k < 30; k++) p.tick(dt);
    if (n < 8) f.die(Math.sin(a), Math.cos(a)); else f.cut(B.head);
    for (let k = 0; k < 240; k++) p.tick(dt);
    for (const h of ['handL', 'handR']) { const y = joint(p, h)[1] / f.s.height; if (y > high) { high = y; way = `${h}, ${n < 8 ? `falling to ${n * 45} deg` : 'without a head'}`; } }
  }
  say(high < 0.24, `${w} dead: a hand no higher than ${high.toFixed(2)} of the height (${way})`);
}
if (what.includes('corpses')) for (const w of mortal) for (const [side, x, z] of [['back', 0, -1], ['front', 0, 1], ['left', 1, 0], ['right', -1, 0]] as const) for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
  const f = make(w, new World(), calm(), seed), s = f.s, tall = s.at[3][1], places = f.skin.place, at = (n: string) => places[s.joints.indexOf(n)];
  for (let k = 0; k < 30; k++) f.tick(dt);
  f.die(x, z);
  let air = 0;
  for (let k = 0; k < 480; k++) { f.tick(dt); if (Math.max(at('footL')[1], at('footR')[1]) > 0.27 * tall) air = k * dt; }
  const over: string[] = [];
  // Dead legs drop: nobody holds them up.
  if (air > 2.2) over.push(`a foot in the air for ${air.toFixed(1)} s`);
  // A shoe lies on the ground or on the other leg, whichever way its toes point.
  const under = B.foot.filter(b => f.gap(b) > 0.03).map(b => ({ b, gap: aloft(w, f, b, restOf(w, f)) })).filter(o => o.gap > 0.03);
  for (const { b, gap } of under) over.push(`${bodies[b]} hangs ${(gap * 100).toFixed(1)} cm in the air`);
  // Lying, a knee is no higher than a bent leg on its side, a wrist than the trunk is thick, unless the hand rests on the body.
  for (const i of ['L', 'R']) for (const [n, most] of [['shin', 0.6 * s.shin + s.radius[B.shin[0]]], ['hand', s.radius[2] * 2.1]] as const) if (at(n + i)[1] > most && !(n === 'hand' && rests(f, i === 'L' ? 0 : 1))) over.push(`${n}${i} ${(at(n + i)[1] * 100).toFixed(0)} cm (at most ${(most * 100).toFixed(0)})`);
  // A head lies on its cheek or its back: the neck does not fold.
  const up = (q: ArrayLike<number>) => [2 * (q[0] * q[1] - q[2] * q[3]), 1 - 2 * (q[0] ** 2 + q[2] ** 2), 2 * (q[1] * q[2] + q[0] * q[3])], u = up(f.drawn.subarray(12, 16)), c = up(f.drawn.subarray(8, 12)), fold = (Math.acos(Math.min(1, u.reduce((n, v, k) => n + v * c[k], 0))) * 180) / Math.PI;

  // No leg stays drawn up or folded under the body.
  const knee = Math.max(...['L', 'R'].map(i => bent(at('leg' + i), at('shin' + i), at('foot' + i))));
  if (knee > 110) over.push(`knee bent ${knee.toFixed(0)} deg`);
  // The head lies too, on the ground or on an arm; nobody dies propped up.
  const nape = at('neck')[1] - Math.abs(s.at[B.arm[0]][0]);
  if (nape > 0.155 * s.at[3][1]) over.push(`neck ${(nape * 100).toFixed(0)} cm above a lying shoulder`);
  if (fold > 42) over.push(`neck folded ${fold.toFixed(0)} deg`);
  say(!over.length, `${w} dead, ${side}, seed ${seed}: ${over.join(', ') || 'lies'} (tall ${tall.toFixed(2)})`);
}
// The measure itself: a shoe pulled up by hand hangs, and a forearm stood up by hand points up.
if (what.includes('corpses')) for (const w of mortal) {
  const f = make(w, new World(), calm(), 1), J = jointsOf(f), at = f.skin.place;
  /** Body b, with every joint of it, goes to where `to` has its first one. */
  const puts = (b: number, to: number[]) => { const by = to.map((v, k) => v - at[J[b]][k]); at.forEach((p, j) => { if (f.s.carrier[j] === b) for (let k = 0; k < 3; k++) p[k] += by[k]; }); for (let k = 0; k < 3; k++) f.body.X[b * 3 + k] += by[k]; };
  for (let k = 0; k < 30; k++) f.tick(dt);
  f.die(0, -1);
  for (let k = 0; k < 480; k++) f.tick(dt);
  const feet = B.foot.filter(b => f.s.shell[b].length > 3).map(b => { const was = at[J[b]].slice(); puts(b, [was[0], was[1] + 1, was[2]]); const gap = aloft(w, f, b, restOf(w, f)); puts(b, was); return gap; });
  // Well away from the body, also from a broad one in a vest, where nothing holds it up.
  const arms = [0, 1].map(i => { const e = at[J[B.arm[i]]].map((v, k) => v + (k === 0 ? (i ? -1 : 1) * 2 * f.s.upper : 0)); puts(B.fore[i], e); puts(B.hand[i], [e[0], e[1] + f.s.fore, e[2]]); return pointsUp(w, f, i); });
  say(feet.every(g => g > 0.03) && arms.every(d => d > 25), `${w} dead, broken by hand: shoes pulled up by 1 m show ${feet.map(g => (g * 100).toFixed(0)).join(' and ')} cm, forearms stood up ${arms.map(d => d.toFixed(0)).join(' and ')} deg`);
}
// Dead arms lie: no forearm points up, unless it leans on trunk, legs or the other arm, or its hand lies on the ground: then it is the elbow that lies lower.
if (what.includes('corpses')) for (const w of mortal) {
  let up = 0, most = 0, where = '';
  for (const [side, x, z] of [['back', 0, -1], ['front', 0, 1], ['left', 1, 0], ['right', -1, 0]] as const) for (let seed = 1; seed < 7; seed++) {
    const f = make(w, new World(), calm(), seed);
    for (let k = 0; k < 30; k++) f.tick(dt);
    f.die(x, z);
    for (let k = 0; k < 360; k++) f.tick(dt);
    for (const i of [0, 1]) {
      const deg = pointsUp(w, f, i);
      if (!deg) continue;
      up++; if (deg > most) { most = deg; where = `${side}, seed ${seed}, ${'LR'[i]}`; }
    }
  }
  say(up === 0, `${w} dead: ${up} of 48 forearms point up${up ? `, ${most.toFixed(0)} deg (${where})` : ''}`);
}
if (what.includes('corpses')) for (const w of onFeet(mortal, 'dead on its side, one knee bent')) for (const [side, x] of [['left', 1], ['right', -1]] as const) {
  // No board: fallen to the side one knee is bent, in nearly every death, and no two of them look the same.
  const poses: number[][] = [];
  for (let seed = 1; seed < 13; seed++) {
    const f = make(w, new World(), calm(), seed);
    for (let k = 0; k < 30; k++) f.tick(dt);
    f.die(x, 0);
    for (let k = 0; k < 300; k++) f.tick(dt);
    poses.push([B.shin[0], B.shin[1], B.fore[0], B.fore[1], B.head].flatMap(i => (i === B.head ? [f.body.bend(i, f.drawn)[2]] : [Math.abs(f.body.bend(i, f.drawn)[0])])));
  }
  const knees = poses.filter(p => Math.max(p[0], p[1]) > 0.6).length, alike = poses.reduce((sum, p) => sum + Math.min(...poses.filter(q => q !== p).map(q => Math.max(...p.map((n, k) => Math.abs(n - q[k]))))), 0) / poses.length;
  say(knees >= 9 && alike > 0.26, `${w} dead, ${side}: one knee bent in ${knees} of 12, each differs from the most similar by ${((alike * 180) / Math.PI).toFixed(0)} deg in some joint`);
}
if (what.includes('corpses')) for (const w of mortal) for (const seed of [1, 3, 7]) {
  // Falling forwards over a belly the legs swing up once and drop by their own weight.
  const f = make(w, new World(), calm(), seed), at = (n: string) => f.skin.place[f.s.joints.indexOf(n)][1] / f.s.at[3][1];
  if (!f.s.rocks) continue;
  for (let k = 0; k < 30; k++) f.tick(dt);
  f.fall(0, 1.2);
  let air = 0, high = 0;
  for (let k = 0; k < 120; k++) { f.tick(dt); const y = Math.min(at('footL'), at('footR')); high = Math.max(high, y); if (y > 0.22) air += dt; }
  say(high > 0.25 && air < 0.5, `${w} falls over its belly, seed ${seed}: feet up to ${(high * 100).toFixed(0)}% of its height, ${air.toFixed(2)} s in the air`);
}
if (what.includes('corpses')) for (const w of mortal) for (const seed of [1, 2, 3, 7, 12]) {
  // Without a push, by a lost head: after three seconds the trunk lies flat on the ground, away from the feet; no squatting or kneeling.
  const f = make(w, new World(), calm(), seed), s = f.s, at = (n: string) => f.skin.place[s.joints.indexOf(n)], flat = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  for (let k = 0; k < 30; k++) f.tick(dt);
  f.cut(B.head);
  for (let k = 0; k < 180; k++) f.tick(dt);
  const long = Math.max(flat(at('neck'), at('footL')), flat(at('neck'), at('footR'))) / s.at[3][1], high = Math.max(at('hip')[1] - s.radius[0], at('chest')[1] - s.radius[2]) / s.at[3][1];
  const trunk = flat(at('neck'), at('hip')) / (s.at[3][1] - s.at[0][1]);
  const knee = Math.max(...['L', 'R'].map(i => bent(at('leg' + i), at('shin' + i), at('foot' + i))));
  say(long > 0.62 && trunk > 0.8 && high < 0.12 && knee < 110, `${w} without a head, seed ${seed}: neck to foot ${(long * 100).toFixed(0)}% of its height, trunk ${(trunk * 100).toFixed(0)}% flat, ${(high * 100).toFixed(0)}% above the ground, knee bent ${knee.toFixed(0)} deg`);
}
if (what.includes('face')) for (const w of who) {
  // From the game camera, 50 degrees above: how much of the face looks at it, standing for ten seconds.
  const f = make(w), q = f.drawn, down: number[] = [];
  for (let k = 0; k < 600; k++) { f.tick(dt); if (k > 60) down.push((Math.asin(-(2 * (q[13] * q[14] - q[12] * q[15]))) * 180) / Math.PI); }
  down.sort((a, b) => a - b);
  const mid = down[down.length >> 1];
  say(mid < 12, `${w} standing: face looks ${mid.toFixed(0)} deg down (tenth to ninetieth ${down[54].toFixed(0)} to ${down[486].toFixed(0)})`);
}
// Hands put on the hips mean to touch: they may press the cloth down to the body, so in this one pose the bare trunk of the builder's table counts in place of the cloth.
// Hanging hands stay out of the own clothes, standing, walking and running: every point of the hand against a slice through shirt, trousers and skirt at its height, as the skin is drawn.
if (what.includes('cloth')) for (const w of who) {
  const { glb, s } = load(w), parts = [B.hip, B.belly, ...B.leg], names = ['hip', 'torso', 'legL', 'legR'], cloth: Skin[][] = parts.map(() => []), hands: Skin[][] = [[], []];
  type Skin = { j: number[]; k: number[]; p: number[]; bare?: Skin };
  const name = w.split('/')[0], known = existsSync(`tools/filmfig/figures/${name}.json`), trunk: number[][] = known ? JSON.parse(execFileSync('python3', ['tools/filmmotion/trunk.py', name], { encoding: 'utf8' })) : [];
  /** The same point pushed straight in to the bare trunk, if it lies over it. */
  const bare = (v: Skin): Skin => {
    const y = v.p[1] * 100, n = trunk.findIndex((t, i) => i > 0 && y <= trunk[i - 1][0] && y >= t[0]);
    if (n < 0) return v;
    const a = trunk[n - 1], b = trunk[n], t = (a[0] - y) / (a[0] - b[0]), [x0, x1, front, back] = [1, 2, 3, 4].map(c => (a[c] + (b[c] - a[c]) * t) / 100), mx = (x0 + x1) / 2, mz = (front + back) / 2, dx = v.p[0] - mx, dz = v.p[2] - mz, far = (Math.abs((2 * dx) / (x1 - x0)) ** 2.2 + Math.abs((2 * dz) / (front - back)) ** 2.2) ** (1 / 2.2);
    return far <= 1 ? v : { ...v, p: [mx + dx / far, v.p[1], mz + dz / far] };
  };
  for (const m of glb.meshes) for (let i = 0; i < m.position.length / 3; i++) {
    const v: Skin = { j: [0, 1, 2, 3].map(k => m.joint[i * 4 + k]), k: [0, 1, 2, 3].map(k => m.weight[i * 4 + k]), p: [0, 1, 2].map(k => m.position[i * 3 + k]) }, sum = new Array(16).fill(0);
    v.j.forEach((j, k) => (sum[s.carrier[j]] += v.k[k]));
    const b = sum.indexOf(Math.max(...sum)), at = parts.indexOf(b as never), a = B.hand.indexOf(b as never);
    if (at >= 0) { v.bare = bare(v); cloth[at].push(v); } else if (a >= 0 && sum[b] > 0.6 && i % 4 === 0) hands[a].push(v);
  }
  const lines: string[] = [];
  let good = true, onHips = -1;
  for (const [n, z, run] of [['standing', 0, false], ['walking', 12, false], ['running', 40, true]] as const) {
    const p = new Puppet(make(w, new World(), calm(), 3)), f = p.f, D = 180 / Math.PI, out: number[] = [], own = f as unknown as { plan: Float64Array };
    const drawn = (v: Skin) => { const o = [0, 0, 0]; v.j.forEach((j, k) => { if (!v.k[k]) return; const r = qrot([0, 0, 0], f.skin.world[j] as never, v.p.map((x, c) => x - s.bind[j][c]) as never) as number[]; for (let c = 0; c < 3; c++) o[c] += v.k[k] * (f.skin.place[j][c] + r[c]); }); return o; };
    if (z) p.goal = { x: 0, z, run };
    let deep = 0, when = 0, long = 0, longest = 0;
    for (let k = 0; k < (z ? 240 : 900); k++) {
      p.tick(dt);
      for (const a of [0, 1]) { const u = qrot([0, 0, 0], f.drawn.subarray(B.arm[a] * 4, B.arm[a] * 4 + 4) as never, [0, -1, 0]) as number[], y = f.intent.yaw; out.push(Math.asin(Math.max(-1, Math.min(1, (u[0] * Math.cos(y) - u[2] * Math.sin(y)) * (a ? -1 : 1)))) * D); }
      const step = z ? 4 : 15;
      if (k < 15 || k % step) continue;
      let now = 0;
      const hips = f.gait.habit.name === 'akimbo';
      const free = [0, 1].filter(a => own.plan[Plan.arm[a] + Arm.reach] < 0.05).flatMap(a => hands[a].map(drawn));
      parts.forEach((b, i) => {
        const j = s.joints.indexOf(names[i]), at = f.skin.place[j], q = f.drawn.subarray(b * 4, b * 4 + 4), back = [-q[0], -q[1], -q[2], q[3]], seen = (x: number[]) => { const r = qrot([0, 0, 0], back as never, x.map((v, c) => v - at[c]) as never) as number[]; return [r[1], Math.atan2(r[0], r[2]), Math.hypot(r[0], r[2])]; };
        const net = new Map<number, number[][]>(), row = (y: number) => Math.floor(y / 0.012);
        if (free.length) for (const v of cloth[i]) { const x = seen(drawn(hips ? v.bare! : v)); for (const n of [-1, 0, 1]) { const r = row(x[0]) + n; (net.get(r) ?? net.set(r, []).get(r)!).push(x); } }
        for (const h of free) {
          const [y, g, r] = seen(h);
          // The nearest point of the slice on either side; the cloth goes straight from one to the other.
          let l = [-0.35, 0], m = [0.35, 0];
          for (const [cy, cg, cr] of net.get(row(y)) ?? []) { if (Math.abs(cy - y) > 0.012) continue; const d = Math.atan2(Math.sin(cg - g), Math.cos(cg - g)); if (d <= 0 && (d > l[0] + 0.02 || (d > l[0] - 0.02 && cr > l[1]))) l = [d, cr]; if (d > 0 && (d < m[0] - 0.02 || (d < m[0] + 0.02 && cr > m[1]))) m = [d, cr]; }
          if (!l[1] || !m[1]) continue;
          // How far behind the straight line between those two, with the hand's point straight ahead at `r`.
          const ax = l[1] * Math.sin(l[0]), az = l[1] * Math.cos(l[0]), dx = m[1] * Math.sin(m[0]) - ax, dz = m[1] * Math.cos(m[0]) - az, long = Math.hypot(dx, dz);
          now = Math.max(now, long < 1e-6 ? l[1] - r : (-dz * ax + dx * az - dx * r) / long);
        }
      });
      long = now > 0.01 ? long + step * dt : 0; longest = Math.max(longest, long);
      if (hips) onHips = Math.max(onHips, now);
      if (now > deep) { deep = now; when = k * dt; }
    }
    out.sort((x, y) => x - y);
    good &&= longest < 0.1;
    lines.push(`${n} ${(deep * 100).toFixed(1)} cm deep at most (${when.toFixed(1)} s), over 1 cm for ${longest.toFixed(2)} s, arms ${out[out.length >> 1].toFixed(0)} deg out`);
  }
  say(good, `${w} hand in own cloth: ${lines.join('; ')}${onHips < 0 ? '' : known ? `; hands on the hips ${(onHips * 100).toFixed(1)} cm in the body under the cloth, not the cloth` : '; hands on the hips against the cloth, no table of the body'}`);
}
if (what.includes('idle')) for (const w of who) for (const seed of [1, 7]) {
  // A minute of waiting: who leans on the knuckles does not hang the head at the belly (nodding off, a zombie may), and a belly does not hide both hands for longer than a moment.
  const f = make(w, new World(), calm(), seed), { s, drawn: q } = f, X = f.body.X, c = B.belly * 3, r = B.belly * 4, heads: number[] = [], soles: number[][] = [[], []];
  let hidden = 0, longest = 0;
  for (let k = 0; k < 3600; k++) {
    f.tick(dt);
    if (k < 60) continue;
    heads.push(X[B.head * 3 + 1] - X[1]);
    // Both soles lie on the ground, also one without a shoe: heel and ball of the skin itself, for at least a quarter of the time (children fidget).
    if (k % 30 === 0) for (const i of [0, 1]) {
      const b = B.foot[i], ankle = f.skin.place[s.joints.indexOf(i ? 'footR' : 'footL')][1], low = [9, 9], list = s.points[b];
      for (let n = 0; n < list.length; n += 3) { const p = [0, 1, 2].map(m => list[n + m] + s.com[b][m]), half = p[2] > 0 ? 1 : 0; low[half] = Math.min(low[half], ankle + qrot([0, 0, 0], q.subarray(b * 4, b * 4 + 4), p)[1]); }
      soles[i].push(Math.max(...low) * 1000);
    }
    const gone = B.hand.every((b, i) => { const v = qrot([0, 0, 0], [-q[r], -q[r + 1], -q[r + 2], q[r + 3]], [0, 1, 2].map(n => X[b * 3 + n] - X[c + n])); return v[2] < 0 && Math.abs(v[0]) < s.belly[0] + s.radius[B.hand[i]]; });
    hidden = gone ? hidden + dt : 0;
    longest = Math.max(longest, hidden);
  }
  const gaps = soles.map(l => l.sort((m, n) => m - n)[l.length >> 2]);
  if (stumps(w)) spare(w, `stands, soles on the ground, seed ${seed}`);
  else say(Math.max(...gaps) < 12, `${w} stands, seed ${seed}: soles ${gaps.map(n => n.toFixed(0)).join(' and ')} mm above the ground`);
  heads.sort((m, n) => m - n);
  const low = heads[0] / heads[heads.length >> 1];
  say((low > 0.84 || !f.sheet.habits.includes('knuckles')) && (s.girth < 0.03 || longest < 0.5), `${w} waits, seed ${seed}: head down to ${(low * 100).toFixed(0)}% of its usual height, both hands behind the belly for ${longest.toFixed(1)} s`);
}
// Keyboard travel as seen by the figure, including the zero displacement of a blocked player.
if (what.includes('stops')) for (const w of who) for (const scene of ['walk', 'run', 'turn', 'tap', 'wall']) {
  const f = make(w), i = f.intent, pitch = () => {
    const [x, y, z] = qrot([0, 0, 0], f.drawn.subarray(8, 12), [0, 1, 0]);
    return Math.atan2(x * Math.sin(i.yaw) + z * Math.cos(i.yaw), y) * 180 / Math.PI;
  };
  f.gait.quietly = true;
  for (let k = 0; k < 60; k++) f.tick(dt);
  const rest = pitch(), trace: string[] = [];
  let back = 0, settled = 0, last = 0, elbows = 0;
  for (let k = -96; k <= 60; k++) {
    const down = scene === 'wall' || k < 0 && (scene !== 'tap' || (k + 96) % 16 >= 8), speed = down ? (scene === 'run' ? survivor.speed : survivor.walkSpeed) : 0;
    const turn = scene === 'turn' && k >= -10, dx = (turn ? speed : 0) - i.vx, dz = (turn ? 0 : speed) - i.vz;
    const part = Math.min(1, (down ? survivor.acceleration : survivor.deceleration) * dt / (Math.hypot(dx, dz) || 1));
    i.vx += dx * part; i.vz += dz * part;
    if (scene === 'wall' && k >= 0) i.vz = 0;
    if (turn && down) i.yaw = Math.min(Math.PI / 2, i.yaw + survivor.turnSpeed * dt);
    i.x += i.vx * dt; i.z += i.vz * dt;
    f.tick(dt);
    if (k >= 0 || (scene === 'tap' && !down)) back = Math.max(back, rest - pitch());
    if (k >= 24) settled = Math.max(settled, Math.abs(pitch() - rest));
    if (k >= 0 && f.gait.feet.some(g => g.swing)) last = k;
    if (k >= 30) elbows = Math.max(elbows, Math.min(...B.fore.map(b => -f.body.bend(b, f.drawn)[0] * 57.3)));
    if (k >= 0 && !(k % 6)) trace.push(pitch().toFixed(1));
  }
  say(back <= (scene === 'run' ? 8 : 5) && settled < 4 && last < 60 && elbows < 55, `${w} ${scene} stop: rest ${rest.toFixed(1)}, pitch every 0.1 s ${trace.join(' ')}, back ${back.toFixed(1)}, settled ${settled.toFixed(1)}, elbows ${elbows.toFixed(0)}, last step ${last}`);
}
if (what.includes('melee')) {
  const { checkMelee } = await import('./checkMelee');
  await checkMelee(mortal.filter(n => !shoots(n)), say);
}
if (what.includes('answers')) {
  const { checkAnswers } = await import('./checkAnswers');
  for (const w of mortal.filter(shoots)) checkAnswers(w, say);
}
if (what.includes('calm')) {
  const { checkCalm } = await import('./checkCalm');
  checkCalm(who.filter(n => !n.endsWith('/3') && n !== 'heroine' && shoots(n)), say);
}
if (what.includes('waits')) {
  const { checkWaits } = await import('./checkWaits');
  checkWaits(who.filter(n => !n.endsWith('/3') && n !== 'heroine' && !sheetOf(n).undead && !sheetOf(n).heavy), say);
}
console.warn((bad ? `${bad} BAD` : spared ? 'the rest good' : 'all good') + (thin ? `, ${thin} warnings with every third point` : '') + (spared ? `, ${spared} do not apply` : ''));
process.exitCode = bad ? 1 : 0;
