/**
 * L4 infected senses after the siren (PO 2026-12-21): the called reinforcement really fights and draws the horde.
 * A live allied soldier that fired within the last second or stands nearby counts as a sensed threat like the courier;
 * ordinary sight, hearing and tracking rules stay unchanged. Parameters live in `l4.opening.threat`.
 */
import { standardSenses, type InfectedSenses } from '../../sim/ai/infected/senses';
import { l4 } from './data';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';

/** A living fighting ally (soldiers, squad Bravo or armed civilians); panicking civilians are not threats. */
function isLiveFighter(e: EntitySnapshot | undefined): boolean {
  return (
    !!e?.civilian?.ally &&
    !e.hidden &&
    !e.corpse &&
    !e.infection &&
    !e.infected &&
    e.health.current > 0 &&
    e.civilian.state !== 'finished'
  );
}

export function isLiveSoldier(e: EntitySnapshot | undefined): boolean {
  return isLiveFighter(e) && e!.civilian!.ally!.role === 'soldier';
}

export function sirenActive(world: SimWorld): boolean {
  return !!world.systems.missions?.state.l4?.sirenAt;
}

function soldierThreat(
  world: SimWorld,
  sensor: { lineOfSight(a: { x: number; z: number }, b: { x: number; z: number }): boolean; shotActive(id: number): boolean },
  actor: EntitySnapshot,
  target: { x: number; z: number },
  targetId: number | undefined,
): boolean {
  if (!sirenActive(world) || targetId === undefined) return false;
  const soldier = world.entities.get(targetId);
  if (!isLiveSoldier(soldier) || !sensor.lineOfSight(actor.transform, target)) return false;
  const rule = l4.opening.threat,
    dx = target.x - actor.transform.x,
    dz = target.z - actor.transform.z,
    squared = dx * dx + dz * dz;
  return squared <= rule.nearM * rule.nearM || (squared <= rule.shotM * rule.shotM && sensor.shotActive(targetId));
}

export const l4Senses: InfectedSenses = {
  tracks(world, sensor, actor, target, targetId) {
    return standardSenses.tracks(world, sensor, actor, target, targetId) || soldierThreat(world, sensor, actor, target, targetId);
  },
  hears(world, sensor, actor, target, targetId) {
    return standardSenses.hears(world, sensor, actor, target, targetId) || soldierThreat(world, sensor, actor, target, targetId);
  },
};
