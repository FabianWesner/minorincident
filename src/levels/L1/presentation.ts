/** Level 1 presentation: story-beat framing, the fire-station bay shutter and facade, and the D-GROVE view switches. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';

export const levelOnePresentation: LevelPresentation = {
  view: {
    fullShaderWarmUp: true,
    groveInstancing: true,
    dof: true,
    courierVariantFromSurvivor: true,
    labAccident: true,
    decayVariants: true,
  },
  storyBeat: world => world.missions?.state.l1?.beat ?? null,
  courierBehindShutter: world => world.scenario === 'L1' && world.missions?.state.gates['fire-shutter'] === false,
  // The fire station facade and roof stay whole near the bays (entry and shutter beat).
  occlusion: (world, at) => {
    if (world.scenario !== 'L1') return undefined;
    const bay = world.missions?.def.anchors['fire-bay-door'];
    const near = Math.hypot(at.x - (bay?.x ?? Infinity), at.z - (bay?.z ?? Infinity)) <= 24 ? 'bld.fire-station' : null;
    return { keepWhole: near, keepRoof: near };
  },
};
