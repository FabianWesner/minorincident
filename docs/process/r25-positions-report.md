# Round 25 positions lane report

## Scope and decisions

Implemented R25-1 and minors m1, m2, m3, m8, m9, and m10. Campaign order comes from the registered order API and carries a branded `CampaignOrder`; the compile-time `Omit` removes direct positional array methods from `levelIds`. The lint guard follows that provenance through copies, spreads, callback indices, destructuring, `keys()`, and `.call`/`.apply`. Fixtures cover the requested failing campaign probes and the three passing ordinary-list cases (user selection length, CLI-list parity, and a display label). The behaviour-changing scene-lab and play-tool rewrites have been restored byte-for-byte to `f06d5741^` (`git diff f06d5741^ -- <both paths>` is empty).

Persistence now has one codec at `src/sim/progression/levelNumberCodec.ts` and a closed importer set: `Save.ts` owns save ingress/egress; `apply.ts` owns the progression snapshot serialization. Stored/runtime conversion, including `infectionCleared.level`, is performed at that boundary. Level save folders no longer pass a format flag. `stateHash` consumes the already stored campaign snapshot and does not infer campaign fields by name. Campaign boundary APIs no longer accept a format selector. Registry declared-level reads use the offset-aware level API. The RNG label retains its stable level suffix under the injected offset.

The offset self-test asserts `levelNumber(firstLevel()) === 1 + offset`, and the offset gate runs a real `offer(newCampaign())` campaign call. `npm run gate` includes `verify:level-position-offset`.

The conversions are stable data representation changes: save files retain their stable stored positions while runtime code uses offset-aware positions; no per-level branch or special-case level value was added.

## Validation

- `npm run -s verify:level-position-offset` passed earlier in this lane: campaign tests passed and each fingerprint half matched 30/30 under offset 1. Elapsed time was 1,728.13 seconds (28m48s), including the two fingerprint halves.
- `npm run -s typecheck && npx tsc --noEmit -p tsconfig.sim.json` passed on the current source.
- `node --import tsx tools/qa/lint-ratchet.ts` passed: 1,990 files, 0 errors, 118 warnings; ratchet limits passed.
- `npx vitest run tests/shared/architecture --maxWorkers=2` passed: 13 files, 80 tests.
- `npm run -s lint` passed with 0 errors and 118 existing warnings.
- Focused offset persistence tests passed: 3 files, 30 tests.
- Direct local `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run tests/engine tests/shared --maxWorkers=2` passed: 90 files, 443 tests passed, 1 skipped. The remote runner was unavailable (no healthy Hetzner runner), and the remote wrapper has no local fallback for these suites.
- Fingerprint halves must be rerun sequentially after merging `main`; no simulation fingerprint fixture was re-recorded.

## Merge and commit status

The orchestrator reports `main` at `2fa8dcb6` with the registry lane. The final gate must run after merging that commit. Git index writes fail in this sandbox with `Operation not permitted` while creating `.git/worktrees/r25-positions/index.lock`; therefore this lane could not merge, stage, or commit. The orchestrator must merge `main`, resolve the shared `Campaign.ts` overlap, stage explicit paths, run the post-merge gate, and commit on `lane/r25-positions`.

Moved/deleted paths: none.

Changed paths in this lane: `src/levels/L6/saveRecord.ts`, `src/levels/L7/saveRecord.ts`, `src/levels/L8/saveRecord.ts`, `src/levels/L9/save.ts`, `src/sim/level/level.ts`, `src/sim/level/levelRegistry.ts`, `src/sim/progression/Campaign.ts`, `src/sim/progression/Save.ts`, `src/sim/progression/apply.ts`, `src/sim/progression/campaignBoundary.ts`, `src/sim/progression/legacyHandover.ts`, `src/sim/progression/levelNumberCodec.ts`, `src/sim/world/stateHash.ts`, `tests/engine/level-position-offset.test.ts`, `tests/engine/save-progression.test.ts`, `tests/engine/tick-fields.test.ts`, `tests/helpers/architecture/architectureSupport.ts`, `tests/helpers/architecture/entityFieldWriters.ts`, `tests/helpers/architecture/levelOwnedReads.ts`, `tests/helpers/architecture/levelPolicyImplementations.ts`, `tests/helpers/architecture/sharedRuntimeOwners.ts`, `tests/qa/invariants/rendering/scene-lab.spec.ts`, `tests/shared/architecture/level-no-self-id.test.ts`, `tests/shared/architecture/sim-seams.test.ts`, `tests/shared/campaign-boundary.test.ts`, `tests/shared/prepare-level-layouts.test.ts`, `tools/atmosphere/capture.ts`, `tools/lint/level/brandErasure.js`, `tools/lint/level/inlineRules.js`, `tools/lint/level/levelTypes.js`, `tools/lint/level/sharedNumericIdentity.js`, `tools/perf/campaign-handover-time.ts`, `tools/playtest/play.ts`, `tools/qa/ab.ts`, `tools/qa/accept/probe.ts`, `tools/qa/gate/run.ts`, `tools/sim-runner/fingerprint.ts`, and `docs/process/r25-positions-report.md`.

## Browser QA needed

Run after the merge on a machine with browser listeners: `npm run test:smoke`; `npx playwright test tests/qa/invariants/rendering/scene-lab.spec.ts`. The sandbox has no browser listeners, so these checks were not run here.
