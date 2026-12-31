// People who wait, in the game's own terms: that each is an individual, and that nothing they do goes through anybody. `check.ts waits firefighter,elder`
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pixar } from '../filmlab/root';
import { Seated } from './core/seated';
import { stir } from './crowd/street/stirs';
import { waits, type Wait, waiting } from './core/waiting';
import { B } from './core/skeleton';
import { deep } from './core/surface';
import { qrot } from './core/math';
import { preyOf } from './crowd/street/attacks';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { Double, register, Scene } from './life/scene';
import { peace } from './life/moods';

type Say = (ok: boolean, text: string) => void;
const cm = (x: number) => (x * 100).toFixed(1), joint = (f: Double['figure'], n: string) => f.skin.place[f.s.joints.indexOf(n)];
/** As far as a joint may go in a tick, metres; hands are as quick as in a chat. */
const upright = (Object.keys(waits) as Wait[]).filter(w => !['wrap', 'warm', 'hark', 'bury', 'comfort', 'heed', 'swing', 'nestle'].includes(w));
const quick: [string, number][] = [['hip', 0.03], ['head', 0.035], ['handL', 0.065], ['handR', 0.065]];
/** Wrist, palm and finger tips of both hands. */
const hands = (f: Double['figure']) => [0, 1].flatMap(i => { const h = joint(f, i ? 'handR' : 'handL'), q = f.drawn.subarray(B.hand[i] * 4, B.hand[i] * 4 + 4); return [0, -0.045, -0.085].map(y => { const p = qrot([0, 0, 0], q, [0, y * f.s.height, 0]); return [h[0] + p[0], h[1] + p[1], h[2] + p[2]]; }); });
/** Both hands as the figure itself sees them. */
const own = (f: Double['figure']) => ['handL', 'handR'].flatMap(n => { const h = joint(f, n), c = f.skin.hip, x = h[0] - c[0], z = h[2] - c[2], s = Math.sin(f.intent.yaw), k = Math.cos(f.intent.yaw); return [x * k - z * s, h[1] - c[1], x * s + z * k]; });
function pair(a: string, b: string, far: number, role?: string, ids: [number, number] = [40, 47], bench = false) {
  const o = new Scene(a), d = new Double(b), other = o.add(ids[1], 'civilian', far, 0.2, { civilian: { state: 'calm' } });
  if (role) for (const e of [o.me, other]) (e.civilian as { ally?: object }).ally = { role };
  o.moves.enter(other, b, d);
  if (bench) { o.seat(o.me, 0); o.seat(other, far); }
  return { o, both: [{ e: o.me, d: o.body }, { e: other, d }] as { e: EntitySnapshot; d: Double }[] };
}
/** How differently two hold their heads, radians, each seen from its own body. Those who sit leave their hands in the lap for much of what they do. */
const heads = (both: Double['figure'][]) => {
  const [a, b] = both.map(f => { const v = qrot([0, 0, 0], f.drawn.subarray(B.head * 4, B.head * 4 + 4), [0, 0, 1]), s = Math.sin(f.intent.yaw), k = Math.cos(f.intent.yaw); return [v[0] * k - v[2] * s, v[1], v[0] * s + v[2] * k]; });
  return Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
};
/** Twenty seconds of two neighbours: how long both keep their hands alike while one of them does something, how many things each does, and how long the same at once. */
function twenty(a: string, b: string, ids: [number, number], how: 'game' | 'same' | 'off', role?: string, has?: string, bench = false) {
  const { o, both } = pair(a, b, bench ? bay : 1.3, role, ids, bench);
  if (has) for (const { e } of both) e.appearance = { handProp: has } as EntitySnapshot['appearance'];
  const did = both.map(() => new Set<string>());
  o.rests.waits.same = how === 'same'; o.rests.waits.off = how === 'off';
  const pairs: Record<string, number> = {};
  let busy = 0, alike = 0, twins = 0, moved = 0;
  const was = both.map(() => [] as number[]);
  for (let k = 0; k < 23 * 60; k++) {
    o.tick({});
    if (k < 180) continue;
    const at = both.map(({ d }) => own(d.figure)), does = both.map(({ e }) => o.moves.all.get(e.id)!.rest?.does ?? 'stand'), h = o.body.figure.s.height;
    for (const [i, x] of does.entries()) if (x !== 'stand') did[i].add(x);
    if (does[0] === does[1] && does[0] !== 'stand') twins++;
    if (does.some(x => x !== 'stand')) { busy++; if (Math.max(...[0, 3].map(m => Math.hypot(...[0, 1, 2].map(n => at[0][m + n] - at[1][m + n])))) < 0.09 * h && (!bench || heads(both.map(x => x.d.figure)) < 0.3)) { alike++; if (process.env.PAIRS) pairs[does.join()] = (pairs[does.join()] ?? 0) + 1; } }
    for (const [i, p] of at.entries()) { if (was[i].length) moved += Math.hypot(...p.map((v, n) => v - was[i][n])) / 2; was[i] = p; }
  }
  if (process.env.PAIRS && bench) console.log(a, JSON.stringify(pairs));
  return { busy: busy / 1200, alike: alike / Math.max(1, busy), twins: twins / 60, did: Math.min(...did.map(s => s.size)), moved };
}
const varied = (t: ReturnType<typeof twenty>) => t.busy > 0.4 && t.alike < 0.3 && t.twins < 0.1 && t.did >= 3;
/** From one seat to the next, as on the game's benches. */
const bay = 0.665;
const benches = ['wrap', 'warm', 'hark', 'bury', 'comfort', 'heed', 'watch', 'brow', 'listen'] as const, perches = ['swing', 'nestle', 'hark'] as const;
function shoulderContact(f: Double['figure'], neighbour: Double['figure']) {
  const mate = preyOf(neighbour);
  return Math.max(...hands(f).flatMap(p => [B.chest, ...B.arm].map(b => deep(mate, b, p))));
}
/** Exercise the decision and the drawn contact even when only a single close pair was requested. */
function checkReachable(except: string, say: Say) {
  let tested = 0;
  for (const name of ['mrs-alvarez', 'marcus', 'pilot', 'bravo-two']) {
    if (name === except) continue;
    const file = join(pixar, 'figures', name, name);
    if (!existsSync(file + '.glb') || !existsSync(file + '.json')) {
      console.warn('n/a ', name + ' missing, cannot check shoulder contact');
      continue;
    }
    register(name);
    tested++;
    const { o, both } = pair(name, name, bay, undefined, [40, 53], true);
    o.rests.waits.of = who => who.e === o.me && o.world.tick > 200 ? { does: 'comfort', turn: 41, since: 200, mate: 53 } : undefined;
    for (let k = 1; k <= 365; k++) o.tick({});
    const f = both[0].d.figure;
    say(!f.repose?.tooClose && shoulderContact(f, both[1].d.figure) > -0.05, `${name} still lays a hand on the shoulder`);
  }
  if (tested < 3) say(false, `only ${tested} other figures available for shoulder contact, need three`);
}
function checkSeats(name: string, next: string, child: boolean, one: boolean, say: Say) {
  let skipped = 0, began = false, turn = Infinity, inside = -Infinity;
  let worst = 0, what = '', in_ = -9, into = '', slid = 0, foot = 0, touch = 9, leans = 9, kicked = 0, where = '';
  for (const does of child ? perches : benches) for (const seed of [40, 41, 45]) {
    if (one && ['wrap', 'warm', 'bury', 'comfort'].includes(does)) continue;
    // The neighbour on either side.
    const side = seed % 2 ? 1 : -1, { o, both } = pair(name, next, side * bay, undefined, [40, 53], true), long = (waits[does as Wait] ?? 4) * 60, start = 200;
    // Once on a low wall.
    if (child) o.seat(o.me, 0, 0.3); else if (seed === 45) { o.seat(o.me, 0, -0.16); o.seat(both[1].e, side * bay, -0.16); }
    const was = new Map<string, number[]>();
    let close = false, reached = false;
    let before = 0, hip: number[] | undefined, feet: number[][] = [], head = 0;
    o.rests.waits.of = who => (who.e === o.me && o.world.tick > start && o.world.tick <= start + long ? { does, turn: seed, since: start, mate: does === 'comfort' || does === 'nestle' || does === 'heed' || does === 'listen' ? 53 : undefined } : undefined);
    for (let k = 1; k < start + long + 90; k++) {
      o.tick({});
      if (k < start - 5) continue;
      const f = both[0].d.figure;
      for (const [n, most] of quick) {
        const p = [...joint(f, n)], q = was.get(n), far = q ? Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / most : 0;
        was.set(n, p);
        if (far > worst) { worst = far; what = `${n}, ${does} at ${((k - start) / 60).toFixed(2)} s, number ${seed}`; }
      }
      const at = [0, 1].map(i => [...joint(f, i ? 'footR' : 'footL')]);
      hip ??= [...f.skin.hip]; if (!feet.length) { feet = at; head = joint(f, 'head')[0]; }
      const slides = Math.hypot(...hip.map((x, n) => x - f.skin.hip[n]));
      if (slides > slid) { slid = slides; where = `${does} at ${((k - start) / 60).toFixed(2)} s`; }
      const goes = Math.max(...at.map((p, i) => Math.hypot(...p.map((x, n) => x - feet[i][n]))));
      if (does === 'swing') kicked = Math.max(kicked, goes); else foot = Math.max(foot, goes);
      if (does === 'nestle' && k === start + 160) leans = Math.min(leans, side * (joint(f, 'head')[0] - head));
      const drawn = preyOf(f);
      for (const p of hands(f)) for (const b of [B.hip, B.belly, B.chest, B.head, ...B.leg]) { const n = deep(drawn, b, p) - (k < start ? 0 : Math.max(0, before)); if (k < start) before = Math.max(before, n); else if (n > in_) { in_ = n; into = `${does} at ${((k - start) / 60).toFixed(2)} s, body ${b}, number ${seed}`; } }
      if (does === 'comfort' && k > start && k <= start + long) {
        const neighbour = both[1].d.figure;
        if (k === start + 1) close = !!f.repose?.tooClose;
        if (!close) {
          if (k === start + 165) touch = Math.min(touch, shoulderContact(f, neighbour));
          continue;
        }
        // Even a single tick asking a hand to act instead of resting in the lap is a start.
        reached ||= !!f.repose?.goals.some(g => g.acts);
        if (k >= start + 60 && k <= start + 150) {
          const v = qrot([0, 0, 0], f.drawn.subarray(B.head * 4, B.head * 4 + 4), [0, 0, 1]);
          turn = Math.min(turn, side * Math.atan2(v[0], v[2]) * 180 / Math.PI);
        }
        const mate = preyOf(neighbour);
        for (const p of hands(f)) for (const b of [B.hip, B.belly, B.chest, B.head, ...B.arm, ...B.fore, ...B.leg]) inside = Math.max(inside, deep(mate, b, p));
      }
    }
    if (close) { skipped++; began ||= reached; }
  }
  say(worst < 1, `${name} sits and waits: most ${worst.toFixed(2)} of what is smooth (${what})`);
  say(in_ < 0.03, `${name} sits and waits: a hand ${cm(in_)} cm deeper in the own body than at rest (${into})`);
  // The children's feet hang from this bench and always swing a little.
  say(slid < 0.015 && foot < (child ? 0.06 : 0.01), `${name} sits and waits: the hips go ${cm(slid)} cm, the feet ${cm(foot)} cm (${where})`);
  if (child) say(leans > 0.03 && kicked > 0.03, `${name} leans ${cm(leans)} cm towards the neighbour, swings the feet ${cm(kicked)} cm`);
  else if (!one && touch !== 9) say(touch > -0.05, `${name} lays a hand on the neighbour's shoulder${skipped ? ' when there is room' : ''}: ${cm(-touch)} cm off it`);
  if (skipped) {
    if (began) say(false, `${name} starts reaching for a shoulder too close`);
    else console.warn('n/a ', name + ' does not lay a hand on the shoulder, too close');
    // Seated listeners in these bays turn 53 to 69 degrees from straight ahead. Require 50 throughout the settled look.
    say(Number.isFinite(turn) && turn >= 50, `${name} turns at least ${turn.toFixed(1)} degrees to the close neighbour`);
    say(inside < 0.005, `${name} keeps both hands ${cm(-inside)} cm from the close neighbour`);
    checkReachable(name, say);
  }
  const { o, both } = pair(name, next, bay, undefined, [40, 53], true);
  let most = -9, at = '';
  for (let k = 0; k < 3600; k++) {
    o.tick({});
    if (k % 2 || k < 120) continue;
    const does = both.map(x => o.moves.all.get(x.e.id)!.rest?.does ?? '');
    for (const [i, { d }] of both.entries()) { const other = preyOf(both[1 - i].d.figure); for (const p of hands(d.figure)) for (const b of [B.hip, B.belly, B.chest, B.head, ...B.arm, ...B.fore, ...B.leg]) { const n = deep(other, b, p) - (does[i] === 'comfort' ? 0.02 : 0); if (n > most) { most = n; at = `${(k / 60).toFixed(1)} s, ${does.join(' and ')}, ${i ? 'the other' : 'its'} hand, body ${b}`; } } }
  }
  say(most < 0.005, `${name} sits beside another one: hands ${cm(-most)} cm from him at least (${at})`);
  if (child) return;
  const tell = (t: ReturnType<typeof twenty>) => `busy ${(t.busy * 100).toFixed(0)}%, alike ${(t.alike * 100).toFixed(0)}%, the same at once ${t.twins.toFixed(1)} s, ${t.did} things each`;
  const go = (ids: [number, number], how: 'game' | 'same' | 'off') => twenty(name, name, ids, how, undefined, undefined, true);
  for (const ids of [[40, 47], [40, 41], [40, 88]] as [number, number][]) { const t = go(ids, 'game'); say(varied(t), `two of ${name} sit side by side for 20 s: ${tell(t)}`); }
  const same = go([40, 47], 'same'), off = go([40, 47], 'off');
  say(!varied(same), `counter-test, both sit and do the same at once: ${tell(same)}, must not pass`);
  say(!varied(off), `counter-test, nobody who sits does anything: ${tell(off)}, must not pass`);
}
/** What the page puts into a hand: those on duty go without, unless a scene gives it. And danger ends what somebody does on a bench. */
function checkDuty(name: string, next: string, say: Say) {
  const held = (role?: string, prop?: string) => {
    const { o } = pair(name, next, 1.3, role);
    o.me.appearance = { handProp: 'coffee' } as EntitySnapshot['appearance'];
    if (prop) (o.me.civilian as { story?: object }).story = { prop, start: 0 };
    for (let k = 0; k < 30; k++) o.tick({});
    return o.moves.all.get(o.me.id)!.rest?.thing !== undefined;
  };
  const roles = ['firefighter', 'officer', 'soldier'], own = name === 'firefighter';
  say(!roles.some(r => held(r)) && roles.every(r => held(r, 'coffee')) && (own || held()), `${name}: a cup from the page stays away on duty and stays in the hand in a scene${own ? '' : ' and off duty'}`);
  const { o } = pair(name, next, bay, undefined, [40, 53], true), does = () => o.moves.all.get(o.me.id)!.rest?.does ?? 'stand';
  let late = 0, times = 0;
  for (let k = 0; k < 1500 && !times; k++) { o.tick({}); if (k > 300 && does() !== 'stand') times++; }
  for (let n = 1; n < 40; n++) { o.tick({ foes: () => [[0.5, 5]] }); if (waiting(does() as never)) late = n; }
  say(times > 0 && late < 12, `${name} sits and an infected comes: what it did is over after ${late} ticks`);
}
/** Small in the picture a figure takes two ticks in one step: its hands go where they go close by. */
function checkFar(name: string, child: boolean, one: boolean, say: Say) {
  let apart = 0, where = '', strides = 9;
  for (const bench of [false, true]) for (const does of bench ? (child ? perches : benches) : upright) {
    if (one && ['wrap', 'warm', 'bury', 'comfort'].includes(does)) continue;
    const two = [4500, 500].map(scale => ({ scale, ...pair(name, name, bench ? bay : 1.3, undefined, [40, 53], bench) })), long = (waits[does as Wait] ?? 4) * 60;
    for (const { o } of two) o.rests.waits.of = who => (who.e === o.me && o.world.tick > 120 && o.world.tick <= 120 + long ? { does, turn: 40, since: 120, mate: 53 } : undefined);
    // It may be a moment behind.
    const lately: number[][] = [];
    for (let k = 0; k < 150 + long; k++) {
      const [near, far] = two.map(({ o, scale }) => { o.tick({}, scale); return own(o.body.figure); });
      if (k > 60 && k % 2) strides = Math.min(strides, two[1].o.moves.all.get(two[1].o.me.id)!.by);
      if (lately.push(near) > 7) lately.shift();
      if (k < 118) continue;
      for (const m of [0, 3]) { const d = Math.min(...lately.map(p => Math.hypot(...[0, 1, 2].map(n => p[m + n] - far[m + n])))); if (d > apart) { apart = d; where = `${bench ? 'sits, ' : ''}${does} at ${((k - 119) / 60).toFixed(2)} s`; } }
    }
  }
  say(strides > 1 && apart < 0.25, `${name} far off, ${strides} ticks in a step: a hand at most ${cm(apart)} cm from where it is close by (${where})`);
}
/** On a coach: a minute each of six passengers, tick by tick. */
function checkRides(name: string, say: Say) {
  const { figure } = new Scene(name).body, { s } = figure, seat = new Seated(s), hip = [0, 0.45, 0], frame = [0, 0, 0, 1];
  let into = -9, where = '', worst = 0, slid = 0, alike = 0, stiff = 0, dead = 0;
  const pose = (id: number, k: number, share = 1) => {
    const skin = seat.sit(hip, frame, 0.45, stir(id, k / 60, share));
    const turn = Float64Array.from(seat.turns), drawn = preyOf({ ...figure, s, skin, drawn: turn, body: { alive: undefined } } as unknown as Double['figure']), { at } = drawn, hand = B.hand.map(b => [0, -0.045, -0.085].map(y => qrot([0, 0, 0], turn.subarray(b * 4, b * 4 + 4), [0, y * s.height, 0]).map((x, n) => x + at[b * 3 + n])));
    return { drawn, hand, feet: B.foot.flatMap(b => [0, 1, 2].map(n => at[b * 3 + n])), face: qrot([0, 0, 0], turn.subarray(B.head * 4, B.head * 4 + 4), [0, 0, 1]) };
  };
  type Shot = ReturnType<typeof pose>;
  const like = (a: Shot, b: Shot) => Math.acos(Math.min(1, a.face[0] * b.face[0] + a.face[1] * b.face[1] + a.face[2] * b.face[2])) < 0.2 && a.hand.every((h, i) => Math.hypot(...h[0].map((x, n) => x - b.hand[i][0][n])) < 0.09 * s.height);
  const rest = pose(41, 0, 0), deepest = (o: Shot) => Math.max(...o.hand.flat().flatMap(p => [B.hip, B.belly, B.chest, B.head].map(b => deep(o.drawn, b, p))));
  for (let id = 41; id < 47; id++) {
    let was: Shot | undefined;
    for (let k = 0; k < 3600; k++) {
      const o = pose(id, k), n = deepest(o);
      if (n > into) { into = n; where = `number ${id} at ${(k / 60).toFixed(1)} s`; }
      if (was) worst = Math.max(worst, ...o.hand.map((h, i) => Math.hypot(...h[0].map((x, m) => x - was!.hand[i][0][m]))));
      slid = Math.max(slid, ...o.feet.map((x, m) => Math.abs(x - rest.feet[m])));
      if (like(o, pose(id + 1, k))) alike++;
      if (like(o, rest)) stiff++;
      if (like(pose(id, k, 0), rest)) dead++;
      was = o;
    }
  }
  alike /= 21600; stiff /= 21600; dead /= 21600;
  const own = Math.max(0, deepest(rest));
  say(into - own < 0.03 && worst < 0.04 && slid < 0.001, `${name} on a coach: a hand ${cm(into - own)} cm deeper in the own body than at rest (${where}), ${cm(worst)} cm in one tick, the feet ${cm(slid)} cm`);
  say(alike < 0.35 && stiff < 0.6, `${name} on a coach: as the next one ${(alike * 100).toFixed(0)}%, as at rest ${(stiff * 100).toFixed(0)}% of the time`);
  say(dead > 0.6, `counter-test, passengers who do nothing: as at rest ${(dead * 100).toFixed(0)}% of the time, must be over 60%`);
}
export function checkWaits(names: string[], say: Say) {
  for (const name of names) register(name);
  for (const name of names) {

    const alone = new Scene(name, true), child = alone.body.figure.sheet.unharmed || name === 'mia', one = !!alone.body.figure.sheet.carries;
    let worst = 0, what = '', in_ = -9, into = '', slid = 0, away = 0;
    for (const does of upright) for (const seed of [40, 41, 45]) {
      if (child && !['look', 'glove', 'stretch', 'follow'].includes(does)) continue;
      if (one && ['rub', 'stretch', 'glove', 'crouch', 'strap'].includes(does)) continue;
      const o = new Scene(name, true), was = new Map<string, number[]>(), long = waits[does] * 60, d = new Double(name);
      o.moves.all.clear(); o.me.id = seed; o.moves.enter(o.me, name, d);
      const row = o.moves.all.get(seed)!, f = d.figure;
      let planted: number[][] = [];
      for (let k = -120; k < long + 90; k++) {
        const on = k >= 0 && k < long;
        row.mood = { ...peace(), watch: on && (does === 'point' || does === 'follow') ? [seed % 2 ? 6 : -5, 1.7, 6] : undefined };
        f.calm({ does: on ? does : 'stand', turn: 3, said: on ? k / 60 : 0, nature: { courage: 0.5, temper: 0.5, company: 0.5, wits: 0.5, expression: 0.6 } });
        o.tick({});
        for (const [n, most] of quick) {
          const p = [...joint(f, n)], q = was.get(n), far = q ? Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / most : 0;
          was.set(n, p);
          // Its own habits before and after are not the matter here.
          if (k >= 0 && !f.gait.habit.name && far > worst) { worst = far; what = `${n}, ${does} at ${(k / 60).toFixed(2)} s`; }
        }
        if (k < 0 || f.gait.habit.name) { planted = []; continue; }
        // A foot that stands does not move, however the hips go.
        const feet = [0, 1].map(i => (f.gait.feet[i].swing ? [] : [...joint(f, i ? 'footR' : 'footL')]));
        for (const [i, p] of feet.entries()) if (p.length && planted[i]?.length) slid = Math.max(slid, Math.hypot(p[0] - planted[i][0], p[2] - planted[i][2]));
        planted = feet;
        away = Math.max(away, Math.hypot(f.skin.hip[0] - o.me.transform.x, f.skin.hip[2] - o.me.transform.z));
        const drawn = preyOf(f);
        for (const p of hands(f)) for (const b of [B.hip, B.belly, B.chest, B.head]) { const n = deep(drawn, b, p); if (n > in_) { in_ = n; into = `${does} at ${(k / 60).toFixed(2)} s, body ${b}, number ${seed}`; } }
      }
    }
    say(worst < 1, `${name} waits: most ${worst.toFixed(2)} of what is smooth (${what})`);
    say(in_ < 0.03, `${name} waits: a hand ${cm(in_)} cm in the own body (${into})`);
    say(slid < 0.004 && away < 0.2, `${name} waits: a standing foot goes ${cm(slid)} cm in a tick, the hips are ${cm(away)} cm from the place`);
    checkRides(name, say);
    if (!one) checkDuty(name, names[(names.indexOf(name) + 1) % names.length], say);
    checkFar(name, child, one, say);
    checkSeats(name, names[(names.indexOf(name) + 1) % names.length], child, one, say);
    // Beside another one, as near as people stand: nobody's hand in him.
    for (const far of [0.75, 1.2]) {
      const { o, both } = pair(name, names[(names.indexOf(name) + 1) % names.length], far, undefined, [40, 53]);
      // How they hang afterwards is no matter of this: two in wide coats this near touch then, with or without it.
      let most = -9, at = '', since = [99, 99];
      for (let k = 0; k < 2400; k++) {
        o.tick({});
        since = since.map((n, i) => ((o.moves.all.get(both[i].e.id)!.rest?.does ?? 'stand') === 'stand' ? n + 1 : 0));
        if (k % 2) continue;
        for (const [i, { d }] of both.entries()) {
          if (since[i] > 36) continue;
          const other = preyOf(both[1 - i].d.figure); for (const p of hands(d.figure)) for (const b of [B.hip, B.belly, B.chest, B.head, ...B.arm, ...B.fore]) { const n = deep(other, b, p); if (n > most) { most = n; at = `${(k / 60).toFixed(1)} s, ${both.map(x => (o.moves.all.get(x.e.id)!.rest?.does ?? '') + ' ' + (x.d.figure.gait.habit.name ?? '')).join(' and ')}`; } } }
      }
      say(most < 0.005, `${name} beside another one ${far} m away: hands ${cm(-most)} cm from him at least (${at})`);
    }
    // An infected comes near in the middle of it: over at once, and up straight.
    let late = 0, bent = 0, times = 0;
    for (const seed of [40, 41, 42, 43, 44, 45, 46, 47]) {
      const o = new Scene(name), d = new Double(name);
      o.moves.all.clear(); o.list.delete(40); o.me.id = seed; o.list.set(seed, o.me); o.moves.enter(o.me, name, d);
      const does = () => o.moves.all.get(seed)!.rest?.does ?? 'stand', high = () => d.figure.s.height - joint(d.figure, 'head')[1];
      let act = 0, k = 0;
      const base = high();
      for (; k < 1500 && act < 70; k++) { o.tick({}); act = waiting(does()) ? act + 1 : 0; }
      if (act < 70) continue;
      times++;
      let since = 99;
      for (let n = 1; n < 60; n++) { o.tick({ foes: () => [[0.5, 5]] }); if (!waiting(does()) && since > n) since = n; if (n > 40) bent = Math.max(bent, high() - base); }
      late = Math.max(late, since);
    }
    say(times > 3 && late < 12 && bent < 0.12 * alone.body.figure.s.height, `${name} waits and an infected comes, ${times} times in the middle of something: over after ${late} ticks, the head ${cm(bent)} cm lower 0.7 s later`);
    if (child) continue;
    const ids: [number, number][] = [[40, 47], [40, 41], [40, 88]], role = name === 'firefighter' ? name : undefined, all = ids.map(i => twenty(name, name, i, 'game', role)), tell = (t: (typeof all)[number]) => `busy ${(t.busy * 100).toFixed(0)}%, alike ${(t.alike * 100).toFixed(0)}%, the same at once ${t.twins.toFixed(1)} s, ${t.did} things each, hands go ${t.moved.toFixed(1)} m`;
    for (const t of all) say(varied(t), `two of ${name} wait side by side for 20 s: ${tell(t)}`);
    // With a hand less, as many of the game's people have it.
    for (const has of ['coffee', 'bag', 'phone']) { const t = twenty(name, name, ids[0], 'game', role, has); say(varied(t), `two of ${name} wait, each with a ${has}: ${tell(t)}`); }
    const same = twenty(name, name, ids[0], 'same', role), off = twenty(name, name, ids[0], 'off', role);
    say(!varied(same) && same.alike > 0.3, `counter-test, both do the same at once: ${tell(same)}, must not pass`);
    say(!varied(off), `counter-test, nobody does anything: ${tell(off)}, must not pass`);
  }
}
