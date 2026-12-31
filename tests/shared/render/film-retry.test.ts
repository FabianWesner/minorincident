import { expect, it } from 'vitest';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { known } from '../../../tools/filmmotion/checkHold';
import { World } from '../../../tools/filmmotion/core/world';
import { calm } from '../../../tools/filmmotion/core/gait';
import { Moves, type Body, type One } from '../../../tools/filmmotion/crowd/street/moves';
import type { WeaponName } from '../../../tools/filmmotion/core/weapons';
import { eyes } from '../../../tools/filmmotion/crowd/street/given';
import { make } from '../../../tools/filmmotion/load';

/** What she dies with falls to the ground. After the retry the game still has it for her. */
it.skipIf(!known).each([
  ['axe', 0],
  ['bat', 0],
  ['pistol', 25],
] as [WeaponName, number][])('after a death the %s is in her hand again, %i metres on', (weapon, on) => {
  const ground = new World();
  let figure = make('heroine', ground, calm(0, 0, 0));
  const body = {
    get figure() { return figure; },
    shown: { life: {} }, still: false, keep() {}, cut() {}, jumped() {},
    hold(name: WeaponName | 'none') { figure.wield(name === 'none' ? undefined : name); },
    // As page/doll.ts does it: a new life has in its hand what the old one had.
    reset(w: World, x: number, z: number, yaw: number) { figure = make('heroine', w, calm(x, z, yaw)); figure.wield(weapon); },
  } as unknown as Body;
  const e = { id: 1, transform: { x: 0, y: 0, z: 0, yaw: 0 }, health: { current: 100 }, survivor: {} } as unknown as EntitySnapshot;
  const game = { tick: 0, entities: { get: () => e } };
  // She has got out of no car: the game says so with null.
  eyes.courier = { car: null } as unknown as typeof eyes.courier;
  const moves = new Moves(game, ground, () => 2);
  moves.enter(e, 'heroine', body, { step() {}, attack() {} } as unknown as One['hands']);
  const go = (n: number) => { for (let i = 0; i < n; i++) { game.tick++; moves.step(1, [e.transform.x, 4, 5], 1250, 1); } };
  go(30);
  const high = figure.body.X[1];
  for (let death = 0; death < 2; death++) {
    e.health.current = 0;
    go(120);
    expect(figure.loose, 'it falls out of the hand of the dead').toBeDefined();
    e.health.current = 100;
    e.transform.x += on;
    go(2);
    expect(figure.loose).toBeUndefined();
    expect(figure.weapon).toBeDefined();
    go(30);
    expect(figure.dead).toBe(false);
    expect(figure.body.X[1], 'on her feet').toBeGreaterThan(high * 0.9);
    expect(Math.hypot(figure.body.X[0] - e.transform.x, figure.body.X[2]), 'where the game has her').toBeLessThan(0.3);
  }
  eyes.courier = undefined;
});
