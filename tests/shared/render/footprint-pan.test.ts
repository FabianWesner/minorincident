import { expect, test } from 'vitest';
import { rasterFootprints } from '../../../src/render/FootprintMask';

test.each([256, 1024])('a panning %i ash mask matches freshly rasterised prints on both height layers', size => {
  const tracks = Array.from({ length: 85 }, (_, i) => ({
    id: i,
    x: i * 0.242 - 8.002,
    y: i % 2 ? 0 : 3,
    z: Math.sin(i) * 7.92,
    yaw: i * 0.31,
    tick: 20 * i,
    length: i % 3 ? 0.34 : 0.19,
    paw: i % 3 === 0,
    side: i % 2 ? 1 : -1,
  }));
  const data = new Uint8Array(size * size * 4),
    expected = new Uint8Array(data.length);
  let rows = new Set<number>();
  let t = 2000;
  for (const [x, z] of [
    [0, 0],
    [4, 0],
    [8, 4],
    [4, -4],
    [0, 0],
    [-4, 0],
    [0, 0],
    [24, 4],
  ]) {
    const next = new Set<number>();
    const count = rasterFootprints(data, tracks, t, x, z, next, rows);
    expect(count).toBe(
      rasterFootprints(
        expected,
        tracks.map(p => ({ ...p })),
        t,
        x,
        z,
      ),
    );
    expect(Buffer.compare(data, expected)).toBe(0);
    rows = next;
    t += 120;
  }
});
