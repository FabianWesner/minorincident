import { presentationOf } from '../presentation/levelPresentation';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import { infectedTraits } from '../data/infected';

/** Five living bodies inside the caller's overlap radius count as a close crowd. */
export function crowdSurroundsCourier(at: { x: number; z: number }, figures: Iterable<EntitySnapshot>, radiusM = 3): boolean {
  let nearby = 0;
  for (const e of figures) {
    if (e.id === 1 || e.hidden || e.health.current <= 0 || e.infected?.hidden || !(e.civilian || e.infected || e.escort)) continue;
    const dx = e.transform.x - at.x,
      dz = e.transform.z - at.z;
    if (dx * dx + dz * dz < radiusM * radiusM && ++nearby >= 5) return true;
  }
  return false;
}

/**
 * When the courier draws in the near-camera depth slice (CharacterView.setForeground): she then clears every blocker,
 * including nearer people, the corgi and props. Boss contact, a packed following group and corpse piles use this treatment.
 * Building and roof blockers are handled by the placement cut (SeeThrough), which keeps nearer actors in front of her.
 */
/** Conservative camera-to-body capsule samples, covering head and torso overlaps without a crowd-count trigger. */
export function bodiesOccludeCourier(
  camera: { x: number; y: number; z: number },
  courier: { x: number; y: number; z: number },
  figures: Iterable<EntitySnapshot>,
  world?: SimWorld,
): boolean {
  for (const e of figures) {
    if (e.id === 1 || e.hidden || e.infected?.hidden || e.health.current <= 0 || !(e.infected || e.civilian || e.escort)) continue;
    const radius = presentationOf(world).actor?.occlusionRadius?.(e) ?? (infectedTraits(e.archetype)?.alpha ? 1.4 : 0.8);
    for (const targetHeight of [0, 0.8]) {
      const dx = courier.x - camera.x,
        dy = courier.y + targetHeight - camera.y,
        dz = courier.z - camera.z;
      const lengthSq = dx * dx + dy * dy + dz * dz;
      if (lengthSq < 1e-6) continue;
      for (const bodyHeight of [-0.2, 0.5, 1.2]) {
        const y = e.transform.y + bodyHeight;
        const t = ((e.transform.x - camera.x) * dx + (y - camera.y) * dy + (e.transform.z - camera.z) * dz) / lengthSq;
        if (t <= 0 || t >= 1) continue;
        if (
          (camera.x + dx * t - e.transform.x) ** 2 + (camera.y + dy * t - y) ** 2 + (camera.z + dz * t - e.transform.z) ** 2 <
          radius * radius
        )
          return true;
      }
    }
  }
  return false;
}

export function courierForegroundWanted(nearBodies: boolean, megaOccludes: boolean, onFootBehindVehicle = false): boolean {
  // On foot, vehicle hulls stay whole (no disc); a hull hiding her chest/head shows her through the
  // slice + gold contour instead, as in the hordes. Riding/driving keeps the separate hull cut and seated cutaway.
  return onFootBehindVehicle || nearBodies || megaOccludes;
}

/** The overhead identity pin is reserved for visible, on-foot play when bodies obscure the camera line. */
export function courierPinWanted(onFoot: boolean, visible: boolean, gameplayShot: boolean, bodyOccluded: boolean): boolean {
  return onFoot && visible && gameplayShot && bodyOccluded;
}
