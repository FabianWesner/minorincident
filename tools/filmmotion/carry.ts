// What figures carry and lose, box, shield and stick: node --import tsx tools/filmmotion/carry.ts box|shield|stick [figures] [--w 230] [--az 0.9] [--out FOLDER] [--seeds 4]
// One strip of pictures for each figure (first seed), and numbers over all seeds.
import { existsSync } from 'node:fs';
import { pixar } from '../filmlab/root';
import { shove, steer } from './cases';
import { isLoad } from './core/carried';
import { qrot } from './core/math';
import { B } from './core/skeleton';
import { World } from './core/world';
import type { Figure } from './core/figure';
import { load, make } from './load';
import { shotOf, strip, type Shot } from './preview';
import { NodeIO } from '@gltf-transform/core';

const a = process.argv.slice(2), opt = (n: string, d: string) => { const i = a.indexOf('--' + n); return i < 0 ? d : a.splice(i, 2)[1]; };
const w = Number(opt('w', '230')), az = Number(opt('az', '0.9')), out = opt('out', `${pixar}/step4/carried`), seeds = Number(opt('seeds', '4')), only = opt('scene', ''), what = a[0] as 'box' | 'shield' | 'stick';
const people = (a[1] ?? { box: 'driver-infected', shield: 'riot-infected', stick: 'elder' }[what]).split(',');
type Tri = { at: number[][]; colour: number[] };
/** A thing from its file; `size` in metres stands in for one that is not built yet. */
const block = (lo: number[], hi: number[], colour: number[]): Tri[] => {
  const p = (i: number) => [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]];
  return [[0, 2, 1, 1, 2, 3], [4, 5, 6, 5, 7, 6], [0, 1, 4, 1, 5, 4], [2, 6, 3, 3, 6, 7], [0, 4, 2, 2, 4, 6], [1, 3, 5, 3, 7, 5]].flatMap(f => [[p(f[0]), p(f[1]), p(f[2])], [p(f[3]), p(f[4]), p(f[5])]]).map(at => ({ at, colour }));
};
const file = async (path: string): Promise<Tri[]> => {
  const tris: Tri[] = [];
  for (const o of (await new NodeIO().read(path)).getRoot().listNodes()) for (const p of o.getMesh()?.listPrimitives() ?? []) {
    const P = p.getAttribute('POSITION')!, C = p.getAttribute('COLOR_0'), I = p.getIndices()!;
    for (let i = 0; i < I.getCount(); i += 3) tris.push({ at: [0, 1, 2].map(k => P.getElement(I.getScalar(i + k), [])), colour: (C ? C.getElement(I.getScalar(i), []) : [0.3, 0.3, 0.3]).slice(0, 3).map(v => 40 + 200 * Math.sqrt(v)) });
  }
  return tris;
};
const thing = async (who: string): Promise<Tri[]> => {
  if (what === 'box') {
    const bag = load(who).glb.meshes.filter(m => isLoad(m.name));
    if (bag.length) return bag.flatMap(m => Array.from({ length: m.index.length / 3 }, (_, i) => ({ at: [0, 1, 2].map(k => Array.from(m.position.subarray(m.index[i * 3 + k] * 3, m.index[i * 3 + k] * 3 + 3))), colour: [200, 90, 60] })));
    console.log(`${who} has no bag: a stand-in`);
    return [...block([-0.147, 0.821, -0.338], [0.147, 1.147, -0.110], [200, 90, 60]), ...[-1, 1].flatMap(m => [...block([m * 0.1 - 0.02, 1.14, -0.13], [m * 0.1 + 0.02, 1.168, 0.1], [40, 40, 50]), ...block([m * 0.1 - 0.02, 0.9, 0.08], [m * 0.1 + 0.02, 1.15, 0.1], [40, 40, 50])])];
  }
  const path = `${pixar}/step4/${what === 'stick' ? 'cane/cane' : 'shield/riot-shield'}.glb`;
  if (existsSync(path)) return file(path);
  console.log(`${path} is not there: a stand-in`);
  return what === 'stick' ? [...block([-0.013, -0.052, -0.013], [0.013, 0.062, 0.013], [74, 47, 32]), ...block([0, -0.011, -0.011], [0.745, 0.011, 0.011], [110, 70, 40])]
    : [...block([-0.13, -0.485, 0.068], [0.39, 0.38, 0.079], [70, 85, 110]), ...block([-0.012, -0.055, -0.012], [0.012, 0.055, 0.012], [30, 30, 30])];
};
type Scene = { seconds: number; moments: [number, string][]; act(f: Figure, t: number, was: (at: number) => boolean): number };
const strike = (f: Figure, name: 'claw' | 'bite') => f.act(name, 0.45, [f.intent.x + Math.sin(f.intent.yaw) * 0.6, 0.72 * f.s.height, f.intent.z + Math.cos(f.intent.yaw) * 0.6]);
const fallen = (dead: boolean, z: number): Scene => ({
  seconds: dead ? 6 : 7, moments: dead ? [[0.9, 'walks'], [1.2, 'falls'], [1.4, ''], [1.6, ''], [1.9, ''], [2.4, ''], [5.8, 'lies']] : [[0.9, 'walks'], [1.2, 'falls'], [1.45, ''], [1.8, ''], [2.6, 'lies'], [3.6, 'gets up'], [4.4, ''], [6.8, 'stands']],
  act(f, _t, was) { if (was(1)) f.fall(0, z, dead); if (!dead && was(2.7)) f.rise(2); return f.mode === 'up' && _t < 1 ? 0.8 : 0; },
});
const scenes: Record<string, Scene> = what === 'box' ? { 'dead-back': fallen(true, -0.9), 'dead-front': fallen(true, 0.9), 'thrown-back': fallen(false, -1.1), 'thrown-front': fallen(false, 1), }
  : what === 'shield' ? {
    fights: { seconds: 7.5, moments: [[0.5, 'stands'], [1.3, 'walks'], [1.6, 'walks'], [2.7, 'claws'], [2.9, ''], [3.05, ''], [4.05, 'broken'], [4.2, ''], [4.7, ''], [5.45, ''], [5.7, 'up again'], [6.6, 'runs'], [6.85, 'runs']], act(f, t, was) { if (was(2.5)) strike(f, 'claw'); if (was(4)) f.carried.broken(1.5); return t < 1 ? 0 : t < 2.3 ? 0.85 : t > 6 ? 2.2 : 0; } },
    shoved: { seconds: 2.4, moments: [[0.7, 'stands'], [0.88, 'pushed'], [0.97, ''], [1.05, ''], [1.13, ''], [1.22, ''], [1.4, ''], [2, '']], act(f, _t, was) { if (was(0.8)) shove(f, 0, -1, 1.1); return 0; } },
    sinks: { seconds: 5, moments: [[0.95, 'stands'], [1.08, 'sinks'], [1.17, ''], [1.25, ''], [1.33, ''], [1.42, ''], [1.5, ''], [1.67, ''], [2, ''], [4.8, 'lies']], act(f, _t, was) { if (was(1)) f.fall(0, 0); return 0; } },
    'dead-back': fallen(true, -0.9), 'dead-front': fallen(true, 0.9), thrown: fallen(false, -1.1),
    'arm-off': { seconds: 5, moments: [[0.9, 'walks'], [1.2, 'arm off'], [1.4, ''], [1.8, ''], [4.8, 'after']], act(f, t, was) { if (was(1)) f.cut(B.arm[0]); return 0.8; } },
  } : {
    walks: { seconds: 8, moments: [[0.5, 'stands'], [2, 'walks'], [2.2, ''], [2.4, ''], [2.6, ''], [2.8, ''], [3, ''], [3.2, ''], [4.6, 'stands'], [6.2, 'runs'], [6.4, ''], [7.8, 'stands']], act: (_f, t) => (t < 1 ? 0 : t < 4 ? 0.9 : t < 5 ? 0 : t < 7 ? 2.6 : 0) },
    dead: fallen(true, -0.9),
  };
for (const who of people) for (const [name, scene] of Object.entries(scenes)) {
  if (only && !name.includes(only)) continue;
  const tris = await thing(who), cloud = tris.flatMap(t => t.at.flat()), kind = what === 'box' ? 'load' : what, shots: Shot[] = [], note: Record<string, number> = {}, more = (k: string, v: number) => (note[k] = Math.max(note[k] ?? -Infinity, v));
  let s = load(who).s;
  for (let seed = 1; seed <= seeds; seed++) {
    const f = make(who, new World(), undefined, seed), dt = 1 / 60, c = f.carried;
    s = f.s;
    if (what === 'box') c.wear(cloud); else c.take(what, cloud);
    let was: number[] | undefined, foot: number[] | undefined;
    for (let k = 0; k <= Math.round(scene.seconds * 60); k++) {
      const t = k * dt, v = scene.act(f, t, x => k === Math.round(x * 60));
      if (f.mode === 'up') steer(f, dt, 0, v, 0);
      f.tick(dt);
      const th = c[kind]!, at = (p: number[]) => (qrot([0, 0, 0], th.turn, p) as number[]).map((n, i) => n + th.at[i]), mid = at(th.mid);
      if (was) { const d = 100 * Math.hypot(...mid.map((n, i) => n - was![i])); if (d > (note['cm it moves in a step'] ?? 0)) note['s, then'] = t; more('cm it moves in a step', d); }
      was = mid;
      if (what === 'shield' && !th.lost && f.mode === 'up' && !c.open && t > 0.5) {
        if (!f.actor.name) { const h = [0, 1, 2].map(i => f.body.X[9 + i] - th.at[i]), l = qrot([0, 0, 0], [-th.turn[0], -th.turn[1], -th.turn[2], th.turn[3]], h); if (Math.abs(l[0] - th.mid[0]) < th.half[0] && l[1] < th.mid[1] + th.half[1]) { const d = 100 * (l[2] + f.s.radius[3] - 0.07); if (d > (note['cm the head is in it'] ?? -99)) note['s, there'] = t; more('cm the head is in it', d); } }
        const y = qrot([0, 0, 0], th.turn, [0, 1, 0]), z = qrot([0, 0, 0], th.turn, [0, 0, 1]);
        more('deg it leans', Math.acos(Math.min(1, y[1])) * 57.3); more('deg it looks aside', Math.abs(Math.atan2(z[0], z[2])) * 57.3);
        more('cm it is off the middle', 100 * Math.abs(mid[0] - f.body.X[6]));
      }
      if (what !== 'box' && !th.lost) {
        // Its points inside trunk, head and thighs.
        for (const { at: [p] } of tris.filter((_, i) => i % 3 === 0)) { const x = at(p); for (const b of [0, 1, 2, 3, 10, 13]) { const o = b * 3; more('cm in the body', 100 * (f.s.radius[b] - Math.hypot(x[0] - f.body.X[o], x[1] - f.body.X[o + 1], x[2] - f.body.X[o + 2]))); } }
      }
      if (what === 'shield' && !th.lost && f.mode === 'up' && t > 0.5) for (const b of [B.fore[1], B.hand[1]]) {
        // The free arm through the plate: how far a part of it is on the other side, seen from behind, or stands in it.
        const o = b * 3, p = qrot([0, 0, 0], [-th.turn[0], -th.turn[1], -th.turn[2], th.turn[3]], [0, 1, 2].map(i => f.body.X[o + i] - th.at[i])), edge = Math.min(p[0] - th.mid[0] + th.half[0], th.mid[0] + th.half[0] - p[0], p[1] - th.mid[1] + th.half[1], th.mid[1] + th.half[1] - p[1]);
        if (edge > 0 && Math.abs(p[2] - 0.072) < 0.6 * f.s.radius[b]) more(`cm the free arm is in it (at ${f.actor.name ? 'a blow' : c.open ? 'broken' : 'rest'})`, 100 * edge);
      }
      if (what === 'stick' && !th.lost && f.mode === 'up' && f.gait.run < 0.3 && t > 0.5 && t < 5) {
        const tip = at([0.745, 0, 0]), down = !f.gait.feet[0].swing;
        if (down) { if (100 * Math.abs(tip[1]) > (note['cm its foot is off the ground'] ?? 0)) note['s, there'] = t; more('cm its foot is off the ground', 100 * Math.abs(tip[1])); }
        if (down && foot) more('cm its foot slips in a step', 100 * Math.hypot(tip[0] - foot[0], tip[2] - foot[2]));
        foot = down ? tip : undefined;
      }
      { let low = 9; for (const { at: q } of tris) for (const p of q) low = Math.min(low, at(p)[1]); more(`cm in the ground ${th.lost ? (th.lost.rests ? 'at rest' : 'falling') : 'held'}`, -100 * low); }
      const m = scene.moments[shots.length];
      if (seed === 1 && m && t + 1e-6 >= m[0]) shots.push(shotOf(f.skin, m[1], { solid: tris.map(x => ({ at: x.at.map(at), colour: x.colour })) }));
    }
    const th = c[kind]!;
    if (th.lost) {
      const { X } = f.body, l = th.lost;
      note['of them lie still'] = (note['of them lie still'] ?? 0) + (l.rests ? 1 : 0);
      if (f.mode === 'fall') more('cm of a body in it', 100 * Math.max(...f.s.radius.map((r, b) => { if (!f.body.alive[b]) return -1; const d = qrot([0, 0, 0], [-l.turn[0], -l.turn[1], -l.turn[2], l.turn[3]], [0, 1, 2].map(i => X[b * 3 + i] - l.at[i])); return r - Math.hypot(...d.map((x, i) => x - Math.max(-l.half[i], Math.min(l.half[i], x)))); })));
      const d = Math.hypot(l.at[0] - X[0], l.at[2] - X[2]); more('m from the hip at most', d); note['m from the hip at least'] = Math.min(note['m from the hip at least'] ?? 9, d);
    } else if (/dead|thrown-back|arm/.test(name)) more('NOT LOST', 1);
  }
  console.log(`${who} ${what} ${name}: ${Object.entries(note).map(([k, v]) => `${v.toFixed(k[0] === 'm' ? 2 : 1)} ${k}`).join(', ')}`);
  const g = load(who).glb, glb = { ...g, meshes: g.meshes.filter(m => !isLoad(m.name)) };
  strip(`${out}/${what}-${who}-${name}.jpg`, [{ glb, shots }], new World(), { azimuth: az, tall: s.height * 1.35, w, h: Math.round(w * 1.15), columns: 6 });
}
