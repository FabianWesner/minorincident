# g-building-collision: drawn buildings are solid in L1–L10

Follow-up of g-collision-audit (PO 12-15: "I can walk through the wall"). Most walk-through came from buildings the art
lane rebuilt on 12-14 (manifest `aliasOf`) whose static collision was still baked from the retired model's frozen
collision GLB. They are now baked from the drawn render model.

## What changed
- `tools/assets/collision-raster.ts` (new): a wall-shell bake. The default bake keeps one AABB per connected mesh piece, so
  a building whose walls are one connected mesh becomes a solid block (the 12-15 experiment: the L1/L2 garage bat and
  the L1 lab technician spawn ended up inside solids, "objective bat not walkable", "Civilian spawn outside navigation").
  The raster instead marks every 0.1 m xz cell a body-height face (slab 0.18–1.65 m) passes through, with the height
  band of the faces in it, and merges cells into rectangles per band. Drawn walls, frames and panes are solid; doorways,
  gaps between posts and hollow interiors stay open, exactly as drawn. Broad raised floors (a connected region of cells
  with a top 0.45–0.6 m and both sides of its bounds >= 0.5 m, e.g. the greengrocer's 0.5 m shop floor) are emitted as
  explicit walkable `supports`; narrower knee walls and ledges stay walls. Flat faces keep their drawn top. Floor
  seams (one- or two-cell gaps between floors of one top: raster lines, a thin wall standing on a slab, the garage
  opening, inner corners) are closed and a floor is laid under thin walls, so no actor sinks into a seam
  (content-invariants "support seams"). Sealed rooms are solid: cells a body cannot reach from outside the model
  through a gap of at least 0.9 m (the walk grid's clearance) are filled to slab height, so closed buildings never leave
  isolated walk-grid pockets (L7 walk-graph audit) or a room actors are pushed into. Authored openings are cut before
  rooms are judged; animated doors are solid as drawn. `hollowInteriors` keeps the room open for `bld.clinic-annex`
  (the L1 technician waits inside) and for `bld.supermarket.hollow`, a collision variant the L2 market placement names
  by `collisionId` (src/levels/L2/layout.ts; trapped shoppers stand on the shop floor behind the glass).
- `tools/assets/building-collision.ts` (new): `shellBakes`, the assets baked this way, and `collisionOpenings`, authored
  doorways cut out of the wall boxes (floor supports stay whole). One opening so far: `bld.garage-detached` carriage door
  (the bat on the workbench is fetched through it; the rebuilt carriage house draws the door closed).
- `tools/assets/bake-static-collision.ts`: `bakeShellCollision` next to the unchanged default bake (every other asset bakes
  byte-identical); a shell bake refuses a catalogue source that is not the asset's render GLB; optional `supports` in the
  generated table; `carry.annex-rubble` is its own catalogue key now (same source and output as before), so a future
  `decay.rubble-pile` bake does not overwrite it.
- `assets/collision/catalogue.json`: render GLBs for `bld.supermarket` (greengrocer), `bld.mainstreet-brick`
  (mercantile), `bld.clinic-annex` (infirmary), `bld.pharmacy` (apothecary), `bld.maple-hardware` (ironmongers),
  `bld.storefront-row` (arcade-shops), `bld.apartment-block-b` (harbour-flats), `bld.gas-station` (filling-station),
  `bld.joes-diner` (soda-fountain), `bld.bus-stop` (waiting-bay), `bld.garage-detached` (carriage-house),
  `bld.zoo-gate`, `bld.park-lodge` (older delivery) and `prop.l10-field-tent` (had none; only an inner setpiece box).
- `src/content/districts/placementColliders.ts`: a static entry's `supports` are added as walkable boxes.
- `tools/qa/collision-audit.ts`: skips the fire-station bay leaves the renderer raises (`viewTraits.openBays`), like
  animated doors. The L1/L2 fire-station "offender" (27 m²) was the audit sampling the closed leaves; the bays are open in
  game and in the authored shell.
- Generated: `src/content/assets/staticCollision/*.json` (`npm run assets:collision`, `--check` clean),
  `tests/fixtures/collision-audit/baseline.json` (`--write-baseline`).

No layout was hand-edited or regenerated; no architecture-guard exception added.

## Audit: wall offenders (solid placements, >= 0.5 m² free body-height wall)
| Level | before (count / m²) | after (count / m²) | left |
|---|---|---|---|
| L1 | 6 / 91.5 | 1 / 4.3 | garage carriage door (authored opening) |
| L2 | 8 / 129.3 | 1 / 4.3 | garage carriage door (authored opening) |
| L3 | 61 / 747.0 | 2 / 5.8 | highway on-ramp parapets (authored highwayColliders), 2.9 m² each |
| L4 | 25 / 226.2 | 1 / 4.2 | kit.reception-plaza (aid centre), 6.8 % |
| L5 | 36 / 265.0 | 10 / 32.7 | collapsed facades, rubble piles (see below), metro-entrance 3.5 |
| L6 | 2 / 176.6 | 2 / 176.6 | int.metro-exit stair (below), int.metro-station benches (known, art) |
| L7 | 51 / 522.4 | 21 / 270.1 | int.metro-exit stair 182 m², collapsed facades/rubble ~95 m², metro-entrance, checkpoints |
| L8 | 2 / 38.4 | 0 / 0 | — |
| L9 | 25 / 346.2 | 1 / 20.9 | kit.crossing-crash deck-edge rails: visual-only kit by design (D-CROSSING layout comment) |
| L10 | 63 / 847.7 | 19 / 65.0 | dispersal kits (2–45 %), farm combine, garage doors ×2, cure-lab-main 2.4 %, small decor |

Buildings: every rebuilt building is at 0 except the garage door (a doorway gameplay needs, drawn closed). Audit runs in
~25 s: `npx tsx tools/qa/collision-audit.ts`.

### Why the rest is left
- Collapsed facades and rubble piles (L5, L7): baking them from the drawn model (decay.broken-gable, masonry-fall)
  removes their walk-through (L5 12 -> 1, L7 23 -> 4) but fails the nightly placement-vs-solids invariant: the drawn
  facades lean into the storefront they fell from (l5-collapse-0..3 x bld.storefront-row) and rubble overlaps a bus,
  a military truck and two privacy fences (l5-rubble-52/60/62). They keep their previous collision; the fix is placement
  (src/levels/L5/aftermathLayout.ts `collapses`/rubble lists, L7 corridor) in a follow-up, then add both ids to
  `shellBakes` (and a `decay.rubble-pile` catalogue entry).- int.metro-exit (L6 `l6-24`, L7 `l7-northgate-mouth`, both at (252, 15.9), yaw π): the stair climbs 3.5 m from the
  platform (world x ~246, ground 0.6) to the street (x ~258, ground 3.9). The sim has ramp supports for the escalator
  (world z 15) and the stairs (z 17–18) and hand-authored side walls (placementColliders `metroExitWalls`); the slot
  between the flights (z ~16) and the strip beside the escalator (z ~14) are ground 0 and free, so a body stands at
  platform level against the drawn flanks of the flights. A correct fix makes the flight masses solid below their
  treads and keeps the treads walkable; it changes the L6 finale exit and the L7 start, so it needs its own lane with
  route checks (and escort/follower runs), not a bake swap.
- L9 crossing crash: the layout states "one visual-only kit (no collider, sim ground unchanged)"; the free faces are
  the deck-edge rails at z ±7.4 over the gully. Vehicles (E09 route cars oscillate ±3 m) must not catch on them.
- L10 dispersal kits, L3 on-ramp, L4 reception plaza, L5/L7 metro entrance: own (not rebuilt) or partly authored
  collision with gameplay attached (Mega fight dodging, platform stair, reception lanes, metro ingress). Small shares;
  candidates for the same shell bake in a follow-up with their level checks.

## Gameplay checks (native, local)
- All ten levels load (crossValidate: every objective, interactable, trigger and spawn walkable/reachable).
- Mission anchors blocked for a 0.35 m body (statics + hulls), before vs after: new `lab-smoke-window` (L1, a smoke FX
  spot 0.3 m inside the annex side wall); during the lane also `refuge-door-39` (L5: the collapse `l5-collapse-2` lies on that
  door; L5 uses refuge doors only to place glass/damage dressing; with the facade back on its old collider this one is
  clear again). Freed: `l4-street-edge-22`, `l5-hide-rosa`.
  `l2-market` (audio cue spot in the shop) stays clear thanks to the raised-floor support.
- L2 market: trapped people are admitted on the shop floor (0.5 m support now, they stood at 0 inside the drawn floor
  before) and the release teleports them outside the doors as before.
- Reachable walk-grid cells (flood from the player start) change by 0.1–4 % per level: mostly one-row strips along
  facades where the old footprint sat ~0.5–1 m off the drawn wall (L1/L2 Main Row: row z -46 now blocked, the sidewalk
  row z -38 open). L6 unchanged.

## Tests
- `tests/shared/building-collision.test.ts` (default project): subtractBox volume/disjointness, openings never cut floor
  supports, raster room with a doorway (walls solid, doorway open, raised floor = support), every shell bake reads its
  current render GLB with a matching hash, every authored opening is open in the shipped table. 6/6.
- `tests/shared/collider-axes.test.ts` 5/5; `npx tsc --noEmit` clean; eslint clean on changed files.

## Results of the final remote bundle (Hetzner, HEAD daa02c5b)
- Audit + baseline re-recorded on the runner on the final tree (table above).
- All ten levels load; blocked mission anchors vs main: only `l1 lab-smoke-window` new (FX spot inside the annex wall).
- Vitest default (51 files incl. tests/levels, architecture guards, navigation, world-systems, npcs, vehicles,
  building-collision, collider-axes, l6-station-walls): 50/51 files pass. FAIL: tests/engine/navigation.test.ts
  "L7 navigation: pharmacy courier" (see open items).
- Vitest nightly (walk-through, content-invariants, contract, vehicle-scenes): walk-through and contract pass;
  FAIL content-invariants "placement vs solids" (1 pair) and vehicle-scenes "4 vehicles" (1 overlap), see open items.
- Complete bot, seed 1 (runner): L1 119 s 0 deaths, L2 153 s 0, L3 246 s 2, L4 308 s 7, L5 198 s 0,
  L6 182 s 0, L7 145 s 1 (bus departs), L9 171 s 0, L10 1270 s 2 (credits); all complete, 0 collision failures/offenders.
  L8 with the zoo gate/park lodge rooms filled: NOT complete (tick budget at `escape`, 14 deaths); with them hollow
  (`hollowInteriors`, final tree): complete in 694 s, 5 deaths (main per g-collision-audit: 500 s, 2 deaths).
  Fingerprints/determinism of that bundle ran on the pre-L8 tree and are not spliced (item 4).

## Open items (block the merge until decided)
1. `L7 navigation: pharmacy courier` (tests/fixtures/l7-pharmacy-column.json): the recorded jam has the courier and 10
   of 16 followers standing INSIDE the drawn pharmacy (bld.pharmacy:62 at (42.05, 36.6); e.g. courier (43.48, 39.92),
   followers 52-62/69 at z 38-40, x 42.9-45.0 are no longer clear for a 0.3 m body). That is exactly the walk-through the
   PO reported; with correct collision the solver pushes them out (1.75 m in one tick) and the "no popping" check fails.
   The fixture needs re-recording from a replay on the new geometry (or moving the column north of the drawn wall); I did
   not edit it (test data, orchestrator decision).
2. content-invariants "placement vs solids": `L5 D-FAIR: prop.bench:13 x l5-military-0`. Not a shell-baked asset
   itself: L5 aftermathLayout `findClearSpot` slides the military vehicle around obstacles that include building
   colliders, which moved; it now lands on a bench. Fix in L5 layout (vehicle spot) or the bench.
3. vehicle-scenes "4 vehicles": `L4/start-122 overlaps D-FAIR/bld.storefront-row:223/geometry-88` - an L4 start-pose
   vehicle parked against the arcade shops, whose drawn shell is deeper than the old footprint. Move the start pose
   (L4 level data) or check whether geometry-88 is drawn facade vs filled room.
4. Fingerprints (all levels) and determinism digests are NOT spliced: they must be re-recorded after items 1-3 settle.
5. L8: why filling the zoo gate / park lodge rooms breaks the escape is not traced (time box); they stay hollow
   (wall shells only), which still removes both L8 offenders.
6. Collapsed facades / rubble / metro exit: see "Why the rest is left".

## For the TEST phase
- Full suite: yes (placementColliders is imported by ~100 tests). Architecture guards: yes.
- Deferred: tests/qa/invariants/walk-through.test.ts, tests/nightly/content-invariants.test.ts.
- Fingerprints: all levels (static solids changed in every level but L6 on reachable ground).
- Acceptance candidates: L2 rescue (market doors/release), L1 bat + lab hand-over, L3/L5/L7 Main Row streets, L8 zoo
  gate area, L10 field hospital.

## Browser QA needed
- L1 and L2, Henderson garage (22.8, 39.6), high then low, zoom 1 and 0.5: the courier walks in through the drawn
  closed carriage door to the bat. Expected: passes through the door panel (art note below); no invisible wall elsewhere.
- L2 Grove Market (-56.3, -42.2) during the rescue: trapped people stand on the shop floor (not sunk 0.5 m), released
  people appear outside both doors.
- Main Row facades in L1/L2/L3/L7 (mercantile, ironmongers, soda fountain, apothecary, greengrocer, arcade shops,
  harbour flats): walk along the shop fronts and corners at zoom 1.5: the courier stops at the drawn wall, no gap
  where the old footprint stood, no invisible wall in front of a facade.
- L8 zoo gate (0, 78) and park lodge (87, 32); L10 field-hospital tents (3500, 50), (3526, 80), (3546, 78).

## For Astra / art (render vs collision)
- Openings drawn closed: the carriage-house (bld.garage-detached) carriage door is drawn as closed brick panels
  (x 1.41–1.54 between the white frame posts), but the L1/L2 bat is fetched through it. Draw it open (or animate it)
  and the authored opening matches. It shows as 4.1 m² free wall per garage placement (L1, L2, L10 ×2).
- bld.zoo-gate: the new pavilion's walk-through runs along local z (between the two booths) with a closed bar across
  the middle, the old one along x; harmless (the courier starts inside the zoo), but the gate reads closed.
- Rebuilt greengrocer interior floor is 0.5 m above street level; people inside (L2) now stand on it.
