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
  doorways whose wall cells the raster clears before rooms are judged sealed (floor cells stay). One opening so far: `bld.garage-detached` carriage door
  (the bat on the workbench is fetched through it; the rebuilt carriage house draws the door closed).
- `tools/assets/bake-static-collision.ts`: `bakeShellCollision` next to the unchanged default bake (every other asset bakes
  byte-identical); a shell bake refuses a catalogue source that is not the asset's render GLB; optional `supports` in the
  generated table; `carry.annex-rubble` is its own catalogue key now (same source and output as before), so a future
  `decay.rubble-pile` bake does not overwrite it.
- `assets/collision/catalogue.json`: render GLBs for `bld.supermarket` (greengrocer), `bld.mainstreet-brick`
  (mercantile), `bld.clinic-annex` (infirmary), `bld.pharmacy` (apothecary), `bld.maple-hardware` (ironmongers),
  `bld.storefront-row` (arcade-shops), `bld.apartment-block-b` (harbour-flats), `bld.gas-station` (filling-station),
  `bld.joes-diner` (soda-fountain), `bld.bus-stop` (waiting-bay), `bld.garage-detached` (carriage-house),
  and `prop.l10-field-tent` (had none; only an inner setpiece box).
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
| L8 | 2 / 38.4 | 2 / 38.4 | zoo gate, park lodge (back on their previous collision, decision 4) |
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
- `tests/shared/building-collision.test.ts` (default project): raster room with a doorway (walls solid, doorway open,
  raised floor = support), sealed room filled unless hollow, an authored opening keeps its room open, every shell bake reads
  its current render GLB with a matching hash, every authored opening is open in the shipped table.
- `tests/shared/collider-axes.test.ts` 5/5; `npx tsc --noEmit` clean; eslint clean on changed files.

## Orchestrator decisions applied (round 2)
1. L7 pharmacy fixture: `tests/fixtures/l7-pharmacy-column.json` recorded the courier and 10 of 16 followers inside the drawn
   pharmacy (bld.pharmacy:62) - the reported bug. The same column (all 17 bodies, spacing, HP, input) is shifted 2.5 m
   east, where every body is clear; the "no popping" check is unchanged. The fixture's `source` says so.
2. L5 vehicle on a bench: `moveOffSolids` (src/content/districts/placementClearance.ts, the runtime layout pass) slid the
   convoy APC `l5-military-0` off a planter onto `prop.bench:13` once the rebuilt facades became solid. Benches are
   walkable (not solids), so the slide now also avoids walkable seats (prop.bench, garden/slatted/splintered seat; review
   P2-2 narrowed it from every prop), grown 0.25 m (a turned vehicle's collider is
   the axis-aligned box of its footprint). No generated layout involved.
3. L4 `start-122` (the fuel-truck set piece) cut 0.1 m into the arcade shops' drawn front wall: `l4FuelTruck.z` -40 ->
   -39.7 (src/content/districts/fairhaven/camp.ts). Its blast crater keeps z -40: the crater is also L5 dressing, and moving
   it 0.3 m made the L5 complete bot fail at the metro (9 collision-invariant failures, corgi wedged in the column).
4. L8: main vs branch, complete bot seed 1 / seed 2:
   | tree | seed 1 | seed 2 |
   |---|---|---|
   | main | 500 s, 2 deaths | 558 s, 4 deaths |
   | branch, zoo gate + lodge shell-baked (rooms filled) | 694 s, 5 | 927 s, 10 |
   | branch, gas station on old collision | 625 s, 7 | 1012 s, 10 |
   | final (zoo gate + lodge on their previous collision) | 628 s, 5 | 519 s, 6 |
   The seed-2 slowdown came from the zoo gate / park lodge bake, so both are back on their previous collision (their L8
   offenders, 2 / 38 m², return; next lane). With them reverted one seed is slower and one faster than main: the remaining
   difference is combat variance from the other rebuilt facades around the zoo (storefront row, greengrocer, gas station,
   harbour flats, garages), not a route snag (no stall, no collision failure, objective order unchanged).
5. L1 `lab-smoke-window`: the anchor is a smoke emitter for the burning annex (window smoke), 0.3 m inside the side wall
   in both the old and the new model; only the 0.35 m body probe sees it blocked. Nothing spawns or walks there, the smoke
   rises out of the window as before, so it is left as authored (changing it means the D-GROVE generator + rebuild).

## Review round (P2-2, P3)
- moveOffSolids avoids walkable seats only (above); the vehicles the wider rule had moved in L2/L4/L5/L7 are back.
- L3 `l3ClearFences` drops only fence panels that cut into a building (margin 0, was 0.2): privacy fences 175/185/192
  reach the ironmongers' drawn back corners and stay, so the back yards at z -5 stay closed.
- Raster grid margin is now `passHalfCells + 1` cells: with one cell, the sealed-room flood had no seed cells near faces
  and filled the outer 0.1 m ring around every shell bake (boxes 0.1 m proud of the drawn faces). Output changed for every
  shell bake (2-10 % less area), boxes now hug the drawn faces.
- One subtractBox fewer: authored openings are cleared in the raster only (every wall cell touching one), the second cut
  after the bake and the dead animated-node skip are gone.

## Results of the definitive remote bundle (Hetzner, final tree)
- Audit + walk-through baseline re-recorded (table above; L8 back to 2 offenders / 38.4 m² after decision 4).
- All ten levels load; blocked mission anchors vs main: only `lab-smoke-window` (item 5).
- Vitest default: 85/85 files (tests/shared incl. architecture guards and building-collision, tests/levels,
  navigation incl. every L7 navigation check, world-systems, npcs, vehicles, collision, shelter-placement,
  layout-source-hash, l6-station-walls).
- Vitest nightly: 4/4 (walk-through, content-invariants, contract, vehicle-scenes).
- Complete bot seed 1: L1 120 s 0 deaths, L2 153 s 0, L3 246 s 2, L4 304 s 8, L5 222 s 0, L6 182 s 0, L7 145 s 1,
  L8 628 s 5 (seed 2: 519 s 6), L9 171 s 0, L10 1270 s 2; all complete, 0 collision failures.
- Fingerprints (high, all levels): 26/30 cases diverge (L6 identical; L10 `empty` core-identical), spliced into
  tests/fixtures/sim-fingerprint/base.json as compact JSON (54 rows, high rows reused for the low label). Outcomes vs base:
  equal except L5 `retry` (tick budget -> completes in 104 samples) and **L7 `retry` (completed in 85 samples -> tick
  budget at 240 s)**. L7 `complete` still completes (72 samples) and the unbounded L7 bot completes in 145 s.
  Traced (retry scenario, death at tick 3000, main vs branch): seed 1 main 170 s / 2 deaths, branch tick budget (dies
  three more times in the corridor at x 25-46, z 44-46); seed 2 main 166 s / 2, branch 168 s / 2. Seed 1 runs tick-identical
  through the restore and the corridor until t7050 (118 s); from there the infected around the courier differ (different
  ids and counts within 1.2 m), at t7170 four infected close on her 2 m earlier and she takes 30 damage, then dies at
  (37.3, 46.1) among followers and infected. A probe 0.4 m around her in all four directions is clear of solids at every
  sample (no facade snag); the infected crowd's paths differ because the rebuilt facades changed the walk grid. Verdict:
  combat variance, no fix; rows re-recorded as they are.
- Determinism digests (seed 3, low, complete): two runner runs identical; L1, L4, L8, L9 renewed in
  tests/nightly/sim-determinism.baseline.json, L10 unchanged.

## Next lane
- int.metro-exit stair (L6 `l6-24`, L7 `l7-northgate-mouth`, 141 + 182 m²): flight masses solid below the treads,
  treads walkable; L6 finale exit + L7 start route checks.
- L5/L7 collapsed facades and rubble piles (L5 ~30 m², L7 ~90 m²): the drawn models lean into the storefronts, buses,
  trucks and fences they lie against (placement vs solids); fix the placements in src/levels/L5/aftermathLayout.ts and the
  L7 corridor, then add both ids to `shellBakes`.
- L8 zoo gate + park lodge (38 m²): shell bake made the L8 escape slower (seed 2: 927 s / 10 deaths); trace the escape
  route against the new pavilion (its passage runs along local z, the old one along x).
- L10 dispersal kits, farm combine, L3 on-ramp parapets, L4 aid-centre plaza, L5/L7 metro entrance: small shares,
  same bake with their level checks.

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
- L10 field-hospital tents (3500, 50), (3526, 80), (3546, 78): the whole tent is solid (the flaps are drawn closed, so
  the room is sealed and filled); she stops at the canvas everywhere.
- L4 fuel-truck set piece (15.3, -39.7) in front of the arcade shops: no cut into the facade, the blast and crater read
  as before (crater at its former spot, 0.3 m behind the truck).

## For Astra / art (render vs collision)
- Openings drawn closed: the carriage-house (bld.garage-detached) carriage door is drawn as closed brick panels
  (x 1.41–1.54 between the white frame posts), but the L1/L2 bat is fetched through it. Draw it open (or animate it)
  and the authored opening matches. It shows as 4.1 m² free wall per garage placement (L1, L2, L10 ×2).
- bld.zoo-gate: the new pavilion's walk-through runs along local z (between the two booths) with a closed bar across
  the middle, the old one along x; harmless (the courier starts inside the zoo), but the gate reads closed.
- Rebuilt greengrocer interior floor is 0.5 m above street level; people inside (L2) now stand on it.
