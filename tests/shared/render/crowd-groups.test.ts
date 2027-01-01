import { PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { alternates } from '../../../tools/filmmotion/crowd/street/alternates';
import { eyeRange, inPicture } from '../../../tools/filmmotion/crowd/street/eyeRange';
import { residentLodPixels } from '../../../src/render/lodPolicy';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const base = { file: 'a', turned: 'a-ill', stage: 'trial', also: [{ file: 'b', turned: 'b-ill' }] } as const;
const person = (id: number) => ({ id, transform: { x: 1, z: 1 } }) as EntitySnapshot;
test('a neighbour chooses another ready pair and keeps it through a turn', () => {
  const group = alternates(new Set(['a', 'b', 'a-ill', 'b-ill']));
  expect(group.choose(2, base, false, base, person(2))).toBe('a');
  const next = person(4);
  expect(group.choose(4, base, false, base, next)).toBe('b');
  next.transform.x += 50;
  expect(group.choose(4, base, false)).toBe('b');
  expect(group.choose(4, base, true)).toBe('b-ill');
  expect(group.choose(4, { file: 'generic-ill', turned: null }, true)).toBe('b-ill');
  expect(group.residents.has(4)).toBe(true);
});
test('a missing twin leaves the original cast and uses different colours', () => {
  const ready = new Set(['a', 'a-ill', 'b']);
  const group = alternates(ready);
  for (const id of [2, 4, 6, 8]) expect(group.choose(id, base, false, base, person(id))).toBe('a');
  expect(new Set(group.tones.values()).size).toBe(4);
  const old = group.tones.get(8);
  ready.add('b-ill');
  expect(group.choose(8, base, true, base, person(8))).toBe('a-ill');
  expect(group.tones.get(8)).toBe(old);
});
test('the distance scanner cannot assign a body or palette', () => {
  const group = alternates(new Set(['a', 'b', 'a-ill', 'b-ill']));
  group.choose(2, base, false, base, person(2));
  expect(group.choose(3, base, false)).toBe('a');
  expect(group.tones.has(3)).toBe(false);
  expect(group.choose(3, base, false, base, person(3))).toBe('b');
});
test('the overhead radius stays fixed while street and cab use eye and pixel hysteresis', () => {
  const camera = new PerspectiveCamera(50, 1, 0.1, 500);
  camera.position.set(40, 2, 2);
  const cameraTarget = new Vector3();
  const view = { camera, cameraTarget, viewportHeight: 1400, streetLevel: false, playLens: undefined, rideEyes: false };
  expect(eyeRange(view)).toEqual({ mid: cameraTarget, near: 26, gone: 32 });
  const result = eyeRange({ ...view, streetLevel: true });
  // At the wheel whoever stands on the road is drawn two and a half seconds before she is there.
  expect(eyeRange({ ...view, viewportHeight: 720, streetLevel: true, rideEyes: true }).near).toBeGreaterThanOrEqual(2.5 * 16);
  expect(result.mid).toBe(camera.position);
  expect(result.near).toBeCloseTo(1.8 * 700 * camera.projectionMatrix.elements[5] / residentLodPixels.enter);
  expect(result.gone).toBeGreaterThan(result.near);
  expect(eyeRange({ ...view, playLens: {} as never })).toEqual(result);
});

test('the cab keeps a distant story passenger on screen and releases them behind the eye', () => {
  const camera = new PerspectiveCamera(64, 16 / 9, 0.1, 500);
  const view = { camera, viewportHeight: 720, streetLevel: false, playLens: {} as never };
  expect(inPicture(view, 0, 0, -42, true, true)).toBe(true);
  expect(inPicture(view, 0, 0, -42, false, true)).toBe(false);
  expect(inPicture(view, 0, 0, 42, true, true)).toBe(false);
  expect(inPicture(view, 18, 0, -25, false, true)).toBe(true);
});
