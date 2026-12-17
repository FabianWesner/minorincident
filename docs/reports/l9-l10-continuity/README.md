# l9-l10-continuity — L10 opens where L9 ends (PO 2026-12-17)

PO: "The start of level 10 doesn't match the end of level 9 at all, even though the car is there too. It isn't on the same side of
the road. That doesn't match at all, it looks completely different."

Before (real game, `tools/qa/level-seam.ts`): L9 ends at night with the APC burning at (530.7, 8.9) against the far railing post,
courier at (527.5, 2.6), dog beside her. L10 started at (547, 0) in golden afternoon; its APC was the generated D-CURE dressing's
static `veh.military-apc` at (540, -5), yaw 1.5 (other side of the road, turned 90 degrees, decay variant drawn clean), the sheared
kit sat 2.5 m off L9's, and a burned sedan stood where L9's wreck lands.

## One crash site for both levels
`src/content/districts/crossingCrash.ts` (gully, kit, wreck pose, courier spot). Both districts share the global frame.
- L9: the wreck now lands exactly on that pose (x/z snapped to `crash-wreck`, yaw eased to the shared yaw during the fall: it used to
  keep whatever yaw it hit the deck with). The hand-over records the hull's damage stage (`crossingHandover.wreckStage`).
- L10 layout copy (`l10CrashSite`, runtime, no regenerated files): kit moved onto L9's position, the generated APC and every
  vehicle on L9's wreck shoulder removed, the kit's collider shrunk to the gully (it boxed in the far lip where L9 leaves her),
  `player-start`/`cure-crash` = L9's `crawl-start`.
- L10 world install stages the same archetype as an exploded, solid wreck on the shared pose (`src/levels/L10/crashWreck.ts`);
  same charred/burning presentation and the same staged armour deformation (`vehicleDamageModel` now L9 + L10).
- Light order (recorded here and in `cureLighting.ts`): **night (L9's moonlit-crossing, crash site) -> dawn (over R1, the
  crash outskirts, done by x 800) -> afternoon -> sunset -> dusk (finale)**. Astra's afternoon-to-dusk progression is unchanged
  after R1; `crashNight(x)` blends its grade back to L9's preset at the start.

Sheet `seam.jpg`: L9 last frame | L10 first frame, identical inspection camera (L9's ending shot, from (+20, 15, -22)), HIGH.

## Open (follow-up lane)
- **The river.** L9's gully (terrain cut, 5.5 m deep) and its creek water/rocks/banks plus the collapsed blue spans are L9-only:
  the gully is baked into D-CROSSING terrain chunks (layouts/D-CROSSING/layout.py `gully()`), the water/banks/spans are L9 views
  (`src/levels/L9/views/creek.ts`, `viaduct.ts`, `L9Props.ts`). D-CURE has flat ground there, so L10 shows a field where L9
  shows the river. Fix: move `gully()` into `tools/blender/sslib` and cut it into D-CURE (layouts:build D-CURE), and move the creek
  and collapsed-span pieces to shared render code drawn by both level views. The gully is already solid in L10 (kit collider).
- LOW capture of the sheet did not complete in the time box (checkpoint load stalled while the unit suite ran); content is the same.
- Fingerprints pending: L10 start position and one extra vehicle entity change L10 (and the L9 crash end) hashes.

## Browser QA needed
- L9 from `outskirts-approach` to the result card, then Continue into L10: same wreck pose/fire, courier and dog in place, night
  light at the start, dawn over R1 (HIGH then LOW, zoom 1 and 1.5). Walk into the wreck: solid. Walk west: the gully box stops her.

## Validation (lane)
- `npx tsc --noEmit` clean; eslint clean on all changed files.
- `tests/levels/L10/crash-continuity.test.ts` 4/4 (L9 layout = shared numbers; L10 layout copy; native L9 crash lands on the shared
  pose and native L10 starts with one exploded wreck there and the courier at L9's spot; light order). `tests/levels/L9` +
  `tests/levels/L10` + `l10-camera-framing`: 19 files / 42 tests pass.
- `npm test` hit its 240 s budget on the loaded Mac. Failures seen before the cut: `save-progression` (my handover read a
  stub-less `getEntity`, fixed, 26/26 now), `render-contracts` flamingo (slim `--no-assets` worktree, ENOENT), `level-audio`
  (fails on main too).
- L10 single-seed complete bot: queued on the runner past the time box, cancelled. **Pending** (with fingerprints).

## Follow-up lane/l9-l10-river (river, bridge, road piece)
Shared crash site, drawn by both levels:
- `tools/blender/sslib/crossing_crash.py`: the gully cut (numbers + bank/floor meshes). D-CROSSING now uses it (forced rebuild:
  every output decodes to the same geometry, nothing committed); D-CURE cuts the same hole from its ground and adds the same
  banks/floor on chunks cure-0-1/0-2 (`layouts:build D-CURE`; base, cure-0-1..0-3, horizon, manifest, layout.json changed, the
  other re-encoded chunks were reverted as equivalent).
- `src/render/district/crossingSite/`: creek water, cut banks/boulders/reeds (moved from L9 `creek.ts`), the span bay
  sculpt and its fallen pose (`span.ts`, from L9 `viaduct.ts`), the macadam road paint (from L9), the far-bank run-off and a
  far-bank road strip (gully lip to x 550, 12 m), and the far-bank beacons/flares (`accents.ts`, from L9's accents).
  `CrossingSite` is one view: L9 adds it with `fallen: false` (L9Props still animates the bays), L10 with the bays fallen.
- L10: `DistrictArt.backdropHole` over the gully (as L9), the first field and the road run-out stop at the lip, L10's own
  emergency-light props on the far bank removed (L9's flares instead), the scrap fires left out (burned down in L9's last frame).
- View trait `bankIslet` replaces the creek's tree-id branch (shared render code may not branch on catalog ids).

`seam.jpg` now: L9 last frame | L10 first frame, same camera, HIGH and LOW (LOW switched on live; a LOW checkpoint load stalls
headless). Remaining visible differences: L10's farm decor scatter on the far field, the field paint beyond the wreck, the amber
lip beacons blink on a phase (lit in one frame, off in the other), slightly warmer L9 grade.
