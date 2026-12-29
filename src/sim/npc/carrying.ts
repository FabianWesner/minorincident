import type { SimWorld } from '../root/SimWorld';
/** A pickup held by the corgi (in its mouth or its backpack): only while the carrier still names it (a restore
 * that loses one side frees it). Lives with the companion (its owner) so pickups, combat pickups and the companion
 * read it without an import cycle. */
export function inMouth(world: SimWorld, id: number, p: { carriedBy?: number }): boolean {
  const c = p.carriedBy === undefined ? undefined : world.entities.get(p.carriedBy)?.companion;
  return !!c && (c.carrying?.id === id || c.stored?.id === id);
}
