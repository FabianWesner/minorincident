// Everybody with every weapon: node --import tsx tools/filmmotion/armed.ts [rifle,shotgun] [resident,newcomer] [--az 0.9] [--tag x] [--at 0.8,1.6] [--w 260] [--to 0.2,1.2]
// `--to`: guns aim at this height, this far ahead. One row for each, and how far the hands are from where they belong, and the weapon from trunk and head, over the whole scene.
import { armoury } from './armory';
import type { Character } from './cast';
import { steer } from './cases';
import { B } from './core/skeleton';
import { qrot } from './core/math';
import { toolOf } from './core/actions';
import { World } from './core/world';
import type { WeaponName } from './core/weapons';
import type { Figure } from './core/figure';
import { load, make } from './load';
import { shotOf, strip, type Shot } from './preview';

const a = process.argv.slice(2), opt = (n: string, d: string) => { const i = a.indexOf('--' + n); return i < 0 ? d : a.splice(i, 2)[1]; };
const az = Number(opt('az', '0.9')), tag = opt('tag', ''), at = opt('at', ''), w = Number(opt('w', '260')), out = opt('out', '/Users/wesner/Workspace/mi-pixar/motion/quick'), to = opt('to', '').split(',').map(Number);
const names = (a[0] ?? 'rifle').split(',') as WeaponName[], people = (a[1] ?? 'resident').split(',') as Character[];
const { drawn, onWeapon, points } = armoury;
const sides = Array.from({ length: 60 }, (_, i) => { const y = 1 - (2 * i + 1) / 60, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a)]; });
const some = (p: Float64Array) => Array.from({ length: p.length / 3 }, (_, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
type Scene = { moments: [number, string][]; act(f: Figure, t: number, was: (at: number) => boolean): void; seconds: number };
const shooting = (shots: number[], fill: number): Scene => ({
  seconds: 5.6 + fill,
  moments: [[0.8, 'carries'], [1.7, 'walks'], [2.55, 'runs'], [2.7, 'runs'], [3.75, 'raises'], [4.15, 'aims'], [4.25, 'shoots'], [4.4, 'recoil'], [4.95 + fill * 0.12, 'loads'], [4.95 + fill * 0.45, 'loads'], [4.95 + fill * 0.75, 'loads'], [5.45 + fill, 'lowered']],
  act(f, t, was) {
    if (was(3.6)) f.aimAt(0.35, to[1] ? [0, to[0], f.intent.z + to[1]] : [0, 1.2 * f.s.height / 1.75, f.intent.z + 7]);
    for (const s of shots) if (was(4.2 + s)) f.shoot();
    if (was(4.95)) f.reload(fill);
    if (was(4.98 + fill)) f.lower();
  },
});
const blow = (name: 'forehand' | 'overhead', hit: number) => (f: Figure) => f.act(name, hit, [0.05, 0.62 * f.s.height, f.intent.z + 0.9 * (f.s.upper + f.s.fore) + f.weapon!.hit[0] * f.sheet.tool], toolOf(f.weapon!));
const axe: Scene = {
  seconds: 7, moments: [[0.8, 'carries'], [1.7, 'walks'], [2.55, 'runs'], [3.9, 'forehand'], [4.02, 'forehand'], [4.1, 'hits'], [4.2, 'after'], [4.45, 'after'], [5.35, 'overhead'], [5.5, 'overhead'], [5.6, 'hits'], [5.8, 'after']],
  act(f, _t, was) { if (was(3.7)) blow('forehand', 0.4)(f); if (was(5.1)) blow('overhead', 0.5)(f); },
};
const thrown: Scene = {
  seconds: 5.2, moments: [[0.8, 'carries'], [1.7, 'walks'], [2.55, 'runs'], [3.8, 'throws'], [3.95, 'throws'], [4.08, 'throws'], [4.18, 'lets go'], [4.4, 'after']],
  act(f, _t, was) { if (was(3.6)) f.act('throw', 0.6, [0, 1, f.intent.z + 7], f.actor.tool); },
};
const scenes: Record<WeaponName, Scene> = { knife: axe, katana: axe, shovel: axe, 'nail-bat': axe, 'firecracker-lure': thrown, 'smoke-grenade': thrown, bat: axe, axe, baton: axe, crowbar: axe, pistol: shooting([0, 0.35], 1.4), rifle: shooting([0, 0.12, 0.24], 1.8), smg: shooting([0, 0.08, 0.16, 0.24], 1.8), shotgun: shooting([0], 2.2), 'hunting-rifle': shooting([0], 1.2), 'machine-gun': shooting([0, 0.1, 0.2, 0.3], 2.4), molotov: thrown, grenade: thrown, 'pipe-bomb': thrown, flashbang: thrown, machete: axe, 'nail-gun': shooting([0, 0.12, 0.24], 1.6), flamethrower: shooting([0, 0.03, 0.06, 0.1], 5), 'rocket-launcher': shooting([0], 0.1) };
for (const n of names) for (const who of people) {
  const f = make(who, new World()), { glb, s } = load(who), c = scenes[n], shots: Shot[] = [], moments = at ? at.split(',').map(x => [Number(x), x] as [number, string]) : c.moments, dt = 1 / 60, worst = { left: 0, trunk: 0, head: 0, legs: 0 }, when = { left: 0, trunk: 0, head: 0, legs: 0 }, rounds: number[][] = [];
  f.wield(n);
  for (let k = 0; k <= Math.round(c.seconds * 60); k++) {
    const t = k * dt, was = (x: number) => k === Math.round(x * 60);
    steer(f, dt, 0, t < 1 ? 0 : t < 2 ? 1.3 : t < 3 ? 4 : 0, 0);
    c.act(f, t, was);
    f.tick(dt);
    const g = f.weapon;
    if (g && t > 0.5) {
      const palm = (i: number) => { const j = s.joints.indexOf(i ? 'handR' : 'handL'), o = B.hand[i] * 4, p = qrot([0, 0, 0], f.drawn.subarray(o, o + 4), s.grip[i]); return p.map((x, k) => x + f.skin.place[j][k]); };
      const note = (what: keyof typeof worst, v: number) => { if (v > worst[what]) { worst[what] = v; when[what] = t; } };
      if (f.hold && f.hold.on === 1) {
        const [near, end, under] = g.fore!, l = palm(0), d = (x: number) => Math.hypot(...onWeapon(f, [x, under, 0]).map((v, c) => v - l[c]));
        if (!f.hold.reloading) note('left', Math.min(...[0, 0.25, 0.5, 0.75, 1].map(u => d(near - (g.pump ?? 0) + (end - near + (g.pump ?? 0)) * u))));
      }
      // Points of the weapon inside a part of the body, that part taken as round as its outermost points; the hands are allowed.
      if (k % 2 === 0 && !(f.actor.name === 'throw' && f.actor.t >= f.actor.hitAt)) for (const [b, name] of [[0, 'trunk'], [1, 'trunk'], [2, 'trunk'], [3, 'head'], [10, 'legs'], [13, 'legs']] as const) {
        const Q = f.drawn.subarray(b * 4, b * 4 + 4), inv = [-Q[0], -Q[1], -Q[2], Q[3]], at = f.solved.at[b].map((x, c) => x - f.solved.at[0][c] + f.skin.hip[c]), own = (rounds[b] ??= sides.map(d => Math.max(...some(s.shell[b]).map(p => p[0] * d[0] + p[1] * d[1] + p[2] * d[2]))));
        for (const p of points(f)) { const l = qrot([0, 0, 0], inv, p.map((x, c) => x - at[c])); let deep = 9; for (let m = 0; m < sides.length && deep > 0; m++) deep = Math.min(deep, own[m] - l[0] * sides[m][0] - l[1] * sides[m][1] - l[2] * sides[m][2]); if (deep > 0) note(name, deep); }
      }
    }
    if ((f.weapon as { kind?: string } | undefined)?.kind === 'thrown') if (was(4.2)) f.wield();
    const m = moments[shots.length];
    if (m && t + 1e-6 >= m[0]) shots.push(shotOf(f.skin, `${m[1]}`, { solid: drawn(f) }));
  }
  console.log(who, n, (Object.keys(worst) as (keyof typeof worst)[]).map(k => `${k} ${(worst[k] * 100).toFixed(1)} cm at ${when[k].toFixed(2)}`).join(', '));
  strip(`${out}/armed-${n}-${who}${tag}.jpg`, [{ glb, shots }], new World(), { azimuth: az, tall: s.height * 1.3, w, h: Math.round(w * 1.25), columns: 6 });
}
