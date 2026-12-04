import type { EntitySnapshot } from '../sim/world/types';
/** Test supplied bodies against the camera-to-courier segment using a physical radius. */
export function bodiesIntersectCourier(
  camera: { x: number; y: number; z: number },
  courier: { x: number; y: number; z: number },
  figures: Iterable<EntitySnapshot>,
  radiusM: number,
): boolean {
  const ax = camera.x,
    ay = camera.y,
    az = camera.z,
    bx = courier.x,
    by = courier.y + 0.85,
    bz = courier.z;
  const dx = bx - ax,
    dy = by - ay,
    dz = bz - az,
    lengthSq = dx * dx + dy * dy + dz * dz;
  if (lengthSq < 1e-6) return false;
  for (const e of figures) {
    if (e.hidden || e.infected?.hidden || e.health.current <= 0) continue;
    const t = ((e.transform.x - ax) * dx + (e.transform.y + 1.2 - ay) * dy + (e.transform.z - az) * dz) / lengthSq;
    if (t <= 0 || t >= 1) continue;
    const x = ax + dx * t,
      y = ay + dy * t,
      z = az + dz * t;
    if ((e.transform.x - x) ** 2 + (e.transform.y + 1.2 - y) ** 2 + (e.transform.z - z) ** 2 <= radiusM * radiusM) return true;
  }
  return false;
}
