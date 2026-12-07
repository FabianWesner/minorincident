# R27 E1 runtime progression

Implementation commit: `23732ebe`. Full engine/shared suite: **pending (orchestrator gate)**. Fingerprints: **pending (orchestrator gate)**. Per the user’s instruction after the Mac ran out of memory and lost its desktop session, both gates are handed to the orchestrator after merging; no further local runs.

Runtime campaign progress now holds `LevelId`s: `completedThrough: LevelId | null`, `unlockedLevel`, pending reward levels, and cleared-infection levels. The private order in `level.ts` owns `isAfter`/`isAtOrAfter`; `campaignBoundary.ts` owns entry/completion mutations. Carryover, arsenal, loadout application, legacy handover, Campaign, Save, CureFront, Game, GameUI, CampaignUI, LevelTransition and SceneLab consume ids.

`levelNumberCodec.ts` keeps a private copy of registered order and converts all four persisted positions to/from stable version-3 numbers. Disk saves still use `completedLevels`, with zero for nothing completed. The conversion retains property order, including existing byte-for-byte QA save artifacts. Upgrade RNG streams use `upgrade-offer-${storedLevel(id)}`; no ID text is decoded. UI text uses `levelOrdinal`; comparisons use ids, and lock hints name the predecessor id.

Save's zero-health transport admission now builds one actor view and uses `some`. Typed upgrade prerequisites no longer revalidate `UpgradeFamily`; untrusted save upgrade ids remain checked against the validated upgrade catalogue at parse time.

## Deleted APIs and gates

- `LevelNumber`, `levelNumber`, `levelAt`, `nextLevelNumber`, `previousLevelNumber`, `lastLevelNumber`, `noCompletedLevels`, `runtimeLevelNumber`.
- `levelPositionOffset`, `levelOrderPadEnabled`, `LEVEL_POSITION_OFFSET`/`LEVEL_ORDER_PAD` handling, `orderPadPackage`, and all seven pad skips.
- Former codec APIs `writeLevelNumber`, `stableLevelKey`, `readStoredLevelNumber`; the stored decoder remains private under the new id-based shape.
- `tools/sim-runner/position-offset-gate.mjs`, `order-pad-gate.mjs`, both `verify:level-*` npm scripts, both QA gate steps, unused fingerprint-gate `--env` handling, fingerprint perturbation assertion, and `tests/engine/level-position-offset.test.ts`.
- Numeric-only architecture fixtures and the old ordinal API test. Live ID-text, index, catalogue and foreign-owner fixtures remain. The live numeric comparison guard also recognizes `LevelId`, with TypeScript and JavaScript regression fixtures.

E2's numeric seam arrays and `catalogueLevel` callers are retained. Its body needed one compatibility edit to use `levelIds[position - 1]` after the deleted APIs disappeared. The picker refresh moved to `src/ui/levelPicker.ts:refreshLevelPicker` to respect GameUI's size limit; its declared fold points there. `brandErasure.js` and remaining `LevelNumber` branches in `sharedNumericIdentity.js`/`levelTypes.js` remain for E3; the codec import allowlist now permits Campaign's `storedLevel` import.

Residual: counters and walks over order are still a review concern, as specified by R27-2.

## Evidence

- Both TypeScript projects: passed; final rerun recorded in `/tmp/r27-tsc-final.log`.
- Final focused suite: 52/52 passed across save-progression, codec, level order, boundary, prerequisites, and scanner fixtures (`/tmp/r27-focused-final.log`).
- New `tests/engine/level-number-codec.test.ts` codec tests: 4/4 passed in `/tmp/r27-codec-final.log`. Coverage includes every level and infection record, zero/null completion, unlock/cards/racks phases, and invalid stored positions. Existing compressed saves and byte-preserving QA fixture round-trips are covered by save-progression.
- Repository lint: 0 errors, 118 warnings (unchanged warning baseline); JSON evidence `/tmp/r27-eslint-final.json`. Lint ratchet passed using that output (`/tmp/r27-ratchet-final.log`).
- Architecture projects: 13/13 files, 108/108 tests passed (`/tmp/r27-arch-final.log`). Standalone identity guard: 33/33 tests passed; measured 527 TypeScript programs, lowering its bound 839 → 527; rerun passed against the tightened bound (`/tmp/r27-program-bound-final.log`). An earlier run under severe shared memory pressure timed out; a one-worker run exposed shared parser fixture interference; the normal two-worker rerun passed without timeout changes.
- Full engine/shared suite: **pending (orchestrator gate)**. Local execution was ended following the user’s stop instruction; its process was already terminal when checked. The orchestrator runs this gate after merging.
- Fingerprints: **pending (orchestrator gate)**. The owned fingerprint process tree was terminated on the user’s instruction. Sequential halves had been launched with `--strict-full --compare tests/fixtures/sim-fingerprint/base.json`; logs `/tmp/r27-fingerprint-first.log`, `/tmp/r27-fingerprint-second.log`. Baseline was not changed.
- Remote engine/shared tests: first attempt terminated with connection loss (exit 255); subsequent attempts exited 69 because no healthy Hetzner runner exists (`/tmp/r27-remote-final.log`). The fallback driver only admits legacy tests/unit, tests/sim and tests/levels paths, so it cannot admit tests/engine or tests/shared. Orchestrator must restore a runner and run the exact common-gate command below.

## Full-suite QA needed (orchestrator gate)

Continuation retry: the exact remote command again exited 69 with no healthy runner (`/tmp/r27-remote-resume.log`). The local full-suite invocation is now stopped/terminal and is marked **pending (orchestrator gate)** per the user’s instruction; the orchestrator runs the full gate after merging.

The orchestrator runs the full gate after merging, on a healthy runner. The interrupted run contained earlier numeric-identity fixture failures (subsequently fixed and locally green), a JSON fixture failure (normal local architecture gate now green), and a navigation timeout; the navigation file reran alone locally and passed 4/4 tests in 19.27 s (`/tmp/r27-navigation-retry.log`), with no timeout increase.

```sh
sh tools/remote/run.sh "$PWD" --env NODE_OPTIONS=--max-old-space-size=4096 -- npx vitest run tests/engine tests/shared --maxWorkers=2
```

## Browser QA needed

Orchestrator runs headless smoke and Scene Lab:

```sh
npm run test:smoke
npm run scene:gate
```
