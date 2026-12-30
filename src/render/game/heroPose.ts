import { Vector3 } from 'three';
import { infectedTraits } from '../../data/infected';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { DistrictOcclusion } from '../district/DistrictOcclusion';

export type PerspectiveMode = 'game' | 'behind' | 'eyes';
/** The player's opt-in to the extra cameras and the one last chosen. */
export interface PerspectiveChoice {
  mode: PerspectiveMode;
  choose(mode: PerspectiveMode): void;
}
export interface HeroPose {
  readonly position: Vector3;
  readonly forward: Vector3;
  fov: number;
}
/** Over her right shoulder on foot, further back behind a bicycle or a car (metres above the feet, to the right, behind). */
export const behindFraming = {
  foot: { up: 1.42, side: 0.46, back: 2.5, fov: 50 },
  bicycle: { up: 1.7, side: 0.35, back: 3.6, fov: 54 },
  car: { up: 2.3, side: 0, back: 7, fov: 56 },
} as const;
export type Carrier = keyof typeof behindFraming;
export const eyesFov = 63;
const portraitFov = 18;
export const portraitWiden = (aspect: number): number => Math.max(0, 1 - aspect) * portraitFov;

/** Unit view direction; heading grows clockwise from +x, pitch grows downwards. */
export function lookDirection(heading: number, pitch: number, out: Vector3): Vector3 {
  return out.set(Math.cos(pitch) * Math.cos(heading), -Math.sin(pitch), Math.cos(pitch) * Math.sin(heading));
}

const lensRadius = 0.22;
const step = 0.15;
const probe = new Vector3();
/** Free metres along `direction` before a wall, a closed door or drawn scenery comes between `from` and the lens.
 * Bodies never push the lens: a crowd would make it jump. */
export function freeReach(
  world: { solids: Pick<SimWorld['solids'], 'clear'> },
  scenery: Pick<DistrictOcclusion, 'occludesSegment'> | undefined,
  from: Vector3,
  direction: Vector3,
  wanted: number,
  trim?: import('three').Box3,
): number {
  const free = (d: number) => {
    probe.copy(from).addScaledVector(direction, d);
    return !(trim && trim.distanceToPoint(probe) < lensRadius) && world.solids.clear(probe, lensRadius, 1, false);
  };
  let reach = wanted;
  for (let d = step; d < wanted + step; d += step)
    if (!free(Math.min(d, wanted))) {
      reach = Math.max(0, d - step);
      break;
    }
  // Navigation boxes leave out roofs and upper walls. The drawn geometry has them, but answers only yes or no.
  const open = (d: number) => !scenery?.occludesSegment(from, probe.copy(from).addScaledVector(direction, d + lensRadius));
  if (reach <= 0 || open(reach)) return reach;
  let near = 0,
    far = reach;
  for (let i = 0; i < 6; i++) {
    const middle = (near + far) / 2;
    if (open(middle)) near = middle;
    else far = middle;
  }
  return near;
}

/** Retract before the lens reaches a passer-by. The outer band starts the
 * movement while there is still a full head's width of sideways clearance. `animals`: only for the big ones of an enclosure. */
export function passingReach(world: SimWorld, from: Vector3, direction: Vector3, wanted: number, sideways?: Vector3, animals = false): number {
  let shift = 0;
  let reach = wanted;
  for (const e of world.entities.iterate()) {
    if (e.id === 1 || e.hidden || (!e.civilian && !e.infected) || e.health.current <= 0) continue;
    const dx = e.transform.x - from.x,
      dz = e.transform.z - from.z;
    if (Math.abs(dx) > wanted + 3 || Math.abs(dz) > wanted + 3) continue;
    // The contact circle is at the belly. Include the visible head and rump
    // of long animals when checking the near plane.
    const actor = infectedTraits(e.archetype);
    if (animals && !actor?.enclosureAnimal) continue;
    const extra = actor?.enclosureAnimal ? Math.max(0, 2 * actor.radius - 0.35) : 0;
    if (Math.abs(dx) > wanted + 1 + extra || Math.abs(dz) > wanted + 1 + extra) continue;
    const dy = e.transform.y + 0.62 - from.y;
    // Start moving sideways before the head reaches the lens. Measure
    // against the neutral shoulder so the correction cannot feed itself.
    if (sideways) {
      const across = dx * sideways.x + dz * sideways.z;
      const back = dx * direction.x + dz * direction.z;
      const proximity = Math.max(0, 1 - Math.abs(back - wanted) / 1.65);
      const dodge = Math.max(0, 1 - Math.abs(across) / 1.2) * Math.min(1, proximity * 2);
      if (dodge > Math.abs(shift)) shift = across > 0 ? -dodge : dodge;
    }
    const along = dx * direction.x + dz * direction.z + dy * direction.y;
    if (along < 0 || along > wanted + 0.48 + extra) continue;
    const side = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along));
    const weight = Math.min(1, Math.max(0, (0.92 + extra - side) / 0.48));
    reach = Math.min(reach, wanted + (Math.max(0, along - 0.48 - extra) - wanted) * weight * weight * (3 - 2 * weight));
  }
  if (sideways) sideways.multiplyScalar(shift * 0.74);
  return reach;
}
