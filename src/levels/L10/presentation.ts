/**
 * Level 10 presentation: the wider road framing, the cure canister and its dispersal, the district set pieces
 * (billboard, hospital), the road dust, the quarantine gantry / zoo tunnel kept whole and the rifle torch.
 */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';
import { l10Framing, l10RoadFraming } from './cameraFraming';

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export const levelTenPresentation: LevelPresentation = {
  view: {
    fullShaderWarmUp: true,
    crowdStreamAtLoad: true,
    prewarmDestruction: true,
    prewarmMedkits: true,
    skipPlayWarmup: true,
    revealRadiusM: 18,
    compileLanes: { webgpu: 24, webgl: 12 },
    cureCourier: true,
  },
  // Wider road camera; QA builds pass `l10cam=<scale>,<fovDeg>` to compare framings.
  cameraFraming: (world, override) => {
    if (world.scenario !== 'L10') return null;
    const wide = override
      ? { scale: override.scale ?? l10RoadFraming.scale, fovDeg: override.fovDeg ?? l10RoadFraming.fovDeg }
      : l10RoadFraming;
    return (x, z) => {
      const state = world.missions?.state;
      return l10Framing(x, z, !!state && (!!state.states['cure-installed'] || !!state.epilogue), wide);
    };
  },
  cureCanisterCarried: world => world.missions?.state?.id === 'L10' && world.missions.state.items.includes('cure-canister'),
  cureDispersal: world => (world.missions?.state.id === 'L10' ? !!world.missions.state.states['cure-released'] : undefined),
  cureSetPieces: world => {
    if (world.scenario !== 'L10' || !world.l10Encounters) return undefined;
    const start = world.l10Encounters.state.billboardFallAt,
      hospital = world.l10Encounters.state.hospitalOpenAt;
    return {
      billboard: start === undefined ? 0 : clamp01((world.tick - start) / 60),
      hospital: hospital === undefined ? 0 : clamp01((world.tick - hospital) / 30),
    };
  },
  roadDust: (world, at) =>
    world.scenario === 'L10'
      ? world.missions?.state.cureFront
        ? 0
        : Math.max(0, Math.min(1, (at.x - 2880) / 120, (3650 - at.x) / 120))
      : undefined,
  occlusion: (world, at) =>
    world.scenario === 'L10'
      ? { wholeBuildings: true, keepWhole: at.x >= 2990 && at.x <= 3025 ? 'prop.l10-quarantine-gantry' : 'kit.zoo-tunnel-mouth' }
      : undefined,
  // The rifle carries a torch until the cure is released.
  rifleTorch: world => world.scenario === 'L10' && !world.missions?.state.states['cure-released'],
};
