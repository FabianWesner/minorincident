# R26 identity lane

Status: implementation in progress; final common gate pending. Branch: `lane/r26-identity`.

## Changes

- R26-1: removed `readLevelNumber`, `declaredLevel`, and unused `writeRuntimeLevelNumber`. Stored positions decode only in `levelNumberCodec.ts`; its importer guard stays closed. `CatalogueLevel` is derived from the registered tuple and `catalogueLevel` owns static catalogue conversion. The codec derives its offset from `levelNumber(firstLevel()) - 1`; the environment is read once by the level boundary.
- Campaign's upgrade-offer RNG retains the exact stream label through documented codec consumer `stableLevelKey`; the baseline was not re-recorded.
- Optional/nullish id-string operations, anchored number navigation, pushed copies, Set/Map copies, and Object entries/keys/values have guard coverage. The catalogue decoder and honest range-length validation have must-pass fixtures.
- LEVEL_ORDER_PAD prepends an inert non-playable package to package iteration only. Registered IDs, playable navigation, dialogue installation, campaign rewards and UI selection retain real levels. Both perturbation gates reuse `fingerprint-gate.ts`, which owns the two halves, runs them concurrently, runs campaign/save tests, and writes isolated completion evidence.
- R26-3: story-rack expectations are directly keyed by LevelId, with no positional pairing.
- m8: tools use `tools/levelSelection.ts` for ids/ranges via `parseLevelId` and `levelsAfter`. The profiler uses an explicit complete fixture table preserving the original file-to-boundary mapping. The lint rule permits complete neutral string/null fixture tables in tools, with must-pass and partial-table must-fail coverage.
- m9: documented stored/runtime positions and the codec in the progression README; deploy gate documents both permanent perturbation steps.
- m10: audio consumers obtain the default score with `firstLevel()`; audio data no longer names a campaign level or imports simulation code.
- m11: removed the decorative ternary; the offset test calls `offer` directly. Padding asserts the complete expected package order.

These are boundary/identity conversions and neutral fixture metadata, not new level-specific simulation policy. No level behavior moved, no events moved, no fingerprint baseline changed, and no specifications changed.

## Evidence so far

- Padded gate: PASS, `test-results/sim-fingerprint/gate/run-glopX7/summary.json`, 60/60 fingerprints and campaign/save suite. Wall time 27m54s versus the prior sequential offset gate's reported 30m54s (3m faster; workload and machine load differ).
- Focused padding test: PASS after the temporary source mutation was removed.
- R26 lint probes and catalogue/range must-pass fixtures: PASS.
- Mutation proof: disposable copy `/private/tmp/r26-order-mutation-gnr2s6yj`, gate evidence `test-results/sim-fingerprint/gate/run-2iiqBF/summary.json`. A counter branch on the first package throws only when the prefix is present. Both fingerprint halves and campaign/save tests fail on `planted loop-counter branch`. Earlier disposable attempts lacked asset links and are not mutation evidence.
- Initial full architecture run: 91 passed / 4 failed. Two audio dependency failures were fixed by moving default selection to audio consumers. Two failures are in sibling-owned `sim-seams.test.ts`, which still imports removed `declaredLevel`.
- Initial offset campaign test timed out in the L8 weapon test under concurrent load. A single-worker retry is pending; no timeout was increased.
- Remote fingerprint attempt exposed an uncommitted runner snapshot with no HEAD. Gate metadata now tolerates absent Git metadata while retaining all validation checks; retry pending.

## Final gate

Pending: final typechecks, lint/ratchet, full architecture, normal fingerprints, offset fingerprints + campaign/save suite, remote engine/shared suite, final integration merge, and commit.

## Browser QA needed

`npm run test:smoke` after integration. Audio defaults and the level selection UI need a browser load; no render construction order changed.
