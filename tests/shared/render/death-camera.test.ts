import { expect, test } from 'vitest';
import type { Vector3 } from 'three';
import { View } from '../../../src/render/View';
import { DeathCamera } from '../../../src/render/game/DeathCamera';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const courier = () => ({ transform: { x: 2, y: 1.59, z: 13 }, survivor: { diedAt: 20 } }) as EntitySnapshot;

test.each([1, 1.5])('covered death at zoom %s cuts below the roof, keeps the director pose and releases on retry', zoom => {
  const view = new View();
  const player = courier();
  const death = new DeathCamera();
  view.reset(player.transform);
  view.zoom(Math.log(zoom), true);
  const position = view.simCamera.position.clone();
  const projection = view.simCamera.projectionMatrix.clone();
  const district = {
    // Low ceiling, with a wall on the usual camera side.
    occludesSegment: (origin: Vector3) => origin.y > 4.2 || origin.x > 2.4,
  };
  const cut = death.update(view, player, district);
  view.update(player.transform, 1 / 60, cut);
  view.present(0.1);
  expect(view.camera.position.y).toBeLessThan(4.2);
  expect(view.camera.position.y).toBeGreaterThan(player.transform.y);
  expect(view.camera.position.x).toBeLessThan(2.4);
  expect(view.cameraTarget.x).toBe(player.transform.x);
  expect(view.cameraTarget.z).toBe(player.transform.z);
  expect(view.simCamera.position).toEqual(position);
  expect(view.simCamera.projectionMatrix).toEqual(projection);
  expect(death.update(view, player, district)).toBe(false);
  player.survivor!.diedAt = null;
  const retry = death.update(view, player, district);
  view.update(player.transform, 1 / 60, retry);
  view.present(0.1);
  expect(view.playLens).toBeUndefined();
  expect(view.camera.position).toEqual(position);
  expect(view.camera.projectionMatrix).toEqual(projection);
});

test('a ceiling visible only from below still rejects a lens inside the slab', () => {
  const view = new View();
  const player = courier();
  view.reset(player.transform);
  const cut = new DeathCamera().update(view, player, {
    occludesSegment: (origin, target) => origin.y < 3.6 && target.y >= 3.6,
  });
  view.update(player.transform, 1 / 60, cut);
  expect(view.camera.position.y).toBeLessThan(3.6);
});

test('an open-air death leaves the original follow shot intact', () => {
  const view = new View();
  const player = courier();
  view.reset(player.transform);
  const before = view.getState();
  expect(new DeathCamera().update(view, player, { occludesSegment: () => false })).toBe(false);
  view.update(player.transform, 1 / 60);
  expect(view.getState()).toEqual(before);
});
