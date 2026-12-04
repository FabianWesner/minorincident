# R9 view lane report

Status: **implementation and code checks complete; lane remains open for required visual and remote evidence.**

## Changes

- R9-m1: Hud now owns the only objective tracker for both UI layouts. MissionUI no longer creates or renders
  `.mission-tracker`; L3/L8 custom text and distance feed the Hud tracker through `LevelViewHost`. The L1 completed
  objective cue has one presenter, `LevelHudHost.presentCompletedObjective`.
- Generic view capabilities moved from `levelViewSeams.ts` into `tests/helpers/levelCapabilities.ts`; the architecture
  guard now excludes reviewed generic LevelViewHost capabilities from seam discovery. The view seam catalogue has
  49 entries, down from 56; no numeric cap was added.
- R8-m4: removed package-local L1/L10 identity checks from the cited view, presentation, CureFront, and epilogue paths.
  The code now relies on the package-owned state/accessors that are present when those packages are installed.
- R9-m4 view: `subwayDarkness` and `subwayFill` are now `undergroundDarkness` and `undergroundFill`.

## Checks

- `npx tsc --noEmit -p tsconfig.json` — pass.
- `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run build` — pass.
- `npm run lint` — 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts` — pass (`max-lines: 1`, `max-lines-per-function: 117`).
- `npx vitest run tests/shared/architecture.test.ts` — 17/17 pass.
- Strict fingerprints against the unchanged base: L1–L5 30/30 identical; L6–L10 30/30 identical; **60/60 total**.
- Local `npx vitest run tests/engine tests/shared --maxWorkers=2` — 66 files, 331 tests pass.
- Required `sh tools/remote/run.sh ... -- npx vitest run tests/engine tests/shared --maxWorkers=2` was attempted. It exited 69 because
  there is no healthy/provisioned Hetzner runner and this suite is ineligible for the local fallback.

## Visual evidence pending

No before/after captures were produced or reviewed. The required headless capture command could not start in this sandbox:
the shared browser-pool daemon failed to bind `127.0.0.1:4329` (`EPERM`), and the legacy e2e-lock path failed its GPU guard
because the sandbox denied `ps` (`EPERM`). I stopped there without bypassing the guards. The baseline source snapshot is at
`/private/tmp/r9-view-before`; the capture script is `/private/tmp/r9-view-capture.mts`.

Required to close this lane: run one before/after capture for L1 in each UI layout and one before/after L10 boss-overlay
capture through `tools/e2e-lock.sh`, inspect all six images, record the visual findings here, then commit the final report
and source paths.
