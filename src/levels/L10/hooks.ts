/** Level 10 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { megaAlpha } from '../../data/megaAlpha';
import { actorRadius } from '../../sim/world/SolidRegistry';
import { cureHangar, insideCureHangar } from './data/story';
import { levelTenLayouts, markL10Solids } from './layout';
import { civilianCar, markDestructible } from '../../sim/district/destruction';
import type { Placement } from '../../content/districts/types';
import { applyFarmLandscape } from './farmLayout';
import { cure } from './district';
import { cureCrossingLines } from './crossingStories';
import { cureEvacuationLane } from './vignettes';
import { cureDistrictDecor } from './decor';
import { l10MegaArena, l10RetryMercy } from './rules';

/** Authored road lanes a vegetation fire never crosses. */
const roads = [...cure.regions.map(r => r.route), ...cure.detours.map(r => r.route), ...cureCrossingLines.map(r => r.line)];
function crossesRoad(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const side = (p: { x: number; z: number }, q: { x: number; z: number }, x: number, z: number) =>
    (q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x);
  return roads.some(line =>
    line.slice(1).some((end, i) => {
      const start = line[i],
        c = { x: start[0], z: start[1] },
        d = { x: end[0], z: end[1] };
      return (
        Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) <= Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) &&
        Math.max(Math.min(a.z, b.z), Math.min(c.z, d.z)) <= Math.min(Math.max(a.z, b.z), Math.max(c.z, d.z)) &&
        side(a, b, c.x, c.z) * side(a, b, d.x, d.z) <= 0 &&
        side(c, d, a.x, a.z) * side(c, d, b.x, b.z) <= 0
      );
    }),
  );
}
import { cornBlocksSight, inCorn } from './farm';
import { cureAlphaCap, cureAlphaPopulation, cureRegularAlphaCount, type CureRegion } from './alphaContracts';
import { hangarBoundary } from './hangarBoundary';
import { l10EncountersOf } from './services';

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
    prepare: layouts => markDestructible(levelTenLayouts(layouts), cureStock, district => district === 'D-CURE'),
    district(districtId, layout) {
      if (districtId !== 'D-CURE') return;
      applyFarmLandscape(layout);
      markL10Solids(layout.placements);
    },
    fireSurfaces: (districtId, placements) => (districtId === 'D-CURE' ? cureEvacuationLane(placements) : undefined),
    fireBreak: crossesRoad,
    decor: cureDistrictDecor,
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
  sight: {
    concealedAt: (world, x, z) => inCorn(world, [x, z]),
    blocked: (world, from, to) => cornBlocksSight(world, [from.x, from.z], [to.x, to.z]),
    /** Infected routes avoid the corn a little, and inside it archetypes see only 3 m. */
    concealedPathCost: () => 1 / 0.85,
    concealedSightM: () => 3,
  },
  drivesActor: (world, e, point) => point === 'infected' && hangarBoundary(world, e, world.entities.get(1)!),
  infected: {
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
    alphaWave: world => l10EncountersOf(world)?.callWave(),
    strictDirector: () => true,
    /** The spawn director keeps spawns outside the widest rocket-zoom frame. */
    rocketZoomFrame: () => true,
    /** The cure itself cures this world's infected (its own front), not the campaign flag. */
    outliveClearedInfection: () => true,
    assaultCharges: () => true,
    releasesOutrunChasers: () => true,
  },
  /** Regular Alphas need an authored cure region with room under its cap (the Mega is exempt). */
  admitSpawn(world, archetype, options, stage) {
    const region = options.encounterRegion as CureRegion | undefined;
    if (stage === 'request') {
      if (archetype === 'infected.alpha' && options.variant !== megaAlpha.asset && !region)
        throw new RangeError('L10 regular Alpha requires an authored cure region');
      if (region) cureAlphaCap(region);
      return 'ok';
    }
    if (stage === 'queue')
      return archetype === 'infected.alpha' && region && cureRegularAlphaCount(cureAlphaPopulation(world), region) >= cureAlphaCap(region)
        ? 'defer'
        : 'ok';
    if (!region) throw new RangeError('L10 regular Alpha requires an authored cure region');
    if (cureRegularAlphaCount(cureAlphaPopulation(world), region) >= cureAlphaCap(region))
      throw new Error('L10 regular Alpha region cap reached');
    return 'ok';
  },
  residency: {
    holds: (world, id) => !!l10EncountersOf(world)?.holdsRoadblockMember(id),
    /** The finale's reservation belongs to its admitted assault actors as well as its still-unfilled wave slots. */
    pinned(world) {
      const finale = world.systems.missions?.state.states['cure-installed'] && !world.systems.missions.state.states['cure-released'];
      return new Set(
        finale
          ? Object.entries(l10EncountersOf(world)?.state.spawned ?? {})
              .filter(([key]) => key.startsWith('dispersal-assault:'))
              .map(([, id]) => id)
          : [],
      );
    },
  },
  /** Death-retry survivors are re-admitted after the respawn clear and respect its ring and delay. */
  respawn: {
    afterClear: (world, anchor, pursueM, delayTicks) => l10EncountersOf(world)?.holdCarried(anchor, pursueM, delayTicks),
    mercy: world => (l10RetryMercy.checkpoints.includes(world.systems.missions?.state.checkpoint ?? '') ? l10RetryMercy : undefined),
  },
  mega: {
    arena: () => l10MegaArena,
    /** Once the cure is installed a retry should not add minutes of empty waiting: the trail gap shrinks to 300 m. */
    trailGapM: world => (world.systems.missions?.state.states['cure-installed'] ? 300 : undefined),
    /** A restore at the dispersal checkpoint keeps the living Mega where it was. */
    keptOnRestore: world => world.systems.missions?.state.checkpoint === 'cure-disperse-ready',
  },
  damage: {
    /** Nothing hurts the courier inside the cure hangar. */
    immune: (_world, _hit, _source, target) => target.id === 1 && insideCureHangar(target.transform),
    /** The installed cure makes the final Mega mortal with every returned weapon. */
    megaVulnerable: world => !!world.systems.missions?.state.states['cure-installed'],
  },
  companion: {
    /** The follow band could stop the corgi across the hangar threshold when the courier pauses just inside: it continues
     *  until its full elongated footprint clears the boundary. */
    goal: (_world, kind, player, dog) =>
      kind === 'threshold' && insideCureHangar(player.transform) && !insideCureHangar(dog.transform, actorRadius(dog) + 0.4)
        ? { x: cureHangar.entrance.x, z: Math.max(player.transform.z, cureHangar.entrance.z + 6) }
        : null,
    /** The visible railings are scene boundaries: a catch-up relocation needs a straight line of sight. */
    rejoinNeedsSight: () => true,
  },
};
