import { expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { preset } from '../../src/sim/progression/Campaign';
import { ticketGateXs } from '../../src/levels/L6/stationShell';

/**
 * PO 12-15 (L6 first person, "Rejoin Marcus", debug pose x 8.59 z -17.74 by maintenance-b): "I can walk through the wall."
 * Walk the courier by real move input into every drawn station boundary: the back wall and its service doors, the
 * hall's open sides, the platform's north edge beyond the hall and the cast-iron columns. She must stop at the drawn
 * surface (body radius included) instead of walking into the void or through the column.
 */
const within = (value: number, lo: number, hi: number, label: string) => {
  expect(value, label).toBeGreaterThan(lo);
  expect(value, label).toBeLessThan(hi);
};

test('L6 station walls, service doors and columns stop the courier', async () => {
  const w = await loadLevel('L6', 1, preset('L6-default'), 0, { quality: 'low' });
  try {
    w.systems.combat!.damage.god = true;
    const p = w.entities.get(1)!;
    // The 0.96 m gaps between ticket-gate housings and the central aisle are open in the authored station. Probed before
    // the walks: the shelter benches are movable props, and runners chasing the god-mode courier for ~4000 ticks may shove
    // one (l6-90, x -3.73 z -3.5) a metre into the aisle, which is ordinary furniture physics, not station geometry.
    for (const x of [-11.7, -8, -2, 0, 4.5])
      expect(w.solids.clear({ x, y: 1.3, z: -3 }, 0.3, undefined, false), `gate gap/aisle at x ${x}`).toBe(true);
    const walk = (x: number, z: number, mx: number, mz: number) => {
      w.solids.relocate(p, { x, z, y: 0.6 }, 'fixture.l6-station-walls', 20, false);
      for (let i = 0; i < 160; i++) {
        w.setInput({ move: { x: mx, z: mz }, aim: { x: mx, z: mz } });
        w.update();
      }
      return { x: p.transform.x, z: p.transform.z };
    };
    // Back wall (inner dado face z -17.6), including maintenance-b (x 10) where the PO stood and maintenance-a (x -10).
    for (const x of [-13, -10, -2, 0.5, 8.0, 8.59, 10, 13]) within(walk(x, -15, 0, -1).z, -17.6, -16.8, `back wall at x ${x}`);
    // Open hall sides between the returns (z -9.2) and the platform (z 2).
    for (const k of [-1, 1]) for (const z of [-7, -1]) within(Math.abs(walk(10 * k, z, k, 0).x), 14, 14.6, `hall side ${k} z ${z}`);
    // The corner where the hall return ends (z -9.2) and the new side wall starts.
    for (const k of [-1, 1]) within(Math.abs(walk(12 * k, -9.4, k, 0).x), 14, 14.6, `hall corner ${k}`);
    // Ticket dispensers by the back wall (z -17.2..-16.2).
    // Walking straight at one stops in front of it or slides off its corner, never through it.
    for (const x of [-5.8, -3.5]) {
      expect(w.solids.clear({ x, y: 0.6, z: -16.7 }, 0.3, 1.7, false), `dispenser at x ${x}`).toBe(false);
      const end = walk(x, -14, 0, -1);
      expect(end.z > -16.2 || Math.abs(end.x - x) > 0.73 + 0.3, `dispenser at x ${x}: ended ${end.x},${end.z}`).toBe(true);
    }
    // Service-door markers stand on the hall side of the wall, on walkable floor.
    const anchors = w.systems.missions!.def.anchors;
    for (const name of ['maintenance-a', 'maintenance-b']) {
      const { x: ax, z: az } = anchors[name];
      expect(az, name).toBeGreaterThan(-17.25);
      expect(w.solids.clear({ x: ax, y: 0.6, z: az }, 0.3, 1.7, false), name).toBe(true);
    }
    // Platform north edge beyond the hall.
    for (const x of [-27, -19, 19, 27]) within(walk(x, 4, 0, -1).z, 2, 2.8, `platform north edge x ${x}`);
    // The ten cast-iron columns (x -24..24, z 3 and 9) are solid from the platform to the canopy. Probed as static
    // solids: the shelter crowd on the island makes straight walks into a column depend on who stands where.
    for (const cx of [-24, -12, 0, 12, 24])
      for (const cz of [3, 9]) {
        for (const y of [0.6, 2.5]) expect(w.solids.clear({ x: cx, y, z: cz }, 0.3, 1.7, false), `column ${cx},${cz} y ${y}`).toBe(false);
        expect(w.solids.clear({ x: cx + 1.2, y: 0.6, z: cz }, 0.3, 1.7, false), `beside column ${cx},${cz}`).toBe(true);
      }
    // Ticket-gate housings (z -3.92..-2.08): solid; the 0.96 m gaps between neighbours and the central aisle stay open.
    for (const x of ticketGateXs) {
      expect(w.solids.clear({ x, y: 1.3, z: -3 }, 0.3, undefined, false), `ticket gate ${x}`).toBe(false);
      // Walking straight at a housing, the courier stops or slides into a gap beside it; her centre never enters it.
      w.solids.relocate(p, { x, z: -6, y: 0.6 }, 'fixture.l6-station-walls', 20, false);
      for (let i = 0; i < 120; i++) {
        w.setInput({ move: { x: 0, z: 1 }, aim: { x: 0, z: 1 } });
        w.update();
        const t = p.transform;
        expect(Math.abs(t.x - x) < 0.42 && t.z > -3.92 && t.z < -2.08, `inside ticket gate ${x} at ${t.x},${t.z}`).toBe(false);
      }
    }
  } finally {
    w.dispose();
  }
}, 120_000);
