# R26 identity lane

Branch: `lane/r26-identity`. All assigned findings fixed, common gate passed, and work committed.

## Findings fixed

- **R26-1:** `readLevelNumber`, `declaredLevel`, and unused `writeRuntimeLevelNumber` are removed. `readStoredLevelNumber` is private to `levelNumberCodec.ts`; it validates the decoded playable ID. The codec derives its offset from `levelNumber(firstLevel()) - 1`. Source environment flags are read once in `level.ts`. Static catalogue numbers use `catalogueLevel(CatalogueLevel)`, with the literal union derived from the registered tuple length. Campaign's documented codec consumer `stableLevelKey` preserves the exact upgrade-offer RNG labels.
- **Single padded order:** `LEVEL_ORDER_PAD` prepends one inert entry to the sole runtime order. `levelIds`, package iteration, navigation and runtime positions derive from that source. Catalogue membership distinguishes playable IDs from the inert entry. Installation contributes no pad dialogue, traits or ticks; progression rewards and UI selection skip it. The pad cannot be selected through package lookup or ID parsing. Persisted positions exclude the inert prefix. No counter residual is accepted.
- **R26-3:** story weapon and rack expectations are directly keyed by `LevelId`; the positional arrays and positional pairing maps are gone.
- **m4:** `fingerprint-gate.ts` owns both halves for normal, offset and pad runs, with unique evidence directories and explicit completion status. Campaign/save checks run first with two workers, then fingerprint halves run in parallel. Campaign failures stop before fingerprint work. Remote snapshots without Git HEAD retain validation and record unavailable commit metadata.
- **m8:** one `tools/levelSelection.ts` parses IDs with `parseLevelId` and ranges with `levelsAfter`. Playtest/capture retain duplicate selections; A/B retains its deduplication. Source ownership stays restricted to `src/` and rejects suffix extensions such as `l40.ts`. Capture/profiler selection inputs now use explicit `L<n>` tokens instead of stored numeric positions. The profiler's complete ID-keyed fixture table preserves the original boundary/file pairing. The live release-handover wrapper now supplies ID selections as well; its default import and L2–L10 selection were checked directly.
- **m9:** progression README and deploy-gate documentation describe the codec and both permanent perturbation gates.
- **m10:** audio consumers select their default score with `firstLevel()`; audio data imports no simulation code and contains no default campaign-level literal.
- **m11:** the offer test calls `offer` directly, without a decorative ternary. The pad test checks the full ID/package order, non-playability, and an outer counter over `levelIds`.

Identity guards cover optional/nullish ID-string operations, String/template wrappers, computed members, length, anchored numeric navigation, pushed copies, Set/Map copies and Object entries/keys/values. Forty-six stale unused decoder imports were removed from the older round-24 fixtures so missing exports cannot mask their intended failures; all 65 original probe bodies remain unchanged and still fail as required. Must-pass fixtures preserve catalogue decoding and honest selection-length validation. A complete neutral string/null fixture table in tools is permitted; a partial level table remains a must-fail case. The minimal catalogue-ID replacements in `sim-seams.test.ts` were explicitly authorized by the orchestrator; nothing else in that file changed.

These changes introduce no level-specific simulation policy. The inert entry is test infrastructure; the profiler table is complete neutral fixture metadata. `isLevelId` now lives at the level boundary to avoid a registry cycle; its membership check deliberately uses the private playable catalogue rather than the padded iteration view. Parser consolidation is an intentional rewrite with the input/duplicate behavior stated above, not a pure move. No gameplay events moved, no specs changed, no fingerprint baseline was re-recorded, and no prohibited reference assets were edited.

## Counter and mutation evidence

The new outer-counter regression was first run without the shared-order fix. `npm run -s verify:level-order-pad` in `/private/tmp/r26-id-counter-before-_ic0wo0c` failed with **40 passed / 1 failed**: the counter over `levelIds` observed `0`, expected `1`. Evidence: `test-results/sim-fingerprint/gate/run-4jmN5o/summary.json` in that copy. The same test passes after IDs and packages share the padded order; the padded campaign/save suite passes **41/41**.

A separate planted loop-counter branch in `/private/tmp/r26-order-mutation-gnr2s6yj` also makes the pad gate fail on `planted loop-counter branch` (`run-bgOmq4/summary.json`). The working source contains neither mutation. Earlier disposable attempts that lacked asset links are not counted as mutation evidence.

## Common gate

`origin/main` was merged before validation (already an ancestor). No timeout was increased.

| Check | Result |
| --- | --- |
| `npx tsc --noEmit -p tsconfig.json` | PASS |
| `npx tsc --noEmit -p tsconfig.sim.json` | PASS |
| `npm run -s lint` | PASS: zero errors, 118 existing warnings |
| `npx tsx tools/qa/lint-ratchet.ts` | PASS: 1,993 files; max-lines 1, max-lines-per-function 117 |
| `npx vitest run tests/shared/architecture --maxWorkers=2` | PASS: 13 files, 97 tests, 137.56 s |
| Normal fingerprints, shared-order implementation | PASS: 60/60 cases identical; `run-9jz1Ld` |
| `npm run -s verify:level-position-offset` | PASS: 60/60 fingerprints, 41/41 campaign tests; `run-5YGYtW` |
| `npm run -s verify:level-order-pad` | PASS: 60/60 fingerprints, 41/41 campaign tests; `run-294cD8` |
| Final remote engine/shared suite, two workers | PASS: 91 files passed, one skipped; 464 tests passed, one skipped; 831.58 s |

Additional checks pass: the unperturbed local save-progression file (26/26, 31.03 s), padded campaign/save suite (41/41), non-playable pad test, selection duplicate/range/path boundaries, and all 11 local L4-contact tests (144.13 s).

The earlier full remote suite completed 462 tests with one perturbation-only skip and two timeouts: save-progression's story-rack case and known L4 outside-wire routing. A reserved-slot retry passed remote save-progression 26/26 in 77.12 s after the orchestrator removed an unrelated 11-day CPU-consuming process. L4 still exceeded its 300 s remote budget; it passes locally without a timeout change. The orchestrator explicitly accepted both as remote slowness and instructed finishing once fingerprint gates complete. The final reserved-slot full suite against the shared-order code subsequently passed all 464 active tests, including both previously slow files; L4 outside-wire completed in 263.033 s. The final gate needs no timeout exception.

## Gate time before and after

The previous sequential offset gate took **30m54s** (`r25-positions-report.md`). The final shared-owner offset gate took **24m23s** (`run-5YGYtW`), versus **30m54s** for the prior sequential offset gate: 6m31s less elapsed time. The shared-order pad gate took **25m56s** (`run-294cD8`). The isolated normal remote gate took **48m11s** (`run-9jz1Ld`). Halves now run in parallel, and campaign checks run before them to avoid the observed timeout contention. These are elapsed gate measurements under different machine loads, not a controlled benchmark.

## Commits and browser QA

Implementation commits: `fdd8bbf0`, `ec3777fc`, `73e0c60c`, `579919ac`, `ac7ac26f`, `290fc598`, `689e7dcf`, `50041bec`. The final report is committed separately.

Browser QA needed after integration: `npm run test:smoke`. No server was listening on port 3300; no second server was started. Audio defaults and level selection need that browser load. No render construction order changed.
