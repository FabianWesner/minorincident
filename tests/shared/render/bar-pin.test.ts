import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { BarClearance } from '../../../src/render/actions/barClearance';

it.each([720, 1080])('lifts both stacked bars off the courier marker at height %i', height => {
  const width = height * 16 / 9;
  const camera = new PerspectiveCamera(60, width / height);
  const marker = new Vector3(0, 0, -10);
  const clearance = new BarClearance();
  clearance.update(camera, width, height, () => false);
  clearance.reserve(camera, width, height, marker, 0.3);
  const rows = [1, 2].map(id => ({
    e: { id },
    from: height / 2,
    slot: { displaySize: { width: 64, height: 8 }, x: width / 2, y: height / 2 },
  }));
  const hero = { top: height / 2 + 20, bottom: height / 2 + 60, left: width / 2 - 12, right: width / 2 + 12 };
  clearance.arrange(rows, 1, hero);
  const top = height / 2 - 0.3 * height * camera.projectionMatrix.elements[5] / 20;
  expect(rows[0].slot.y + 4).toBeLessThan(top);
  expect(rows[1].slot.y + 4).toBeLessThan(rows[0].slot.y - 4);
  clearance.update(camera, width, height, () => false);
  clearance.arrange(rows, 20, hero);
  expect(rows[0].slot.y).toBe(height / 2);
});
