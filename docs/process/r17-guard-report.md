# R17 guard lane report

## Changes

- `level/no-cross-level` now scans tool and level folders for bare ids, path strings, camelCase/underscore names, and template quasis. The shared `src` id matcher also catches `lN` followed by a letter or underscore. Import roots live in one exported `LEVEL_PATH_ROOTS` list and are checked as direct importers.
- The level read guard resolves generic type parameter constraints and union keys; its fixtures cover those shapes. Field ownership is the declaring level only, duplicate declarations fail, and the shared field catalogue fails when an entry is unused.
- Removed the duplicate cross-package rule. Corrected the TSImportType selector. Typed L4 `shelterEntry` as `Anchor`.
- Applied the R17-1 ownership fixes: L10 uses the immediate previous campaign level's hand-over, the convoy seed is L4-owned with a neutral provenance label, the A/B lighting uses `clear-afternoon` inline, and the L1 dialogue key is neutral with no lint disable. L6/L8 no longer redeclare `survivors`; `escapedSurvivors` is a shared optional result concept and L7's own statistic is `evacueeKeys`.
- Replaced the shared `keepArrivingGroup` level-record key union with the giving package's hand-over hook and removed direct cross-level record reads. L1-L4 tours use `progressedSeed`; L8/L10 playtests derive the preceding level from campaign order. Moved the generic terrain builder to `tools/assets/` and passed level-owned horizon options from the layout specs.
- Renamed the shared debug view query parameter from `l10cam` to `cameraFrame` at its source, presentation, and render owners.
- Updated `src/levels/README.md` for the cross-level hand-over catalogue and rule.

Conversions that make shared behavior level-neutral:

- `escapedSurvivors` and `handedOverSurvivors` are shared campaign concepts because any level can produce and hand over rescued people. The giving level supplies the value through its campaign hook; the shared progression code does not name a level record.
- Terrain rendering options are explicit authoring inputs owned by each layout spec. The shared builder consumes those options and the requested district path; it does not select behavior by district identity.
- Tour seed progression and predecessor selection use campaign order as intended by the tools, rather than encoding a foreign level identity in shared QA strings.

## Verification

- Guard fixtures: `npx vitest run tests/shared/architecture/level-no-self-id.test.ts tests/shared/architecture/level-owned-reads.test.ts tests/shared/architecture/entity-fields.test.ts` — 3 files, 20 tests passed.
- Save and architecture fixtures: `npx vitest run tests/engine/save-progression.test.ts tests/shared/architecture/sim-seams.test.ts tests/shared/architecture/runtime-field-owners.test.ts tests/shared/architecture/level-no-self-id.test.ts tests/shared/architecture/level-owned-reads.test.ts tests/shared/architecture/entity-fields.test.ts` — 6 files, 40 tests passed.
- `npx tsc --noEmit -p tsconfig.json` — passed.
- `npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run lint` — 12 errors, all the known `l1arc` references in `src/data/audioCues.ts` assigned to r17-audio; no other lint errors. The matcher remains active as directed.
- `node --import tsx/esm tools/qa/lint-ratchet.ts` — same 12 `l1arc` errors, no additional findings.
- Fingerprints, first half (`L1-L5`, strict full comparison): 20/30 identical. L1 complete/retry diverges at tick 3360; L4 diverges from its initial sample across all inputs. The L1 event id and L4 provenance label are the required neutral-name fixes.
- Fingerprints, second half (`L6-L10`, strict full comparison): 12/30 identical. L7, L8, and L10 diverge; L6 and L9 are identical. L7/L8 receive the newly neutral campaign hand-over save field. L10's required L9 hand-over differs from the former L8 input: directly comparing both presets confirms L8 owns `weapon.rocket-launcher` while L9 does not.
- Overall fingerprints: 32/60 identical. `tests/fixtures/sim-fingerprint/base.json` was not modified. The reviewed R17-1 fixes intentionally change hashed state; retaining the mandated fixes, retaining the existing baseline, and requiring 60/60 are mutually incompatible for these cases.
- `npm test` and `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared` remain to run after the fingerprint investigation and audio merge.

## Browser QA needed

- Scene Lab load of the touched levels before merge (orchestrator requirement): `npm run scene -- specs/scenes/qa-l4-gate-convoy.json specs/scenes/catalog/l6-station-portal.json specs/scenes/qa-l8-boss-night.json specs/scenes/catalog/qa-l9-fork-dry.json specs/scenes/qa-l10-mega-arrival.json`. No dedicated L7 scene fixture was found.
- `npm run test:smoke` after the browser listener is available.
- L1 opening and L2 checkpoint panic audio listening is owned by r17-audio.

## Commit status and remaining work

This worktree's shared Git index is `/Users/wesner/Workspace/minorincident/.git/worktrees/r17-guard/index`; `git add` failed with `Operation not permitted` while creating `index.lock`, as anticipated in the common lane instructions. The changes remain in the worktree for the orchestrator to commit. `origin/main` resolves to `89f70815164b588b41b31c3dabd9a4da39b72e09`; merging it also requires Git writes outside this worktree and was not possible here.

Moved/deleted paths that need to be included by the orchestrator: moved `tools/qa/acceptance/levels/L9/build-terrain.ts` to `tools/assets/build-terrain.ts`; deleted `tools/qa/fixtures/release-ab-effects-lighting.json`.

Required remaining items: the orchestrator must choose how to resolve the 28 required behavior/state fingerprint deltas (without re-recording the baseline); complete the remote test gate after r17-audio merges; run the Scene Lab/browser checks; merge `origin/main`; and commit this report and work with explicit paths.

The requested remote suite, `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared`, was attempted. It exited 69 because no healthy Hetzner runner is provisioned and the local Mac fallback is disabled for this job.

## Continuation after sandbox removal

- Implementation committed as `6ffaa343`; `origin/main` merged as `1bdf20bb`.
- Found and fixed an implementation error: absent carry-in rosters must remain undefined, not become empty arrays. An empty array suppresses L7/L8's authored default roster. A focused L7/L8 fingerprint rerun is running; the earlier 32/60 result does not establish that these deltas are unavoidable.
- Removed the obsolete `steps` argument from `precedingCampaignEntry`, updated its L9 caller and regression fixture.
- Post-merge `npm run typecheck` passed. Architecture plus save/preset tests passed: 15 files, 63 tests.
- The earlier Git-write blocker no longer applies. Audio-lane merge and final combined gate remain pending.

## Corrected fingerprint evidence

The focused post-fix L7/L8 rerun finished successfully: **12/12 identical**, including strict full hashes. Thus the original 32/60 result was caused in part by the absent-roster bug, and the earlier statement that 28 cases were unavoidable is withdrawn. With this correction, **44/60 cases match**. Remaining differences are L1 complete/retry (4), L4 all inputs (6), and L10 all inputs (6). The baseline remains unchanged. Log: `/private/tmp/r17-guard-roster-fingerprint.log`.

The required remote suite is now running on a provisioned runner; its earlier infrastructure blocker is resolved. Final outcome is pending.

## Remote suite outcome and follow-up

The remote engine/shared suite completed in 1278 seconds: 70 files passed, 16 failed; 370 tests passed, 19 failed. Sixteen failures are test timeouts, including outside-wire routing. These require isolated reruns before attribution. The other three failures were: the old dialogue-id expectation (fixed, 5/5 credits tests pass locally); the isolated ESLint fixture missing the new root-list import (fixed, 4/4 mission-id lint tests pass locally); and the runner missing `assets/inf.flamingo/model.skin.glb` (asset synchronization issue). The remote snapshot predates those two fixture corrections.

A controlled L4 source probe restored only the old provenance label for one load, then restored the neutral label immediately. The old label reproduces the exact initial baseline hash `a217131c`, while the neutral label produces `937cf9fa`. This confirms the initial L4 delta is due to the required rename. A JSON-copy state probe was inconclusive because serialization drops undefined properties; it must not be used as evidence against that result.

Current commits include `6ffaa343`, merge `1bdf20bb`, roster follow-up `1d2d94d0`, documentation `5695e158`/`7c7b761b`, and fixture corrections `3082f24c`/`55429e51`. No checks remain running from this lane at this checkpoint. The full goal remains incomplete: isolated timeout reruns, audio merge and lint gate, remaining fingerprint resolution, and browser checks remain.

## Orchestrator-directed resolution

The orchestrator authorized re-recording only the proven L1/L4 string renames, in a separate commit. L10 must preserve its previous gameplay state through an explicitly declared L8 source. Commit `643b49c5` adds `levelSeams.campaignEntries.finaleStart` with source L8, destination L10 and the campaign reason; L10 uses that entry directly, without an index or offset. Its regression fixture verifies equality to the L8 preset and the retained rocket launcher in the crash's lost-weapons history.

All 13 files containing the 16 remote timeout failures passed when rerun locally, one file at a time with `--maxWorkers=1`: 65 tests total. Logs are `/private/tmp/r17-isolated/0.log` through `12.log`. This includes the outside-wire routing file with its existing 300-second timeout. No timeout was increased.

The missing flamingo skin asset is also absent locally; this is a prerequisite asset issue, not solely remote synchronization. L1/L4 differential proof is in progress, reversing only the approved identifier strings in copied snapshots and comparing both original core and full hashes against the unchanged baseline.

## Approved rename proof (completed)

The differential replay completed with **12/12 cases identical**, using `--strict-full --compare tests/fixtures/sim-fingerprint/base.json`. For each sample the probe obtained the copied `world.getState()` snapshot, recursively reversed only string values `delivery.confirmed` → `L1.delivered` and `retreat-bus` → `L3-bus`, then ran the unchanged `stateHash` and full SHA-256 canonical-state digest. It preserved undefined properties and did not alter keys, numbers, arrays, object shape, gameplay execution or the stored baseline. The temporary probe was removed after completion. Log: `/private/tmp/r17-rename-proof.log`.

| Level | Tier | Input | Samples | Result after reversing only names |
|---|---|---|---:|---|
| L1 | high | empty | 16 | identical (already identical without reversal) |
| L1 | high | complete | 57 | identical |
| L1 | high | retry | 65 | identical |
| L1 | low | empty | 16 | identical (already identical without reversal) |
| L1 | low | complete | 57 | identical |
| L1 | low | retry | 65 | identical |
| L4 | high | empty | 16 | identical |
| L4 | high | complete | 120 | identical |
| L4 | high | retry | 120 | identical |
| L4 | low | empty | 16 | identical |
| L4 | low | complete | 120 | identical |
| L4 | low | retry | 120 | identical |

This proves the ten changed cases differ only by the two intended identifier strings at every sampled tick, in both core and full state. The authorized replacement hashes are being generated with the production fingerprint runner; only these ten cases will be replaced in the baseline, in a separate commit.

## Final lane checkpoint

- Proven rename cases re-recorded separately in `dcb2cc5b`: exactly L1 complete/retry on both tiers and all six L4 cases changed; other 50 cases retain their hashes. Production replay output `/private/tmp/r17-approved-renames.json` equals the updated baseline for all 12 L1/L4 cases.
- Restored L10 strict fingerprints: **6/6 identical** to the unchanged baseline (`/private/tmp/r17-l10-preserved.log`). Its explicit catalogue entry uses the existing numeric-level convention (`sourceLevel: 8`, `destinationLevel: 10`), with a campaign reason naming L8 and L10. No predecessor or offset is used.
- Combined fingerprint evidence: 60/60 (unchanged earlier cases, repaired L7/L8 12/12, approved L1/L4 production replay 12/12, preserved L10 6/6). The orchestrator's combined-tree final halves remain to run after audio merges.
- Targeted lint of the new declaration/helper/validator passes, and seam plus campaign entry tests pass 8/8. Typecheck passed after introducing the declared entry.
- Lint still requires the orchestrator's r17-audio merge to remove the 12 known l1arc findings. No ratchet allowance or exemption was added. The full common gate is therefore not claimed green in this lane checkout.
- The full remote run plus isolated timeout reruns, approved rename proof, fixture corrections, work and report are committed. Browser load/smoke and combined-tree common gate remain orchestrator checks as instructed.
