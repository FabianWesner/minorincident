// How she gets out of what she sat in: over the footholds one after the other, upright, a hand on the frame, and on into the walk.
// node --import tsx tools/filmmotion/checkAlight.ts [figure, else she as the game draws her] [--strip FOLDER]
import { pathToFileURL } from 'node:url';
import { inGame } from './checkHold';
import type { Character } from './cast';
import { Alight, type Doorway } from './core/alight';
import { qaxis } from './core/math';
import { calm } from './core/gait';
import { Seated } from './core/seated';
import { World } from './core/world';
import { load, make } from './load';
import { shotOf, strip, type Shot } from './preview';

type Scene = { name: string; seat: number[]; fit: number; door: Doorway; /** Runs on as soon as she stands. */ runs?: number };
/** Metres of the vehicle: +x the way out, y over the road, +z its front. The sizes are those of the game's vehicles. */
const out = Math.PI / 2;
export const scenes: Scene[] = [
  { name: 'saloon', seat: [-0.5, 0.62, 0], fit: 0.68, door: { low: true, yaw: out, hand: 0, rail: [0, 1.15, -0.42], treads: [[-0.05, 0.33, 0], [0.55, 0, 0.05]] } },
  { name: 'engine', seat: [-0.8, 1.57, 0.4], fit: 0.9, door: { low: false, yaw: out, hand: 0, rail: [0.02, 1.75, -0.42], treads: [[-0.1, 0.92, 0], [0.12, 0.46, 0], [0.72, 0, 0]] } },
  { name: 'engine left', seat: [-0.8, 1.57, -0.4], fit: 0.9, door: { low: false, yaw: out, hand: 1, rail: [0.02, 1.75, 0.42], treads: [[-0.1, 0.92, 0], [0.12, 0.46, 0], [0.72, 0, 0]] }, runs: 4.2 },
  { name: 'coach', seat: [-0.45, 1.6, -0.2], fit: 0.85, door: { low: false, yaw: out, hand: 0, rail: [0.05, 1.6, -0.45], treads: [[-0.1, 0.86, 0], [0.15, 0.5, 0], [0.8, 0, 0]] } },
];
/** Radians from upright, metres a foot that should stand is off its place, metres the hip or a foot goes in one tick, the lowest point of a sole. */
export type Alighted = { scene: string; lean: number; slip: number; hip: number; foot: number; low: number; first: number; second: number; done: number };
const dt = 1 / 60;

export function alights(who: Character, frame?: (scene: string, t: number, shot: Shot, world: World) => void): Alighted[] {
  const { s } = load(who), names = ['footL', 'footR'].map(n => s.joints.indexOf(n)), chest = s.joints.indexOf('chest'), neck = s.joints.indexOf('neck');
  return scenes.map(({ name, seat, fit, door, runs }) => {
    const world = new World(), last = door.treads.at(-1)!, f = make(who, new World(), calm(last[0], last[2], door.yaw)), sitting = new Seated(s);
    for (const [n, [x, y]] of door.treads.slice(0, -1).entries()) world.add({ x: x + (n ? 0 : -0.45), y: y / 2, z: 0, hx: n ? 0.14 : 0.55, hy: y / 2, hz: 0.45, yaw: 0 });
    // Heading of the seat: the front of the vehicle.
    const held = sitting.sit([seat[0], seat[1] - sitting.support, seat[2]], qaxis([], 0, 1, 0, 0), 0.45), a = new Alight(s);
    a.begin(held, 0, fit, door);
    for (let k = 0; k < 30; k++) f.tick(dt);
    const r: Alighted = { scene: name, lean: 0, slip: 0, hip: 0, foot: 0, low: 9, first: 0, second: 0, done: a.done };
    let was: number[][] | undefined;
    for (let k = 0; k * dt < a.done + 0.5; k++) {
      const t = k * dt, going = runs ? Math.min(runs, 9 * Math.max(0, t - a.done)) : 0;
      f.intent.vx = going; f.intent.x += going * dt;
      f.tick(dt);
      const skin = t < a.done ? a.draw(t, f.skin, f.skin.hip) : f.skin, size = t < a.done ? a.size(t) : 1;
      // Smaller about the hip, as the game draws her in a seat.
      const place = skin.place.map(p => p.map((v, c) => skin.hip[c] + (v - skin.hip[c]) * size));
      const now = [skin.hip.slice(), ...names.map(j => place[j].slice())], up = place[neck].map((v, c) => v - place[chest][c]), back = place[neck].map((v, c) => v - skin.hip[c]);
      r.lean = Math.max(r.lean, Math.acos(back[1] / Math.hypot(...back)), Math.acos(up[1] / Math.hypot(...up)) - 0.2);
      if (was) {
        const gone = now.map((p, i) => Math.hypot(...p.map((v, c) => v - was![i][c])));
        r.hip = Math.max(r.hip, gone[0]); r.foot = Math.max(r.foot, gone[1], gone[2]);
      }
      was = now;
      const [first, second] = [now[1][1], now[2][1]].map(y => y - s.ankle).sort((p, q) => p - q);
      if (!r.first && first < 0.03) r.first = t;
      if (!r.second && second < 0.03) r.second = t;
      r.low = Math.min(r.low, first);
      frame?.(name, t, { ...shotOf(skin, `${name} ${t.toFixed(2)}`), place }, world);
    }
    r.slip = a.miss;
    return r;
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const a = process.argv.slice(2), at = a.indexOf('--strip'), folder = at < 0 ? undefined : a.splice(at, 2)[1], who = a[0] ?? inGame();
  const all = new Map<string, { shots: Shot[]; world: World }>();
  for (const r of alights(who, folder ? (scene, t, shot, world) => { if (Math.round(t * 60) % 4 === 0) { const s = all.get(scene) ?? { shots: [], world }; s.shots.push(shot); all.set(scene, s); } } : undefined))
    console.log(`${r.scene.padEnd(12)} leans ${((r.lean * 180) / Math.PI).toFixed(0)}°, first foot down ${r.first.toFixed(2)} s, second ${r.second.toFixed(2)} s, over ${r.done.toFixed(2)} s, standing foot off by ${(r.slip * 100).toFixed(1)} cm, hip ${(r.hip * 100).toFixed(1)} and foot ${(r.foot * 100).toFixed(1)} cm a tick, lowest ankle ${(r.low * 100).toFixed(1)} cm`);
  for (const [scene, { shots, world }] of all) for (const [side, azimuth] of [['front', 0.9], ['back', 2.5]] as const)
    strip(`${folder}/alight-${scene.replace(' ', '-')}-${side}.jpg`, [{ glb: load(who).glb, shots }], world, { azimuth, elevation: 0.25, tall: 2.6, w: 200, h: 260, columns: 9, follow: false, centre: [0.3, 1.05, 0] });
}
