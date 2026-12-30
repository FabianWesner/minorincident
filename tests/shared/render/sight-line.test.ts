import { expect, test } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { SightLine, converge } from '../../../src/render/game/sightLine';

test('the first round and the wall scar meet the centre across pitch and barrel offsets', () => {
  const camera = new PerspectiveCamera(63, 16 / 9, 0.04, 100);
  camera.position.set(2, 1.4, -7);
  const direction = { x: 1, z: 0 };
  for (const pitch of [-0.5, 0, 0.4]) {
    camera.rotation.set(pitch, 0.9, 0, 'YXZ');
    camera.updateMatrixWorld();
    const sight = new SightLine();
    for (const range of [1.4, 4, 15]) {
      const aim = sight.shot(camera, 'weapon.army-mg', range * 60, direction)!;
      const muzzle = camera.localToWorld(new Vector3(0.18, -0.26, -0.7));
      const path = converge(muzzle, aim.origin, aim.direction, range)!;
      const impact = muzzle.addScaledVector(path.direction, path.distance);
      expect(impact.distanceTo(aim.origin.clone().addScaledVector(aim.direction, range))).toBeLessThan(1e-8);
      const screen = impact.project(camera);
      expect(Math.hypot(screen.x, screen.y)).toBeLessThan(1e-8);
    }
    expect(sight.shot(camera, 'weapon.army-mg', 905, direction)?.direction.x).toBe(1);
    expect(sight.shot(undefined, 'weapon.army-mg', 930, direction)).toBeUndefined();
    expect(sight.shot(camera, 'weapon.fire-axe', 960, direction)).toBeUndefined();
  }
});

test('later wall segments continue from the launch lens after a turn', () => {
  const camera = new PerspectiveCamera();
  const sight = new SightLine();
  const action = 'weapon.army-mg', direction = { x: 1, y: 0, z: 0 };
  sight.shot(camera, action, 100, direction, { x: 3, z: 2 });
  camera.position.x = 9;
  camera.rotation.y = Math.PI;
  const segment = sight.segment({ action, origin: { x: 3 + 95 / 60, y: 1, z: 2 }, direction, range: 1, blast: 0 }, 102);
  expect(segment?.origin.x).toBe(0);
  expect(segment?.origin.z).toBeCloseTo(-95 / 60);
  expect(segment?.direction.z).toBeCloseTo(-1);
});
