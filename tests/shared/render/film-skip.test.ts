import { expect, it } from 'vitest';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { known } from '../../../tools/filmmotion/checkHold';
import { World } from '../../../tools/filmmotion/core/world';
import { calm } from '../../../tools/filmmotion/core/gait';
import { Moves, type Body } from '../../../tools/filmmotion/crowd/street/moves';
import { make } from '../../../tools/filmmotion/load';

/** A load, a scene and a hidden tab all let much time pass without a picture. */
it.skipIf(!known).each(['on her way', 'at rest'])('whoever was moved far while no picture was drawn stands there at once, and is not dragged there: %s', how => {
  const rests = how === 'at rest', id = rests ? 2 : 1, who = rests ? 'neighbour-man' : 'heroine';
  const ground = new World();
  let figure = make(who, ground, calm(0, 0, 0));
  const body = {
    get figure() { return figure; },
    shown: { life: {} }, still: false, keep() {}, hold() {}, cut() {}, jumped() {},
    reset(w: World, x: number, z: number, yaw: number) { figure = make(who, w, calm(x, z, yaw)); },
  } as unknown as Body;
  const e = { id, transform: { x: 0, y: 0, z: 0, yaw: 0 }, health: { current: 100 } } as unknown as EntitySnapshot;
  if (rests) e.civilian = { state: 'calm' } as EntitySnapshot['civilian'];
  const game = { tick: 0, entities: { get: () => e } };
  const moves = new Moves(game, ground, () => 2);
  moves.enter(e, who, body);
  if (rests) moves.all.get(id)!.rest = { does: 'stand', turn: 0, said: 0, nature: { courage: 0.5, temper: 0.5, company: 0.5, wits: 0.5, expression: 0.5 } };
  const hip = () => figure.body.X;
  const go = (n: number) => { for (let i = 0; i < n; i++) { game.tick++; moves.step(1, [e.transform.x, 4, 5], 1250, 1); } };
  go(30);
  const high = hip()[1];
  // Seventy seconds and thirty metres on, in one picture.
  game.tick += 4200;
  e.transform.x = 30;
  for (let i = 0; i < 90; i++) {
    go(1);
    expect(Math.hypot(hip()[0] - 30, hip()[2]), `picture ${i}: not where the game has them`).toBeLessThan(0.25);
    expect(hip()[1], `picture ${i}: not upright`).toBeGreaterThan(high * 0.85);
  }
});

it.skipIf(!known).each([1, 9])('whom a scene gives another place walks there, but after a cut already stands there, in a crowd where only some are looked after (%i pictures in)', pictures => {
  const ground = new World();
  let figure = make('neighbour-man', ground, calm(0, 0, 0));
  const body = {
    get figure() { return figure; },
    shown: { life: {} }, still: false, keep() {}, hold() {}, cut() {}, jumped() {},
    reset(w: World, x: number, z: number, yaw: number) { figure = make('neighbour-man', w, calm(x, z, yaw)); },
  } as unknown as Body;
  const e = { id: 2, transform: { x: 0, y: 0, z: 0, yaw: 0 }, health: { current: 100 }, civilian: { state: 'calm' } } as unknown as EntitySnapshot;
  let cut = false;
  const game = { tick: 0, entities: { get: () => e } };
  const moves = new Moves(game, ground, at => (cut && at[0] < 4 ? 0 : 2));
  moves.enter(e, 'neighbour-man', body);
  const rest = { does: 'stand', turn: 0, said: 0, nature: { courage: 0.5, temper: 0.5, company: 0.5, wits: 0.5, expression: 0.5 } } as NonNullable<ReturnType<typeof moves.all.get>>['rest'];
  moves.all.get(2)!.rest = rest;
  const go = (n: number) => { for (let i = 0; i < n; i++) { game.tick++; moves.step(1, [0, 4, 5], 1250, pictures); } };
  const off = () => Math.hypot(figure.body.X[0] - 8, figure.body.X[2]);
  go(30);
  rest!.place = [8, 0, 0];
  go(30);
  expect(off(), 'on foot without a cut').toBeGreaterThan(5);
  // The new picture shows the other place only.
  cut = true;
  moves.faceAnew();
  for (let i = 0; i < 60; i++) {
    go(1);
    expect(off(), `tick ${i}`).toBeLessThan(0.3);
  }
});
