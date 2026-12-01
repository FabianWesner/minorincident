/** Level 2 presentation: the fire-truck ride and dismount, the market doors and rescue cutaway, the fire-station facade. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';
import { l2Station } from './data';

export const levelTwoPresentation: LevelPresentation = {
  view: { fullShaderWarmUp: true, groveInstancing: true },
  ridesAsPassenger: world => !!world.missions?.state.l2?.seated,
  seatedInStoryVehicle: world => !!world.missions?.state.l2?.seated,
  scriptedDismount: (world, courier) => world.missions?.state.l2?.phase === 'arrived' && courier?.survivor?.scriptedClip === 'dismount',
  // The fire station facade and roof stay whole near the bays (start of the level).
  occlusion: (world, at) => {
    if (world.scenario !== 'L2') return undefined;
    const near = Math.hypot(at.x - l2Station.x, at.z - l2Station.z) <= 24 ? 'bld.fire-station' : null;
    return { keepWhole: near, keepRoof: near };
  },
  marketDoors: world => {
    const market = world.missions?.state.l2;
    if (!market) return undefined;
    return {
      open: market.doorsOpenAt > 0 && world.tick >= market.doorsOpenAt,
      rescueCutaway: market.atDoorsAt > 0 && market.released < market.trappedIds.length,
    };
  },
  say: world => world.missions?.state.l2?.say,
};
