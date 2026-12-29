import type { EntitySnapshot } from '../../../sim/world/types';
import type { StagedActorMotion } from '../../../render/npc/RoutineProps';
import { idleOffset } from '../../../render/npc/waitingIdle';

/** A short step out and back while the hangar cast works. */
export function workMotion(entity: EntitySnapshot, tick: number): StagedActorMotion {
  const time = tick / 60 + idleOffset(entity.id) * 4, cycle = ((time % 18) + 18) % 18;
  const excursion = cycle < 2 ? cycle * 0.5 : cycle < 8 ? 1 : cycle < 10 ? (10 - cycle) * 0.5 : 0;
  const direction = entity.id % 2 ? 1 : -1, speed = cycle < 2 || (cycle >= 8 && cycle < 10) ? 0.5 : 0;
  return {
    x: entity.transform.x + direction * excursion, z: entity.transform.z,
    yaw: speed ? (cycle < 2 ? (direction > 0 ? 0 : Math.PI) : direction > 0 ? Math.PI : 0) : entity.transform.yaw,
    speed, distance: Math.floor(time / 18) * 2 + (cycle < 2 ? excursion : cycle < 8 ? 1 : cycle < 10 ? 2 - excursion : 2),
    clearance: { x: entity.transform.x + direction, z: entity.transform.z }, radius: 0.35,
  };
}
