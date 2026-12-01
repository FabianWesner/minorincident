/** Level 8 behaviour at the shared systems' hook points (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { actorRadius } from '../../sim/world/SolidRegistry';
import { inRect, l8EncounterGates, l8Route } from './data/bosses';
import { pursueTarget } from '../../sim/ai/infected/perception';

/**
 * The old elephant is protected during the calm tour. The breach starts the same transformation as the other zoo
 * animals; its fight still waits for the yard.
 */
function elephantDormant(world: SimWorld, entity: EntitySnapshot): boolean {
  if (entity.civilian?.zooAnimal !== 'elephant' || entity.infection) return false;
  const s = world.missions?.state;
  if (s?.id !== 'L8') return false;
  return !s.states.breached;
}

/** The last lookout per companion controller: reused for 30 ticks while the courier stays within 1.5 m. Restore-safe: an
 *  entry from before a checkpoint restore (another restore epoch) or from a later tick is never reused. */
const lookoutCache = new WeakMap<object, { id: string; x: number; z: number; at: { x: number; z: number }; tick: number; epoch: number }>();

/** Match the survivor group's authored outside-cage slot while the zoo seals each animal arena (the companion's lookout). */
function arenaLookout(world: SimWorld, player: EntitySnapshot, dog: EntitySnapshot): { x: number; z: number } | null {
  const zoo = world.missions?.l8;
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
    !(active || inRect(player.transform, stage.zone) || Math.hypot(player.transform.x - gate.x, player.transform.z - gate.z) <= 12)
  )
    return null;
  if (!active) {
    const outwardX = gate.x - (stage.zone.x0 + stage.zone.x1) / 2;
    const outwardZ = gate.z - (stage.zone.z0 + stage.zone.z1) / 2;
    const length = Math.hypot(outwardX, outwardZ) || 1,
      nx = outwardX / length,
      nz = outwardZ / length;
    return { x: gate.x + nx * 2.8, z: gate.z + nz * 2.8 };
  }
  const owner = world.npcs!.companion,
    cached = lookoutCache.get(owner);
  if (
    cached?.id === stage.id &&
    cached.epoch === world.entities.restoreEpoch &&
    world.tick >= cached.tick &&
    world.tick - cached.tick < 30 &&
    Math.hypot(player.transform.x - cached.x, player.transform.z - cached.z) < 1.5
  )
    return cached.at;
  // Wait beside the entry. Sample the outside rim so scenery and closed
  // gates can be rejected by the normal collision and navigation checks.
  const bounds = stage.zone,
    margin = 1.15,
    candidates: { x: number; z: number; cell: number }[] = [];
  const add = (x: number, z: number) => {
    const at = { x, z },
      nav = world.infected!.nav,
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
  const nav = world.infected!.nav,
    from = nav.nearestCell(dog.transform.x, dog.transform.z, actorRadius(dog)),
    path: number[] = [];
  candidates.sort((a, b) => Math.hypot(a.x - gate.x, a.z - gate.z) - Math.hypot(b.x - gate.x, b.z - gate.z));
  const reachable = candidates.slice(0, 12).find(candidate => from >= 0 && nav.path(from, candidate.cell, path, 16000));
  const dx = gate.x - (bounds.x0 + bounds.x1) / 2,
    dz = gate.z - (bounds.z0 + bounds.z1) / 2;
  const length = Math.hypot(dx, dz) || 1;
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
    b.scripted = { x: e.id % 2 ? -7 : 7, z: 82 };
    b.breachApproach = 'north-side';
  } else if (b.breachApproach === 'north-side') {
    b.scripted = { x: b.scripted!.x, z: 70 };
    b.breachApproach = 'north-attack';
  } else pursueTarget(world.infected!, e.id, b.pressureTarget?.id ?? 1, 30);
  return true;
}

export const level8Hooks: LevelSimHooks = {
  scriptedLeg: gateLeg,
  /** After the breach a separated dog follows the flow field from 6 m. */
  companionFlowCatchup: world => !!world.missions?.l8?.breached,
  ignoredByInfected: elephantDormant,
  followerOverride: (world, e) => !!world.missions?.l8?.follower(e),
  weaponSwapBlocked: world => !!world.missions?.l8?.bosses.swapBlocked(),
  companionLookout: arenaLookout,
  companionLookoutNav: world => world.missions?.l8?.followerNav(),
  companionOverride: (world, e) => !!world.missions?.l8?.companion(e),
  companionShoulder: world => world.missions?.l8?.escortShoulder(),
  /** The dormant elephant (also after the result), Private Reyes, and Major Hale until he falls. */
  storyProtected(world, e, playing) {
    if (elephantDormant(world, e)) return true;
    const s = world.missions?.state;
    if (!playing || s?.id !== 'L8') return false;
    return e.id === s.actors.privateReyes || (e.id === s.actors.majorHale && !s.states['hale-fallen']);
  },
};
