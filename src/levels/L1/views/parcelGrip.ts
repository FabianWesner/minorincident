import { Vector3 } from 'three';
import { ease } from '../../../render/characters/motion/pose';
import type { Transform } from '../../../sim/world/types';

/** Both rigs solve against the same level lid through the change of owner.
 * The two pairs of wrists land at opposite ends of the long sides. */
export function parcelGrip(player: Transform, partner: Transform, step: { x: number; z: number } | undefined, age: number, giving: boolean) {
  const grip = giving ? ease(-23, -8, age) * ease(38, 9, age) : ease(-22, -10, age) * ease(22, 6, age);
  if (!grip) return;
  const from = new Vector3(player.x + (step?.x ?? 0), player.y - 0.7, player.z + (step?.z ?? 0));
  const axis = new Vector3(partner.x - from.x, 0, partner.z - from.z).normalize();
  const centre = from.addScaledVector(axis, giving ? 0.49 : 0.44);
  centre.y += giving ? 1.035 : 0.985;
  const side = new Vector3(axis.z, 0, -axis.x);
  const wrist = centre.clone().addScaledVector(axis, 0.161);
  wrist.y += 0.042;
  return {
    box: { centre, yaw: Math.atan2(axis.x, axis.z), grip },
    bracedWrists: { L: wrist.clone().addScaledVector(side, -0.19), R: wrist.addScaledVector(side, 0.19), weight: grip },
  };
}
