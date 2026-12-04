# R12 minors lane report

## Changes

- **R12-m2:** `registerBarricadeTraits` now receives the package trait records and checks each archetype before merging. A duplicate across packages throws; L6 no longer repeats the default `vault: null`. Added a duplicate-package test.
- **R12-m4:** EventBus retains its normal gameplay event history. ClaimPoint observations use `observe()`, which checks listener presence before cloning, logging, or dispatching; the claim point also skips constructing the observation when it has no listener. Damage and infected claim points use that path. The architecture event scanner recognizes both `emit` and `observe`. Added a subscribed/unsubscribed history test.
- **R12-m6:** `level/no-self-id` now catches matching level IDs in switch cases and array `.includes()` checks. New negative fixtures cover both forms, including `world.level.id` and `mission.def.id`; non-self IDs and `world.scenario.id` remain allowed.

## Verification

- TypeScript: `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json` passed.
- Lint: `npm run -s lint` passed with 0 errors (118 existing warnings); `tools/qa/lint-ratchet.ts` passed at `{ max-lines: 1, max-lines-per-function: 117 }`.
- Focused tests: 29/29 passed across the architecture, m2, m4, and m6 tests.
- Full local engine/shared suite before asset restoration: 341/342 passed; the missing `assets/inf.flamingo/model.skin.glb` was marked `skip-worktree` in this checkout. Restored the tracked `HEAD` copy without changing its contents; local render-contract suite then passed 45/45.
- Required remote engine/shared gate: `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` passed **69 files, 342/342 tests** after restoring the tracked asset. The initial full run timed out on the known slow L4 outside-wire test; the required isolated rerun passed the full `tests/engine/l4-contact.test.ts` file, **11/11** (outside-wire case 254.6 s).
- Fingerprints, strict full comparison against the committed baseline: L1–L5 **30/30 identical**, then L6–L10 **30/30 identical**. No fixture was re-recorded.
- `git diff --check` passed. `origin/main` and the lane base both resolve to `e24c08b82d3d2309b5c70f2880c8b6ccda5dd7ec`; the worktree was already based on current `origin/main`.

## Open items

None. The restored asset matches the tracked `HEAD` copy and is not part of this lane's change set.
