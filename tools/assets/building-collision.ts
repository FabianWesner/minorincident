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
  // L8 zoo ticket pavilions and staff lodge: redrawn models, collision still from the older delivery.
  'bld.zoo-gate',
  'bld.park-lodge',
  // L10 field-hospital tents: only an inner setpiece box (layout.ts beatSolid) was solid, the drawn canvas walls were not.
  'prop.l10-field-tent',
  'bld.supermarket.hollow',
]);

/**
 * Shell bakes whose closed rooms stay open inside (collision-raster.ts fills every other sealed room): the clinic annex,
 * where a technician waits inside and walks out of the front door, and a hollow greengrocer variant for a market whose
 * trapped shoppers stand on the shop floor behind the glass (placement `collisionId`).
 */
export const hollowInteriors: ReadonlySet<string> = new Set([
  'bld.clinic-annex',
  'bld.supermarket.hollow',
  // L8: with their rooms filled the complete bot no longer escapes the zoo (seed 1: tick budget at 'escape', 14 deaths;
  // hollow: complete in 583 s). Kept hollow until the escape route is traced (lane report).
  'bld.zoo-gate',
  'bld.park-lodge',
]);

/**
 * Walkable openings of static assets whose collision is baked from the drawn model (asset frame, glTF y-up, metres).
 *
 * The shell bake makes every drawn face solid, so a doorway the model draws closed (a door panel in the body mesh)
 * becomes a wall. Where gameplay needs the doorway walkable (an objective, pickup
 * or route inside), the opening is authored here and cut out of the baked boxes. Each entry names its reason; the
 * walk-through audit then reports the drawn panel as free wall, which is a note for the art lane (opening drawn closed).
 */
export const collisionOpenings: Record<string, { box: Aabb; why: string }[]> = {
  // Henderson garage (L1/L2 `garage-bat`, layouts/D-GROVE/layout.py): the bat lies on the workbench threshold inside the
  // garage. The rebuilt carriage house draws its carriage door closed (brick panels at x 1.41..1.54 between the white
  // frame posts, z -1.75..2.01); the old garage was open between the same posts.
  'bld.garage-detached': [{ box: { min: [1.2, 0, -1.63], max: [1.8, 3, 1.89] }, why: 'Henderson garage: the bat on the workbench is fetched through the carriage door' }],
};

/** `box` minus `hole`: up to six disjoint boxes covering the part of `box` outside `hole` (x slabs, then z, then y). */
export function subtractBox(box: Aabb, hole: Aabb): Aabb[] {
  if ([0, 1, 2].some(a => hole.min[a] >= box.max[a] || hole.max[a] <= box.min[a])) return [box];
  const out: Aabb[] = [];
  let rest: Aabb = { min: [...box.min], max: [...box.max] };
  for (const axis of [0, 2, 1]) {
    if (hole.min[axis] > rest.min[axis]) {
      const max = [...rest.max] as Aabb['max'];
      max[axis] = hole.min[axis];
      out.push({ min: [...rest.min], max });
      rest = { min: [...rest.min], max: [...rest.max] };
      rest.min[axis] = hole.min[axis];
    }
    if (hole.max[axis] < rest.max[axis]) {
      const min = [...rest.min] as Aabb['min'];
      min[axis] = hole.max[axis];
      out.push({ min, max: [...rest.max] });
      rest.max[axis] = hole.max[axis];
    }
  }
  return out;
}

/** Cut every authored opening of `assetId` out of its baked wall boxes; floor/step supports (top below 0.45 m, the bake's
 * ground split) stay whole, slivers thinner than 2.5 cm are dropped like decals. */
export function applyOpenings(assetId: string, boxes: Aabb[]): Aabb[] {
  let out = boxes;
  for (const { box: hole } of collisionOpenings[assetId] ?? [])
    out = out
      .flatMap(box => (box.max[1] < 0.45 ? [box] : subtractBox(box, hole)))
      .filter(box => [0, 1, 2].every(a => box.max[a] - box.min[a] >= 0.025))
      .map(box => ({ min: box.min.map(v => +v.toFixed(4)), max: box.max.map(v => +v.toFixed(4)) }) as Aabb);
  return out;
}

/** Collision ids that are not manifest ids: the asset they belong to (placements name them by `collisionId`). The carried
 * annex rubble keeps the retired rubble model's bake; `bld.supermarket.hollow` is the greengrocer with its shop floor open
 * inside (building-collision.ts `hollowInteriors`). */
export const collisionAssets: Record<string, string> = {
  'carry.annex-rubble': 'decay.rubble-pile',
  'bld.supermarket.hollow': 'bld.supermarket',
};
