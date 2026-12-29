import { lightPalette } from '../../../data/lights';
import type { Accent, AccentSet, AccentFire } from '../../../render/NightAccents';
import type { DistrictArt } from '../../../render/districtArt';
import { removeLakeWall } from './lakeWall';

export const hotSpots = [
  [244, 2],
  [224, 26],
  [198, 4],
  [178, 2],
  [151, 26],
  [126, 4],
  [104, 2],
  [82, 21],
  [57, 38],
  [23, 40],
  [-17, 39],
  [-74, 11],
  [-48, 53],
  [-67, 53],
] as const;

const fireAgeS = 1.65;
const ember = lightPalette.light_sodium;
const rescue = lightPalette.light_spark;
const lightOnDeck = 0.046;
const hazardSpacingM = 9;
const gateLip = 0.095;

function signal(x: number, y: number, z: number, kind: Accent['kind']): Accent {
  const hot = kind === 'flare';
  const color = hot ? ember : rescue;
  return {
    x,
    y,
    z,
    kind,
    yaw: 0,
    seed: x * 0.39 + z * 0.51,
    color,
    glow: hot ? 6 : 3,
    flicker: hot ? 1 : 0,
    strobe: false,
    pool: { color, intensity: hot ? 5.8 : 3.85, range: hot ? 6.7 : 5.25 },
  };
}

function blaze(x: number, z: number, radius: number, car = false): AccentFire {
  return { x, z, radius, car, radiance: 1.28, preburnS: fireAgeS };
}

/** Light the blocked shoulders. The line down the middle remains an unbroken
 * cool silhouette, with a second cool line on the pavement for the escort. */
export const nightExitArt: DistrictArt = {
  bakedLayout: (scene, { world, district }) =>
    world.composition.tier === 6 ? removeLakeWall(scene, district.layout, district.decay.removed) : [],
  accents(world, fair): AccentSet | null {
    if (!fair.decay.placements.some(p => p.id === 'l7-rocket-wreck')) return null;
    const points: Accent[] = [],
      fires: AccentFire[] = [];
    const flare = (x: number, z: number) => points.push(signal(x, world.groundHeight(x, z) + lightOnDeck, z, 'flare'));
    for (const p of fair.decay.placements) {
      if (fair.decay.removed.includes(p.id)) continue;
      const x = p.position[0] + fair.origin[0],
        z = p.position[2] + fair.origin[1];
      if (p.id.startsWith('l7-military-')) {
        const side = z < 15 ? 1 : -1;
        fires.push(blaze(x + 1.6, z + 0.78 * side, 2.38, true));
        flare(x - 2, z + 3.45 * side);
      } else if (p.id.startsWith('l7-road-rubble-')) {
        flare(x + 0.89, z);
        fires.push(blaze(x - 0.77, z, 1.14));
      } else if (p.id === 'l7-rocket-wreck') {
        points.push(signal(x - 0.71, p.position[1] + 0.14, z + 1.86, 'storm-lantern'));
      } else if (p.decor && p.roadLife) {
        points.push(signal(x, p.visualAabb.max[1] + 0.22, z, 'storm-lantern'));
      }
    }
    for (const [x, z] of [
      [263, 11],
      [231, 21],
      [192, 9],
      [157, 21],
      [115, 9],
      [86, 27],
      [91, 39],
      [73, 49],
      [42, 43],
      [9, 49],
      [-23, 43],
      [-47, 49],
      [-65, 43],
    ])
      flare(x, z);
    for (const [x, z] of hotSpots) {
      fires.push(blaze(x, z, 2.23, z === 53));
    }
    for (const { min, max } of world.boundaries) {
      const dx = max[0] - min[0],
        dz = max[2] - min[2];
      const count = Math.floor(Math.max(dx, dz) / hazardSpacingM);
      for (let i = 0; i < count; i++) {
        const f = (i + 0.5) / count;
        const x = min[0] + dx * (dx > dz ? f : 0.5);
        const z = min[2] + dz * (dx > dz ? 0.5 : f);
        const lamp = signal(x, max[1] + gateLip, z, 'hazard');
        lamp.color = ember;
        lamp.pool = i % 2 ? undefined : { color: ember, range: 6, intensity: 4.7 };
        points.push(lamp);
      }
    }
    return { points, fires };
  },
};
