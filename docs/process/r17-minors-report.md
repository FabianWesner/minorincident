# R17 minors lane report

## Changes

- **m1 — shared mission stats:** `src/sim/missions/types.ts` owns `missionStatKeys` and `missionStats(result)`. Campaign carryover, both result-card stat-key sites, and save validation use that definition. The stat tuple is neutral shared result data: every level uses the same six numeric mission statistics.
- **m5 — escort alarm:** L5 and L6 now use `installEscortAlarm(world, rows, texts)` for attack/grab subscriptions and alarm state/event updates, including their explicit lost-survivor call paths. This is shared behavior for both escort levels, with each level supplying its checkpointed rows and authored text.
- **m7 — subway exit anchor:** L7 reads `night-exit` from the D-SUBWAY layout content already imported by its layout module. It no longer discovers a package by the presence of `subwayExitView` or casts a possibly absent package field. This is authored district data, not a new level hand-over seam; no `seams.ts` entry is needed.
- **m8 — dead alias:** removed `LevelVehicleRideMotion`; L2 imports `LevelVehicleMotion` directly.
- **m10 — debug pane:** lighting options now come from `Object.keys(timeOfDay)`. The viewpoints folder’s existing review-spot source is the active package; its load button now reloads that active level instead of hard-coding L1.
- **Architecture dependency required by m1:** the runtime helper imports created a missions/progression cycle. Moved the existing `transactArsenal` implementation to `src/sim/arsenal.ts`, below both packages, and updated its callers. The implementation’s behavior and validation are unchanged.

## Validation

- `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run -s lint` — 0 errors, 118 warnings; `node --import tsx tools/qa/lint-ratchet.ts` — pass (1971 files, ratchets unchanged).
- `npx vitest run tests/shared/architecture` — 13 files, 46/46 pass. `tests/shared/architecture/level-owned-reads.test.ts` — 10/10 pass with no guard changes.
- `npx vitest run tests/engine/escort-alarm.test.ts tests/engine/missions.test.ts tests/engine/save-progression.test.ts` — 3 files, 21/21 pass.
- Final fingerprints, sequential halves, `--strict-full --compare tests/fixtures/sim-fingerprint/base.json` — L1–L5 30/30 identical; L6–L10 30/30 identical; **60/60**. Base fixture unchanged.
- `npx vitest run tests/engine tests/shared --maxWorkers=2` — 85 files / 386 tests: 385 pass, one fails because `assets/inf.flamingo/model.skin.glb` is absent (`tests/shared/render-contracts.test.ts`, feather-pivot contract). This failure is outside the changed files; no comparison against main was possible in this worktree.
- Remote gate after merging origin/main: 375/386 passed; ten tests timed out under heavy runner load and the flamingo asset was absent. The local suite above completed with only the missing asset failure. Timed-out files need isolated reruns on an available runner.
- `tsx` CLI failed to create its IPC socket under the sandbox; the lint ratchet succeeded through `node --import tsx`.

## Browser QA needed

No browser listener was available in this lane. Run `npm run dev` (the repository dev server uses port 3300), open the app with `?debug`, load L5 and L6 to check alarm callouts, load L7 to check its exit view, and inspect the lighting and active-level viewpoint options. Run `npm run test:smoke` when a browser listener is available.

## Handoff blockers

- `origin/main` was merged by fast-forward to `89f70815`. The remote gate remains red as described above; browser QA remains outstanding. Paths in this lane: `src/debug/Debug.ts`, `src/levels/L2/labRide.ts`, `src/levels/L5/LevelFiveAftermath.ts`, `src/levels/L6/LevelSixSubway.ts`, `src/levels/L7/layout.ts`, `src/levels/L8/L8Gate.ts`, `src/sim/arsenal.ts`, `src/sim/level/levelTools.ts`, `src/sim/missions/Mission.ts`, `src/sim/missions/types.ts`, `src/sim/npc/escortAlarm.ts`, `src/sim/progression/Save.ts`, `src/sim/progression/arsenal.ts`, `src/sim/progression/carryover.ts`, `src/ui/MissionUI.ts`, `tests/engine/save-progression.test.ts`, `tools/qa/acceptance/levels/L10/edgeFixtures.ts`, and `docs/process/r17-minors-report.md`.
