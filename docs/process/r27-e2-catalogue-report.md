# R27 E2: seam catalogues hold LevelIds

## Changes

- Converted seam owners, readers, runtime-field owners, campaign entry endpoints, cross-level field endpoints and scene references to `LevelId` strings. `levelViewSeams` now uses the same ID representation.
- Deleted `catalogueLevel`, `CatalogueLevel` and `TuplePositions`. Registry supplier checks compare parsed IDs directly; `Campaign.declaredCampaignEntry` validates its JSON source ID at the boundary.
- Added `declaredReaders(member)` and made `creditsSurvivors` obtain the finale reader through that registry function.
- Added recursive catalogue validation at module load. Unknown IDs in owner, reader, writer, campaign-entry and scene-reference fields throw; architecture fixtures cover invalid owner and reader IDs.
- Updated architecture scanners, fixtures and lint rules to compare IDs directly and removed the numeric catalogue-decoder exemptions.

## Validation

- `npx tsc --noEmit -p tsconfig.json` — passed.
- `npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run -s lint` — 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts` — passed: 1,994 files, 0 errors; ratchet `{ "max-lines": 1, "max-lines-per-function": 117 }`.
- Architecture assertions were run file-by-file with `--maxWorkers=1` after the combined architecture invocation exited unexpectedly. All 12 architecture test files passed individually, including the 35-test `level-no-self-id` file; `architecture-fixtures` passed 2/2. Catalogue, ownership and cross-level focused tests passed 23/23.
- `git diff --check` — passed.

## Pending gates

Per the scheduler instruction, no local full engine/shared suite or fingerprints were run. They remain **pending (orchestrator gate)**:

- Fingerprints, sequentially: `tools/sim-runner/fingerprint.ts --levels L1,L2,L3,L4,L5 --strict-full --compare tests/fixtures/sim-fingerprint/base.json`, then `tools/sim-runner/fingerprint.ts --levels L6,L7,L8,L9,L10 --strict-full --compare tests/fixtures/sim-fingerprint/base.json`.
- Remote engine/shared: `sh tools/remote/run.sh $PWD --env NODE_OPTIONS=--max-old-space-size=4096 -- npx vitest run tests/engine tests/shared --maxWorkers=2`.

The combined `npx vitest run --project architecture --maxWorkers=1` invocation exited with a worker error under memory pressure. Its 12 architecture files were then run individually at one worker and passed. ## Browser QA needed

Browser QA remains for the orchestrator:

- `npm run test:smoke`
- `npm run scene -- specs/scenes/courier-turns.json`

## Integration

E1 has not merged into local main at handoff; main contains only the documentation update c4646096 beyond this lane’s base. CampaignSave, level.ts order APIs and UI are unchanged by this lane. The JSON-import lint fixtures share one source fixture for the three static import forms; their assertion counts exactly one diagnostic, retaining negative coverage without raising the program budget.
