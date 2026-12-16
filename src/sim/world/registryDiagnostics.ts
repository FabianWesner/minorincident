/** Solid-registry helpers kept out of SolidRegistry.ts: QA views, the live-body overlap test and the QA snapshot. */
import { actorRadius, layers, pairExempt } from './actorContact';
import { tolerance, type CollisionOffender, type Point } from './solidTypes';
import type { SpatialHash } from '../spatial/SpatialHash';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from './types';
import type { SolidBox } from './SolidGeometry';

/** QA view of one dynamic hull (GameView-level tools read the solid registry through this). */
export interface SolidHullDiagnostics {
  readonly entity: EntitySnapshot;
  readonly boxes: readonly SolidBox[];
}
/** The read-only QA view of the contact owner: `registry.diagnostics().hulls`. */
export interface SolidDiagnostics {
  /** Registered dynamic hulls by entity id. */
  readonly hulls: ReadonlyMap<number, SolidHullDiagnostics>;
}

/** The commit's live bodies: spatial index, roster by id and footprint radii. */
export interface LiveBodies {
  index: SpatialHash;
  nearby: number[];
  live: readonly (EntitySnapshot | undefined)[];
  radii: readonly number[];
  maxActor(): number;
}

export function liveBodies(
  index: SpatialHash,
  nearby: number[],
  live: readonly (EntitySnapshot | undefined)[],
  radii: readonly number[],
  maxActor: () => number,
): LiveBodies {
  return { index, nearby, live, radii, maxActor };
}

/** After a failed repair: back to the committed pose when the repair left the body inside a live body and `old` is not. */
export function keepOutOfBodies(bodies: LiveBodies, p: Point, old: Point, radius: number, id: number): void {
  if (overlapsLiveBody(bodies, p, radius, id) && !overlapsLiveBody(bodies, old, radius, id)) Object.assign(p, old);
}

/** A corpse a solid settled over (`underSolid`) becomes a body again once its footprint is clear of solids and bodies. */
export function unbury(registry: { clear(at: Point, radius: number, ignoreId?: number): boolean }, e: EntitySnapshot): void {
  if (registry.clear(e.transform, actorRadius(e), e.id)) delete e.underSolid;
}

/** True when a body circle at `at` overlaps a live, non-exempt body of this commit beyond the contact tolerance. */
export function overlapsLiveBody(bodies: LiveBodies, at: Point, radius: number, id: number): boolean {
  const e = bodies.live[id];
  bodies.index.query({ x: at.x, z: at.z, r: radius + bodies.maxActor() }, bodies.nearby, false);
  for (const otherId of bodies.nearby) {
    const other = bodies.live[otherId];
    if (otherId === id || !other || (e && pairExempt(e, other)) || !layers(at, other.transform)) continue;
    const reach = radius + bodies.radii[otherId] - tolerance;
    if ((at.x - other.transform.x) ** 2 + (at.z - other.transform.z) ** 2 < reach * reach) return true;
  }
  return false;
}

/** The registry's QA report: failure count, admissions, pending requests and the last offenders. */
export function registrySnapshot(
  world: SimWorld,
  counts: { failures: number; admitted: number; deferred: number; offenders: readonly CollisionOffender[] },
) {
  const pending = world.entities.values().filter(e => e.pendingAdmission);
  return {
    failures: counts.failures,
    pending: pending.length,
    admitted: counts.admitted,
    deferred: counts.deferred,
    requests: pending.slice(0, 64).map(e => ({ id: e.id, archetype: e.archetype, ...e.pendingAdmission })),
    offenders: counts.offenders.map(o => ({ ...o })),
  };
}
