# g1-molotov-chair

## Findings and changes

- L10 folding chairs appeared in the farmhouse-side crossing camps, the roadside supply belt, and authored D-CURE layout placements. The generated chairs were marked render-only (`decor: true`); crossing chairs were also fixed. That kept courier and infected collisions out and excluded chairs from the shared pushable list. Every assembled D-CURE folding chair now enters that normal path (not decor, not fixed); no shared-system or level branch was added. Other small crossing props remain intentionally render-only.
- Molotov definition has zero charges, so the HUD’s existing charge display is suppressed. Loadout spending no longer selects a different weapon automatically; `fallback`, `returnToPrevious`, and the unused fallback-priority dependency/call were removed. The previous-selection record remains because explicit swap-to-last still uses it.
- Focused regression tests cover empty-weapon selection, repeated molotov throws, and every assembled D-CURE folding chair's movable-body registration and removal from the static collider set. A loaded L10 world confirms a resting chair blocks infected navigation and moves under courier push input. L10 route and navigation clearance assertions remain in the crossing-scene test.

## Validation and expected fingerprint changes

- `npm run -s typecheck`: passed (both tsconfig runs).
- `npm run -s lint`: passed, 0 errors (repository warnings remain).
- Focused combat, world-systems, and L10 seed/anchor tests: passed, 15 tests.
- `npm run -s lint:ratchet`: passed via `node --import tsx tools/qa/lint-ratchet.ts` (`1994 files`, `0 errors`, ratchet OK); the npm wrapper's tsx CLI could not create its IPC socket under sandbox restrictions.
- Expected fingerprint deltas: L10 cases where crossing scenes are assembled, including `L10` complete/retry runs (new movable bodies); any complete/retry case that empties its selected weapon (no automatic fallback); and any molotov-use case (unlimited throws). `tests/fixtures/sim-fingerprint/base.json` was not changed; the orchestrator should record and classify these deltas.

## Browser QA needed

- Level: L10, farmhouse-side crossing camp near the route past the farmhouse encounter (around x=982), then a roadside supply chair on R1–R7.
- Position: walk into each folding chair from the route-facing side, then continue past it; repeat with an infected approaching the same chair.
- Quality: High.
- Zoom: 1.5.
- Look for: both courier and infected stop on contact; the chair slides when pushed, without blocking the road or detour. Also throw the molotov repeatedly and confirm the weapon stays selected and the HUD shows no charge count.

## Git state

Git could not create `.git/worktrees/g1-molotov-chair/index.lock` (`Operation not permitted`), so the requested cherry-pick/commit could not be completed. Files to commit explicitly when Git index writes are available:

- `src/data/actions/catalog.ts`
- `src/levels/L10/crossingStories.ts`
- `src/levels/L10/roadsideBelt.ts`
- `src/sim/combat/Combat.ts`
- `src/sim/combat/Loadout.ts`
- `tests/engine/combat.test.ts`
- `tests/engine/world-systems.test.ts`
- `docs/process/g1-molotov-chair-report.md`
