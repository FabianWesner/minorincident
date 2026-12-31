import { PerspectiveCamera, Vector4 } from 'three';
import { expect, test } from 'vitest';
import { revealFront, seeThrough } from '../../../src/render/SeeThrough';

test('a high wall behind the courier stays behind the cut even with a larger group disc', () => {
  const camera = new PerspectiveCamera();
  const player = { x: 73, z: -7 };
  try {
    for (const sign of [-1, 1]) {
      camera.position.set(player.x + 12 * sign, 18, player.z + 12 * sign);
      revealFront(camera, player);
      const plane = seeThrough.front.value;
      const depth = (step: number) => plane.x * (player.x + step * sign) + plane.y * player.z + plane.z;
      expect(depth(-0.15)).toBeLessThan(0);
      expect(depth(0.15)).toBeGreaterThan(0);
      expect(depth(0)).toBeCloseTo(0);
    }
  } finally {
    revealFront(camera);
  }
  expect(seeThrough.front.value.toArray()).toEqual([0, 0, 1]);
});

test('the rear of a cutaway room stays whole and its foreground can still open on the stair', () => {
  const camera = new PerspectiveCamera();
  camera.position.set(0, 16, 15);
  try {
    revealFront(camera, { x: 0, z: -3 }, new Vector4(0, 0, 4, 4));
    const plane = seeThrough.front.value;
    expect(plane.y * -2 + plane.z).toBeLessThan(0);
    expect(plane.y * 3 + plane.z).toBeGreaterThan(0);
  } finally {
    revealFront(camera);
  }
});

test('the room cannot move the cut behind a player already on the near side', () => {
  const camera = new PerspectiveCamera();
  const player = { x: 7, z: 8 };
  camera.position.set(13, 30, 16);
  try {
    revealFront(camera, player, new Vector4(5, 6, 4, 4));
    const plane = seeThrough.front.value;
    expect(plane.x * player.x + plane.y * player.z + plane.z).toBeCloseTo(0);
    expect(plane.x).toBeCloseTo(0.6);
    expect(plane.y).toBeCloseTo(0.8);
    camera.position.set(player.x, 30, player.z);
    revealFront(camera, player);
    expect(plane.toArray()).toEqual([0, 0, 1]);
  } finally {
    revealFront(camera);
  }
});

test('the oblique end of an alley wall can be in front of the plane but outside the sight lines', () => {
  const camera = new PerspectiveCamera();
  camera.position.set(12, 14, 12);
  try {
    revealFront(camera, { x: 0, z: 0 });
    const plane = seeThrough.front.value;
    expect(plane.x * -1 + plane.y * 3 + plane.z).toBeGreaterThan(0);
    for (const x of [-1, -0.35, -0.1]) {
      expect((x - seeThrough.player.value.x) * plane.x).toBeLessThan(0);
    }
    revealFront(camera, { x: 4, z: 2 });
    expect(seeThrough.player.value.toArray()).toEqual([4, 2]);
  } finally {
    revealFront(camera);
  }
});
