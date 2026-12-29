/**
 * Encounter kit: level-independent placement of authored medkits and corpses, and the gunfire distraction event.
 * Levels pass their own data and snapping rule; the call order and RNG draws stay exactly those of the old copies.
 */
import { ticks } from '../../../core/maths';
import type { Outbreak, PedestrianOptions } from '../../outbreak/Outbreak';
import type { Point } from '../../npc/types';
import type { SimWorld } from '../../root/SimWorld';

/**
 * Medkits at authored positions, snapped to clear ground and (unless `reachable` is false) to a reachable cell. `heal`
 * overrides the pickup's default amount; ids are appended to `ids` when given.
 */
export function spawnMedkits(
  world: SimWorld,
  medkits: { readonly positions: readonly (readonly [number, number])[]; readonly heal?: number },
  snap: (p: Point, r: number) => Point,
  ids?: number[],
  reachable = true,
): void {
  for (const [x, z] of medkits.positions) {
    const snapped = snap({ x, z }, 0.3),
      p = reachable ? (world.trapRescue?.nearestReachable(snapped) ?? snapped) : snapped,
      id = world.systems.pickups!.spawn('medkit', p);
    const e = world.entities.get(id)!;
    if (medkits.heal !== undefined && e.pickup && 'kind' in e.pickup) e.pickup.amount = medkits.heal;
    ids?.push(id);
  }
}

/** A pedestrian that lies dead from the start (dressing corpse; `lifeless` also zeroes its health); returns its id. */
export function spawnCorpse(world: SimWorld, outbreak: Outbreak, p: Point, options: PedestrianOptions, lifeless = false): number {
  const id = outbreak.spawnPedestrian(p, options),
    e = world.entities.get(id)!;
  e.civilian!.state = 'finished';
  e.civilian!.entered = world.tick - 600;
  if (lifeless) e.health.current = 0;
  if (e.appearance) e.appearance.handProp = null;
  return id;
}

/** Gunfire event shape: id `idBase + tick * slots + slot` (`slots` defaults to 64), draw radius and hold time. */
export interface GunfireOptions {
  idBase: number;
  radius: number;
  holdS: number;
  slot: number;
  slots?: number;
}

/** A gunshot draws infected: emits one `outbreak.distraction` of kind gunfire at `at` (no throttle). */
export function emitGunfireEvent(world: SimWorld, at: Point, options: GunfireOptions): void {
  world.events.emit({
    type: 'outbreak.distraction',
    tick: world.tick,
    id: options.idBase + world.tick * (options.slots ?? 64) + options.slot,
    kind: 'gunfire',
    position: { x: at.x, z: at.z },
    radius: options.radius,
    until: world.tick + ticks(options.holdS),
  });
}

/**
 * Throttled gunfire: at most one event per `minGapS` per shooter (`lastShot` keyed by shooter id); `slot` defaults to
 * `sourceId % slots`. Returns false when throttled.
 */
export function emitGunfire(
  world: SimWorld,
  lastShot: Record<number, number>,
  sourceId: number,
  at: Point,
  options: Omit<GunfireOptions, 'slot'> & { minGapS: number; slot?: number },
): boolean {
  const last = lastShot[sourceId] ?? -Infinity;
  if (world.tick - last < ticks(options.minGapS)) return false;
  lastShot[sourceId] = world.tick;
  emitGunfireEvent(world, at, { ...options, slot: options.slot ?? sourceId % (options.slots ?? 64) });
  return true;
}
