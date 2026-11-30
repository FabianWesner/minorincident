/**
 * Encounter kit: level-independent placement of authored medkits and corpses, and the gunfire distraction event.
 * Levels pass their own data and snapping rule; the call order and RNG draws stay exactly those of the old copies.
 */
import { ticks } from '../../../core/maths';
import type { Outbreak, PedestrianOptions } from '../../outbreak/Outbreak';
import type { Point } from '../../npc/types';
import type { SimWorld } from '../../world/SimWorld';

/** Medkits at authored positions, snapped to clear ground and to a reachable cell; ids are appended to `ids`. */
export function spawnMedkits(
  world: SimWorld,
  medkits: { readonly positions: readonly (readonly [number, number])[]; readonly heal: number },
  snap: (p: Point, r: number) => Point,
  ids: number[],
): void {
  for (const [x, z] of medkits.positions) {
    const snapped = snap({ x, z }, 0.3),
      p = world.trapRescue?.nearestReachable(snapped) ?? snapped,
      id = world.pickups!.spawn('medkit', p);
    const e = world.entities.get(id)!;
    if (e.pickup && 'kind' in e.pickup) e.pickup.amount = medkits.heal;
    ids.push(id);
  }
}

/** A pedestrian that lies dead from the start (dressing corpse); returns its id. */
export function spawnCorpse(world: SimWorld, outbreak: Outbreak, p: Point, options: PedestrianOptions): number {
  const id = outbreak.spawnPedestrian(p, options),
    e = world.entities.get(id)!;
  e.civilian!.state = 'finished';
  e.civilian!.entered = world.tick - 600;
  e.appearance!.handProp = null;
  return id;
}

/**
 * A gunshot draws infected: emits an `outbreak.distraction` of kind gunfire at most once per `minGapS` per shooter.
 * The event id is `idBase + tick * 64 + slot` (`slot` defaults to `sourceId % 64`). Returns false when throttled.
 */
export function emitGunfire(
  world: SimWorld,
  lastShot: Record<number, number>,
  sourceId: number,
  at: Point,
  options: { idBase: number; radius: number; minGapS: number; holdS: number; slot?: number },
): boolean {
  const last = lastShot[sourceId] ?? -Infinity;
  if (world.tick - last < ticks(options.minGapS)) return false;
  lastShot[sourceId] = world.tick;
  world.events.emit({
    type: 'outbreak.distraction',
    tick: world.tick,
    id: options.idBase + world.tick * 64 + (options.slot ?? sourceId % 64),
    kind: 'gunfire',
    position: { x: at.x, z: at.z },
    radius: options.radius,
    until: world.tick + ticks(options.holdS),
  });
  return true;
}
