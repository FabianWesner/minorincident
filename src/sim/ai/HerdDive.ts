import { motionResponse, respond } from '../../core/MotionResponse';
import type { EntitySnapshot } from '../world/types';
import { dCos, dSin, dHypot, dAtan2 } from '../../core/deterministicMath';
/** Flamingo herd dive steering; walls clip every step. */
export function steerHerdDive(
  entity: EntitySnapshot,
  area: { x: number; z: number },
  age: number,
  tick: number,
  impactAge: number | undefined,
  index: number,
  query: import('../combat/HitQuery').HitQuery,
): void {
  const p = entity.transform,
    response = (entity.locomotion ??= motionResponse());
  const angle = index * 2.399963,
    spread = impactAge === undefined ? 0.7 : 2;
  const dx = area.x + dCos(angle) * spread - p.x,
    dz = area.z + dSin(angle) * spread - p.z;
  const scale = Math.min(1, 7.2 / (dHypot(dx, dz) * 4 || 1));
  respond(response, dx * 4 * scale, dz * 4 * scale);
  response.updatedAt = tick;
  const speed = dHypot(response.vx, response.vz),
    direction = { x: response.vx / (speed || 1), z: response.vz / (speed || 1) };
  const distance = query.clearDistance(p, direction, speed / 60, undefined, entity.combat!.radius);
  p.x += direction.x * distance;
  p.z += direction.z * distance;
  p.y = 0.7 + 2.3 * dSin(Math.PI * Math.min(1, age / 24));
  if (speed > 0.025) p.yaw = -dAtan2(direction.z, direction.x);
}
