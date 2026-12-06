# Round 24 positions lane report

## Scope

Fixed R24-1 and minor findings m1, m8, m10 and m11 on `lane/r24-positions`.

## Changes

- Consolidated brand, campaign-order, owner and missing-type-information helpers in `tools/lint/level/levelTypes.js`, and moved the seven remaining inline rules into `tools/lint/level/inlineRules.js`. The brand helper checks every union constituent. Removed the ineffective folder-position configuration entries while keeping that rule enabled where it applies.
- The shared numeric-identity rule follows positions by element type through campaign-id/package arrays, copies, indexes, callback parameters, `entries()`, computed keys, string conversion and anchored navigation. The folder rule bans importing `levelRegistry` from level folders, with `src/levels/install.ts` as the sole allowed installer.
- Replaced `levelsAfterFirst()` with `levelsAfter(firstLevel())`; removed the listed `[...levelIds]` copies in tools and used ordered campaign APIs. Changed the input expectations to an id-keyed table.
- Made `isForwardCompletion` the exact inverse of the predecessor relation, including after the final campaign level. Updated save pending-level validation and added a last-level replay regression test.
- Added the permanent `LEVEL_POSITION_OFFSET=1` perturbation in `src/sim/level/level.ts`; stable saves are normalized through `readLevelNumber`/`writeLevelNumber`. Added `npm run verify:level-position-offset` and documented it in the deploy gate. Its in-memory planted branch compares an absolute position to `5`; the fingerprints must remain identical through the normal simulation cases under the offset.

The offset is test instrumentation around the campaign's neutral ordered positions, not level-specific behavior. Persistence remains a stable campaign boundary and is reinterpreted at the level registry boundary.

## Probe results

Reused the reviewer probes in `/private/tmp/.../scratchpad/r24/` against this worktree. Cases 1–3 reported every listed position/brand bypass and every item in the Caught list as `CAUGHT` (lint or tsc), with no probe reporting `PASSES`. The probes include shared sim, content, render, tools, helpers and L9 folder locations.

## Validation

- `npx tsc --noEmit -p tsconfig.json` — pass.
- `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run -s lint` — pass, 0 errors and 118 existing warnings.
- `node --import tsx/esm tools/qa/lint-ratchet.ts` — pass (1984 files; 0 errors; ratchet within limits).
- `npm run verify:level-position-offset` — pass: campaign/save tests 36/36; offset fingerprints L1–L5 and L6–L10 each 30/30 identical.
- The planted `position === 5` branch in `tests/engine/level-position-offset.test.ts` produces different hashes for the stable L5 position and its offset runtime position; the unit test passes under offset 1.
- After inspecting the sandbox lane's `LevelId | SandboxMissionId` type, the shared identity rule now treats an exact LevelId comparison or a `startsWith` literal that can prefix a LevelId as identity. Sandbox labels remain legal. Typed fixtures cover `L9`, `L1`, `L` (caught) and `smoke-lab`, `blast`, `perf-horde-` (allowed). The three production call sites named by the orchestrator were not edited.
- `npx vitest run tests/shared/architecture --maxWorkers=2` — pass, 13 files / 76 tests.
- The final combined gate remains pending: Git could not merge `lane/r24-sandbox` because it was denied creating `.git/worktrees/r24-positions/ORIG_HEAD.lock`. The requested subsequent `main` merge and combined validation therefore could not run in this worktree.

## Browser QA needed

No browser listener is available in this worktree. Run `npm run test:smoke` after the lanes are integrated. This change does not modify GameView construction or render behavior.
