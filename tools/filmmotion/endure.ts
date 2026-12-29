// Endurance: a careless hand plays with the figures for minutes. Nothing may explode, tear, sink or jump.
//   node --import tsx tools/filmmotion/endure.ts [minutes] [figure,figure] [seed]
import { tools, type ActionName } from './core/actions';
import type { Character } from './cast';
import { Puppet } from './core/puppet';
import { World } from './core/world';
import { N } from './core/skeleton';
import { make } from './load';

const minutes = Number(process.argv[2] ?? 2), who = (process.argv[3] ?? 'heroine,resident,zombie,alpha').split(',') as Character[], dt = 1 / 60;
const acts: ActionName[] = ['forehand', 'backhand', 'overhead', 'shove', 'throw', 'claw', 'bite', 'slam', 'roar', 'aim'];
const bodyNames = ['hip', 'belly', 'chest', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
const field = () => {
  const w = new World();
  w.add({ x: 0, y: 0.06, z: -3.4, hx: 2.2, hy: 0.06, hz: 1.2, yaw: 0 }).add({ x: -3.6, y: 0.95, z: 0.4, hx: 0.12, hy: 0.95, hz: 1.7, yaw: 0.25 }).add({ x: 2.1, y: 0.32, z: 3.4, hx: 0.42, hy: 0.32, hz: 0.42, yaw: 0.5 });
  for (let i = 0; i < 4; i++) w.add({ x: 4.2 + i * 0.32, y: 0.08 * (i + 1), z: -0.5, hx: 1.6, hy: 0.08 * (i + 1), hz: 1.1, yaw: 0 });
  return w;
};
for (const name of who) {
  let seed = Number(process.argv[4] ?? 11);
  const random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), pick = <T,>(l: readonly T[]) => l[Math.floor(random() * l.length)];
  const world = field(), a = new Puppet(make(name, world)), b = new Puppet(make(name === 'zombie' ? 'heroine' : 'zombie', world, undefined, 5));
  b.f.intent.x = 1.4; a.rival = b; b.rival = a; b.wild = true;
  const worst = { speed: 0, speedAt: '', gap: 0, gapAt: '', sink: 0, sinkAt: '', jump: 0, jumpAt: '' }, count: Record<string, number> = {};
  let bad = 0, last = '', next = 0, was: number[] = [], stuck = 0, stuckMost = 0;
  const note = (s: string, f: () => void) => { last = s; count[s] = (count[s] ?? 0) + 1; f(); };
  for (let k = 0; k < minutes * 3600; k++) {
    const t = k * dt, f = a.f, i = f.intent, X = f.body.X;
    if (k >= next) {
      next = k + 5 + Math.floor(random() * 80);
      const r = random();
      if (r < 0.25) note('drag', () => { const o = Math.floor(random() * N); a.grab(o, [0, 0, 0], [X[o * 3], X[o * 3 + 1], X[o * 3 + 2]]); });
      else if (r < 0.4) note('let go', () => a.release());
      else if (r < 0.55) note('go', () => (a.goal = { x: (random() - 0.5) * 9, z: (random() - 0.5) * 8, run: random() < 0.6 }));
      else if (r < 0.65) note('shove', () => a.shove(random() - 0.5, random() - 0.5, random() * 3));
      else if (r < 0.75) note('shot', () => { const o = Math.floor(random() * N), g = random() * 6.28; a.shot(o, [X[o * 3], X[o * 3 + 1] + 0.05, X[o * 3 + 2]], [Math.sin(g), 0.1, Math.cos(g)], 0.7); });
      else if (r < 0.78) note('blast', () => { f.blast([X[0] + random() - 0.5, 0, X[2] + random() - 0.5], 2 + random() * 5); f.fall(random() - 0.5, random() - 0.5); });
      else if (r < 0.8) note('near or far', () => (f.far = !f.far));
      else if (r < 0.95) note('act', () => { a.tool = pick([tools.none, tools.bat, tools.pistol]); a.strike(pick(acts)); a.shoot(); });
      else note('sliders', () => { f.strength = random() * 1.5; i.scared = random(); i.tired = random(); if (f.dead) f.dead = false; f.power.fill(1); if (random() < 0.15) f.die(); });
    }
    if (a.grabbed && k % 3 === 0) {
      // A wild hand: up to 12 m/s.
      const g = a.hand;
      for (let c = 0; c < 3; c++) g[c] += (random() - 0.5) * 1.2;
      g[1] = Math.min(2.6, Math.max(0.05, g[1])); g[0] = Math.min(6, Math.max(-6, g[0])); g[2] = Math.min(6, Math.max(-6, g[2]));
    }
    a.tick(dt); b.tick(dt);
    if (b.f.dead) b.f.dead = false;
    for (const [w, p] of [['a', a], ['b', b]] as const) {
      const body = p.f.body, size = p.f.s.at[3][1];
      if (![...body.X, ...body.Q, ...p.f.skin.local].every(Number.isFinite)) { if (!bad++) console.warn('NOT A NUMBER', name, w, t.toFixed(2), last); continue; }
      for (let o = 0; o < N; o++) {
        const v = Math.hypot(body.V[o * 3], body.V[o * 3 + 1], body.V[o * 3 + 2]), tag = `${w} ${bodyNames[o]} ${t.toFixed(2)} ${last}`;
        if (v > 16 && process.env.FAST) console.warn(name, tag, p.f.mode, p.f.since.toFixed(2), 'speed', v.toFixed(1), 'plan', Math.hypot(...[0, 1, 2].map(c => body.TV[o * 3 + c])).toFixed(1), p.f.actor.name, p.f.actor.t?.toFixed(2), 'grab', p.grabbed?.body); if (v > worst.speed) (worst.speed = v), (worst.speedAt = tag);
        const s = world.top(body.X[o * 3], body.X[o * 3 + 2], body.X[o * 3 + 1] + 0.3) - body.X[o * 3 + 1];
        if (s > worst.sink) (worst.sink = s), (worst.sinkAt = tag);
      }
      const g = body.gap() / size;
      if (g > worst.gap) (worst.gap = g), (worst.gapAt = `${w} ${t.toFixed(2)} ${last}`);
    }
    // The drawn hip must not jump, whatever happens.
    const now = [...f.skin.hip];
    if (was.length) { const j = Math.hypot(...now.map((v, c) => v - was[c])); const own = f.light ? Math.hypot(i.vx, i.vz) / 60 : Math.hypot(...[0, 1, 2].map(c => f.body.V[c])) / 60; if (j > own + 0.05 && process.env.JUMPS) console.warn(name, t.toFixed(2), last, f.mode, f.since.toFixed(2), 'jump', j.toFixed(3), 'body', (Math.hypot(...[0, 1, 2].map(c => f.body.V[c])) / 60).toFixed(3), 'lock', (f as unknown as { lock: number }).lock.toFixed(2), 'strength', f.strength.toFixed(2), 'astray', f.astray.toFixed(2), 'at', i.x.toFixed(2), i.z.toFixed(2), 'hip', now.map(v => v.toFixed(2)).join(' '), 'v', i.vx.toFixed(1), i.vz.toFixed(1), 'power', [...f.power].map(v => v.toFixed(1)).join(), 'effort', f.actor.effort.toFixed(2)); if (j - own > worst.jump) (worst.jump = j - own), (worst.jumpAt = `${t.toFixed(2)} ${last} ${f.mode}`); }
    was = now;
    stuck = f.mode !== 'up' && !f.dead && !a.grabbed && f.strength > 0.15 ? stuck + dt : 0;
    stuckMost = Math.max(stuckMost, stuck);
  }
  const r = (x: number) => Math.round(x * 1000) / 1000;
  console.warn(name, JSON.stringify({ nan: bad, ...Object.fromEntries(Object.entries(worst).map(([k, v]) => [k, typeof v === 'number' ? r(v) : v])), downFor: r(stuckMost), count }));
}
