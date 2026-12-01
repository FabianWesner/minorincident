/** The L7 night exit's accents (district art of D-FAIR in the L7 composition, drawn by src/render/NightAccents.ts). */
import type { Accent, AccentSet } from '../../../render/NightAccents';
import type { DistrictArt } from '../../../render/districtArt';
import { removeLakeWall } from './lakeWall';

/** D-FAIR in L7: storm lanterns at the rocket wreck and the road-life dressing, flares at the military wrecks. Another
 *  composition of the fairground (L4) has no night exit and keeps the default (no accents). */
export const nightExitArt: DistrictArt = {
  // The W6 fairground (L7) removed the inherited lake wall from its baked palette mesh.
  bakedLayout: (scene, { world, district }) =>
    world.composition.tier === 6 ? removeLakeWall(scene, district.layout, district.decay.removed) : [],
  accents(world, fair): AccentSet | null {
    if (world.composition.id !== 'L7') return null;
    const truck = fair.decay.placements.find(p => p.id === 'l7-rocket-wreck');
    if (truck) {
      const [x, y, z] = truck.position;
      const points: Accent[] = [
        {
          kind: 'storm-lantern',
          x: x - 0.5 + fair.origin[0],
          y: y + 0.17,
          z: z + 1.95 + fair.origin[1],
          yaw: 0,
          seed: 142,
          color: '#ffdfac',
          glow: 5,
          flicker: 0,
          strobe: false,
          pool: { color: '#ffdfac', intensity: 12, range: 7 },
        },
      ];
      for (const p of fair.decay.placements)
        if (!fair.decay.removed.includes(p.id) && p.decor && p.roadLife) {
          const [px, , pz] = p.position;
          points.push({
            kind: 'storm-lantern',
            x: px + fair.origin[0],
            y: p.visualAabb.max[1] + 0.235,
            z: pz + fair.origin[1],
            yaw: p.yaw,
            seed: Math.abs(px * 12.9898 + pz * 78.233) % 6.283,
            color: '#ffb35c',
            glow: 5,
            flicker: 1,
            strobe: false,
            pool: { color: '#ff9a48', intensity: 7.6, range: 7.4 },
          });
        }
      // The existing wrecks sit between the supply stops. Flat road flares
      // mark their clear shoulder and carry warm ground into the zoom-1 frame.
      for (const p of fair.decay.placements)
        if (p.id.startsWith('l7-military-')) {
          const px = p.position[0] + fair.origin[0],
            pz = 15 + (p.position[2] < 15 ? -5.8 : 5.8) + fair.origin[1];
          points.push({
            kind: 'flare',
            x: px,
            y: world.groundHeight(px, pz) + 0.03,
            z: pz,
            yaw: p.yaw,
            seed: px * 0.13,
            color: '#ff9f42',
            glow: 7,
            flicker: 1,
            strobe: false,
            pool: { color: '#ff843d', intensity: 5.2, range: 7 },
          });
        }
      return { points, fires: [] };
    }
    return null;
  },
};
