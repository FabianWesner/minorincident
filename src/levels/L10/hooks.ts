/** Level 10 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { actorRadius } from '../../sim/world/SolidRegistry';
import { cureHangar, insideCureHangar } from './data/story';
import { levelTenLayouts, markL10Solids } from './layout';
import { civilianCar, markDestructible } from '../../sim/district/destruction';
import type { Placement } from '../../content/districts/types';
import { applyFarmLandscape } from './farmLayout';
import { cureDistrictDecor } from './decor';

import { hangarBoundary } from './hangarBoundary';

/** The cure site's parked stock, ruins, guard posts and the dispersal plant are destructible. */
function cureStock(p: Placement): void {
  if (civilianCar(p.assetId)) p.destruction = { class: 'vehicle' };
  if (['bld.shed', 'bld.farm-house-ruin', 'bld.farm-barn-ruin'].includes(p.assetId)) p.destruction = { class: 'timber' };
  if (p.assetId === 'bld.cure-guard-post' || p.assetId === 'bld.cure-security-post') p.destruction = { class: 'masonry' };
  if (p.position[0] >= 3750 && ['kit.dispersal-tank-bullet', 'kit.dispersal-tank-sphere'].includes(p.assetId))
    p.destruction = { class: 'fuel-tank' };
  if (
    p.position[0] >= 3750 &&
    ['kit.dispersal-turbine-hall', 'kit.dispersal-filtration-tower', 'kit.dispersal-fan-housing'].includes(p.assetId)
  )
    p.destruction = { class: 'machinery' };
}

export const level10Hooks: LevelSimHooks = {
  layout: {
    geometry: {
      prepare: layouts => markDestructible(levelTenLayouts(layouts), cureStock, district => district === 'D-CURE'),
      district(districtId, layout) {
        if (districtId !== 'D-CURE') return;
        applyFarmLandscape(layout);
        markL10Solids(layout.placements);
      },
      decor: cureDistrictDecor,
    },
  },
  /** The hangar crew. */
  protects(world, e, how, playing) {
    const s = world.systems.missions?.state;
    return (
      how === 'stays-human' &&
      playing &&
      !!s &&
      Object.entries(s.actors).some(([key, actor]) => key.startsWith('hangar-') && actor === e.id)
    );
  },
  drivesActor: (world, e, point) => point === 'infected' && hangarBoundary(world, e, world.entities.get(1)!),
  infected: {
    staging: {
      /** During the short scripted Mega reveal nobody starts a new swing at the courier. */
      swingsHeld: world => !!world.systems.missions?.state.states['mega-reveal-active'],
      /** The overpass stunt actor (the Mega's special-move presentation while its pursuit keeps the route). */
      stagedStunt: (world, e) => world.systems.missions?.state.actors['l10-overpass-stunt'] === e.id,
      /** The staged overpass grab-throw: hits and stuns never cancel it. */
      authoredSpecial(world, attack) {
        const s = world.systems.missions?.state;
        return (
          !!s?.states['l10-overpass-mega-staged'] &&
          s.counters['l10-overpass-mega-attack'] === attack.attackId &&
          attack.move === 'alpha.grab-throw'
        );
      },
    },
  },
  damage: {
    /** Nothing hurts the courier inside the cure hangar. */
    immune: (_world, _hit, _source, target) => target.id === 1 && insideCureHangar(target.transform),
  },
  companion: {
    /** The follow band could stop the corgi across the hangar threshold when the courier pauses just inside: it continues
     *  until its full elongated footprint clears the boundary. */
    goal: (_world, kind, player, dog) =>
      kind === 'threshold' && insideCureHangar(player.transform) && !insideCureHangar(dog.transform, actorRadius(dog) + 0.4)
        ? { x: cureHangar.entrance.x, z: Math.max(player.transform.z, cureHangar.entrance.z + 6) }
        : null,
  },
};
