import type { ActorCueHost } from '../../../presentation/levelPresentation';
import { dHypot } from '../../../core/deterministicMath';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { bodiesIntersectCourier } from '../../../presentation/courierIntersection';
import type { EntitySnapshot } from '../../../sim/world/types';
/** The persistent pursuer has its own bar exclusion policy and wider physical display. */
export function pursuitMandatoryBar(entity: EntitySnapshot, excluded: ReadonlySet<number>): boolean | undefined {
  if (!entity.infected?.pursuit) return undefined;
  return !!entity.combat?.shield || !excluded.has(entity.id);
}
export function pursuitBarDimensions(entity: EntitySnapshot, width: number, height: number): { width: number; height: number } | undefined {
  if (!entity.infected?.pursuit) return undefined;
  const phone = Math.min(width, height) <= 480;
  return { width: phone ? 72 : 96, height: phone ? 8 : 10 };
}

export function pursuitOcclusionRadius(entity: EntitySnapshot): number | undefined {
  return entity.infected?.pursuit ? 2.4 : undefined;
}
export function pursuitOccludesCourier(
  camera: { x: number; y: number; z: number },
  courier: { x: number; y: number; z: number },
  figures: Iterable<EntitySnapshot>,
): boolean {
  return bodiesIntersectCourier(
    camera,
    courier,
    [...figures].filter(e => !!e.infected?.pursuit),
    2.4,
  );
}
export function pursuitCourierOcclusion(
  world: SimWorld,
  camera: { x: number; y: number; z: number },
  courier: { x: number; y: number; z: number },
): boolean {
  return pursuitOccludesCourier(camera, courier, world.entities.iterate());
}
export function pursuitThreatDistance(world: SimWorld, at: { x: number; z: number }): number {
  let best = Infinity;
  for (const e of world.entities.iterate())
    if (e.infected?.pursuit && !e.hidden && !e.infected.hidden && e.health.current > 0)
      best = Math.min(best, dHypot(e.transform.x - at.x, e.transform.z - at.z));
  return best;
}

export function pursuitPhysicalAttack(entity: EntitySnapshot, move: import('../../../data/infected').InfectedSpecialMove): boolean {
  return !!entity.infected?.pursuit && move === 'alpha.grab-throw';
}

export function pursuitTelegraphKind(
  entity: EntitySnapshot,
  event: Extract<import('../../../sim/world/types').GameEvent, { type: 'telegraph' }>,
): import('../../../sim/world/types').TelegraphKind | undefined {
  return entity.infected?.pursuit && 'move' in event && event.move === 'alpha.grab-throw' ? 'splash' : undefined;
}
export function pursuitLandingRing(
  entity: EntitySnapshot,
  move: import('../../../data/infected').InfectedSpecialMove | undefined,
): boolean {
  return !!entity.infected?.pursuit && move === 'alpha.pounce';
}
export function pursuitTelegraphShape(
  entity: EntitySnapshot,
  move: import('../../../data/infected').InfectedSpecialMove | undefined,
): number | undefined {
  return entity.infected?.pursuit && move === 'alpha.grab-throw' ? 1 : undefined;
}
export function pursuitTelegraphLength(
  entity: EntitySnapshot,
  event: Extract<import('../../../sim/world/types').GameEvent, { type: 'telegraph' }>,
  throwing: boolean,
  directional: boolean,
): number | undefined {
  if (!entity.infected?.pursuit) return undefined;
  const area = 'area' in event ? event.area : undefined,
    target = 'target' in event ? event.target : undefined;
  return throwing && area && target ? Math.min(35, dHypot(target.x - area.x, target.z - area.z)) : directional && area ? 20 : undefined;
}
export function pursuitAttackCue(
  entity: EntitySnapshot,
  a: NonNullable<NonNullable<EntitySnapshot['infected']>['specialAttack']>,
  host: ActorCueHost,
): boolean {
  if (!entity.infected?.pursuit || a.move !== 'alpha.roar') return false;
  const u = (host.tick - a.startTick) / Math.max(1, a.activeTick - a.startTick),
    p = entity.transform;
  if (a.stage === 'telegraph' && u >= 0.72 && host.last < 0) {
    host.shake(host.flashReduction ? 0.025 : 0.09);
    host.smoke(p.x, host.ground(p.x, p.z) + 0.45, p.z, 0x9d3932, host.low ? 3 : 7, 0.6, 1.2, 0);
    host.mark(a.attackId, 1);
  }
  return true;
}

export function pursuitUsesAlphaMoves(entity: EntitySnapshot): boolean | undefined {
  return entity.infected?.pursuit ? false : undefined;
}

export function pursuitTelegraphSound(
  entity: EntitySnapshot,
  event: Extract<import('../../../sim/world/types').GameEvent, { type: 'telegraph' }>,
): string | undefined {
  return 'special' in event && event.special === 'alpha.grab-throw' && entity.infected?.specialAttack?.megaCloseGrab
    ? 'mega.grab'
    : undefined;
}
