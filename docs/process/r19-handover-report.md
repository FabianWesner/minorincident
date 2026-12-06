# Round 19 handover lane report

## Changes

- **R19-1:** `keepArrivingGroup` now copies `previous.arrivingGroup` verbatim; `campaignHandedOverSurvivors` reads that store only. L9's crossing passengers now use the separately named `finaleContribution`, which `finaleRoster` reads. `arrivingGroup.from` remains as source provenance for diagnostics and is validated as a level id. Save validation no longer imposes an L1–L8 numeric bound.
- **Legacy save migration:** L6, L7 and L8 call the shared `foldLegacyHandover` helper in progression, with their own legacy keys and boundary ownership. The duplicated group extraction bodies and the fourth shared migration were removed. The L7 codec now owns the v3 `completedLevels === 6 && unlockedLevel === 6` correction.
- **Shared numeric level rule:** added `level/no-shared-numeric-level-identity` without an allowlist. It rejects numeric arguments to `levelAt` / `levelPackage`, numeric `levelIds` indexes, `'L' + value`, `Number(value.slice(1))`, and comparisons of `completedLevels` / `unlockedLevel` directly to numeric literals. Fixtures cover eight rejected forms and two ordinary dynamic progression forms. Shared startup defaults now derive from a new campaign's unlocked level instead of indexing `levelIds[0]`.
- **m1:** arsenal changes go through the declared `systems.progression.arsenal.apply` service, wired by campaign application. Mission, L8, and test callers use the same port. `getState()` retains only serializable progression state.
- **m3:** the L7 arrival tool calls `migrate()` and `validateSave()` on the decoded archive before reading its roster.
- **m8:** `declaredCampaignEntry` types its name from the campaign-entry catalogue using an import type query.
- **m9:** kept `arrivingGroup.from`, copied it unchanged, and documented it as save provenance.
- **m10:** moved the old v3 unlock correction into L7's save codec and added a regression assertion.

The campaign handover record is shared neutral campaign state: its provenance and survivor snapshots are carried unchanged by replay presets. L9's different finale roster contribution remains a declared LevelCampaign seam owned by L9.

## Verification

- `npx tsc --noEmit -p tsconfig.json` — pass.
- `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run -s lint` — 0 errors (118 warnings).
- `node --import tsx tools/qa/lint-ratchet.ts` — pass, 1,971 files, 0 errors; ratchet unchanged at `max-lines: 1`, `max-lines-per-function: 117`. (`npx tsx` itself cannot open its IPC socket in this sandbox.)
- `npx vitest run tests/shared/architecture` — 13 files, 51 tests passed.
- `npx vitest run tests/engine tests/shared --maxWorkers=2` — 86 files, 397 tests passed.
- Strict fingerprints against `tests/fixtures/sim-fingerprint/base.json`: L1–L5 30/30 identical; L6–L10 30/30 identical. No re-recording.
- `git diff --check` — pass.

## Runner and QA evidence limits

- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` could not obtain a healthy Hetzner runner. The wrapper's local fallback rejected the wrapper invocation; the same Vitest command passed directly on this Mac with two workers.
- A direct run of `node --import tsx tools/qa/acceptance/levels/L7/arrival.ts` stopped at its provenance source-hash assertion (`43b485…` versus the stored `5d485…`). The report references `L7-low-carried-save.json.gz` and `L7-high-carried-save.json.gz`, but neither archive is present in `docs/reports/fix51-r10c/`. No provenance, archive, or receipt was rewritten.
- **Browser QA needed:** `npm run test:smoke` when browser listeners are available; manually check WebGPU as required by the repository workflow.
