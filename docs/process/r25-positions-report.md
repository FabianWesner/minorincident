# Round 25 positions lane report

## Scope and decisions

Implemented R25-1 and minors m1, m2, m3, m8, m9, and m10. Campaign order comes from the registered order API and carries a branded `CampaignOrder`; the compile-time `Omit` removes direct positional array methods from `levelIds`. The lint guard follows that provenance through copies, spreads, callback indices, destructuring, `keys()`, and `.call`/`.apply`. Fixtures cover the requested failing campaign probes and the three passing ordinary-list cases (user selection length, CLI-list parity, and a display label). The behaviour-changing scene-lab and play-tool rewrites have been restored byte-for-byte to `f06d5741^` (`git diff f06d5741^ -- <both paths>` is empty).

Persistence now has one codec at `src/sim/progression/levelNumberCodec.ts` and a closed importer set (named, namespace, dynamic imports and re-exports are checked): `Save.ts` owns save ingress/egress; `apply.ts` owns the progression snapshot serialization. Stored/runtime conversion, including `infectionCleared.level`, is performed at that boundary. Level save folders no longer pass a format flag. The snapshot conversion belongs in `apply.ts`, where the campaign snapshot is created; importing progression from `world/stateHash.ts` would introduce a package cycle. This is why the closed set uses the actual snapshot owner rather than the downstream hash consumer. `stateHash` consumes the already stored campaign snapshot and does not infer campaign fields by name. Campaign boundary APIs no longer accept a format selector. Registry declared-level reads use the offset-aware level API. The RNG label retains its stable level suffix under the injected offset.

The raw registration tuple remains private. Mutation evidence: in an isolated temporary copy, planting `if (Number(level) !== 1) return []` inside the real `offer()` made the offset test fail on `expected [] to have a length of 3 but got 0`. The temporary copy was removed; worktree source was unchanged.

The offset self-test asserts `levelNumber(firstLevel()) === 1 + offset`, and the offset gate runs a real `offer(newCampaign())` campaign call. `npm run gate` includes `verify:level-position-offset`.

The conversions are stable data representation changes: save files retain their stable stored positions while runtime code uses offset-aware positions; no per-level branch or special-case level value was added.

## Validation

- `npm run -s verify:level-position-offset` passed on the integrated branch: campaign tests passed and each fingerprint half matched 30/30 under offset 1. Elapsed time was 1,854.06 seconds (30m54s), including the two fingerprint halves. The earlier lane-only measurement was 1,728.13 seconds (28m48s). This is the measured added work in the static lane of `npm run gate`; overall wall time depends on overlap with other lanes.
- `npm run -s typecheck && npx tsc --noEmit -p tsconfig.sim.json` passed on the current source.
- `node --import tsx tools/qa/lint-ratchet.ts` passed: 1,990 files, 0 errors, 118 warnings; ratchet limits passed.
- `npx vitest run tests/shared/architecture --maxWorkers=2` passed: 13 files, 94 tests after merging main through `71953e70`. Before that merge, the isolated full rerun passed 93 tests; initial concurrent verification had timed out. The architecture project budget is inherited from main, not changed by this lane.
- `npm run -s lint` passed with 0 errors and 118 existing warnings.
- The final offset campaign/save test rerun passed: 6 files, 41 tests.
- After merging main through `71953e70`, the required remote engine/shared command passed: 90 files, 458 tests passed, 1 skipped; exit 0, 821 seconds of test time. Command: `sh tools/remote/run.sh "$PWD" --env NODE_OPTIONS=--max-old-space-size=4096 -- npx vitest run tests/engine tests/shared --maxWorkers=2`. Earlier remote timeouts were resolved by merging the orchestrator's architecture budget; this lane did not change a timeout.
- Ordinary strict-full fingerprints run sequentially after the main merges: L1–L5 passed 30/30 (700.04 seconds); L6–L10 passed 30/30 (728.56 seconds). No simulation fingerprint fixture was re-recorded.

## Merge and commit status

Committed the implementation as `d100be4c`, then merged local `main` (`2fa8dcb6`) cleanly. Follow-up fixes are committed as `104d37aa`; main was then merged again through `71953e70` (the orchestrator architecture budget). The earlier sandbox Git-write restriction has been removed. The common gate and offset gate passed on the integrated branch. The final report commit captures this evidence.

Moved/deleted paths: none.

Changed paths in this lane: `src/levels/L6/saveRecord.ts`, `src/levels/L7/saveRecord.ts`, `src/levels/L8/saveRecord.ts`, `src/levels/L9/save.ts`, `src/sim/level/level.ts`, `src/sim/level/levelRegistry.ts`, `src/sim/progression/Campaign.ts`, `src/sim/progression/Save.ts`, `src/sim/progression/apply.ts`, `src/sim/progression/campaignBoundary.ts`, `src/sim/progression/legacyHandover.ts`, `src/sim/progression/levelNumberCodec.ts`, `src/sim/world/stateHash.ts`, `tests/engine/level-position-offset.test.ts`, `tests/engine/save-progression.test.ts`, `tests/engine/tick-fields.test.ts`, `tests/helpers/architecture/architectureSupport.ts`, `tests/helpers/architecture/entityFieldWriters.ts`, `tests/helpers/architecture/levelOwnedReads.ts`, `tests/helpers/architecture/levelPolicyImplementations.ts`, `tests/helpers/architecture/sharedRuntimeOwners.ts`, `tests/qa/invariants/rendering/scene-lab.spec.ts`, `tests/shared/architecture/level-no-self-id.test.ts`, `tests/shared/architecture/sim-seams.test.ts`, `tests/shared/campaign-boundary.test.ts`, `tests/shared/prepare-level-layouts.test.ts`, `tools/atmosphere/capture.ts`, `tools/lint/level/brandErasure.js`, `tools/lint/level/inlineRules.js`, `tools/lint/level/levelTypes.js`, `tools/lint/level/sharedNumericIdentity.js`, `tools/perf/campaign-handover-time.ts`, `tools/playtest/play.ts`, `tools/qa/ab.ts`, `tools/qa/accept/probe.ts`, `tools/qa/gate/run.ts`, `tools/sim-runner/fingerprint.ts`, and `docs/process/r25-positions-report.md`.

## Browser QA needed

Run after the merge on a machine with browser listeners: `npm run test:smoke`; `npx playwright test tests/qa/invariants/rendering/scene-lab.spec.ts`. Browser checks were not run during the sandboxed implementation. These remain the orchestrator browser checks.
