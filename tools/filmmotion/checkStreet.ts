import type { EntitySnapshot } from '../../src/sim/world/types';
import type { Character } from './cast';
import { calm } from './core/gait';
import type { Figure } from './core/figure';
import { World } from './core/world';
import { type Body, Moves } from './crowd/street/moves';
import { make } from './load';

const ankles = (f: Figure) => ['footL', 'footR'].map(n => f.skin.place[f.s.joints.indexOf(n)]);

/** The game's street: the feet stay under a runner however slowly the pictures come, and nobody stands with both heels over a kerb's edge. */
export function checkStreet(who: Character[], say: (good: boolean, line: string) => void) {
  for (const w of who) {
    // The infected drag a foot at any pace: only what slow pictures add counts.
    const own = slow(w, 1);
    for (const went of [3, 6]) {
      const behind = slow(w, went);
      say(behind < own + 0.1, `${w} runs through the street, ${60 / went} pictures a second: both feet behind the hip in ${(100 * behind).toFixed(0)}% of them, ${(100 * own).toFixed(0)}% at 60`);
    }
    let high = 0, all = 0, where = '';
    for (let k = 0; k < 12; k++) for (const z of [-0.05, 0.05, 0.13]) {
      const world = new World(), yaw = (k * Math.PI) / 6, f = make(w, world, calm(0, z - 0.35, yaw), 3), i = f.intent;
      world.flat = false;
      world.land = (_, z) => 0.13 * Math.min(1, Math.max(0, 0.5 - z * 10));
      for (let t = 0; t < 300; t++) { const by = Math.min(z - i.z, 0.8 / 60); i.z += by; i.vz = by * 60; f.tick(1 / 60); }
      all++;
      if (Math.min(...ankles(f).map(p => p[1] - world.land(p[0], p[2]))) <= f.s.ankle + 0.06) continue;
      high++;
      where = ` (heading ${yaw.toFixed(1)}, ${(z * 100).toFixed(0)} cm from the edge)`;
    }
    say(!high, `${w} stops at a kerb: both heels in the air ${high} of ${all} times${where}`);
  }
}

/** Share of the pictures in which both feet are behind the hip of somebody who runs at 5.5 m/s, `went` ticks of the game a picture. */
function slow(who: Character, went: number) {
  const e = { id: 88, transform: { x: 0, z: 0, yaw: 0 }, health: { current: 100 }, civilian: { state: 'flee' } } as unknown as EntitySnapshot, game = { tick: 0, entities: { get: () => e } };
  const moves = new Moves(game, new World(), () => 2), life = { level: 1, tick() {} };
  let f!: Figure, behind = 0, all = 0;
  const body = { get figure() { return f; }, shown: { life }, still: false, reset(world: World, x: number, z: number, yaw: number, seed: number) { f = make(who, world, calm(x, z, yaw), seed); }, cut() {}, keep() {}, jumped() {}, hold() {} } as unknown as Body;
  moves.enter(e, who, body);
  for (let t = 1; t < 360; t++) {
    e.transform.x += 5.5 / 60;
    game.tick = t;
    if (t % went) continue;
    moves.step(Math.min(2, went), [e.transform.x, 10, 0], 2000 / f.s.height, 60);
    if (t < 120) continue;
    all++;
    if (ankles(f).every(p => p[0] < f.skin.hip[0] - 0.05)) behind++;
  }
  return behind / all;
}
