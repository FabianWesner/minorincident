import { evacuationRescue } from './allyTactics';
/** Level 9 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { civilianCar, markDestructible } from '../../sim/district/destruction';
import { l9Of } from './access';
import { companionTravel } from '../../sim/followers/motionStrategy';

export const level9Hooks: LevelSimHooks = {
  followers: { travel: companionTravel },
  layout: {
    geometry: {
      /** The crossing's parked stock, sheds and roadblock props are destructible. */
      prepare: layouts =>
        markDestructible(
          layouts,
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
