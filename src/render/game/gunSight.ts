import type { Vector3 } from 'three';
import { minigun } from '../../data/minigun';
import type { MountedGun } from '../../sim/combat/MountedGun';

/** How far she looks up (negative) and down behind a mounted gun, radians: as far as its barrels go. */
export const gunPitch = [-0.35, 0.6] as const;
/** The lens stands behind and above the axis of the barrels, metres, and goes along with them in part. */
const behind = 1.5,
  over = 0.47,
  along = 0.85;

/** Through her eyes behind a mounted gun: over the barrels, both grips at the lower edge. `eye` comes in where her own eyes are and
 * goes there as she steps up to her place. */
export function overGun(gun: MountedGun, eye: Vector3, forward: Vector3): void {
  const { x, y, z } = gun.placement,
    flat = Math.hypot(forward.x, forward.z) || 1,
    tilt = Math.asin(-forward.y) * along;
  const back = behind * Math.cos(tilt) - over * Math.sin(tilt),
    up = behind * Math.sin(tilt) + over * Math.cos(tilt),
    near = gun.arrival * gun.arrival * (3 - 2 * gun.arrival);
  eye.x += (x - (forward.x / flat) * back - eye.x) * near;
  eye.y += (y + minigun.muzzleHeightM + up - eye.y) * near;
  eye.z += (z - (forward.z / flat) * back - eye.z) * near;
}
