# R15 tools lane report

## Changes

R15-2 now has one `level/no-level-path` rule over imports, named and all re-exports, dynamic imports, and `TSImportType`. It covers both `src/levels/LN` and `tools/qa/acceptance/levels/LN`, permits paths only within per-level folders or an explicit composition-root list, and asserts that list in fixtures. The identifier check catches capital and lowercase level tokens at camel-case boundaries while preserving `lod2Variants` and barycentric `l1`/`l2` names. Tools bare `LN` literals are checked with fixture-covered CLI default exceptions. The stale `src/debug` exemption and broad exclusion are removed.

Level-owned scripts now live with their level. The L2 glass audit, L4 baseline probe, and L10 census directly consume their level data. The L4 probe's stale historical file list was removed; it audits the current L4 tank against the supplied reference. L8 pen assertions run in L8 probe `verifyFixtures`; L7 observer assertions likewise run through its level probe. Sim runner's L1 mode is an L1 registered scenario. L6 contributes civilian models through diagnostics, which the bake tool consumes. L10 contributes audio synthesis data through diagnostics for shared audio build tools.

For R15-m5, bot policies and types now live under `src/debug/bot/levels/LN`; the registry composes them without importing tools. The bot contract contains option types and depends on no bot implementation. `tools/qa/acceptance/levels/bots.ts` and the old implementation-dependent contract are removed. R15-m7 renames `legacyL3`, `dropLegacyL3Weapons`, and `keptFromLevel` to mechanism names without changing serialized save fields.

The code moves are ownership changes: bot behavior is level-owned policy; diagnostics contributions are neutral tool data consumed by shared asset/audio tooling; the L1 scenario registration retains the existing runner behavior. No gameplay or save format change is intended.

## Moved files

Paths below are old path → new path. Each listed move used plain `mv`; Git staging and commit are left to the orchestrator.

- `tools/assets/l10-census.ts` → `tools/qa/acceptance/levels/L10/l10-census.ts`
- `tools/audio/l10-farm-synthesis.ts` → `tools/qa/acceptance/levels/L10/audio/synthesis.ts`
- `tools/look/capture.ts` → `tools/qa/acceptance/levels/L1/look-capture.ts`
- `tools/ops/prod-probe.mjs` → `tools/qa/acceptance/levels/L1/prod-probe.mjs`
- `tools/playeranim/game-capture.ts` → `tools/qa/acceptance/levels/L1/playeranim/game-capture.ts`
- `tools/playeranim/metrics.ts` → `tools/qa/acceptance/levels/L1/playeranim/metrics.ts`
- `tools/playeranim/playback.ts` → `tools/qa/acceptance/levels/L1/playeranim/playback.ts`
- `tools/playeranim/record.ts` → `tools/qa/acceptance/levels/L1/playeranim/record.ts`
- `tools/playeranim/shared.ts` → `tools/qa/acceptance/levels/L1/playeranim/shared.ts`
- `tools/qa/acceptance/levels/L1/bot.ts` → `src/debug/bot/levels/L1/bot.ts`
- `tools/qa/acceptance/levels/L2/bot.ts` → `src/debug/bot/levels/L2/bot.ts`
- `tools/qa/acceptance/levels/L3/bot.ts` → `src/debug/bot/levels/L3/bot.ts`
- `tools/qa/acceptance/levels/L4/bot.ts` → `src/debug/bot/levels/L4/bot.ts`
- `tools/qa/acceptance/levels/L5/bot.ts` → `src/debug/bot/levels/L5/bot.ts`
- `tools/qa/acceptance/levels/L6/bot.ts` → `src/debug/bot/levels/L6/bot.ts`
- `tools/qa/acceptance/levels/L7/bot.ts` → `src/debug/bot/levels/L7/bot.ts`
- `tools/qa/acceptance/levels/L8/bot.ts` → `src/debug/bot/levels/L8/bot.ts`
- `tools/qa/acceptance/levels/L9/bot.ts` → `src/debug/bot/levels/L9/bot.ts`
- `tools/qa/acceptance/levels/L10/bot.ts` → `src/debug/bot/levels/L10/bot.ts`
- `tools/qa/acceptance/levels/L8/arenaBot.ts` → `src/debug/bot/levels/L8/arenaBot.ts`
- `tools/qa/acceptance/levels/botContract.ts` → `src/debug/bot/contract.ts` (contract simplified to implementation-independent types)
- `tools/qa/probe-baseline.ts` → `tools/qa/acceptance/levels/L4/probe-baseline.ts`
- `tools/qa/release-ab-effects.mjs` → `tools/qa/acceptance/levels/L4/release-ab-effects.mjs`
- `tools/scenelab/trapped-glass.ts` → `tools/qa/acceptance/levels/L2/trapped-glass.ts`
- `tools/survivors-ai/compare.ts` → `tools/qa/acceptance/levels/L5/survivors-ai-compare.ts`

## Deleted files

- `tools/l5/gen-scenes.mjs` (compatibility re-export shim)
- `tools/qa/acceptance/levels/L10/encounterAssetSlots.ts` (re-export shim)
- `tools/qa/acceptance/levels/L2/trappedGlass.ts` (re-export shim)
- `tools/qa/acceptance/levels/L4/probeBaseline.ts` (re-export shim)
- `tools/qa/acceptance/levels/L6/civilianModels.ts` (re-export shim)
- `tools/qa/acceptance/levels/bots.ts` (registry re-export shim)
- `tools/qa/acceptance/levels/L1/bot.ts` (moved to `src/debug/bot/levels/L1/bot.ts`)
- `tools/qa/acceptance/levels/L2/bot.ts` (moved to `src/debug/bot/levels/L2/bot.ts`)
- `tools/qa/acceptance/levels/L3/bot.ts` (moved to `src/debug/bot/levels/L3/bot.ts`)
- `tools/qa/acceptance/levels/L4/bot.ts` (moved to `src/debug/bot/levels/L4/bot.ts`)
- `tools/qa/acceptance/levels/L5/bot.ts` (moved to `src/debug/bot/levels/L5/bot.ts`)
- `tools/qa/acceptance/levels/L6/bot.ts` (moved to `src/debug/bot/levels/L6/bot.ts`)
- `tools/qa/acceptance/levels/L7/bot.ts` (moved to `src/debug/bot/levels/L7/bot.ts`)
- `tools/qa/acceptance/levels/L8/bot.ts` (moved to `src/debug/bot/levels/L8/bot.ts`)
- `tools/qa/acceptance/levels/L9/bot.ts` (moved to `src/debug/bot/levels/L9/bot.ts`)
- `tools/qa/acceptance/levels/L10/bot.ts` (moved to `src/debug/bot/levels/L10/bot.ts`)
- `tools/qa/acceptance/levels/L8/arenaBot.ts` (moved to `src/debug/bot/levels/L8/arenaBot.ts`)
- `tools/qa/acceptance/levels/botContract.ts` (moved and simplified as `src/debug/bot/contract.ts`)

The deleted paths above are the complete shim removal and source-path deletion inventory.

## Validation

- `npx vitest run tests/shared/architecture/level-no-self-id.test.ts` — 5 tests passed.
- `npx vitest run tests/shared/architecture` — 11 files, 38 tests passed.
- `npx tsc --noEmit -p tsconfig.json` — passed.
- `npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run -s lint` — 0 errors, 118 warnings (existing warning ratchet).
- `node --import tsx tools/qa/lint-ratchet.ts` — passed (`max-lines: 1`, `max-lines-per-function: 117`).
- `npx vitest run tests/engine/save-progression.test.ts` — 13 tests passed.
- Fingerprint halves were run sequentially with strict-full comparison against `tests/fixtures/sim-fingerprint/base.json`: L1–L5 30/30 identical; L6–L10 30/30 identical. The fixture was not changed.
- `npx vitest run tests/engine tests/shared --maxWorkers=2` — 81 files and 371 tests passed locally.
- `node --import tsx tools/qa/acceptance/levels/L4/probe-baseline.ts origin/main` — passed, 290 poses, no conflicts.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` — 76 files / 366 tests passed; five tests timed out (save progression, navigation, L4 outside-wire, level-owned reads, runtime field owners). Isolated remote reruns passed save progression (13/13), navigation (4/4), and L4 contact (11/11; outside-wire 283 seconds). Level-owned reads and runtime field owners each timed out again at 30 seconds in separate one-worker runs. Both architecture files passed in the local suite above. The remote gate remains red.

## Browser QA needed

The browser listener environment is not available in this lane. Orchestrator, please run:

1. `npm run test:smoke`
2. `node --import tsx tools/qa/acceptance/levels/L2/trapped-glass.ts`
3. `npm run qa:threat`

All changes remain unstaged and uncommitted for review.
