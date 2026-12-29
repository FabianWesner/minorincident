# R17 guard lane report

## Implementation

R17-2 guards and R17-1 fixes are committed, together with m2, m3, m4, m6 and m12. The worktree is clean after each report commit. `origin/main` was merged in `1bdf20bb`. Main still points at `89f70815`; the orchestrator explicitly owns the audio-first combined merge and final gate.

- One `level/no-cross-level` rule checks level folders in source and tools for bare ids, embedded/path strings, camelCase/underscore names and every template quasi, including interpolated identity prefixes. The duplicate no-cross-package-import rule is removed.
- Shared source rejects lN followed by a letter or underscore. The rule remains active; no ratchet allowance, disable or per-file exemption was added.
- Read guards resolve type-parameter constraints and union keys in both shared and level code, with fixtures for both. Augmented members may have exactly one declaring level; redeclaration fails. Other levels require `crossLevelFields` access. Unused catalogue entries fail.
- The exported `LEVEL_PATH_ROOTS` list is shared by ESLint and its direct-import coverage test. TSImportType uses `source.value`. `shelterEntry` is typed as `Anchor`; obsolete Anchor-coordinate seams are gone. The level README documents the rule and hand-over catalogue.
- `escapedSurvivors` is one shared optional result concept. L6/L8 do not redeclare L5's `survivors`; L7's own statistic is `evacueeKeys`. Legacy migration reads remain raw JSON.
- Shared `keepArrivingGroup` asks the giving package's campaign hook instead of naming foreign record keys. Absent and explicitly empty rosters remain distinct; both cases are preserved. Each producing level supplies its own record through the hook.
- L10 uses the explicit `levelSeams.campaignEntries.finaleStart` declaration: source level 8, destination level 10, with the campaign reason. This preserves the former L8 input exactly, including the rocket launcher in lost-weapons history. No predecessor or offset selects that source. The obsolete steps argument was removed from the remaining immediate-predecessor helper.
- The convoy seed is back in L4 with neutral provenance `retreat-bus`. Release A/B lighting uses `clear-afternoon` inline; its one-key JSON is deleted. Delivery uses `delivery.confirmed`, with no disable.
- The generic terrain builder moved from L9 to `tools/assets/build-terrain.ts`; district and horizon options come from each layout specification. L1-L4 tours use `progressedSeed`; L8/L10 playtests derive their predecessor from campaign order. Other live foreign identities found by the guard were resolved at their owners. Shared debug camera QA uses `cameraFrame`.

The shared roster is a campaign concept any giving package can supply, rather than a level flag. Terrain options are authoring inputs consumed by the generic builder; the level layout specs own their recipes. The L10 exception is an explicit declared campaign hand-over, as directed by the orchestrator.

## Fingerprints and authorized baseline change

Initial fingerprint failures exposed an implementation bug: converting an absent arriving roster to `[]` suppressed the authored defaults. That bug was fixed. L7/L8 then passed **12/12** with strict full hashes (`/private/tmp/r17-guard-roster-fingerprint.log`). L6/L9 and the other unchanged cases passed in the original sequential halves.

L10's immediate-predecessor construction changed its arsenal history. The orchestrator required preservation through a declared L8 source. After that correction, **6/6 L10 cases are identical** to the unchanged baseline (`/private/tmp/r17-l10-preserved.log`). A regression test compares the declared source to the L8 preset and requires the rocket launcher in the crash history.

The orchestrator authorized only the proven L1/L4 identifier renames to be re-recorded. The differential replay obtained copied `world.getState()` snapshots, recursively reversed only string values `delivery.confirmed` → `L1.delivered` and `retreat-bus` → `L3-bus`, then computed the unchanged core hash and full SHA-256 canonical-state digest. It preserved undefined properties, keys, numbers, array order and object shape. Gameplay execution and the original baseline were unchanged. The temporary probe was removed. All **12/12** cases matched with `--strict-full`; log: `/private/tmp/r17-rename-proof.log`.

| Level | Tier | Input | Samples | Result after reversing only names |
|---|---|---|---:|---|
| L1 | high | empty | 16 | identical (already identical without reversal) |
| L1 | high | complete | 57 | identical |
| L1 | high | retry | 65 | identical |
| L1 | low | empty | 16 | identical (already identical without reversal) |
| L1 | low | complete | 57 | identical |
| L1 | low | retry | 65 | identical |
| L4 | high | empty | 16 | identical |
| L4 | high | complete | 120 | identical |
| L4 | high | retry | 120 | identical |
| L4 | low | empty | 16 | identical |
| L4 | low | complete | 120 | identical |
| L4 | low | retry | 120 | identical |


Exactly ten changed cases were re-recorded in the separate authorized commit **`dcb2cc5b`**: L1 complete/retry on both tiers and all six L4 cases. The other 50 cases retain their hashes. Production replay output `/private/tmp/r17-approved-renames.json` equals the updated baseline for all twelve L1/L4 cases. The per-case proof above establishes that only identifier strings changed at every sampled tick, in both core and full state.

Combined lane evidence covers **60/60** cases. The final combined-tree sequential halves remain an orchestrator check after merging audio and this lane; this report does not claim that later gate has run.

## Validation

- Final branch typecheck passed for both tsconfig.json and tsconfig.sim.json.
- Final branch architecture suite plus affected preset, credits and lint fixtures passed: **16 files, 60 tests** (`npx vitest run tests/shared/architecture tests/engine/campaign-preceding-entry.test.ts tests/shared/mission-id-lint.test.ts tests/engine/campaign-credits.test.ts`).
- Architecture plus save/preset tests passed: 15 files, 63 tests before the final declaration/fixture additions. The added declared-entry/seam tests pass 8/8; credits pass 5/5; mission-id lint fixtures pass 4/4; shared and level generic/union read fixture file passes 11/11.
- Full remote engine/shared suite completed in 1278 seconds: 70 files / 370 tests passed; 16 files / 19 tests failed. Sixteen failures were timeouts, two were fixture expectations introduced by this lane, and one was a missing flamingo skin asset.
- Both fixture issues are fixed and pass locally: the isolated ESLint project now copies the root-list dependency, and credits require the neutral confirmation ID.
- All thirteen files with remote timeout failures passed isolated local runs, one file at a time with `--maxWorkers=1`: **65 tests**, no timeout increases. Logs: `/private/tmp/r17-isolated/0.log` through `12.log`. This includes L4 outside-wire routing with its existing 300-second timeout.
- `assets/inf.flamingo/model.skin.glb` is absent locally as well as remotely. It is an asset prerequisite outside this lane, so a fully green remote common gate remains unproven.
- Lint and ratchet still report the twelve known l1arc findings in shared audio, owned by r17-audio. Targeted lint of the declared-entry implementation and validator passes. The orchestrator instructed audio to merge first, then this lane, followed by the combined gate.

## Browser QA needed

The orchestrator owns the pre-merge Scene Lab loads. Run `npm run scene -- specs/scenes/qa-l4-gate-convoy.json specs/scenes/catalog/l6-station-portal.json specs/scenes/qa-l8-boss-night.json specs/scenes/catalog/qa-l9-fork-dry.json specs/scenes/qa-l10-mega-arrival.json`. No dedicated L7 scene fixture was found. Run `npm run test:smoke` with an available browser listener. Audio listening for L1/L2 is owned by r17-audio. All browser automation must remain headless.

## Commits and remaining gate

Implementation starts at `6ffaa343`; declaration preservation is `643b49c5`, rename proof `f26437e7`, separate baseline update `dcb2cc5b`, and numeric catalogue convention `59f7c324`. Subsequent report commits contain the consolidated evidence. The terrain builder is a tracked rename and the obsolete lighting JSON is a tracked deletion.

The earlier sandbox Git-write blocker was resolved; work and report are committed. The objective remains active until the orchestrator's audio-first merge, missing asset prerequisite, browser checks and final combined common gate are complete. No exemption or timeout increase substitutes for that gate.
