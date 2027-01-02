import { expect, test } from 'vitest';
import { crossing } from '../../../src/content/districts/crossing';
import { railDistance } from '../../../src/levels/L9/driving/trainLoop';
import { harvest } from '../../../src/levels/L9/views/harvest';
import { lineDistance, type P2 } from '../../../src/render/NightAccents';

test('field landmarks leave the road shoulders, detours, field cuts and train clear', () => {
  const cuts: P2[][] = [
    [
      [0, -330],
      [0, 240],
    ],
    [
      [-300, 240],
      [250, -30],
    ],
    [
      [350, -330],
      [-250, -30],
    ],
  ];
  for (const stand of harvest()) {
    const geo = stand.geometry();
    const positions = geo.getAttribute('position');
    let shoulder = Infinity,
      track = Infinity;
    for (let i = 0; i < positions.count; i++) {
      const p: P2 = [positions.getX(i), positions.getZ(i)];
      for (const route of crossing.routes) {
        shoulder = Math.min(shoulder, lineDistance(p, route.points) - route.width / 2);
        track = Math.min(track, lineDistance(p, route.detour));
      }
      for (const cut of cuts) track = Math.min(track, lineDistance(p, cut));
      track = Math.min(track, railDistance(...p));
    }
    expect(shoulder).toBeGreaterThan(2);
    expect(track).toBeGreaterThan(6.5);
    geo.dispose();
  }
});
