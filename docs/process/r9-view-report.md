# R9 view lane report

Status: **complete; compact styling regression fixed and all required captures inspected.**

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
- Remote `sh tools/remote/run.sh ... -- npx vitest run tests/engine tests/shared --maxWorkers=2` — 66 files, 331 tests pass (exit 0). This run preceded the final compact HUD lifecycle adjustment, which changes view code only.

## Browser QA completed

The orchestrator requested that final captures be run after merge. Earlier exploratory captures exposed a compact-mode lifecycle gap, which was corrected after those images; they do not verify the final result. The following fixture uses headless WebGL2/Metal, one browser at a time through the pool and lock. The script is `tools/qa/r9-view-capture.mts`. Create a clean baseline worktree at the pre-lane parent `1d14bd0c4f039b04a459ea453623a6268df3c804`, run `sh tools/worktree-setup.sh <baseline>`, and copy that script into its `tools/qa/` directory. From each checkout run sequentially:

```sh
CAPTURE_MODE=compact CAPTURE_OUT=/private/tmp/r9-view-<before-or-after>-compact E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/qa/r9-view-capture.mts
CAPTURE_MODE=full CAPTURE_OUT=/private/tmp/r9-view-<before-or-after>-full E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/qa/r9-view-capture.mts
```

- L1: seed 1, start at the courier depot, begin the mission and step one tick. Compare `l1-compact.png` and `l1-full.png` before/after: one visible tracker, “Pick up the package at the courier depot · 55 m”, readable placement and no overlap. Compact uses `ui=0`; full uses `ui=1`. The full-mode capture should retain its existing position; compact should retain the lightweight position.
- L10: in the full-mode run load `cure-complex`, set `l10-finale-beat-6`, teleport the player to (3350, 111), step one tick to introduce the Mega, set `cure-installed`, teleport beside the pursuer at approximately (3333, 111), and step one tick. Compare `l10-boss.png` before/after: the phase 1/3 Mega Alpha label, full red health bar, and actor visibility. The script writes `proof.json` with the boss visibility, text and checkpoint.

### Follow-up fix and evidence

The orchestrator's captures found the compact tracker inheriting the browser serif font outside `.hud`, plus a narrower maximum width and a different border. The compact selector now explicitly restores the former MissionUI tracker font (600 14px system-ui), color, 340px maximum content width, border/accent, pill shape and mobile overrides. Full-mode rules are unchanged. The capture script's unsupported `metrics().consoleErrors` access was removed so it typechecks against the current Scene Lab API.

Ran sequentially through `tools/e2e-lock.sh`, headless WebGL2/Metal with one pool browser per reservation, each below ten minutes:

```sh
CAPTURE_MODE=compact CAPTURE_OUT=/private/tmp/r9-view-fix-compact E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/qa/r9-view-capture.mts
CAPTURE_MODE=full CAPTURE_OUT=/private/tmp/r9-view-fix-full E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/qa/r9-view-capture.mts
```

Inspected all six relevant before/after images using the orchestrator baseline under `scratchpad/r9view-cap/before-{compact,full}` and the new outputs above. L1 compact is now pixel-identical across the entire frame: the sans font, single line “Pick up the package at the courier depot · 55 m”, dark pill, left accent and gap above the toast match. L1 full is also pixel-identical across the entire frame. L10 retains the identical top-center Mega Alpha phase 1/3 bar, full red fill and actor presentation; the only whole-frame pixel difference is in the minimap pursuer marker at bounding box (1146,81)–(1190,124), outside the boss overlay.

Follow-up checks: `npx tsc --noEmit -p tsconfig.json` passed; `npm run -s lint` passed (0 errors, 118 warnings); architecture 17/17 passed. The strict 60/60 fingerprints remain applicable: this follow-up changes CSS and the capture script only, with no simulation or fingerprint fixture edits. The script also emits an unused L10 image during compact runs.
