# R15-3 save record ownership

## Changes

- Moved `survivors`, `shelterEntry`, `stationOccupants` and `rescuedSurvivors` off shared `CampaignSave` and into L5's `CampaignLevelRecords` declaration in `src/levels/L5/saveRecord.ts`. The serialized property names are unchanged. L4 writes its doorway into this same record; L5, L6 and L10 continue to read those keys through the campaign record.
- Moved the station, roster-key and rescued-actor validation out of shared `Save.ts` into L5's `saveRecord.valid` and `validSave`. Occupant bounds and rescued capacity come from L5's aftermath data; valid survivor keys come from `survivorRoster`. The shared civilian shape validator is reused.
- Updated L6's synthetic preset to derive its initial survivor keys from `survivorRoster` instead of maintaining a second key list.
- Made `survivorRoster.ts` the owner of the Reyes label. `survivorName` reads that data, and L9 presentation delegates to it instead of spelling the label locally.
- Removed the now-obsolete `CampaignSave` runtime-field seam catalog entries. Added L5 to the existing `saveRecord`, `saveRecord.valid` and `validSave` seam owner lists.

These are level-owned save data and validation rules, handled through the already declared `LevelCampaign.saveRecord` / `validSave` seams. The shared campaign serializer remains level-neutral and sees the same property names, so serialization behavior is unchanged.

## Evidence

- `npx tsc --noEmit -p tsconfig.json` — pass.
- `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run -s lint` — 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts` — pass, 1962 files, max-lines ratchet 1 and max-lines-per-function ratchet 117.
- `npx vitest run tests/shared/architecture --maxWorkers=2` — 11 files, 35 tests pass.
- `npx vitest run tests/engine/save-progression.test.ts --maxWorkers=2` — 13 tests pass. The compatibility save fixtures are decoded and re-encoded to verify stable bytes; a complete metro payload checks all four original field names and byte-identical encode/decode/encode output.
- Fingerprints, sequential halves against `tests/fixtures/sim-fingerprint/base.json`: L1–L5 30/30 identical; L6–L10 30/30 identical. No fingerprint fixture was changed.
- Direct native runner hand-over probe: L5 completed and committed via `completeCampaignLevel`, producing 24 station occupants and 5 rescued survivors; L6 completed and its live survivor roster matched the saved occupant IDs and survivor keys.
- Direct local `npx vitest run tests/engine tests/shared --maxWorkers=2` — 80/81 files, 367/368 tests pass. The sole failure is `tests/shared/render-contracts.test.ts`: `assets/inf.flamingo/model.skin.glb` is absent.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` could not run because no healthy remote runner is provisioned. The runner's local fallback does not admit `tests/engine` or `tests/shared` paths.
- `npx vitest run tests/nightly/campaign.test.ts --maxWorkers=1` stops in its initial `megaBuildingOverlap()` L10 static-collider preflight, before the L5→L6 campaign hand-over portion. Reported collider overlaps include authored pursuit links `cure-route-25 -> cure-route-26` and `cure-route-40 -> cure-route-43`. The failure is outside this lane's changed files; the campaign hand-over assertion therefore remains unverified by that test run.

## Browser QA needed

- `npm run test:smoke` (no browser listener is available in this environment).
- Rerun `npx vitest run tests/nightly/campaign.test.ts --maxWorkers=1` after the L10 static-collider preflight is resolved, to execute its L5→L6 hand-over assertions.
- Rerun `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` when a healthy remote runner is provisioned; include the missing flamingo asset or confirm its expected omission there.

## Remote rerun

A subsequent remote engine/shared run reached the runner and finished 76/81 files, 363/368 tests. Four tests timed out under load (navigation, L4 outside-wire, and two architecture checks); rerunning those files locally with one worker passed 23/23 tests. The remaining failure was the missing `assets/inf.flamingo/model.skin.glb` in `render-contracts.test.ts`. The common gate is therefore not green. The committed compatibility fixtures are version 2 and migrate on load; the test proves stable bytes after migration, not equality with the original fixture bytes. No committed fixture containing the metro fields was found.

A further remote run restored the tracked flamingo GLB excluded by this worktree's sparse checkout; its render-contract file passed 45/45 remotely. The complete one-worker run finished 77/81 files, 364/368 tests: save progression, navigation, L4 outside-wire, and level-owned reads timed out under load. All four files passed separately on the local Mac in the earlier focused runs (save 13/13, navigation and architecture 12/12, L4 11/11). The full remote gate remains red.

A full local engine/shared rerun with the restored tracked flamingo asset passed 81/81 files and 368/368 tests (two workers). The committed L8 QA fixture is also version 2: a direct byte comparison now verifies its loaded and re-encoded campaign differs only in the required version migration to 3. The focused save suite passes 13/13 with this assertion. The remote full suite remains red from timeouts, and exact original bytes for legacy version 2 are necessarily changed by migration.

A current-format metro fixture (`tests/fixtures/saves/metro-handover.json`) was captured from a native L5 completion after the refactor, with an explicit doorway. Its 24 station occupants and five rescued survivors cover all four record keys. The save test compares the decoded JSON byte-for-byte with that committed fixture, then compares the compressed storage bytes across an encode/decode/encode cycle (13/13 tests pass). This new fixture verifies future stability; it is not evidence of bytes captured before the refactor. The legacy fixture comparison above accounts for its version migration.

Pre-refactor verification: the committed metro fixture was copied into a temporary worktree at `87f8730f`; a focused test decoded it, compared the JSON bytes exactly, and verified compressed encode/decode/encode bytes (1/1 pass). The current branch's corresponding test also passes, demonstrating this record's compatibility across the ownership move.

A fresh remote full gate on runner 91.98.42.75 passed 80/81 files, 367/368 tests; `level-owned-reads.test.ts` exceeded its 30 s limit. Its required isolated remote rerun on 94.130.181.173 also timed out at 34.97 s; the same file passed locally in the complete 368/368 run. No timeout was increased. The remote full gate remains red.

A second isolated remote rerun used `bash tools/remote/timing-isolated.sh --whole-run` to hold both runner slots, with the original timeout unchanged. The live ownership test still timed out at 34.01 s (6/7 tests passed). The parallel R15-1 guard lane has subsequently optimized and split its live checks; its report records an isolated remote pass. Integrating that lane and running the combined gate is outside this lane's ownership. This lane's remote full gate remains red.

The committed metro fixture now also exercises validator rejection of non-finite entry coordinates, too few or duplicate station occupants, unknown or mismatched survivor keys, excess rescued actors and IDs duplicated across groups. The focused save suite passes 13/13, and the application typecheck passes.

After the validator assertions were added, both TypeScript projects passed again; the combined local architecture and save suite passed 12 files / 48 tests, and the lint ratchet passed with 0 errors and 118 warnings. The remote full gate still requires the separate guard integration described above.
