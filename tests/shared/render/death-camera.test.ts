import { expect, test } from 'vitest';
import { BackSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { View } from '../../../src/render/View';
import { DeathCamera, fallCover } from '../../../src/render/game/DeathCamera';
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

test('a canopy beam across the follow angle triggers a cut even through a gap overhead', () => {
  const view = new View();
  const player = courier();
  view.reset(player.transform);
  const cut = new DeathCamera().update(view, player, {
    occludesSegment: (origin, target) => origin.y > 5 && origin.x > target.x + 3,
  });
  view.update(player.transform, 1 / 60, cut);
  expect(view.camera.position.y).toBeLessThan(5);
  // From there she is seen free of everything: the floor under her stays whole, until she stands again.
  expect(view.freeLine).toBe(true);
  player.survivor!.diedAt = null;
  new DeathCamera().update(view, player, { occludesSegment: () => false });
  expect(view.freeLine).toBe(false);
});

test('a first-person handoff stays close through gaps in the roof', () => {
  const view = new View();
  const death = new DeathCamera();
  const player = courier();
  const district = { occludesSegment: () => false };
  view.reset(player.transform);
  view.eye = { heading: 0, pitch: 0, turn() {} };
  player.survivor!.diedAt = null;
  death.update(view, player, district);
  view.eye = undefined;
  player.survivor!.diedAt = 42;
  const cut = death.update(view, player, district);
  view.update(player.transform, 1 / 60, cut);
  expect(view.camera.position.y).toBeLessThan(5);
});

test('a gate outside the district meshes keeps the camera on the courier side', () => {
  const view = new View();
  const player = courier();
  view.reset(player.transform);
  const cut = new DeathCamera().update(
    view,
    player,
    { occludesSegment: origin => origin.y > 5 },
    { clear: (point, radius) => point.x + radius < 3 },
  );
  view.update(player.transform, 1 / 60, cut);
  expect(view.camera.position.x).toBeLessThan(player.transform.x);
});

test('a level-drawn canvas with no district mesh or collider keeps the death lens underneath', () => {
  const view = new View();
  const player = courier();
  view.reset(player.transform);
  const object = new Group();
  object.position.set(2, 3.65, 13);
  const canvas = new Mesh(new PlaneGeometry(10, 10));
  canvas.rotation.x = Math.PI / 2;
  object.add(canvas);
  const death = new DeathCamera();
  const district = { occludesSegment: () => false };
  const cut = death.update(view, player, district, undefined, [{ object }]);
  view.update(player.transform, 1 / 60, cut);
  expect(cut).toBe(true);
  expect(view.camera.position.y).toBeLessThan(object.position.y);
  expect(view.freeLine).toBe(true);
  expect(death.update(view, player, district, undefined, [{ object }])).toBe(false);
});

test('a wreck can hide a shoulder even when the centre ray is clear', () => {
  const view = new View(),
    player = courier(),
    death = new DeathCamera();
  view.reset(player.transform);
  const { x, y, z } = player.transform,
    onUsualSide = (p: Vector3) => (p.x - x) * Math.sin(view.azimuth) + (p.z - z) * Math.cos(view.azimuth) > 0.5;
  const cut = death.update(view, player, {
    occludesSegment: (from, to) => from.y > y + 5 || (onUsualSide(from) && to.y < y - 0.4),
  });
  view.update(player.transform, 1 / 60, cut);
  expect(cut).toBe(true);
  expect(onUsualSide(view.camera.position)).toBe(false);
  expect(view.freeLine).toBe(true);
});

test('a large merged roof hides her as its whole would, from the same side, and a far one is not asked', () => {
  for (const mirrored of [1, -1]) {
    const roof = new Mesh(new PlaneGeometry(200, 200, 60, 60), new MeshBasicMaterial()),
      far = new Mesh(new PlaneGeometry(10, 10));
    roof.rotation.x = Math.PI / 2;
    roof.position.y = 3;
    roof.scale.x = mirrored;
    far.position.set(40, 0, 0);
    const object = new Group().add(roof, far),
      her = new Vector3(3, 0, 4),
      cover = fallCover([{ object }], undefined, her);
    const sky = new Vector3(3.2, 5, 4.1);
    expect(cover.occludesSegment(her, sky)).toBe(true);
    roof.material.side = BackSide;
    expect(cover.occludesSegment(her, sky), 'either way round').toBe(true);
    expect(cover.occludesSegment(her, new Vector3(3.2, 2.5, 4.1))).toBe(false);
    expect(cover.occludesSegment(her, new Vector3(45, 0, 0)), 'beyond the reach').toBe(false);
  }
});
