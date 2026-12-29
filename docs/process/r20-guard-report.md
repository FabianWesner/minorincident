# R20 guard lane report

## Changes

- **R20-1:** removed the scene-name and generic `crop()` exemptions from `level/no-cross-level`. Added
  `src/sim/level/sceneReferences.json` with the L5 recognition-pairs → L4 reference, its owning file, and the campaign
  reason. The lint rule reads this catalogue; architecture tests check the declared source and scene pair. Source and
  tool-level negative fixtures cover undeclared crops and output names.
- **R20-2:** level source and QA packages reject imports of `levelAt`, `levelIds`, `levelNumber`, `nextLevel`, and
  `levelPackage(s)`. The shared numeric-identity rule now covers `tools/**` and `tests/helpers/**`, plus the per-level
  QA folders, including aliased completion counts, template-built IDs, offsets, `.at()`, and ID-to-number parsing.
  Boundary comparisons in a level package are limited to its completion number and adjacent entry/unlock boundaries;
  this is documented in `src/levels/README.md`. Replaced the shared level-list copies with `levelIds` and the two
  campaign loops with `levelIds.slice(1)`.
- **m7:** removed the module-level `ts.createProgram`; the member check uses
  `context.sourceCode.parserServices.program`. Removed the fake `tsconfig.json` setup from the lint test and copied the
  new seam JSON into its isolated ESLint fixture.
- **m8:** moved `subwayExitViewAnchorId` into `districts/types.ts`, updated its imports, and removed `D-SUBWAY.ts`.
- **m10:** deleted the orphaned L7 carried-save provenance and both compressed carried-save files, including their sparse index entries.
- **m11:** added level-owned boundary comparison coverage to the numeric rule and fixtures for foreign versus adjacent
  campaign boundaries; the allowed boundary policy is documented in the level README.
- **m12:** keyed the world-record seam `CampaignWorldRecords.L1`, aligned the architecture identity helper, and added
  a test that every cross-level field key ends with one of its declared members.
- **L7 layout dependency:** removed L7's lookup across all level packages. Shared layout preparation passes the reusable
  aftermath layout as data to the existing geometry hook; L7 consumes that parameter. The architecture scan now sees a
  complete registry fold in shared preparation.

No protected progression/save files or simulation fingerprint fixtures were changed. The `origin/main` ref and lane
HEAD were equal at `0ba1fed67317bca3337813a45f5c30e72b6432b2`, so no merge was needed.

## Verification

- `npx tsc -p tsconfig.json` — passed.
- `npx tsc -p tsconfig.sim.json` — passed.
- `npm run -s lint` — 0 errors; 118 warnings (117 function-length warnings plus the existing file-length warning).
- `node --import tsx tools/qa/lint-ratchet.ts` — passed; baseline remains 117 function-length warnings and 1 file-length warning.
- `npx vitest run tests/shared/architecture --maxWorkers=4` — 13 files, 53 tests passed.
- L1–L5 and L6–L10 strict-full fingerprints, run sequentially against `tests/fixtures/sim-fingerprint/base.json` — both
  halves passed, 30/30 cases identical each.
- `npx vitest run tests/engine tests/shared --maxWorkers=2` — local Mac fallback passed, 86 files / 399 tests.
- Final local engine/shared run — 86 files / 399 tests passed in 238.94 seconds.
- Final remote full engine/shared run — 394 passed, five test timeouts across five files. As required by the common
  lane notes, reran every timed-out file individually, sequentially, with one worker and unchanged timeouts:
  navigation (4 tests), cross-level references (2), level-owned reads (11), runtime-field owners (1), and L4 contact (11).
  All passed remotely; the isolated job exited 0. L4 contact took 269.11 seconds including its outside-wire case.
- Earlier remote snapshots had a template fixture failure (fixed before the final snapshot) and timeout failures on
  the slower runner. The final frozen source passes the full local selection, and every remote timeout is covered by
  the successful individual reruns. No timeout or baseline was increased.
- Expanded template probes also exposed direct numeric-to-ID constructions in shared architecture helpers and QA/perf
  tools. These now use the canonical `levelAt` conversion. All reviewed numeric probes run in source, tools, and helper
  paths. The shared rule has no exemption for `campaignOrder.ts`; its valid last-entry lookup is handled by the rule.

## Browser QA needed

Per the common lane instructions, the orchestrator performs the pre-merge Scene Lab check. Before merge, load L7's touched layout and run the Scene Lab gate, then smoke:

- `npm run scene -- tests/scenes/catalog/qa-l7-entry-corridor.json`
- `npm run scene:gate`
- `npm run test:smoke`

## Staging and commit

The initial restricted sandbox prevented sparse index updates. With filesystem access restored, all three orphaned
carried-save files were removed from the index. Changes are committed on `lane/r20-guard`.
