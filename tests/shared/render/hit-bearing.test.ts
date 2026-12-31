import { PerspectiveCamera } from 'three';
import { expect, it, vi } from 'vitest';
import { bearing, HitBearing } from '../../../tools/filmmotion/crowd/street/hitBearing';

it('keeps the direction of a blow relative to the lens through a turn', () => {
  const source = { x: 2, z: 0 };
  expect(bearing({ x: 0, z: -1 }, source)).toBeCloseTo(Math.PI / 2);
  expect(bearing({ x: 1, z: 0 }, source)).toBe(0);
  expect(bearing({ x: 0, z: 1 }, source)).toBeCloseTo(-Math.PI / 2);
  expect(Math.abs(bearing({ x: -1, z: 0 }, source))).toBeCloseTo(Math.PI);
});

it('shows simultaneous hits, respects reduced motion and clears on expiry or leaving Eyes', () => {
  const camera = new PerspectiveCamera();
  const base = camera.quaternion.clone();
  const marks = new Set<HTMLElement>();
  vi.stubGlobal('document', {
    createElement: () => ({ style: {}, dataset: {}, setAttribute() {}, append() {}, remove(this: HTMLElement) { marks.delete(this); } }),
    querySelector: () => ({ append: (mark: HTMLElement) => marks.add(mark) }),
  });
  try {
    const hits = new HitBearing();
    hits.add(30, { x: 1, z: 0 }, camera.position, 10);
    hits.add(32, { x: 0, z: 1 }, camera.position, 6);
    hits.update(camera, 35, true, 0);
    expect(marks.size).toBe(2);
    const widths = [...marks].map(mark => Number(/width:min\(([\d.]+)vmin/.exec(mark.style.cssText)?.[1]));
    expect(widths[0]).toBeGreaterThan(15);
    expect(widths[1]).toBeGreaterThan(widths[0]);
    expect(camera.quaternion.equals(base)).toBe(true);
    hits.update(camera, 35, true, 1);
    expect(camera.quaternion.angleTo(base)).toBeGreaterThan(0.03);
    camera.quaternion.copy(base);
    hits.update(camera, 72, true, 1);
    expect(marks.size).toBe(1);
    hits.update(camera, 73, false, 1);
    expect(marks.size).toBe(0);
    expect(camera.quaternion.equals(base)).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});
