import { expect, test } from 'vitest';
import { View } from '../../../src/render/View';
import type { LevelViewHost } from '../../../src/render/levelView';
import { Shots } from '../../../src/render/shots';
import { throughBars } from '../../../src/levels/L1/views/clinic';
import { delivery } from '../../../src/levels/L1/views/parcelShots';

test('no railing before the lens at the Annex hand-over, wherever she stands inside the gate or in it', () => {
  const barredShots: string[] = [];
  for (const x of [65, 65.8, 66.6, 67.4])
    for (const z of [-12.6, -12.1, -11.5, -10.9]) {
      const d = Math.hypot(66.18 - x, -14.5 - z),
        her = { x, y: 0.7, z },
        him = { x: x + ((66.18 - x) / d) * 1.4, z: z + ((-14.5 - z) / d) * 1.4 };
      const view = new View();
      view.reset(her);
      const host = {
        view,
        // The front wall of the Annex stands behind him.
        world: { solids: { clear: (p: { z: number }) => p.z > -14.3 } },
        districts: () => undefined,
      } as unknown as LevelViewHost;
      const shots = new Shots();
      shots.reset(1, throughBars);
      for (const shot of delivery) {
        shots.frame(host, her, him, 0, shot, 0);
        if (throughBars(shots.position, shots.target)) barredShots.push(`${shot.size} at ${x} ${z}`);
      }
    }
  expect(barredShots).toEqual([]);
});
