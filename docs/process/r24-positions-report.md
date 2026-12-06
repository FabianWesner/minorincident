# Round 24 positions lane report

## Scope

Fixed R24-1 and minor findings m1, m8, m10 and m11 on `lane/r24-positions`.

## Changes

- Consolidated brand, campaign-order, owner and missing-type-information helpers in `tools/lint/level/levelTypes.js`, and moved the seven remaining inline rules into `tools/lint/level/inlineRules.js`. The brand helper checks every union constituent. Removed the ineffective folder-position configuration entries while keeping that rule enabled where it applies.
- The shared numeric-identity rule follows positions by element type through campaign-id/package arrays, copies, indexes, callback parameters, `entries()`, computed keys, string conversion and anchored navigation. The folder rule bans importing `levelRegistry` from level folders, with `src/levels/install.ts` as the sole allowed installer.
- Replaced `levelsAfterFirst()` with `levelsAfter(firstLevel())`; removed the listed `[...levelIds]` copies in tools and used ordered campaign APIs. Changed the input expectations to an id-keyed table.
- Made `isForwardCompletion` the exact inverse of the predecessor relation, including after the final campaign level. Updated save pending-level validation and added a last-level replay regression test.
- Added the permanent `LEVEL_POSITION_OFFSET=1` perturbation in `src/sim/level/level.ts`; stable saves are normalized through `readLevelNumber`/`writeLevelNumber`. Added `npm run verify:level-position-offset` and documented it in the deploy gate. The gate also runs the integrated campaign-boundary tests. Its in-memory planted branch compares an absolute position to `5`; the fingerprints must remain identical through the normal simulation cases under the offset.

The offset is test instrumentation around the campaign's neutral ordered positions, not level-specific behavior. Persistence remains a stable campaign boundary and is reinterpreted at the level registry boundary.

## Probe results

Reused the reviewer probes in `/private/tmp/.../scratchpad/r24/` against this worktree. The 65 cases from reviewer sets 1–3 are committed in `tests/fixtures/level-identity/round24-probes.json` and exercised in memory at their original paths. Unused removed API imports were cleaned up so they cannot mask a bypass. The cases report every listed position/brand bypass and every item in the Caught list as `CAUGHT` (lint or tsc), with no probe reporting `PASSES`. The probes include shared sim, content, render, tools, helpers and L9 folder locations.

## Validation

- `npx tsc --noEmit -p tsconfig.json` — pass.
- `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run -s lint` — pass, 0 errors and 118 existing warnings.
- `node --import tsx/esm tools/qa/lint-ratchet.ts` — pass (1984 files; 0 errors; ratchet within limits).
- `npm run verify:level-position-offset` — pass: campaign/save tests 36/36; offset fingerprints L1–L5 and L6–L10 each 30/30 identical.
- The planted `position === 5` branch in `tests/engine/level-position-offset.test.ts` produces different hashes for the stable L5 position and its offset runtime position; the unit test passes under offset 1.
- After inspecting the sandbox lane's `LevelId | SandboxMissionId` type, the shared identity rule now treats an exact LevelId comparison or a `startsWith` literal that can prefix a LevelId as identity. Sandbox labels remain legal. Typed fixtures cover `L9`, `L1`, `L` (caught) and `smoke-lab`, `blast`, `perf-horde-` (allowed). The three production call sites named by the orchestrator were not edited.
- `npx vitest run tests/shared/architecture --maxWorkers=2` — pass, 13 files / 76 tests.
- Merged `lane/r24-sandbox` (`5637b24c`), then local `main` including the folds lane (`3c933269`); `origin/main` is included. Integration keeps stored migration boundaries explicit so runtime offsets are not applied twice. Final combined validation is in progress.

## Browser QA needed

No browser listener is available in this worktree. Run `npm run test:smoke` after the lanes are integrated. This change does not modify GameView construction or render behavior.

## Integration details

- Moved lint rule bodies were preserved, apart from injected catalogue dependencies, the repository-root argument, and calls to the consolidated owner/type-information helpers. No gameplay hook or event body was moved.
- `declaredSupplier` retains its existing filter and uniqueness check. Its cardinality validation is a registry invariant, so the guard recognizes that resolved function rather than forcing an iterator rewrite. Authored seam positions use stable numbers at this boundary.
- Reviewer `entries()` and non-null navigation probes are now permanent; they exposed missing AST handling that was masked by a removed import in the original probe prelude. The element-type checks now cover both.
- Scene Lab timing tests no longer use a campaign index to select measurement order; each test measures candidate then baseline in fresh contexts. This removes positional identity from QA methodology; it does not change game behavior.
