import { expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { preset } from '../../src/sim/progression/Campaign';

/**
 * PO 12-15 (L6 first person, "Rejoin Marcus", debug pose x 8.59 z -17.74 by maintenance-b): "I can walk through the wall."
 * Walk the courier by real move input into every drawn station boundary: the back wall and its service doors, the
 * hall's open sides, the platform's north edge beyond the hall and the cast-iron columns. She must stop at the drawn
 * surface (body radius included) instead of walking into the void or through the column.
 */
expect.extend({
  toBeWithin(received: number, lo: number, hi: number) {
    return { pass: received > lo && received < hi, message: () => `expected ${received} within (${lo}, ${hi})` };
  },
});
declare module 'vitest' {
  interface Matchers<T> {
    toBeWithin(lo: number, hi: number): T;
  }
}

test('L6 station walls, service doors and columns stop the courier', async () => {
  const w = await loadLevel('L6', 1, preset('L6-default'), 0, { quality: 'low' });
  try {
    w.systems.combat!.damage.god = true;
    const p = w.entities.get(1)!;
    const walk = (x: number, z: number, mx: number, mz: number) => {
      w.solids.relocate(p, { x, z, y: 0.6 }, 'fixture.l6-station-walls', 20, false);
      for (let i = 0; i < 160; i++) {
        w.setInput({ move: { x: mx, z: mz }, aim: { x: mx, z: mz } });
        w.update();
      }
      return { x: p.transform.x, z: p.transform.z };
    };
    // Back wall (inner dado face z -17.6), including maintenance-b (x 10) where the PO stood and maintenance-a (x -10).
    for (const x of [-13, -10, -2, 0.5, 8.0, 8.59, 10, 13]) expect(walk(x, -15, 0, -1).z, `back wall at x ${x}`).toBeWithin(-17.6, -16.8);
    // Open hall sides between the returns (z -9.2) and the platform (z 2).
    for (const k of [-1, 1]) for (const z of [-7, -1]) expect(Math.abs(walk(10 * k, z, k, 0).x), `hall side ${k} z ${z}`).toBeWithin(14, 14.6);
    // Platform north edge beyond the hall.
    for (const x of [-27, -19, 19, 27]) expect(walk(x, 4, 0, -1).z, `platform north edge x ${x}`).toBeWithin(2, 2.8);
    // The ten cast-iron columns (x -24..24, z 3 and 9) are solid from the platform to the canopy. Probed as static
    // solids: the shelter crowd on the island makes straight walks into a column depend on who stands where.
    for (const cx of [-24, -12, 0, 12, 24])
      for (const cz of [3, 9]) {
        for (const y of [0.6, 2.5]) expect(w.solids.clear({ x: cx, y, z: cz }, 0.3, 1.7, false), `column ${cx},${cz} y ${y}`).toBe(false);
        expect(w.solids.clear({ x: cx + 1.2, y: 0.6, z: cz }, 0.3, 1.7, false), `beside column ${cx},${cz}`).toBe(true);
      }
  } finally {
    w.dispose();
  }
}, 120_000);
