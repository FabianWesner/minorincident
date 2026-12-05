# R13 guard lane report

## Changes

- **R13-1:** `sharedLevelReads` resolves object bindings by their pattern type and assignment targets by their right-hand source type, including nested and array patterns. It scans literal computed keys and the members copied by spread and rest, including union variants. Negative fixtures exercise the reviewer's for-of, nested and assignment probes independently, plus literal keys, rest, spread, nested assignments and union copies. The same shapes are checked against the single-owner invocation-file rule. Both live read checks pass without a copy allowlist.
- Existing generic copying sites were narrowed or restructured. The Scene Lab validates its combined actor list and attaches it to the already detached scene snapshot; the debug API extends fresh result objects. The infected pool deep-copies its brain as part of the existing snapshot operation, then removes the transient fields from the detached copy. A regression fixture compares the corpse snapshot with the previous construction, including L10-owned data. The shared mission emitter now accepts only shared mission events, which are the events it emits; the neutral-data catalogue follows the renamed type. Campaign calculations take only the fields they use, and checkpoint serialization omits `levelResume` at the JSON boundary; a fixture checks the previous compact bytes.
- **R13-3:** L8 implements the declared `LevelCampaign.creditsSurvivors` seam for its own result roster; L9's existing seam takes precedence because the shared fold checks later registered packages first. The catalogue declares both owners and explains the order. The shared campaign code no longer names L8. The level-identity rule catches case-insensitive dot and literal computed members, including `results.L8`, and literal keys in property signatures. Negative fixtures also cover level service members and signature keys.
- The redundant L10 `thrownFall` damage-event augmentation was removed. Its existing `infected.throw-fall` action ID is interpreted inside L10's declared crowd-impact seam, so no shared level-specific branch or new shared field is introduced. An infected AI fixture verifies that an ordinary same-faction projectile is rejected and the landing hit is admitted.
- **R13-m2:** the runtime-field-owners check resolves every `src/levels/` catalogue key to its level file, type and member. Fixtures reject missing files, types and fields, including a shared base field that cannot substitute for a deleted augmentation.
- **R13-m5:** `tests/shared/architectureSupport.ts` moved to `tests/helpers` and its fixtures, view analysis, policy checks, sentinel checks and contract bindings were split into concern helpers. Concern scanners and catalogues are imported directly; the `levelSeamScanner` and `levelCapabilities` barrels were removed. The duplicate literal-value readers and recursive file walkers were consolidated. The affected negative-fixture suites and the complete architecture suite pass.
- The expanded identity lint also exposed L7 reads in the shared threat observer. L7 and L10 now contribute their observations through the existing level-owned threat-sample hook.

## Validation

- `git merge origin/main` — already up to date before the final gates.
- `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run -s lint` — 0 errors, 118 warnings; `npx tsx tools/qa/lint-ratchet.ts` — passed (1,950 files).
- `npx vitest run tests/shared/architecture --maxWorkers=4` — 9 files, 27/27 tests passed.
- `npx vitest run tests/tools/qa-drivers.test.ts --maxWorkers=2` — 8/8 passed. Infected pool and infected AI focused suites — 7/7 passed; save progression — 13/13 passed.
- Sequential `npx tsx tools/sim-runner/fingerprint.ts --levels L1,L2,L3,L4,L5 --strict-full --compare tests/fixtures/sim-fingerprint/base.json` and the same command for L6,L7,L8,L9,L10 — 30/30 identical in each half. The baseline was not changed.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` — 79 files, 358/358 tests passed. L4 outside-wire completed in 250 s. An earlier loaded run timed out and lacked a tracked Flamingo asset; the asset was restored from the unchanged HEAD blob before the successful full run.
- Headless WebGL2 Scene Lab load of `tests/scenes/catalog/l10-e1-crash.json`, one frame at high and low tiers, passed both; it exercises the authored encounter actor composition.

## Browser QA needed

- `npm run scene:gate`
- `npm run playtest -- --levels L7,L10`

These broader browser checks have not been run by this lane. They are separate from the required R13 common gates above.
