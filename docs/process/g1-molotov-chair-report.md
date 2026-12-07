# g1-molotov-chair

## Findings and changes

- L10 folding chairs appeared in the farmhouse-side crossing camps, the roadside supply belt, and authored D-CURE layout placements. The generated chairs were marked render-only (`decor: true`); crossing chairs were also fixed. That kept courier and infected collisions out and excluded chairs from the shared pushable list. Every assembled D-CURE folding chair now enters that normal path (not decor, not fixed); no shared-system or level branch was added. Other small crossing props remain intentionally render-only.
- Molotov has zero charges and zero recharge; charge upgrades preserve unlimited throwables, and the HUD’s existing charge display is suppressed. Loadout spending and empty-weapon input no longer select another weapon automatically. `fallback` and `returnToPrevious` were removed. Previous-selection data and fallback-priority data retain live callers in explicit swap-to-last and campaign selection restoration respectively.
- Focused regression tests cover empty-weapon selection, repeated molotov throws, and every assembled D-CURE folding chair's movable-body registration and removal from the static collider set. A loaded L10 world confirms a resting chair blocks infected navigation and moves under courier push input. L10 route and navigation clearance assertions remain in the crossing-scene test.

## Validation and expected fingerprint changes

- `npm run -s typecheck`: passed (both tsconfig runs).
- `npm run -s lint`: passed, 0 errors (repository warnings remain).
- Focused combat, world-systems, and L10 seed/anchor tests: passed, 26 tests across six files (combat, world-systems, L10 seed/anchor, actor state, camera framing, and lab pursuit).
- `npm run -s lint:ratchet`: passed (`1994 files`, `0 errors`, 118 warnings, ratchet OK).
- Expected fingerprint deltas: L10 cases where crossing scenes are assembled, including `L10` complete/retry runs (new movable bodies); any complete/retry case that empties its selected weapon (no automatic fallback); and any molotov-use case (unlimited throws). `tests/fixtures/sim-fingerprint/base.json` was not changed; the orchestrator should record and classify these deltas.

## Browser QA needed

- Level: L10, farmhouse-side crossing camp near the route past the farmhouse encounter (around x=982), then a roadside supply chair on R1–R7.
- Position: walk into each folding chair from the route-facing side, then continue past it; repeat with an infected approaching the same chair.
- Quality: High.
- Zoom: 1.5.
- Look for: both courier and infected stop on contact; the chair slides when pushed, without blocking the road or detour. Also throw the molotov repeatedly and confirm the weapon stays selected and the HUD shows no charge count.

## Git state

Merged `orch/molotov` (`c1403a61`) into this lane, retaining main's current structure and the branch behavior. Conflicts in catalog, Loadout and combat/world tests retain the reviewed lane implementation and its stronger regressions. All work is committed locally; no push.

## Orchestrator verification

- Fingerprints on the lane tree: L1-L9 54/54 identical; L10 6/6 differ from the first tick, because 70 folding chairs (14 -> 84) are now movable bodies. Only those six cases were re-recorded (on Linux) and compared on the Mac.
- L10 bot, seeds 1-3, 600 s, main against lane: seeds 2 and 3 reach the same checkpoint and position; seed 1 dies once and ends one checkpoint earlier. Tick cost is unchanged.
- Browser, high, zoom 1.5, camp chair `decor-cure-cross-0-1-2`: on main the courier walks through it; on the lane it blocks and slides. Ten molotov throws in a row work, the weapon stays in hand, charges stay 0, no page errors.
- A chair looks brighter when she stands next to it. That is her own light and looks the same on main.
