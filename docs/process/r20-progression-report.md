# Round 20 progression lane report

## Changes

- **m1:** `foldLegacyHandover` now leaves an existing `arrivingGroup` intact, removes stale level fields, and folds the shared `handedOverSurvivors` field in progression after the level codecs, with source `levelAt(completedLevels)` and no numeric bound. The shared field is removed even when a current group already exists. Save migration tests cover completed levels 6, 8, 9 and 10, plus a current group beside a stale L7 field.
- **m2:** L10 edge fixtures call the progression arsenal port. Mission arsenal actions throw when progression is absent, L8 removes the redundant optional chain, and `ProgressionSystem.snapshot()` now owns the snapshot projection used by `SimWorld.getState()`. The existing pickup event assertion remains covered by the save progression suite.
- **m3:** Renamed `campaignHandedOverSurvivors` to `arrivingSurvivors` at all callers. Updated the accessor and finale contribution comments to describe the actual behavior.
- **m4:** Documented that `arrivingGroup.from` can be later than `completedLevels` during replays.
- **m5:** Added `campaignStartLevel()` in `Campaign.ts`; the new-campaign start fallback in Game, GameUI, LevelTransition, and main uses it.
- **m6:** Removed the version-3 no-op migration and run level save-record codecs before resume fallback handling. The completed-six migration test omits the resume level and asserts that L7's save-record codec is called and advances unlocked level 6 to 7. Only L10 currently declares a mid-level resume codec: its existing resumable predicate claims the untagged resume; no L7 resume codec exists to select.
- **m9:** L7's save codec now relies on the shared fold for survivor field stripping and only extracts/removes its companion result.

No simulation behavior changed. No fingerprint fixture, `eslint.config.js`, seam catalogue, or QA guard files were edited.

## Validation

- `npx tsc --noEmit -p tsconfig.json` — passed.
- `npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run -s lint` — 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts` — passed, 1 `max-lines` and 117 `max-lines-per-function` warnings within baseline.
- `npx vitest run tests/shared/architecture` — 13 files, 51 tests passed.
- `npx vitest run tests/engine/save-progression.test.ts` — 24 tests passed.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` — 86 files / 403 tests exercised: 400 passed in the full run; three timed out under concurrency. Required sequential isolated remote reruns with `--maxWorkers=1` all passed: `level-owned-reads.test.ts` 11/11, `runtime-field-owners.test.ts` 1/1, `l4-contact.test.ts` 11/11 (outside-wire 287448 ms within its unchanged 300000 ms limit). Thus every test passes after the prescribed timeout reruns. The earlier direct run passed 86 files / 401 tests before adding the two extra boundary cases.
- `npx vitest run tests --testNamePattern "save|campaign|handover|replay"` — 39 tests passed; the run also reached the known nightly campaign L10 collider preflight failure in `megaBuildingOverlap` (cure-route-25→26 and cure-route-40→43). This is the preflight failure called out in the lane request.
- Fingerprints, strict full comparison to `tests/fixtures/sim-fingerprint/base.json`, run sequentially by halves: L1–L5 **30/30 identical**; L6–L10 **30/30 identical**; total **60/60 identical**.
- `git diff --check` — passed.

Final validation uses the normal `npx tsx` commands. Fetched and merged `origin/main` (`0ba1fed6`); the lane was already up to date. No new seam or level-specific shared flag was introduced: the legacy field is generic campaign migration data; level-owned result extraction remains in the existing save-record seam.

## Browser QA needed

- `npm run test:smoke` — requires browser listeners, unavailable in this run.

## Status

Changes are on `lane/r20-progression`; commit includes this report. No files were moved or deleted.
