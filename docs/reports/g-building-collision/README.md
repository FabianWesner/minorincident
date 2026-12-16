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
| L5 | 36 / 265.0 | 12 / 39.0 | collapsed facades, rubble piles (see below), metro-entrance 3.5 |
| L6 | 2 / 176.6 | 2 / 176.6 | int.metro-exit stair (below), int.metro-station benches (known, art) |
| L7 | 51 / 522.4 | 23 / 276.8 | int.metro-exit stair 182 m², collapsed facades/rubble ~95 m², metro-entrance, checkpoints |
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

## Round 4: unreachable route goals, a prop settling on a corpse
- 8e1e3c93 (src/sim/steering/steer.ts, src/sim/nav/gridQueries.ts): a queued crowd route whose goal lies in another
  4-connected component of its grid goes to the start component's cell nearest the goal (8 m, then 32 m squares) instead of
  letting the A* exhaust the whole region on the shared lane budget (L8 seed 1: six infected outside the zoo gate spent
  every tick's crowd budget from t1202). Test tests/engine/unreachable-goal.test.ts.
- The L4 complete bot (seed 1) then failed with 3 collision-invariant failures at t9810 (reported as `mission-failed`, which
  is what the runner sets when the collision invariant fails; the mission itself finished). Trace: at t9810 a thrown prop
  (nav blocker `blocker:1318457301`, 2.9 x 2.5 m, PropSystem.updateNavigation) settled over the dead Alpha 380 at
  (-18.13, -7.48). The commit's repair (SolidRegistry.projectProposal) pushes a body out of statics without looking at
  bodies; it carried the corpse to (-21.10, -8.80), onto the live, staggering brute 376 (0.84 m overlap). The 4 m fallback
  search found no clear spot for the 1 m corpse footprint, and `fallbackProposal` then published the overlapping pose.
  The bug is latent (any solid settling on a large corpse in a crowd); the routing change only shifted the timing.
- Fix (src/sim/world/SolidRegistry.ts `fallbackProposal`): a dead body whose committed pose a solid took and that has no
  clear spot within 4 m stays where it lies and stops being a body (`underSolid`, src/sim/world/types.ts; checked in
  `solidLargeCorpse`): the solid is the obstacle now, and the corpse keeps rendering where it fell (corpses persist). Any
  other body the repair leaves inside a neighbour goes back to its committed pose (never relocated into an overlap).
  A first attempt that searched 8 m instead moved another L4 Alpha corpse 4.3 m into the north breach mouth and stalled an
  armor Alpha outside the wire (tests/engine/l4-contact.test.ts "outside-wire routing" failed), so corpses are never carried
  far. Regression test tests/engine/displaced-corpse.test.ts reproduces the overlap (3 failures, corpse at 18.5 on the live
  body at 17.6) without the fix, for a corpse and for a living body.
- SolidRegistry.ts stays at its size baseline (925): the QA view types and `snapshot()` moved to
  src/sim/world/registryDiagnostics.ts (re-exported, no caller changed).
- L4 complete bot seed 1 after the fix: complete, 305.7 s, 7 deaths, 0 collision failures (local).

### Review round 4 (d34928c9..HEAD)
- P1 pocket escape: the stand-in branch (steer.ts `solveQueued`) pre-empted the small-pocket escape (a failed A* whose
  search stays under `pocketCells` = 400 walks out through the gap). Component labels now carry their cell counts; the
  stand-in is used only when the start component has >= 400 cells, else the plain A* runs, fails fast and the escape
  fires. Regression test tests/engine/pocket-escape.test.ts (crowd lane, 4 x 4 m room with a 0.9 m door narrower than
  the grid clearance): the body escapes and leaves the room; with the size check removed it walks to the wall and never
  escapes (results `waiting, moving` only).
- P2-1 stale labels: `NavGrid.setBlocker` bumps the revision on every call, including no-op re-announcements, so the old
  cache was stale on most ticks of a fight and rebuilt the whole grid every 30 ticks. Labels are now patched from the
  cells each revision changed (`NavGrid.changedCellsSince`, the existing SearchRevisions history): no-op revisions change
  nothing, newly blocked cells leave their label (a split is not detected; equal labels then mean "search", the old
  behaviour, and a stand-in that lands in the other part fails and escapes as before), a freed cell joins the single label
  around it. Only a freed cell touching two labels (a merge) or a revision without history (rebake) needs the full
  relabel, still throttled to once per 30 ticks. Measured on the Mac (complete bot seed 1, ticks 600-3600): L8 18 patches,
  4 full relabels, 0 throttled; L10 0 patches, 4 relabels, 0 throttled. Full relabel of the largest grids: L8 600 x 480
  (288k cells) 2.7 ms median (6.5 ms max, cold), L10 600 x 1000 (600k cells) 5.9 ms. Counters: `labelStats` in
  gridQueries.ts (diagnostics only). Tests in tests/engine/unreachable-goal.test.ts (no-op and closing calls patch without
  a relabel, a merge relabels after the throttle).
- P2-2: tests/engine/l4-collapse-stalls.test.ts now picks the nearest sealed pocket at least 8 m from the body, asserts
  that distance and that the body moved more than 4 m.
- P2-3: L4 breach/barricade attacks use explicit goals. `Barricades.attackTarget` decides with its own synchronous
  `nav.path` detour check (not the crowd queue), and the attacker then seeks `Barricades.approach`, a point padded off the
  barricade face on its own side; breach legs are authored waypoints (`scripted` orders with `navigationRadiusM`, the
  `nearest` solve that predates this lane). The stand-in only applies when such a goal itself lies in another component.
- P3: `underSolid` clears when the solid leaves: on the corpse's 30-tick beat the registry re-checks its footprint
  (solids and bodies) and it becomes a body again where it lies (registryDiagnostics.ts `unbury`). An authored corpse
  solidity (lifecycle hook) is never buried and wins over the flag in `solidLargeCorpse`. tests/engine/displaced-corpse.test.ts
  covers the round trip. `[8, 32]` is hoisted (`standInReach`).

### L3 `complete` fingerprint back to the tick budget (240 s)
The fingerprint's L3 complete case is the seed-1 complete bot capped at 240 s. Seed 1 now takes 243.6 s with one death
(was 196.8 s, 0 deaths). Head vs head-without-8e1e3c93, complete bot, five seeds (local):

| seed | without routing change | with routing change |
|---|---|---|
| 1 | 196.8 s, 0 deaths | 243.6 s, 1 |
| 2 | 192.1 s, 0 | 183.7 s, 0 |
| 3 | 196.4 s, 0 | 224.3 s, 1 |
| 4 | 197.4 s, 1 | 179.9 s, 0 |
| 5 | 200.6 s, 1 | 189.1 s, 0 |
| mean | 196.7 s, 2 deaths | 204.1 s, 2 deaths |

All runs complete with 0 collision failures. Seed 1 stays tick-identical in position until ~t3000; it then lingers ~600 ticks
fighting at (-51.5, 3-5) and reaches the (-16, -10) street corner when the wave has built up (16 infected within 12 m vs 2),
dies there at t7579 and finishes on the retry. Seed 3 dies elsewhere ((131.8, -6.0), nine runners). Every infected near
the courier was in her grid component (component trace t4800-7500), so none of them used a stand-in goal; the change
reorders the shared crowd-lane budget and the runs diverge from there. Same deaths over five seeds, two seeds slower and
three faster: combat variance, no snag. (After review round 4 the seed-1 run completes in 196 s again, 0 deaths.)

## Results of the definitive remote bundle (Hetzner, review-round-4 tree 2616d758)
- Vitest default + batch 173/173 files (705 tests, 1 skipped; adds tests/engine/pocket-escape.test.ts), incl.
  tests/engine/determinism.test.ts with the L8 locality tests unchanged.
- Architecture guards (`--project architecture`) 11/11 files.
- Vitest nightly 4/4 (walk-through, content-invariants, contract, vehicle-scenes), 20 tests.
- Complete bot seed 1: L1 115 s 0 deaths, L2 163 s 0, L3 196 s 0, L4 304 s 7, L5 230 s 0, L6 182 s 0, L7 144 s 1,
  L8 535 s 5, L9 172 s 0, L10 1148 s 1; all complete, 0 collision failures.
- Fingerprints (high, all levels) vs the round-4 rows (66187f0b): 11/30 cases diverge (L1-L5 complete + retry, L6 retry;
  L7-L10 identical), 22 rows spliced (high rows reused for the low label; compact JSON). Outcomes: L3 complete completes
  again (97 samples, 194 s); L4 complete stays `tick-budget` (no collision failure); L3 retry is now `tick-budget`, see below;
  every other case keeps its outcome.
- Determinism (seed 3, low, complete): two runner runs identical, all five digests equal to the committed baseline
  (L8 70332284 from round 4; L1, L4, L9, L10 unchanged).

### L3 `retry` fingerprint at the tick budget
Retry scenario (forced restart at tick 3000), 400 s cap, seeds 1-5, local (Mac = Linux per the determinism receipts):

| seed | 5c02efe4 (before review round 4) | 2616d758 |
|---|---|---|
| 1 | complete t12960 | complete t14400 (exactly the 240 s cap) |
| 2 | complete t12960 | complete t10920 |
| 3 | complete t16560 | complete t12000 |
| 4 | complete t12000 | complete t11040 |
| 5 | complete t14520 | complete t13320 |
| mean | 230 s | 206 s |

Seed 1 finishes on the tick the fingerprint's 240 s budget ends, so the row records `tick-budget`; over five seeds the
retry is faster than before. Combat variance from the reordered crowd budget, as for L3 complete above.

## Results of the previous remote bundle (Hetzner, review-round tree 8d01fced)
- Audit + walk-through baseline re-recorded (table above).
- Vitest default 85/85 files (tests/shared incl. architecture guards, tests/levels, navigation incl. all L7 navigation
  checks, world-systems, npcs, vehicles, collision, shelter-placement, layout-source-hash, l6-station-walls).
- Vitest nightly 4/4 (walk-through, content-invariants, contract, vehicle-scenes).
- Complete bot seed 1: L1 115 s 0 deaths, L2 153 s 0, L3 197 s 0, L4 305 s 9, L5 230 s 0, L6 182 s 0, L7 144 s 1,
  L8 727 s 6, L9 172 s 0, L10 1180 s 1; all complete, 0 collision failures.
- Fingerprints (high, all levels): 24/30 cases diverge, 54 rows spliced (compact JSON, high rows reused for the low label).
  Outcomes vs base: equal or better - L3 `complete` and L5 `retry` now complete inside 240 s, L7 `retry` completes again
  (85 samples, as on main).
- Determinism (seed 3, low, complete): two runner runs identical; L1, L4, L8 renewed, L9 and L10 unchanged.

### L7 `retry` trace (decision round 3)
On the previous tree the L7 retry case hit the 240 s budget. Main vs branch, retry scenario, seeds 1 and 2: main 170 s / 2
deaths and 166 s / 2; branch seed 1 tick budget (three more corridor deaths at x 25-46, z 44-46), seed 2 168 s / 2. Seed 1
was tick-identical through the restore until t7050 (118 s); from there the infected around the courier differ (ids and
counts within 1.2 m), four close on her 2 m earlier at t7170 and she dies among followers and infected. A 0.4 m probe in
all four directions is clear of solids at every sample: no facade snag; the infected paths differ because the rebuilt
facades changed the walk grid. Verdict: combat variance. On the review-round tree the case completes again (85 samples).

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

- L4 complete, seed 1, around t9810 (163 s), high then low, zoom 1.5: a thrown prop lands on the dead Alpha at
  (-18.1, -7.5). Expected: the corpse stays where it fell (partly under the prop), no 3 m jump, the brute beside it does
  not overlap it.

## For Astra / art (render vs collision)
- Openings drawn closed: the carriage-house (bld.garage-detached) carriage door is drawn as closed brick panels
  (x 1.41–1.54 between the white frame posts), but the L1/L2 bat is fetched through it. Draw it open (or animate it)
  and the authored opening matches. It shows as 4.1 m² free wall per garage placement (L1, L2, L10 ×2).
- bld.zoo-gate: the new pavilion's walk-through runs along local z (between the two booths) with a closed bar across
  the middle, the old one along x; harmless (the courier starts inside the zoo), but the gate reads closed.
- Rebuilt greengrocer interior floor is 0.5 m above street level; people inside (L2) now stand on it.
