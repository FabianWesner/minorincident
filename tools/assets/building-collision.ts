import type { Aabb } from '../../src/content/districts/types';

/**
 * Rebuilt buildings (manifest `aliasOf`, Astra 12-14, and redrawn models delivered under their old id) whose static collision is baked from the drawn render model as a wall
 * shell (collision-raster.ts) instead of the retired model's frozen collision GLB. The walk-through audit
 * (tools/qa/collision-audit.ts) found their drawn walls without solids (PO 12-15: "I can walk through the wall"). Their
 * catalogue source (assets/collision/catalogue.json) is the render GLB; animated doors are solid as drawn (closed).
 */
export const shellBakes: ReadonlySet<string> = new Set([
  'bld.supermarket',
  'bld.mainstreet-brick',
  'bld.clinic-annex',
  'bld.pharmacy',
  'bld.maple-hardware',
  'bld.storefront-row',
  'bld.apartment-block-b',
  'bld.gas-station',
  'bld.joes-diner',
  'bld.bus-stop',
  'bld.garage-detached',
  // L10 field-hospital tents: only an inner setpiece box (layout.ts beatSolid) was solid, the drawn canvas walls were not.
  'prop.l10-field-tent',
  'bld.supermarket.hollow',
  // L8 ticket gate (Astra 12-15): the drawn booths and open leaves were turned along X onto the frozen collision's passage,
  // but that collision still carried closed iron bars across the passage's east end (an invisible wall).
  'bld.zoo-gate',
]);

/**
 * Shell bakes whose closed rooms stay open inside (collision-raster.ts fills every other sealed room): the clinic annex,
 * where a technician waits inside and walks out of the front door, and a hollow greengrocer variant for a market whose
 * trapped shoppers stand on the shop floor behind the glass (placement `collisionId`).
 */
export const hollowInteriors: ReadonlySet<string> = new Set([
  'bld.clinic-annex',
  'bld.supermarket.hollow',
]);

/**
 * Walkable openings of static assets whose collision is baked from the drawn model (asset frame, glTF y-up, metres).
 *
 * The shell bake makes every drawn face solid, so a doorway the model draws closed (a door panel in the body mesh)
 * becomes a wall. Where gameplay needs the doorway walkable (an objective, pickup
 * or route inside), the opening is authored here; the raster clears its wall cells before rooms are judged sealed
 * (collision-raster.ts `gridBoxes` `openings`), floor cells stay. Each entry names its reason; the
 * walk-through audit then reports the drawn panel as free wall, which is a note for the art lane (opening drawn closed).
 */
export const collisionOpenings: Record<string, { box: Aabb; why: string }[]> = {
  // Henderson garage (L1/L2 `garage-bat`, layouts/D-GROVE/layout.py): the bat lies on the workbench threshold inside the
  // garage. The rebuilt carriage house draws its carriage door closed (brick panels at x 1.41..1.54 between the white
  // frame posts, z -1.75..2.01); the old garage was open between the same posts.
  'bld.garage-detached': [{ box: { min: [1.2, 0, -1.63], max: [1.8, 3, 1.89] }, why: 'Henderson garage: the bat on the workbench is fetched through the carriage door' }],
};

/** Collision ids that are not manifest ids: the asset they belong to (placements name them by `collisionId`). The carried
 * annex rubble keeps the retired rubble model's bake; `bld.supermarket.hollow` is the greengrocer with its shop floor open
 * inside (building-collision.ts `hollowInteriors`). */
export const collisionAssets: Record<string, string> = {
  'carry.annex-rubble': 'decay.rubble-pile',
  'bld.supermarket.hollow': 'bld.supermarket',
};

/** Collision ids baked from a reviewed decay variant of their asset (manifest `decayVariants`): the L2 Grove Market draws
 * the greengrocer without Astra's entrance treads (`flat`), because its own glazed door kit stands at that threshold. */
export const collisionVariants: Record<string, string> = {
  'bld.supermarket.hollow': 'flat',
};

/** The render model a shell bake reads: the asset's GLB, or its decay variant. */
export function collisionRenderGlb(id: string, glb: string): string {
  const variant = collisionVariants[id];
  return variant ? glb.replace(/(\.lod[12])?\.glb$/, `.${variant}$1.glb`) : glb;
}
