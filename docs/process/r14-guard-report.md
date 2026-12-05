# R14 guard lane report

## Result

R14-1, R14-m1 and R14-m7 are implemented and tested. Final gates passed on the integrated source tree plus the standalone generic probe check, after merging `origin/main`, main's survivor lane, and the committed testApi dependency. The fingerprint baseline is unchanged.

## Changes

- **R14-1:** `tests/helpers/architecture/levelOwnedReads.ts` permits type-preserving whole-record spread/rest/assign/clone copies, while checking named accesses and writes, including Object.assign literal writes and named members alongside spreads. Flow checks cover structural shadow variables, arguments, generic constraints, satisfies and typed returns. Type-erasing enumeration, dynamic keys, Reflect.get, any casts and JSON round trips have negative fixtures. The 26-case probe matrix asserts each reported shape's verdict individually; existing destructuring and single-owner invocation fixtures remain.
- Restored the plain code forms from before `ebd0f293` in SceneLab/spec validation, infected pool settling, entity tick descriptors, Save/checkpointRecord, Campaign, applyCampaign, Mission/events and GameUI. Useful narrow Pick<CampaignSave, ...> parameters remain. The pool preserves its original human deletion and dropPath cleanup; checkpoint serialization uses rest destructuring again. testApi changes come from its owning lane's merged port cleanup.
- **R14-m1:** every levelViewSeams row declares dispatch (`level` or `entity`). vehicleDamageModel is entity-dispatched. The view-seams test permits the registry-wide loop only for an entity-dispatched row; the all-levels vehicle damage test remains. This documents the existing declared seam, without adding a runtime branch or moving behavior into shared data.
- **R14-m7:** moved 28 guard infrastructure files from `tests/helpers/` to `tests/helpers/architecture/`, updating imports and relative source paths. Level fixtures, including megaBuildingOverlap.ts, stay in tests/helpers.
- Deduplicated recursive ownership type-pair traversal per level and excluded dependency sources and shared JSON from the executable read/write traversal. Shared JSON has no executable accesses or default property declarations; level JSON remains eligible. Ownership fixtures retain the existing checks. This brought the final remote runtime-owner test under its unchanged timeout.

## Final verification

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit -p tsconfig.json` | Passed |
| `npx tsc --noEmit -p tsconfig.sim.json` | Passed |
| `npm run -s lint` | 0 errors, 118 warnings |
| `npx tsx tools/qa/lint-ratchet.ts` | Passed; max-lines 1, max-lines-per-function 117 |
| `npx vitest run tests/shared/architecture --reporter=dot` | 11 files, 35/35 tests |
| Strict fingerprints L1–L5 | 30/30 identical |
| Strict fingerprints L6–L10, after the first half | 30/30 identical |
| Remote `npx vitest run tests/engine tests/shared --maxWorkers=1` | 81 files, 368/368 tests |

Final remote command (both runner slots reserved for the full invocation):

```sh
sh tools/remote/run.sh "$PWD" -- bash tools/remote/timing-isolated.sh --whole-run sh -c 'npx tsx tools/sim-runner/fingerprint.ts --levels L1,L2,L3,L4,L5 --strict-full --compare tests/fixtures/sim-fingerprint/base.json && npx tsx tools/sim-runner/fingerprint.ts --levels L6,L7,L8,L9,L10 --strict-full --compare tests/fixtures/sim-fingerprint/base.json && npx vitest run tests/engine tests/shared --maxWorkers=2'
```

Receipt: `/private/tmp/r14-guard-combined-final.log`, runner 91.98.42.75, exit 0. Fingerprint halves ran sequentially and both emitted 30/30 identical. The combined invocation passed 368/368 tests before the standalone generic probe addition. After that guard-only addition, the final full-suite invocation below passed 368/368 tests in 1342.92 s; the cold read guard took 28.996 s and runtime-owner test took 24.300 s. No timeouts were increased.

Earlier failed attempts exposed the missing skip-worktree flamingo asset, the cross-lane l1Bot shadow, and the ownership timeout. The exact tracked flamingo blob was restored for the successful sync, the testApi dependency resolved the shadow, and the final invocation supersedes those failed gate attempts. No fingerprint fixture was re-recorded.


Final full-suite rerun after the standalone generic check (the timed-out file was first rerun alone and passed 7/7):

```sh
sh tools/remote/run.sh "$PWD" -- bash tools/remote/timing-isolated.sh --whole-run npx vitest run tests/engine tests/shared --maxWorkers=1
```

Receipt: `/private/tmp/r14-full-final-one-worker.log`, runner 91.98.42.75, exit 0, 81 files and 368/368 tests. The generic receiver check filters names before querying TypeScript receiver types. A prior two-worker invocation timed out in the cold read guard; the successful one-worker invocation retains the same test and 30 s limit. Final local TypeScript, lint/ratchet (0 errors, 118 warnings), and architecture (35/35) checks also passed after this addition. The final addition touches only guard infrastructure and fixtures; the runtime source tested by both fingerprint halves is unchanged.

## Browser QA handoff

Per r14-common, the orchestrator owns the Scene Lab check before integration: `npm run scene:gate`. Include the authored L10 encounter when reviewing the restored SceneLab load path. This lane's view change is catalogue metadata; GameView construction order is unchanged.
