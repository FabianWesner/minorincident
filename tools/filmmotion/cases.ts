// Scenes for tests, strips and videos: what a figure is asked to do, tick by tick.
import type { Character } from './cast';
import type { Figure } from './core/figure';
import { tools, type ActionName } from './core/actions';
import { habits, type HabitName } from './core/habit';
import { clamp, wrap } from './core/math';
import { World } from './core/world';

/** Moves the intent like the game does: towards a speed and a front, at the game's rates. */
export function steer(f: Figure, dt: number, vx: number, vz: number, yaw: number | undefined, accel = 36, brake = 54, turn = 4 * Math.PI) {
  const i = f.intent, dx = vx - i.vx, dz = vz - i.vz, l = Math.hypot(dx, dz), most = (Math.hypot(vx, vz) > Math.hypot(i.vx, i.vz) ? accel : brake) * dt, k = l > most ? most / l : 1;
  i.vx += dx * k; i.vz += dz * k;
  i.x += i.vx * dt; i.z += i.vz * dt;
  const to = yaw ?? (Math.hypot(vx, vz) > 0.1 ? Math.atan2(vx, vz) : i.yaw);
  i.yaw += clamp(wrap(to - i.yaw), -turn * dt, turn * dt);
}
export type Case = { seconds: number; world?: () => World; who?: Character; view?: Record<string, unknown>; at?: number[]; /** Where the film camera stands. */ az?: number; act: (f: Figure, t: number, dt: number) => void };
const go = (v: number) => (f: Figure, _t: number, dt: number) => steer(f, dt, 0, v, undefined);
/** A shove like the game's: impulse on the chest, knock-back of the place, or a knockdown. */
export function shove(f: Figure, x: number, z: number, speed: number, limits = [0.35, 1.7]) {
  const m = f.s.total, X = f.body.X, l = Math.hypot(x, z) || 1, j = [(x / l) * speed * m, 0, (z / l) * speed * m];
  f.hit(2, [X[6], X[7] + 0.05, X[8]], j);
  if (speed >= limits[1]) f.fall((x / l) * speed * 0.42, (z / l) * speed * 0.42);
  else if (speed >= limits[0]) { f.intent.vx += (x / l) * speed * 0.9; f.intent.vz += (z / l) * speed * 0.9; }
}
const once = (t: number, at: number, dt: number) => t >= at && t < at + dt - 1e-6;
/** Slows down like after a blow: no will of its own for a while. */
const drift = (f: Figure, dt: number, brake: number) => steer(f, dt, 0, 0, f.intent.yaw, 36, brake);
const pushed = (x: number, z: number, speed: number, rise = 0): Case => ({
  seconds: speed > 1.7 ? 5.4 : 2.2, at: speed > 1.7 ? [0.28, 1.6] : [0.28, 1.4],
  act(f, t, dt) {
    if (f.mode !== 'rise') drift(f, dt, 3.2);
    if (once(t, 0.3, dt)) shove(f, x, z, speed);
    if (rise && once(t, rise, dt)) f.rise(2.4);
  },
});
/** A bullet or a small hard hit: at an offset of a body, turned with the figure. */
export function blow(f: Figure, body: number, off: number[], dir: number[], speed: number, weaken: number) {
  const X = f.body.X, c = Math.cos(f.intent.yaw), s = Math.sin(f.intent.yaw), m = f.s.total * speed;
  f.hit(body, [X[body * 3] + off[0] * c + off[2] * s, X[body * 3 + 1] + off[1], X[body * 3 + 2] - off[0] * s + off[2] * c], [(dir[0] * c + dir[2] * s) * m, dir[1] * m, (-dir[0] * s + dir[2] * c) * m], weaken);
}
const shot = (body: number, off: number[], dir: number[], speed: number, weaken: number): Case => ({
  seconds: 2.6, at: [0.28, 1.5],
  act(f, t, dt) { drift(f, dt, 5); if (once(t, 0.3, dt)) blow(f, body, off, dir, speed, weaken); },
});
const act = (name: ActionName, hit: number, target?: number[], tool: keyof typeof tools = 'none'): Case => ({
  seconds: hit + 1.6, at: [0.28, 0.3 + hit + 0.55],
  act(f, t, dt) { if (!t) f.actor.tool = tools[tool]; steer(f, dt, 0, 0, 0); if (once(t, 0.3, dt)) f.act(name, hit, target, tools[tool]); },
});
/** Dies at 0.3 s and is left to lie. */
const dying = (x: number, z: number): Case => ({ seconds: 5, at: [0.3, 4.9], act(f, t, dt) { if (f.mode === 'up') steer(f, dt, 0, 0, undefined); if (once(t, 0.3, dt)) f.die(x, z); } });
export const cases: Record<string, Case> = {
  /** A leg goes, it falls, and comes on with its arms. */
  crawl: { seconds: 6, at: [0.3, 5.8], who: 'zombie', act(f, t, dt) {
    if (f.mode === 'up') steer(f, dt, 0, 0.8, 0);
    if (once(t, 0.4, dt)) f.cut(11);
    if (once(t, 1.7, dt)) f.crawl();
    if (f.mode === 'crawl' && f.since > 0.8) { const i = f.intent, v = 0.5; i.vx = Math.sin(i.yaw) * v; i.vz = Math.cos(i.yaw) * v; i.x += i.vx * dt; i.z += i.vz * dt; }
  } },
  'arm-off': { seconds: 3, who: 'zombie', act(f, t, dt) { steer(f, dt, 0, 0.9, 0); if (once(t, 0.5, dt)) { f.cut(4); f.gait.shove(0.4, 0); } } },
  /** One habit after the other, for a look at each. */
  ...Object.fromEntries((Object.keys(habits) as HabitName[]).map(h => [h, { seconds: 5, at: [0.9, 1 + habits[h].at(-1)!.t + 0.2], act(f: Figure, t: number, dt: number) { steer(f, dt, 0, 0, 0); f.gait.quietly = true; if (once(t, 1, dt)) f.gait.habit.start(h, false); } }])),
  wait: { seconds: 30, at: [0.3, 24], act: (f, _t, dt) => steer(f, dt, 0, 0, undefined) },
  idle: { seconds: 9, act: (f, _t, dt) => steer(f, dt, 0, 0, undefined) },
  walk: { seconds: 3, at: [2, 2.9], act: go(1.25) },
  jog: { seconds: 3, at: [2, 2.7], act: go(2.4) },
  run: { seconds: 3, at: [2, 2.5], act: go(4.5) },
  /** From standing through every speed to a sprint and back. */
  ramp: { seconds: 9, at: [0.4, 8.4], act: (f, t, dt) => steer(f, dt, 0, 5.2 * Math.max(0, Math.sin(((t - 0.4) * Math.PI) / 8)), 0) },
  stop: { seconds: 3.4, at: [0.9, 2.2], act: (f, t, dt) => steer(f, dt, 0, t > 0.3 && t < 1.2 ? 4.5 : 0, undefined) },
  turn: { seconds: 3, at: [0.8, 1.9], act: (f, t, dt) => steer(f, dt, t > 1 ? 4.5 : 0, t > 1 ? 0 : 4.5, undefined) },
  spin: { seconds: 2.5, at: [0.2, 1.6], act: (f, t, dt) => steer(f, dt, 0, 0, t > 0.3 ? 2.6 : 0) },
  'push-small': pushed(0, -1, 0.3), 'push-small-side': pushed(1, 0, 0.3),
  'push-back': pushed(0, -1, 1.1), 'push-front': pushed(0, 1, 1.1), 'push-left': pushed(1, 0, 1.1), 'push-right': pushed(-1, 0, 1.1),
  'fall-back': pushed(0, -1, 2.2, 1.9), 'fall-front': pushed(0, 1, 2.2, 1.9), 'fall-left': pushed(1, 0, 2.2, 1.9), 'fall-right': pushed(-1, 0, 2.2, 1.9),
  'fall-run': { seconds: 5, at: [0.9, 2.4], act(f, t, dt) { if (f.mode === 'up') steer(f, dt, 0, t < 1 ? 4.5 : 0, undefined); if (once(t, 0.9, dt)) f.fall(0, 1.4); if (once(t, 2.6, dt)) f.rise(2.4); } },
  die: { seconds: 4, at: [0.28, 2], act(f, t, dt) { if (f.mode === 'up') steer(f, dt, 0, 0, undefined); if (once(t, 0.3, dt)) { f.hit(2, [f.body.X[6], f.body.X[7], f.body.X[8] + 0.1], [0, 0, -14]); f.die(0, -0.12); } } },
  'wall-back': { ...pushed(0, -1, 2.4), world: () => new World().add({ x: 0, y: 1, z: -0.62, hx: 1.2, hy: 1, hz: 0.12, yaw: 0 }), at: [0.28, 2.2] },
  'wall-side': { ...pushed(1, 0, 2.4), world: () => new World().add({ x: 0.7, y: 1, z: 0, hx: 0.12, hy: 1, hz: 1.2, yaw: 0 }), at: [0.28, 2.2], az: -1.2 },
  'shot-shoulder': shot(4, [0, 0, 0.05], [0, 0, -1], 0.75, 0.8), 'shot-leg': shot(13, [0, -0.05, 0.05], [0, 0, -1], 0.55, 0.8), 'shot-belly': shot(1, [0, 0, 0.1], [0, 0, -1], 0.8, 0.2), 'shot-head': shot(3, [0, 0.12, 0.1], [0, 0, -1], 0.35, 0.3),
  'die-front': dying(0, 1), 'die-left': dying(1, 0), 'die-right': dying(-1, 0), 'die-back': dying(0, -1),
  'die-head': { seconds: 3, at: [0.28, 1.7], act(f, t, dt) { if (f.mode === 'up') steer(f, dt, 0, 0, undefined); if (once(t, 0.3, dt)) { blow(f, 3, [0, 0.12, 0.1], [0, 0, -1], 0.6, 1); f.die(0, -0.35); } } },
  blast: { seconds: 5.4, at: [0.28, 1.6], act(f, t, dt) { if (f.mode === 'up') steer(f, dt, 0, 0, undefined); if (once(t, 0.3, dt)) { f.blast([0.5, 0, 1], 5); f.fall(-0.75, -1.5); } if (once(t, 2.4, dt)) f.rise(2.4); } },
  kerb: { seconds: 3, at: [0.9, 2.3], world: () => new World().add({ x: 0, y: 0.07, z: 3.2, hx: 2, hy: 0.07, hz: 1.4, yaw: 0 }), act: go(1.6) },
  stairs: { seconds: 5, at: [0.8, 3.6], world: () => [0, 1, 2, 3, 4].reduce((w, i) => w.add({ x: -0.72, y: 0.08 * (i + 1), z: 3.4 + i * 0.32, hx: 1, hy: 0.08 * (i + 1), hz: 2.2, yaw: 0 }), new World()), act: go(1.1) },
  slope: { seconds: 3, at: [1.6, 2.6], world: () => Object.assign(new World(), { flat: false, land: (_x: number, z: number) => 0.3 * Math.max(0, z) }), act: go(1.4) },
  rough: { seconds: 5, at: [1, 3], world: () => Object.assign(new World(), { flat: false, land: (x: number, z: number) => 0.1 + 0.05 * Math.sin(3.1 * x + 1) * Math.cos(2.3 * z) + 0.04 * Math.sin(4.7 * z + x) }), act: go(1.3) },
  backwards: { seconds: 3, at: [1.5, 2.5], act: (f, _t, dt) => steer(f, dt, 0, -1.4, 0) },
  strafe: { seconds: 3, at: [1.5, 2.5], act: (f, _t, dt) => steer(f, dt, 1.8, 0, 0) },
  forehand: act('forehand', 0.25, [0.0, 1.0, 0.95], 'bat'), 'forehand-quick': act('forehand', 5 / 60, [0.0, 1.0, 0.95], 'bat'), backhand: act('backhand', 0.25, [0.0, 1.0, 0.95], 'bat'), overhead: act('overhead', 0.35, [0, 1.15, 0.95], 'bat'),
  combo: { seconds: 2.6, at: [0.2, 1.6], act(f, t, dt) { steer(f, dt, 0, 0, 0); if (once(t, 0.3, dt)) f.act('forehand', 0.2, [0, 1, 0.95], tools.bat); if (once(t, 0.75, dt)) f.act('backhand', 0.2, [0.05, 1, 0.95], tools.bat); if (once(t, 1.2, dt)) f.act('overhead', 0.25, [0, 1.1, 0.95], tools.bat); } },
  carry: { seconds: 4, act(f, t, dt) { f.gait.carry = 1; steer(f, dt, 0, t < 1.2 ? 0 : t < 2.7 ? 1.3 : 4.2, undefined); } },
  'run-swing': { seconds: 2.4, at: [0.9, 1.7], act(f, t, dt) { f.gait.carry = 1; steer(f, dt, 0, 4, undefined); if (once(t, 1, dt)) f.act('forehand', 0.25, [0, 1, f.intent.z + 0.25 * 4 + 0.95], tools.bat); } },
  pistol: { seconds: 3, at: [0.3, 1.7], act(f, t, dt) { steer(f, dt, 0, 0, 0); if (once(t, 0.3, dt)) f.act('aim', 0.3, [0, 1.15, 6], tools.pistol); for (const s of [0.9, 1.25, 1.6]) if (once(t, s, dt)) f.shoot(); if (once(t, 2.2, dt)) f.actor.stop(); } },
  shove: act('shove', 0.3, [0, 0.95, 0.5]), throw: act('throw', 0.42), roar: { ...act('roar', 1), who: 'alpha' },
  bite: { ...act('bite', 0.4, [0, 1.12, 0.55]), who: 'zombie' }, claw: { ...act('claw', 0.35, [0, 1.05, 0.62]), who: 'zombie' }, slam: { ...act('slam', 1, [0, 0.24, 1.25]), who: 'alpha', at: [0.3, 2.2] },
};
