import type { SimWorld } from '../root/SimWorld';
/** A pickup held in the corgi's mouth: only while the carrier still names it (a restore that loses one side frees it).
 * Lives with the companion (its owner) so pickups, combat pickups and the companion read it without an import cycle. */
export function inMouth(world: SimWorld, id: number, p: { carriedBy?: number }): boolean {
  return p.carriedBy !== undefined && world.entities.get(p.carriedBy)?.companion?.carrying?.id === id;
}
