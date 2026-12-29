// Scenes that show hair, cloth and faces, for films (page/film and life/film).
import { steer, shove, type Case } from '../cases';
import { tools } from '../core/actions';
import { B } from '../core/skeleton';

const once = (t: number, at: number, dt: number) => t >= at && t < at + dt - 1e-6;
/** Someone at a place, as high as a head. */
const enemy = (x: number, z: number, y = 1.25) => [x, y, z];
export const scenes: Record<string, Case> = {
  /** Every expression by name, one after the other, 1.5 s each (film.mts and the page act them through `mood`). */
  'life-faces': { seconds: 18, at: [0.75, 17.25], act: (f, _t, dt) => { f.gait.quietly = true; steer(f, dt, 0, 0, 0); } },
  /** Runs, stops dead, turns on the spot. */
  'life-run-stop': { seconds: 4.4, at: [0.5, 2.9], act: (f, t, dt) => steer(f, dt, 0, t > 0.2 && t < 1.4 ? 4.5 : 0, undefined) },
  'life-turn': { seconds: 3.4, at: [0.8, 2.3], act: (f, t, dt) => steer(f, dt, t > 1 ? 4.5 : 0, t > 1 ? 0 : t > 0.2 ? 4.5 : 0, undefined) },
  'life-shove': { seconds: 3.2, at: [0.2, 1.9], act(f, t, dt) { steer(f, dt, 0, 0, f.intent.yaw, 36, 3.2); if (once(t, 0.3, dt)) shove(f, 0.3, -1, 1.25); } },
  'life-fall': { seconds: 6.2, at: [0.2, 5.4], act(f, t, dt) { if (f.mode === 'up') steer(f, dt, 0, 0, undefined, 36, 3.2); if (once(t, 0.3, dt)) shove(f, 0.2, -1, 2.2); if (once(t, 2.2, dt)) f.rise(2.4); } },
  'life-swing': { seconds: 2.6, at: [0.2, 1.7], act(f, t, dt) { f.gait.carry = 1; f.intent.look = enemy(0, 1.6); steer(f, dt, 0, 0, 0); if (once(t, 0.4, dt)) f.act('forehand', 0.25, [0, 1, 0.95], tools.bat); } },
  /** Shambles, sees, tears the eyes open, bites. */
  'life-lunge': { seconds: 3.4, at: [1.0, 2.9], who: 'zombie', act(f, t, dt) { if (t > 0.6) f.intent.look = [0, 1.15, 2.9]; steer(f, dt, 0, t < 1.5 ? 0.85 : t < 2 ? 1.6 : 0, 0); if (once(t, 1.75, dt)) f.act('bite', 0.45, [0, 1.1, f.intent.z + 0.95]); } },
  'life-shamble': { seconds: 6, at: [1, 5], who: 'zombie', act: (f, _t, dt) => steer(f, dt, 0, 0.85, undefined) },
  'life-roar': { seconds: 3.6, at: [0.2, 3.2], who: 'alpha', act(f, t, dt) { steer(f, dt, 0, 0, 0); if (once(t, 0.4, dt)) f.act('roar', 1); } },
  'life-slam': { seconds: 3.4, at: [0.3, 2.7], who: 'alpha', act(f, t, dt) { f.intent.look = enemy(0, 2.4, 1.2); steer(f, dt, 0, 0, 0); if (once(t, 0.4, dt)) f.act('slam', 1, [0, 0.24, 1.25]); } },
  'life-stomp': { seconds: 4, at: [2, 3.4], who: 'alpha', act: (f, t, dt) => steer(f, dt, 0, t < 3 ? 2.6 : 0, undefined, 5, 7) },
  /** An enemy comes close, stays, goes away again: glances, fear, relief. */
  'life-scared': { seconds: 8.5, at: [0.5, 8], who: 'resident', act(f, t, dt) {
    const d = t < 1.5 ? 6 : t < 3 ? 6 - (t - 1.5) * 3 : t < 5 ? 1.5 : 1.5 + (t - 5) * 3.5;
    f.intent.look = t > 1.4 && t < 6.6 ? enemy(0.5 * d, 0.86 * d) : undefined;
    const near = 1 - Math.min(1, Math.max(0, (d - 1.5) / 3));
    f.intent.scared += (near - f.intent.scared) * Math.min(1, dt * 5);
    steer(f, dt, 0, t > 3 && t < 3.7 ? -1.1 : 0, 0);
  } },
  'life-idle': { seconds: 9, at: [0.3, 8.7], act: (f, _t, dt) => steer(f, dt, 0, 0, undefined) },
  'life-hit': { seconds: 2.4, at: [0.27, 1.2], act(f, t, dt) { steer(f, dt, 0, 0, f.intent.yaw, 36, 5); f.intent.look = enemy(0, 1.4); if (once(t, 0.3, dt)) shove(f, 0.5, -1, 0.9); } },
  /** A hard shot in the belly, as on the page: doubles up, half falls, steps back. */
  'life-gut': { seconds: 3, at: [0.25, 1.6], act(f, t, dt) { steer(f, dt, 0, 0, 0); if (!once(t, 0.4, dt)) return; const X = f.body.X, r = f.s.radius[B.belly], i = f.intent, y = i.yaw; i.vx -= Math.sin(y) * 0.9; i.vz -= Math.cos(y) * 0.9; f.hit(B.belly, [X[B.belly * 3] + Math.sin(y) * r, X[B.belly * 3 + 1], X[B.belly * 3 + 2] + Math.cos(y) * r], [-Math.sin(y) * f.s.total * 0.65, 0, -Math.cos(y) * f.s.total * 0.65], 0.75); } },
  /** Hung over a kerb, upside down and dragged: hair and hems have to follow the ground, not the body. */
  'life-spin': { seconds: 3, at: [0.2, 2], act: (f, t, dt) => steer(f, dt, 0, 0, t > 0.3 && t < 1.1 ? f.intent.yaw + 1 : f.intent.yaw, 36, 54, 9) },
  /** With a box on the back, a shield or a stick: falls dead on the back or the face, is thrown and gets up without the box. */
  'things-dead': { seconds: 5, at: [0.8, 4.8], who: 'driver-infected', act(f, t, dt) { if (f.mode === 'up') steer(f, dt, 0, 0.8, 0); if (once(t, 1, dt)) f.fall(0, -0.9, true); } },
  'things-dead-front': { seconds: 5, at: [0.8, 4.8], who: 'driver-infected', act(f, t, dt) { if (f.mode === 'up') steer(f, dt, 0, 0.8, 0); if (once(t, 1, dt)) f.fall(0, 0.9, true); } },
  'things-thrown': { seconds: 6, at: [0.8, 5.8], who: 'driver-infected', act(f, t, dt) { if (f.mode === 'up') steer(f, dt, 0, t < 1 ? 0.8 : 0, 0); if (once(t, 1, dt)) f.fall(0, -1.1, false); if (once(t, 2.7, dt)) f.rise(2); } },
  /** Behind the shield: stands, walks, strikes over it; it gives way and is taken up again; runs. */
  'things-shield': { seconds: 7, at: [0.4, 6.8], who: 'riot-infected', act(f, t, dt) {
    f.intent.look = enemy(0, f.intent.z + 1.2);
    steer(f, dt, 0, t < 0.8 ? 0 : t < 2 ? 0.8 : t < 5.8 ? 0 : 2.6, 0);
    if (once(t, 2.3, dt)) f.act('claw', 0.45, [0, 0.9, f.intent.z + 0.6]);
    if (once(t, 3.8, dt)) f.carried.broken(1.5);
  } },
  /** Pushed from the front, then to the ground: the plate stays before him, and slips after the arm. */
  'things-shoved': { seconds: 4.4, at: [0.4, 4.2], who: 'riot-infected', act(f, t, dt) {
    if (f.mode === 'up') steer(f, dt, 0, 0, 0, 36, 3.2);
    if (once(t, 0.8, dt)) shove(f, 0, -1, 1.1);
    if (once(t, 2.6, dt)) f.fall(0, 0);
  } },
  'things-stick': { seconds: 6, at: [0.4, 5.8], who: 'elder', act: (f, t, dt) => steer(f, dt, 0, t < 0.6 ? 0 : t < 4 ? 0.8 : 0, 0) },
};
