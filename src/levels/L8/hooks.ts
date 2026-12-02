/** Level 8 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import { sideOf } from '../../core/agent';
import { keyed } from '../../sim/world/AgentKeys';
import type { LevelSimHooks } from '../../sim/level/level';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { actorRadius } from '../../sim/world/SolidRegistry';
import { inRect, l8EncounterGates, l8Route, primateClimbTree } from './data/bosses';
import { pursueTarget } from '../../sim/ai/infected/reactions';
import { l8Of } from './access';
import { levelEightLayouts } from './layout';
import { dHypot } from '../../core/deterministicMath';

/**
 * The old elephant is protected during the calm tour. The breach starts the same transformation as the other zoo
 * animals; its fight still waits for the yard.
 */
function elephantDormant(world: SimWorld, entity: EntitySnapshot): boolean {
  if (entity.civilian?.enclosureAnimal !== 'elephant' || entity.infection) return false;
  const s = world.systems.missions?.state;
  if (s?.id !== 'L8') return false;
  return !s.states.breached;
}

/** The last lookout per companion controller: reused for 30 ticks while the courier stays within 1.5 m. Restore-safe: an
 *  entry from before a checkpoint restore (another restore epoch) or from a later tick is never reused. */
const lookoutCache = new WeakMap<object, { id: string; x: number; z: number; at: { x: number; z: number }; tick: number; epoch: number }>();

/** Match the survivor group's authored outside-cage slot while the zoo seals each animal arena (the companion's lookout). */
function arenaLookout(world: SimWorld, player: EntitySnapshot, dog: EntitySnapshot): { x: number; z: number } | null {
  const zoo = l8Of(world.systems.missions);
  if (!zoo) return null;
  const state = zoo.state,
    active = state.arenas.find(arena => arena.phase === 1 || arena.phase === 2);
  const next = active ?? state.arenas.find(arena => arena.phase !== 3);
  const index = next ? state.arenas.indexOf(next) : -1;
  const routeOpen = index === 0 ? !!state.sealedAt : index > 0 && state.arenas[index - 1].phase === 3;
  const stage = next && l8Route.find(route => route.id === next.id);
  const gate = stage?.entry ?? (next?.id === 'elephant' ? l8EncounterGates.elephantEntry : undefined);
  if (
    !stage ||
    !gate ||
    !routeOpen ||
    !(active || inRect(player.transform, stage.zone) || dHypot(player.transform.x - gate.x, player.transform.z - gate.z) <= 12)
  )
    return null;
  if (!active) {
    const outwardX = gate.x - (stage.zone.x0 + stage.zone.x1) / 2;
    const outwardZ = gate.z - (stage.zone.z0 + stage.zone.z1) / 2;
    const length = dHypot(outwardX, outwardZ) || 1,
      nx = outwardX / length,
      nz = outwardZ / length;
    return { x: gate.x + nx * 2.8, z: gate.z + nz * 2.8 };
  }
  const owner = world.systems.npcs!.companion,
    cached = lookoutCache.get(owner);
  if (
    cached?.id === stage.id &&
    cached.epoch === world.entities.restoreEpoch &&
    world.tick >= cached.tick &&
    world.tick - cached.tick < 30 &&
    dHypot(player.transform.x - cached.x, player.transform.z - cached.z) < 1.5
  )
    return cached.at;
  // Wait beside the entry. Sample the outside rim so scenery and closed
  // gates can be rejected by the normal collision and navigation checks.
  const bounds = stage.zone,
    margin = 1.15,
    candidates: { x: number; z: number; cell: number }[] = [];
  const add = (x: number, z: number) => {
    const at = { x, z },
      nav = world.systems.infected!.nav,
      radius = actorRadius(dog),
      cell = nav.nearestCell(x, z, radius);
    if (cell < 0 || !nav.clear(x, z, radius) || !world.solids.clear({ ...at, y: dog.transform.y }, radius, dog.id, false, 0)) return;
    candidates.push({ ...at, cell });
  };
  for (let x = bounds.x0; x <= bounds.x1; x += 2) {
    add(x, bounds.z0 - margin);
    add(x, bounds.z1 + margin);
  }
  for (let z = bounds.z0; z <= bounds.z1; z += 2) {
    add(bounds.x0 - margin, z);
    add(bounds.x1 + margin, z);
  }
  const nav = world.systems.infected!.nav,
    from = nav.nearestCell(dog.transform.x, dog.transform.z, actorRadius(dog)),
    path: number[] = [];
  candidates.sort((a, b) => dHypot(a.x - gate.x, a.z - gate.z) - dHypot(b.x - gate.x, b.z - gate.z));
  const reachable = candidates.slice(0, 12).find(candidate => from >= 0 && nav.path(from, candidate.cell, path, 16000));
  const dx = gate.x - (bounds.x0 + bounds.x1) / 2,
    dz = gate.z - (bounds.z0 + bounds.z1) / 2;
  const length = dHypot(dx, dz) || 1;
  const at = reachable ?? { x: gate.x + (dx / length) * 2.8, z: gate.z + (dz / length) * 2.8 };
  lookoutCache.set(owner, {
    id: stage.id,
    x: player.transform.x,
    z: player.transform.z,
    at,
    tick: world.tick,
    epoch: world.entities.restoreEpoch,
  });
  return at;
}

/** The zoo's gate breach approaches. */
const gateLegs: ReadonlySet<string> = new Set(['gate', 'south-gate', 'west-gate', 'north-gate', 'north-side', 'north-attack']);
/** The gate approach legs: a hit keeps them; north-gate bodies step to their side, then attack,
 *  every other gate approach presses the courier (or its pressure target) on arrival. */
function gateLeg(world: SimWorld, e: EntitySnapshot, arrived: boolean): boolean {
  const b = e.infected!;
  if (!b.breachApproach || !gateLegs.has(b.breachApproach)) return false;
  if (!arrived) return true;
  if (b.breachApproach === 'north-gate') {
    b.scripted = { x: sideOf(keyed(e)) * -7, z: 82 };
    b.breachApproach = 'north-side';
  } else if (b.breachApproach === 'north-side') {
    b.scripted = { x: b.scripted!.x, z: 70 };
    b.breachApproach = 'north-attack';
  } else pursueTarget(world.systems.infected!, e.id, b.pressureTarget?.id ?? 1, 30);
  return true;
}

const primateActivity = { climbWaypoint: 2, climbFacing: primateClimbTree };

export const level8Hooks: LevelSimHooks = {
  layout: { prepare: layouts => levelEightLayouts(layouts) },
  infected: {
    scriptedLeg: gateLeg,
    /** A 30 m focus-bias press is the gate-side press: it keeps the courier through other people and a sighting. */
    gatePress: () => true,
    answersCourierShots: () => true,
  },
  /** The zoo story drives its followers. */
  followers: { plan: (world, e) => l8Of(world.systems.missions)?.plan(e) },
  companion: {
    step: (world, e) => !!l8Of(world.systems.missions)?.companion(e),
    /** After the breach a separated dog follows the flow field from 6 m. */
    flowCatchup: world => !!l8Of(world.systems.missions)?.breached,
    goal: (world, kind, player, dog) =>
      kind === 'lookout' ? arenaLookout(world, player, dog) : kind === 'shoulder' ? l8Of(world.systems.missions)?.escortShoulder() : null,
    lookoutNav: world => l8Of(world.systems.missions)?.followerNav(),
    /** The dog keeps a longer lead while the courier moves and routes far with a large budget. */
    leadMovingS: () => 0.8,
    farRouteBudget: () => 16000,
  },
  /** The boss arenas drive their bosses and carriers. */
  drivesActor(world, e, point) {
    const zoo = l8Of(world.systems.missions);
    if (!zoo) return false;
    const b = e.infected;
    if (point !== 'infected' || !b) return false;
    return !!(b.arenaCarrier && zoo.bosses.controlCarrier(e)) || !!(b.arenaBoss && zoo.bosses.control(e));
  },
  courierMode: (world, mode) => mode === 'swap-locked' && !!l8Of(world.systems.missions)?.bosses.swapBlocked(),
  /** The dormant elephant (untargeted; it stays human also after the result), Private Reyes, and Major Hale until he falls. */
  protects(world, e, how, playing) {
    if (elephantDormant(world, e)) return true;
    if (how !== 'stays-human') return false;
    const s = world.systems.missions?.state;
    if (!playing || s?.id !== 'L8') return false;
    return e.id === s.actors.privateReyes || (e.id === s.actors.majorHale && !s.states['hale-fallen']);
  },
  civilians: {
    /** After the breach the boarding column owns the following survivors. */
    step: (world, _e, point) => (point === 'column' && l8Of(world.systems.missions)?.breached ? 'survivor' : undefined),
    enclosuresOpen: world => !!l8Of(world.systems.missions)?.breached,
    /** The primates climb their tree at waypoint 2. */
    enclosureActivity: () => primateActivity,
    /** Once the flamingo fight is active, a remaining authored bird turns in place (no collapse/rise that reads like a killed bird returning). */
    turnsInPlace(world, e) {
      const zoo = l8Of(world.systems.missions);
      return (
        !!zoo &&
        e.civilian?.enclosureAnimal === 'flamingo' &&
        zoo.bosses.state.some(arena => arena.id === 'flamingo' && arena.phase > 0 && arena.phase < 3)
      );
    },
  },
  allies: {
    /** Allies waiting outside never shoot into the active arena's fight zone. */
    holdsFireAt(world, at) {
      const zoo = l8Of(world.systems.missions);
      const arena = zoo?.state.arenas.find(v => v.phase === 1 || v.phase === 2);
      const zone = arena && l8Route.find(v => v.id === arena.id)?.zone;
      return !!zone && inRect(at, zone);
    },
  },
};
