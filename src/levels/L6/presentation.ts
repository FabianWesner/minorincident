/**
 * Level 6 presentation: the metro's own power circuits, the courier's headlamp, Northgate closing behind the escort,
 * the entry-door warning lights underground and the closing night cinematic that frames the courier where she stopped.
 */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';
import { l6Doors, l6Entries } from './data';

export const levelSixPresentation: LevelPresentation = {
  view: {
    fullShaderWarmUp: true,
    groveInstancing: true,
    headlamp: true,
    prewarmServiceGates: true,
    routeLodPrepare: true,
    soloPreRender: true,
    metroSeeThrough: true,
  },
  metroPower: world => {
    const metro = world.missions?.state.l6;
    return metro ? { main: metro.mainPower, emergency: metro.emergency } : undefined;
  },
  metro: world => {
    const metro = world.missions?.state.l6;
    return metro ? { flashlight: !!metro.flashlight, gateClosed: metro.gateAt > 0 } : undefined;
  },
  // Escaped residents are hidden; the courier may stop anywhere beyond the stairs.
  cinematicFollowsCourier: (world, id) => world.missions?.def.id === 'L6' && id === 'night',
  lights: (world, preset) =>
    world.missions?.state.l6 && preset === 'L6-subway'
      ? l6Entries.map(entry => {
          const door = l6Doors[entry.door];
          return {
            type: 'point' as const,
            color: entry.door % 2 ? 'light_neon_blue' : 'light_siren_red',
            intensity: 2,
            range: 2.3,
            flicker: 'damaged',
            position: [door.x, 2.4, door.z] as [number, number, number],
            direction: [0, -1, 0] as [number, number, number],
          };
        })
      : [],
};
