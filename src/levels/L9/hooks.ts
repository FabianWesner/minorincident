import { evacuationRescue } from './allyTactics';
/** Level 9 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { civilianCar, markDestructible } from '../../sim/district/destruction';
import { l9Of } from './access';
import { companionTravel } from '../../sim/followers/motionStrategy';
import type { DistrictLayout } from '../../content/districts/types';
import { railDistance } from './driving/trainLoop';

/** l9-train: the burning train's loop runs through the generated dressing; clear every placement within the train's swept
 * width (+ shoulder) of the track so nothing stands in its way (the train never stops). */
const railClearM = 3.6;
function clearRailway(layouts: DistrictLayout[]): DistrictLayout[] {
  return layouts.map(source => {
    if (source.district !== 'D-CROSSING') return source;
    const near = (a: { min: number[]; max: number[] }) => {
      for (let i = 0; i <= 4; i++)
        for (let j = 0; j <= 4; j++)
          if (railDistance(a.min[0] + ((a.max[0] - a.min[0]) * i) / 4, a.min[2] + ((a.max[2] - a.min[2]) * j) / 4) < railClearM) return true;
      return false;
    };
    const removed = new Set(source.placements.filter(p => p.visualAabb && near(p.visualAabb)).map(p => p.id));
    if (!removed.size) return source;
    return {
      ...source,
      placements: source.placements.filter(p => !removed.has(p.id)),
      buildings: source.buildings.filter(p => !removed.has(p.id)),
      colliders: source.colliders.filter(p => !removed.has(p.id)),
    };
  });
}

export const level9Hooks: LevelSimHooks = {
  followers: { travel: companionTravel },
  layout: {
    geometry: {
      /** The crossing's parked stock, sheds and roadblock props are destructible. */
      prepare: layouts =>
        markDestructible(
          clearRailway(layouts),
          p => {
            if (civilianCar(p.assetId)) p.destruction = { class: 'vehicle' };
            if (p.assetId === 'bld.shed' || p.assetId === 'bld.garage-detached') p.destruction = { class: 'timber' };
            if (p.assetId === 'prop.barricade' || p.assetId === 'prop.jersey-barrier' || p.assetId === 'prop.sandbag-pallet')
              p.destruction = { class: 'metal-prop' };
          },
          district => district === 'D-CROSSING',
        ),
    },
  },
  // The staged rider has to survive the crossing and the crash.
  hitAdmission(world, event) {
    if (event.type === 'damage.screening' && event.targetId === l9Of(world.systems.missions)?.driving.state.megaId)
      return { hit: { ...event.hit, protectParts: 'all' } };
  },
  /** Soldiers rescue a grabbed evacuee first. */
  allies: { tactics: evacuationRescue },
  /** The APC crew: never a target, and human while the mission plays. */
  protects: (world, e, how, playing) => (how === 'untargeted' || playing) && !!l9Of(world.systems.missions)?.driving.protectsCrew(e),
  civilians: {
    /** Hidden grabbed evacuees keep their struggle clock; the drive owns the civilians it claims. */
    step(world, e, point) {
      const driving = l9Of(world.systems.missions)?.driving;
      if (!driving) return undefined;
      return point === 'free' && driving.claims(e) ? 'skip' : undefined;
    },
  },
};
