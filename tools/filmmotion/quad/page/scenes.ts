// What the animal does in each scene. `drive` is called before every tick of 1/60 s.
import type { Beast } from '../beast';
export type Scene = { seconds: number; from?: number; about: string; drive: (b: Beast, t: number) => void };
const once = (t: number, at: number) => Math.abs(t - at) < 1 / 120;
const run = (v: number, about: string, from = 2): Scene => ({ seconds: from + 2, from, about, drive: b => void (b.intent.speed = v) });
/** In front of its face, a grown-up's eyes. */
const friend = (b: Beast, side = 0.35) => [b.root.at[0] + Math.sin(b.root.yaw + side) * 1.1, 1.3, b.root.at[2] + Math.cos(b.root.yaw + side) * 1.1];
export const scenes: Record<string, Scene> = {
  stand: { seconds: 6, about: 'stands, breathes, looks around', drive: () => {} },
  walk: run(0.62, 'walks'), trot: run(1.7, 'trots'), run: run(4.6, 'runs'),
  start: { seconds: 6, about: 'from standing to a run and back', drive: (b, t) => void (b.intent.speed = t < 0.6 ? 0 : t < 1.8 ? 0.7 : t < 3 ? 2 : t < 4.6 ? 4.6 : 0) },
  turn: { seconds: 6, from: 1, about: 'trots along a snake line', drive: (b, t) => ((b.intent.speed = 1.6), (b.intent.yaw = 1.2 * Math.sin(t * 1.6))) },
  round: { seconds: 3, from: 0.5, about: 'turns round on the spot', drive: (b, t) => void (b.intent.yaw = t > 0.8 ? 2.6 : 0) },
  sit: { seconds: 7, about: 'sits down, looks up, stands up', drive: (b, t) => ((b.intent.sit = t > 0.8 && t < 5.4), (b.intent.look = t > 1.4 && t < 5 ? friend(b) : null), (b.intent.mood = t > 2.4 && t < 5 ? 'happy' : 'calm')) },
  lie: { seconds: 6, about: 'lies down', drive: (b, t) => void (b.intent.lie = t > 0.8 && t < 4.8) },
  bark: { seconds: 3, from: 0.3, about: 'barks twice', drive: (b, t) => { b.intent.mood = 'alert'; if (once(t, 0.7) || once(t, 1.3)) b.act('bark'); } },
  growl: { seconds: 3, about: 'growls at something in front', drive: b => ((b.intent.mood = 'growl'), (b.intent.look = [0.3, 0.7, 3])) },
  pant: { seconds: 4, from: 1.2, about: 'pants with its tongue out, happy', drive: b => ((b.intent.tongue = true), (b.intent.mood = 'happy'), (b.intent.look = friend(b))) },
  gape: { seconds: 4, from: 1.2, about: 'pants with a level head', drive: b => ((b.intent.tongue = true), (b.intent.mood = 'happy')) },
  afraid: { seconds: 3, about: 'is afraid', drive: b => ((b.intent.mood = 'afraid'), (b.intent.look = [0.6, 0.9, 2])) },
  shake: { seconds: 2.6, about: 'shakes itself', drive: (b, t) => { if (once(t, 0.4)) b.act('shake'); } },
  leap: { seconds: 3, from: 1, about: 'runs and leaps', drive: (b, t) => { b.intent.speed = 3.6; if (once(t, 1.3)) b.act('leap'); } },
  bite: { seconds: 2, from: 0.3, about: 'snaps at something', drive: (b, t) => { b.intent.mood = t < 1.4 ? 'growl' : 'calm'; if (once(t, 0.6)) b.act('bite'); } },
  hurt: { seconds: 1.5, from: 0.3, about: 'is hit', drive: (b, t) => { if (once(t, 0.5)) b.act('hurt'); } },
  fall: { seconds: 3, about: 'falls and lies', drive: (b, t) => void (b.intent.dead = t > 0.5) },
};
