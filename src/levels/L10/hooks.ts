import { l10Services } from './services';
import { pursuitProfile } from './mega/profile';
import { dCos, dSin, dHypot } from '../../core/deterministicMath';
/** Level 10 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { insideCureHangar } from './data/story';
import { levelTenLayouts, markL10Solids } from './layout';
import { civilianCar, markDestructible } from '../../sim/district/destruction';
import type { Placement } from '../../content/districts/types';
import { applyFarmLandscape } from './farmLayout';
import { cureDistrictDecor } from './decor';
import { finale } from './data/finale';

import { hangarBoundary } from './hangarBoundary';
import { drivePursuer } from './mega/driveActor';

/** The cure site's parked stock, ruins, guard posts and the dispersal plant are destructible. */
function cureStock(p: Placement): void {
  if (civilianCar(p.assetId)) p.destruction = { class: 'vehicle' };
  if (['bld.shed', 'bld.farm-house-ruin', 'bld.farm-barn-ruin'].includes(p.assetId)) p.destruction = { class: 'timber' };
  if (p.assetId === 'bld.cure-guard-post' || p.assetId === 'bld.cure-security-post') p.destruction = { class: 'masonry' };
  if (p.id === finale.entrance.wallPlacement) p.destruction = { class: 'concrete', indestructible: true, bossBreakable: true };
  if (p.position[0] >= 1408 && ['kit.dispersal-tank-bullet', 'kit.dispersal-tank-sphere'].includes(p.assetId))
    p.destruction = { class: 'fuel-tank' };
  if (
    p.position[0] >= 1408 &&
    ['kit.dispersal-turbine-hall', 'kit.dispersal-filtration-tower', 'kit.dispersal-fan-housing'].includes(p.assetId)
  )
    p.destruction = { class: 'machinery' };
}

export const level10Hooks: LevelSimHooks = {
  hitResponse: (world, event) => l10Services(world).concernHooks.hitResponse.value?.(event),
  hitAdmission: (world, event) => l10Services(world).concernHooks.hitAdmission.value?.(event),
  crowdImpact: (world, event) => l10Services(world).concernHooks.crowdImpact.value?.(event),
  lifecycle: (world, event) => l10Services(world).concernHooks.lifecycle.value?.(event),
  separation: (world, event) => l10Services(world).concernHooks.separation.value?.(event),
  projectilePolicy: (world, event) => l10Services(world).concernHooks.projectilePolicy.value?.(event),
  specialPolicy: (world, event) => l10Services(world).concernHooks.specialPolicy.value?.(event),

  damageScale(world, target, hit) {
    const origin = hit.shotOrigin ?? hit.origin;
    const armour = pursuitProfile(world).armour;
    if (
      armour &&
      target.infected?.pursuit &&
      target.infected.megaPhase === armour.phase &&
      !target.levelActor?.l10Finale?.armourBroken &&
      !hit.actionId.includes('flamethrower') &&
      !hit.actionId.startsWith('environment.')
    ) {
      const dx = origin.x - target.transform.x,
        dz = origin.z - target.transform.z,
        d = dHypot(dx, dz) || 1;
      const back = (dx * dCos(target.transform.yaw) - dz * dSin(target.transform.yaw)) / d < armour.rearDot;
      if (!(back && (target.infected.megaWeakTicks ?? 0) > 0)) return armour.multiplier;
    }
    return 1;
  },
  layout: {
    geometry: {
      prepare: layouts => markDestructible(levelTenLayouts(layouts), cureStock, district => district === 'D-CURE'),
    },

    finalizeDistrict(districtId, layout) {
      if (districtId !== 'D-CURE') return;
      applyFarmLandscape(layout);
      markL10Solids(layout.placements);
    },
    decor: {
      placements: cureDistrictDecor,
    },
  },
  /** The non-fighting hangar cast (Voss, Ruiz, the researcher and Sam's stand-in) whose conversation hands over the cure.
   * The two armed hangar guards are fighting allies and are not protected. */
  protects(world, e, how, playing) {
    const s = world.systems.missions?.state;
    if (how !== 'stays-human' || !playing || !s) return false;
    return ['voss', 'ruiz', 'researcher', 'sam'].some(key => s.actors[`hangar-${key}`] === e.id);
  },
  actorPursuit: drivePursuer,
  infected: {
    driveActor: (world, e) => hangarBoundary(world, e, world.entities.get(1)!) },
  damage: {
    /** Nothing hurts the courier inside the cure hangar. */
    immune: (_world, _hit, _source, target) => target.id === 1 && insideCureHangar(target.transform),
  },
};
