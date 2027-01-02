import { infectedDef } from '../../../data/infected';
import { snapToClear } from '../../../core/findClear';
import type { Point } from '../../../sim/npc/types';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { hiddenNear } from '../../../sim/ai/hiddenWays';
import { insideCureHangar } from '../data/story';

/** An arrival keeps this far from her, and from so far on a place out of the picture will do although nothing hides it. */
const clearM = 18,
  farM = 82;
/**
 * Where somebody who belongs at `slot` comes into being: the nearest ground along the streets where she sees him in no view.
 * Null: there is none just now, he waits. `fits`: a named function that says where he may stand at all.
 */
export function cureArrivalSpot(
  world: SimWorld,
  slot: Point & { archetype: string },
  fits: (p: Point) => boolean = () => true,
): Point | null {
  const { nav } = world.systems.infected!,
    { chunks } = world.systems,
    { radius } = infectedDef(slot.archetype);
  const ground = (p: Point) => !insideCureHangar(p) && !!chunks?.resident(p.x, p.z) && nav.clear(p.x, p.z, radius) && fits(p);
  // The slots of a moving lane fall on the same few metres again, for which the ground is already known.
  const at = snapToClear(nav, { x: Math.round(slot.x / 2) * 2, z: Math.round(slot.z / 2) * 2 }, 0.45);
  return hiddenNear(world, at, clearM, ground, farM) ?? null;
}
/** The first of these places, in their order, for which there is such ground. */
export function firstArrivalSpot(world: SimWorld, archetype: string, places: readonly Point[], fits?: (p: Point) => boolean): Point | null {
  for (const { x, z } of places) {
    const at = cureArrivalSpot(world, { x, z, archetype }, fits);
    if (at) return at;
  }
  return null;
}
