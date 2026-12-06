# R19 guard lane report

## Scope

Implemented R19-2 level and tool-folder identity lint coverage with fixture probes, and completed review items m4–m7. No changes were made to `src/sim/progression`, `Save.ts`, or the shared-src numeric rule.

## Changes

- Added fixture coverage for `levelAt(6)`, `levelPackage(6)`, `levelIds[5]`, string construction with `L + n`, nested helpers, campaign helper ownership, tool-folder `declaredCampaignEntry`, and direct versus nested QA description properties. Removed the dead-name exception and text-splitting catalogue parser.
- Moved the campaign handover catalogue to `src/sim/level/crossLevelFields.json`; ESLint imports it directly and checks typed record ownership for catalogued fields.
- Restored L5 recognition pair names and the L4 crop source in `tools/qa/acceptance/levels/L5/gen-scenes.mjs`. The four committed `-l4` scene specs already have the expected IDs and L4 source, so no spec files needed edits.
- Moved the carried-save producer to the preceding shared tool folder (L6) and made L7 resolve its handover artifacts through the shared campaign helper.
- Removed `EvacPolicy.selected`; L3 now owns its negative-run exclusion in policy data. Updated the evacuation bus to honor it.
- Added the README note that RNG stream labels are not level identity.
- Defined the shared Subway exit view anchor once in district content and reused it from photo spots and L6/L7 content.

## Validation

- TypeScript: `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json` passed.
- Lint: 0 errors, 118 warnings. Lint ratchet passed across 1,972 files (`max-lines: 1`, `max-lines-per-function: 117`).
- Architecture tests: 13 files and 50 tests passed.
- Engine/shared suite: 86 files and 393 tests passed locally with `--maxWorkers=2`.
- Simulation fingerprints: L1–L5 30/30 and L6–L10 30/30 identical to `tests/fixtures/sim-fingerprint/base.json` under `--strict-full`.
- Remote common suite: 85 files passed; the only failure was the newly added mutable-variable fixture because sync captured its new test with the preceding config revision. The stable-tree focused rerun passed all 6 tests remotely (exit 0). Thus every common-suite file has passed remotely; the complete local suite also passed. No simulation source changed during these runs.
- Smoke: 6 QA tests and 1 public-build test passed; 120.7 seconds within the 240-second budget.
- `origin/main` matched HEAD (`e805189b`); the required merge reported already up to date.
- L6 carried-save producer and L7 arrival probes completed for low and high tiers with native control hashes matching. The current L7 arrival probe reports five story weapons; the existing L7 acceptance row expects six. This pre-existing criterion/data mismatch remains unresolved and should not be treated as an acceptance pass.

## Browser QA

Executed the following command headlessly with ANGLE Metal. All eight captures were produced; all four L4 references and three L5 scenes passed. The unchanged L5 Plaza spec reports one wreck-ground offender (limit zero), so the command exits 1. This is separate from the restored generator source/name: no scene specs or layout behavior changed in this lane. The contact sheet `r19-guard-l5-pairs.jpg` shows all four clean/damaged pairs; `r19-guard-l5-captures.json` records their checks. Visual inspection confirms matched framing and the real clean L4 half.

```sh
npm run scene -- specs/scenes/qa-l5-pair-plaza-l4.json specs/scenes/qa-l5-pair-plaza-l5.json specs/scenes/qa-l5-pair-harbor-street-l4.json specs/scenes/qa-l5-pair-harbor-street-l5.json specs/scenes/qa-l5-pair-metro-entrance-l4.json specs/scenes/qa-l5-pair-metro-entrance-l5.json specs/scenes/qa-l5-pair-kessler-lane-l4.json specs/scenes/qa-l5-pair-kessler-lane-l5.json
```

The L3 exclusion is a declared QA policy implemented by L3; the shared runner interprets that policy without testing level identity. The district anchor is shared district content rather than a relocated level identity.
