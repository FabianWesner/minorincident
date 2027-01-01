import { expect, test } from 'vitest';
import { Blasts } from '../../../src/render/vfx/Blasts';
import { FxPool } from '../../../src/render/vfx/FxPool';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { GameEvent } from '../../../src/sim/world/types';

// l7-rocket-fx (PO: "L7 - The explosions of the rocket launchers are completely lost"): a ground blast drew its fireball,
// scorch and debris at y = 0, buried under L7's 3.9 m Northgate street. Ground blasts draw on the surface they are given.
const world = { level: null, systems: { districts: null }, entities: { restoreEpoch: 0 } } as unknown as SimWorld;
const blast = (defId: string, fx: string, y: number) =>
  ({ type: 'explosion', tick: 1, defId, cls: 'small', fx, sourceId: 1, position: { x: 4, y, z: 2 }, radius: 4 }) as Extract<GameEvent, { type: 'explosion' }>;
const lowestFireball = (b: Blasts) => {
  const origin = (b as unknown as { fb: { fbOrigin: { getY(i: number): number } }; fireballs: { count: number } });
  let y = Infinity;
  for (let i = 0; i < origin.fireballs.count; i++) y = Math.min(y, origin.fb.fbOrigin.getY(i));
  return y;
};

test('ground blasts sit on the drawn surface (raised streets), air bursts on their own height', () => {
  const make = () => new Blasts(world, { particles: new FxPool(64, 'particle'), shake: () => {} });
  const flat = make();
  flat.play(blast('explosion.grenade', 'blast.small', 0.7));
  expect(lowestFireball(flat)).toBeGreaterThanOrEqual(0.4);
  expect(lowestFireball(flat)).toBeLessThan(1);
  const raised = make();
  raised.play(blast('explosion.grenade', 'blast.small', 0.7), 3.9);
  expect(lowestFireball(raised), 'grenade on the 3.9 m street').toBeGreaterThanOrEqual(3.9 + 0.4);
  const rocket = make();
  rocket.play({ ...blast('explosion.rocket', 'blast.medium', 3.9), cls: 'medium', radius: 6 }, 0);
  expect(lowestFireball(rocket), 'the air burst keeps its burst height').toBeGreaterThanOrEqual(3.9 + 0.4);
});

test('fire and soot are blended volumes: no opaque shell of a near blast can wall off the picture', () => {
  const b = new Blasts(world, { particles: new FxPool(64, 'particle'), shake: () => {} }), { material } = b.fireballs;
  expect(material).toMatchObject({ transparent: true, depthWrite: false });
});
