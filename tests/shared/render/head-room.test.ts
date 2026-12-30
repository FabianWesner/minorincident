import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { HeadRoom, headClearance } from '../../../src/render/game/headRoom';

const behind = new Vector3(-1, 0, 0);
function crowd(heads: [number, number, number][], clear: (p: { x: number; z: number }) => boolean = () => true) {
  const all = heads.map(([x, , z], i) => ({ id: i + 2, civilian: {}, transform: { x, z } }));
  const world = { entities: { iterate: () => all }, solids: { clear } };
  const room = new HeadRoom((id, out) => !!out.set(...heads[id - 2]));
  const eye = (seconds: number, fresh = false) => {
    const at = new Vector3(0, 1.26, 0);
    room.place(world as never, at, behind, seconds, fresh);
    return at;
  };
  return { eye, near: (at: Vector3) => Math.min(...heads.map(h => at.distanceTo(new Vector3(...h)))) };
}

test('the lens keeps out of every head of a tight group', () => {
  for (const heads of [[[0.1, 1.3, 0]], [[0, 1.26, 0]], [[0.2, 1.3, 0.2], [0.2, 1.3, -0.3], [-0.75, 1.3, 0.1]]] as [number, number, number][][]) {
    const c = crowd(heads);
    c.eye(0, true);
    expect(c.near(c.eye(1 / 60))).toBeGreaterThan(headClearance - 0.02);
  }
});

test('a head well above on a stair or far off leaves the eyes where they are', () => {
  expect(crowd([[0.1, 1.9, 0], [0.7, 1.3, 0]]).eye(0, true).toArray()).toEqual([0, 1.26, 0]);
});

test('it does not step into a wall, and goes back softly', () => {
  const wall = crowd([[0.2, 1.26, 0]], p => p.x > -0.1);
  expect(wall.eye(0, true).x).toBeGreaterThan(-0.1);
  const heads: [number, number, number][] = [[0.2, 1.26, 0]], c = crowd(heads);
  let last = c.eye(0, true);
  heads[0][0] = 3;
  for (let i = 0; i < 90; i++) {
    const at = c.eye(1 / 60);
    expect(at.distanceTo(last)).toBeLessThan(0.04);
    last = at;
  }
  expect(last.length()).toBeCloseTo(1.26, 2);
});
