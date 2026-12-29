/** The L6 retreat route's night accents (district art of D-SUBWAY, drawn by src/render/NightAccents.ts). */
import { type Accent, type AccentFire, type AccentSet, type P2 } from '../../../render/NightAccents';
import type { DistrictArt } from '../../../render/districtArt';
import { Rng } from '../../../core/Rng';
import { l6Camps } from '../decor';

/** L6 (look-l6-l9, QA batch 27 "dark and sparse"): the retreat route is marked. Red road flares on the track bed edge (one every
 * ~17 m, alternating sides, never at a service gate), a storm lantern at each abandoned tunnel camp (L6/decor.ts), and on
 * the night street the fuel-truck crater and the wreck still burn, with flares leading from the escalator. Render-only. */
export function subwayAccents(origin: P2 = [0, 0]): AccentSet {
  const points: Accent[] = [],
    fires: AccentFire[] = [],
    rng = new Rng(624, 'l6-night:flares');
  const put = (a: Omit<Accent, 'seed'>) =>
    points.push({ ...a, x: a.x + origin[0], z: a.z + origin[1], seed: Math.abs(a.x * 12.9898 + a.z * 78.233) % 6.283 });
  const flare = (x: number, y: number, z: number) =>
    put({
      kind: 'flare',
      x,
      y,
      z,
      yaw: rng.next() * 6.28,
      color: '#ff4a2a',
      glow: 14,
      flicker: 1,
      strobe: false,
      pool: { color: '#ff5a32', intensity: 4.4, range: 3.6 },
    });
  for (let x = 38, n = 0; x < 244; x += 10 + rng.next() * 4, n++) {
    const side = n % 2 ? 1 : -1,
      z = 15 + side * (1.15 + rng.next() * 0.3);
    if ([90, 150, 210].some(g => Math.abs(x - g) < 3.5)) {
      rng.next();
      continue;
    }
    flare(x, 0.58, z);
  }
  // Beside the chair, clear of the bedroll and projected wall piers. The frame's base rests on the .87 m walkway.
  for (const cx of l6Camps)
    put({
      kind: 'storm-lantern',
      x: cx - 1,
      y: 1.11,
      z: 17.8,
      yaw: 0,
      color: '#ffb35c',
      glow: 4,
      flicker: 1,
      strobe: false,
      pool: { color: '#ff9a48', intensity: 5, range: 3.4 },
    });
  for (const [x, z] of [
    [261.5, 13.6],
    [266.5, 17.6],
    [271.5, 13.4],
  ] as const)
    flare(x, 3.93, z);
  // The final subway-to-street handover keeps the existing red flares but adds
  // three spaced warm pools over the abandoned exit supplies and dark apron.
  for (const [i, [x, z]] of (
    [
      [258.5, 22],
      [273.5, 7.8],
      [283.6, 19.8],
    ] as const
  ).entries())
    put({
      kind: 'storm-lantern',
      x,
      y: 4.14,
      z,
      yaw: i * 1.1,
      color: '#ffb35c',
      glow: 5,
      flicker: 1,
      strobe: false,
      pool: { color: '#ff9a48', intensity: 7.6, range: 7.4 },
    });
  fires.push(
    { x: 283 + origin[0], z: 8 + origin[1], radius: 1.4, car: true },
    { x: 280.2 + origin[0], z: 21.2 + origin[1], radius: 0.8, car: false },
  );
  return { points, fires };
}

/** D-SUBWAY: the retreat route's flares, camp lanterns and street fires. */
export const subwayArt: DistrictArt = {
  accents: (_world, d) => subwayAccents(d.origin as P2),
  // The metro reveals with the clean cut and keeps its track rails whole; the shelter (west of x 30) keeps the ordinary
  // feathered cut so the courier reveal has no hard elliptical edge.
  solidReveal: { plainBelowX: 30 },
};
