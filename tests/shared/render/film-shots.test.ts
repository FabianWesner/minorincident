import { expect, test } from 'vitest';
import { View } from '../../../src/render/View';
import type { LevelViewHost } from '../../../src/render/levelView';
import { Shots, type Shot } from '../../../src/render/shots';

const actor = { x: 2, y: 0.72, z: 3 };
const partner = { x: 3, z: 3 };
const shot: Shot = { size: 'two', frame: [0.5, 1, 90, 3, 0, 30, -0.5, 0.5] };
function stage(blocked: (z: number) => boolean) {
  const view = new View();
  view.reset(actor);
  return {
    view,
    world: { solids: { clear: () => true } },
    districts: () => ({ occlusion: { occludesSegment: ({ z }: { z: number }) => blocked(z) } }),
  } as unknown as LevelViewHost;
}

test('try the next angle on the same side, then give back the game camera', () => {
  const shots = new Shots();
  const host = stage(z => z >= 5.99);
  expect(shots.frame(host, actor, partner, 0, shot, 0)).toBe(shots);
  expect(shots.position.z).toBeGreaterThan(actor.z);
  expect(shots.position.z).toBeLessThan(5.99);
  expect(shots.cut).toBe(true);
  shots.frame(host, actor, partner, 0, shot, 0.5);
  expect(shots.cut).toBe(false);
  shots.reset();
  expect(
    shots.frame(
      stage(() => true),
      actor,
      partner,
      0,
      shot,
      0,
    ),
  ).toBeUndefined();
});

test('a hard cut changes only the display, including between ticks', () => {
  const host = stage(() => false);
  const { view } = host;
  const plain = stage(() => false).view;
  view.filmShot = new Shots().frame(host, actor, partner, 0, shot, 0);
  for (const v of [view, plain]) {
    v.cinematic({ position: [1, 9, 8], target: [2, 1, 3] });
    v.update(actor, 1 / 60);
    v.present(0.35);
  }
  expect(view.camera.position).toEqual(view.filmShot!.position);
  expect(view.camera.fov).toBeCloseTo(30);
  expect(view.simCamera.matrixWorld).toEqual(plain.simCamera.matrixWorld);
  expect(view.simCamera.projectionMatrix).toEqual(plain.simCamera.projectionMatrix);
});

test('the last shot glides back to the chosen lens without moving the simulation camera', () => {
  const host = stage(() => false);
  const { view } = host;
  const plain = stage(() => false).view;
  view.filmShot = new Shots().frame(host, actor, partner, 0, shot, 0);
  view.update(actor, 1 / 60);
  const start = view.camera.position.clone();
  view.endShot(true);
  expect(view.showingFilm).toBe(true);
  for (let i = 0; i < 25; i++) {
    view.update(actor, 1 / 60);
    plain.update(actor, 1 / 60);
    expect(view.simCamera.matrixWorld).toEqual(plain.simCamera.matrixWorld);
    if (!i) expect(view.camera.position.distanceTo(start)).toBeLessThan(0.25);
  }
  expect(view.showingFilm).toBe(false);
  expect(view.camera.position).toEqual(plain.camera.position);
  expect(view.camera.fov).toEqual(plain.camera.fov);
});
