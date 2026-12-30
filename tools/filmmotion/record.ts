// Proof that a change of structure changes no motion: every scene with every finished figure, hashed bit for bit.
//   node --import tsx tools/filmmotion/record.ts write     before the change
//   node --import tsx tools/filmmotion/record.ts           after it: names every scene that differs
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cases } from './cases';
import { tools, type ActionName } from './core/actions';
import type { Figure } from './core/figure';
import { calm } from './core/gait';
import { Puppet } from './core/puppet';
import { N } from './core/skeleton';
import { World } from './core/world';
import { make } from './load';

const dt = 1 / 60, who = ['heroine', 'resident', 'zombie', 'alpha'] as const, file = '/Users/wesner/Workspace/mi-pixar/motion/record.json', out: Record<string, string> = {};
type Who = (typeof who)[number];
/** Everything one can see or feel of a figure in this tick. */
const note = (h: ReturnType<typeof createHash>, f: Figure) => {
  for (const a of [f.plan, f.drawn, f.skin.hip, f.body.X, f.body.Q, f.body.V, [f.intent.x, f.intent.z, f.intent.yaw, f.feel.pain, f.feel.effort, f.feel.stagger]]) h.update(new Uint8Array(Float64Array.from(a as ArrayLike<number>).buffer));
  h.update(f.mode);
};
const run = (name: string, seconds: number, figures: Figure[], step: (k: number) => void) => {
  const h = createHash('sha1');
  for (let k = 0; k < seconds * 60; k++) { step(k); figures.forEach(f => note(h, f)); }
  out[name] = h.digest('hex');
};
const stairs = () => [0, 1, 2, 3].reduce((w, i) => w.add({ x: 4.2 + i * 0.32, y: 0.08 * (i + 1), z: -0.5, hx: 1.6, hy: 0.08 * (i + 1), hz: 1.1, yaw: 0 }), new World());
const doll = (w: Who, world = new World(), at = calm(), seed = 1) => new Puppet(make(w, world, at, seed));
for (const w of who) {
  for (const [name, c] of Object.entries(cases)) for (const seed of [1, 6]) {
    const f = make(w, c.world?.() ?? new World(), calm(), seed);
    run(`${w} ${name} ${seed}`, Math.min(c.seconds, 12), [f], k => (c.act(f, k * dt, dt), f.tick(dt)));
  }
  for (const [mood, set] of Object.entries({ tired: { tired: 1 }, scared: { scared: 1 }, drunk: { drunk: 1 }, hurt: { hurtL: 1 } })) {
    const p = doll(w, new World(), calm(), 4);
    Object.assign(p.f.intent, set);
    p.goal = { x: 2, z: 3, run: mood === 'scared' };
    run(`${w} ${mood}`, 5, [p.f], () => p.tick(dt));
  }
  for (const hurry of [false, true]) {
    const p = doll(w, stairs(), calm(1.6, -0.5, Math.PI / 2), 2);
    p.goal = { x: 5.4, z: -0.5, run: hurry };
    run(`${w} stairs ${hurry ? 'run' : 'walk'}`, 9, [p.f], k => (k === 270 && (p.goal = { x: 1, z: -0.5, run: hurry }), p.tick(dt)));
  }
  for (let b = 0; b < N; b++) {
    const p = doll(w, new World(), calm(), b + 1), q = doll(w, new World(), calm(), b + 1), X = p.f.body.X;
    run(`${w} shot in ${b}`, 4, [p.f], k => (k === 30 && p.shot(b, [X[b * 3], X[b * 3 + 1], X[b * 3 + 2] + 0.05], [0, 0, -1]), p.tick(dt)));
    if (b) run(`${w} loses ${b}`, 5, [q.f], k => (k === 30 && q.f.cut(b), q.tick(dt)));
    const r = doll(w), Y = r.f.body.X;
    run(`${w} pulled at ${b}`, 5, [r.f], k => {
      if (k === 20) r.grab(b, [0, 0, 0], [Y[b * 3], Y[b * 3 + 1], Y[b * 3 + 2]]);
      if (k > 20 && k < 120) { r.hand[0] += 0.012; r.hand[1] += 0.004; }
      if (k === 120) r.release();
      r.tick(dt);
    });
  }
  for (const o of who) {
    const pair = () => {
      const world = new World(), a = doll(w, world, calm(), 3), b = doll(o, world, calm(0, 1.9, Math.PI), 7);
      a.rival = b; b.rival = a;
      return [a, b] as const;
    };
    for (const name of ['forehand', 'backhand', 'overhead', 'shove', 'claw', 'bite', 'slam', 'throw', 'roar', 'aim'] as ActionName[]) {
      const [a, b] = pair();
      a.tool = tools[name === 'aim' ? 'pistol' : /hand|over/.test(name) ? 'bat' : 'none'];
      run(`${w} ${name} ${o}`, 3.5, [a.f, b.f], k => (k === 20 && a.strike(name), name === 'aim' && k > 60 && k % 30 === 0 && a.shoot(), a.tick(dt), b.tick(dt)));
    }
    const [a, b] = pair();
    a.wild = b.wild = true;
    run(`${w} hunts ${o}`, 15, [a.f, b.f], () => (a.tick(dt), b.tick(dt)));
  }
}
const n = Object.keys(out).length;
if (process.argv[2] === 'write' || !existsSync(file)) { writeFileSync(process.argv[3] ?? file, JSON.stringify(out, null, 1)); console.warn(`${n} scenes recorded`); }
else {
  const old = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>, other = Object.keys(old).filter(k => old[k] !== out[k]);
  console.warn(other.length ? `${other.length} of ${n} DIFFER: ${other.slice(0, 20).join(', ')}` : `all ${n} scenes identical`);
  process.exitCode = other.length ? 1 : 0;
}
