// People who wait, in the game's own terms: that each is an individual, and that nothing they do goes through anybody. `check.ts waits firefighter,elder`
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
const quick: [string, number][] = [['hip', 0.03], ['head', 0.035], ['handL', 0.065], ['handR', 0.065]];
/** Wrist, palm and finger tips of both hands. */
const hands = (f: Double['figure']) => [0, 1].flatMap(i => { const h = joint(f, i ? 'handR' : 'handL'), q = f.drawn.subarray(B.hand[i] * 4, B.hand[i] * 4 + 4); return [0, -0.045, -0.085].map(y => { const p = qrot([0, 0, 0], q, [0, y * f.s.height, 0]); return [h[0] + p[0], h[1] + p[1], h[2] + p[2]]; }); });
/** Both hands as the figure itself sees them. */
const own = (f: Double['figure']) => ['handL', 'handR'].flatMap(n => { const h = joint(f, n), c = f.skin.hip, x = h[0] - c[0], z = h[2] - c[2], s = Math.sin(f.intent.yaw), k = Math.cos(f.intent.yaw); return [x * k - z * s, h[1] - c[1], x * s + z * k]; });
function pair(a: string, b: string, far: number, role?: string, ids: [number, number] = [40, 47]) {
  const o = new Scene(a), d = new Double(b), other = o.add(ids[1], 'civilian', far, 0.2, { civilian: { state: 'calm' } });
  if (role) for (const e of [o.me, other]) (e.civilian as { ally?: object }).ally = { role };
  o.moves.enter(other, b, d);
  return { o, both: [{ e: o.me, d: o.body }, { e: other, d }] as { e: EntitySnapshot; d: Double }[] };
}
/** Twenty seconds of two neighbours: how long both keep their hands alike while one of them does something, how many things each does, and how long the same at once. */
function twenty(a: string, b: string, ids: [number, number], how: 'game' | 'same' | 'off', role?: string, has?: string) {
  const { o, both } = pair(a, b, 1.3, role, ids);
  if (has) for (const { e } of both) e.appearance = { handProp: has } as EntitySnapshot['appearance'];
  const did = both.map(() => new Set<string>());
  o.rests.waits.same = how === 'same'; o.rests.waits.off = how === 'off';
  let busy = 0, alike = 0, twins = 0, moved = 0;
  const was = both.map(() => [] as number[]);
  for (let k = 0; k < 23 * 60; k++) {
    o.tick({});
    if (k < 180) continue;
    const at = both.map(({ d }) => own(d.figure)), does = both.map(({ e }) => o.moves.all.get(e.id)!.rest?.does ?? 'stand'), h = o.body.figure.s.height;
    for (const [i, x] of does.entries()) if (x !== 'stand') did[i].add(x);
    if (does[0] === does[1] && does[0] !== 'stand') twins++;
    if (does.some(x => x !== 'stand')) { busy++; if (Math.max(...[0, 3].map(m => Math.hypot(...[0, 1, 2].map(n => at[0][m + n] - at[1][m + n])))) < 0.09 * h) alike++; }
    for (const [i, p] of at.entries()) { if (was[i].length) moved += Math.hypot(...p.map((v, n) => v - was[i][n])) / 2; was[i] = p; }
  }
  return { busy: busy / 1200, alike: alike / Math.max(1, busy), twins: twins / 60, did: Math.min(...did.map(s => s.size)), moved };
}
const varied = (t: ReturnType<typeof twenty>) => t.busy > 0.4 && t.alike < 0.3 && t.twins < 0.1 && t.did >= 3;
export function checkWaits(names: string[], say: Say) {
  for (const name of names) {
    register(name);
    const alone = new Scene(name, true), child = alone.body.figure.sheet.unharmed || name === 'mia', one = !!alone.body.figure.sheet.carries;
    let worst = 0, what = '', in_ = -9, into = '', slid = 0, away = 0;
    for (const does of Object.keys(waits) as Wait[]) for (const seed of [40, 41, 45]) {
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
