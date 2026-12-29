# R23 campaign lane report

## Scope and implementation

- **R23-1 / m1:** Added `enterLevel(save, ownId)` and `completeThrough(save, ownId)` to `Campaign.ts`; presets, the L9 lab fixture and L9 crossing completion now use those boundaries; the redundant L7/L8 resets were deleted because the preset fold already establishes them. Shared completion/unlock predicates and save-record helpers replace position arithmetic in L6–L10 level folders. Removed the recursive predecessor/successor position types and per-ID `LevelNumber` tag. `CampaignOrder` omits `indexOf`, `findIndex`, `lastIndexOf` and `slice`; level folders also cannot read its indexes, `length`, `levelIds` or `levelPackages`.
- **R23-1 guard:** Moved identity checks into named modules under `tools/lint/level/`: shared numeric identity, level-folder position, and branded-number erasure. The owner position is derived once from the registry tuple. The guards fail closed without TypeScript type information. Arithmetic on `LevelNumber`, widening into plain `number`, numeric conversion and assertions to `LevelNumber` are rejected outside the level contract/registry. JS save-position reads are rejected. The in-memory architecture fixtures cover the review's arithmetic, widening, order-index, content, shared-source, tool and helper probes; no files are written into `src/`.
- **m7 / m11:** The source/content and folder rules are separate from the shared numeric identity module. `src/content` is explicitly in scope. `LevelNumber` arithmetic in shared code now uses campaign boundary functions.
- **R23-2 / m12:** Declared `finaleContribution` in `seams.ts` with supplier L9 and reader L10. `finaleRoster(save, reader)` obtains it with `declaredSupplier`; the scanner now checks `Campaign.ts` and has a fixture for the first-wins `.find` regression. Shared comments describe the crossing/finale relationship without level names.
- **m2:** Removed redundant `isLevelId` conditionals at the typed `levelPackage` call sites in `Campaign.ts` only.
- **m8:** `declaredCampaignEntry(name)` reads `sourceLevel` from the runtime-reachable seams catalogue; callers pass only the entry name.
- **m9:** Folded armed and rewarded presets into one pickup fold with pickup timing; the armed rack uses the folded pickup value.

The R23-1 level-folder rule catches all `LevelNumber` expressions other than the folder's own `levelNumber(ownId)` boundary, and blocks reading campaign order. The shared type-aware rule catches branded arithmetic and widening; TypeScript catches invalid branded arguments. Assertions to `LevelId` are also rejected by the rule. The hygiene lane has been merged from local main. The remaining protected assertions in Game and SimWorld have been reported for correction; they are the only remaining lint errors. The destruction rollout helper now validates its input with `isLevelId`.

## Validation

- `npx tsc --noEmit -p tsconfig.json` — pass.
- `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run lint` — after merging hygiene, two protected assertions remain at `Game.ts:520` and `SimWorld.ts:433`; all other errors are resolved. No assertion exemption was added.
- `npx tsx tools/qa/lint-ratchet.ts` — final run pending the same protected assertion fixes.
- `npx vitest run tests/shared/architecture` — 74 passed; the sole timeout in `runtime-field-owners` passed alone in 12 seconds without a budget increase. The pre-merge full suite passed 75/75. The extracted-rule temporary-project fixture also passes after copying the rule modules into its project.
- `npx vitest run --project default tests --testNamePattern "save|campaign|handover|replay"` — pass after the merge: 43 tests.
- `tests/engine/save-progression.test.ts`, `campaign-credits.test.ts`, and `campaign-preceding-entry.test.ts` — pass, 32 tests.
- Fingerprints, run sequentially against the unchanged fixture: L1–L5 **30/30 identical**; L6–L10 **30/30 identical**. Total **60/60**, repeated after the main merge. Baseline SHA-256: `c085b512ac157fe967309c6b7a176bfe83cb1335d15ed5af622a81a9470484af`.
- `npx vitest run tests --testNamePattern "save|campaign|handover|replay"` — 40 passed; the command also selected the known nightly L10 campaign preflight, which failed on existing authored collider overlaps at `cure-route-25 → cure-route-26` and `cure-route-40 → cure-route-43`.
- Remote common gate uses `sh tools/remote/run.sh "$PWD" --env NODE_OPTIONS=--max-old-space-size=4096 -- npx vitest run tests/engine tests/shared --maxWorkers=2`. The first run passed 426 tests and found the temporary-project fixture copy regression; that fixture was fixed and passes locally. The fresh merged full run passed 430 tests; its sole 30-second timeout in `runtime-field-owners` passed on the runner when retried alone with one worker and the unchanged budget. All 431 tests therefore have passing results.
- `E2E_PORT=4399 SMOKE_WORKERS=1 npm run test:smoke` — pass: six QA checks plus the public-build check, headless, within the original 240-second budget (215.8 seconds). The first run exposed hygiene’s strict parsing of `scene-lab` in assembly. Assembly now looks up an optional package and passes `pkg.id` only into campaign operations, preserving the sandbox path; the two previously failing GPU checks and all other smoke checks pass after the fix. Extra per-level Scene Lab visual review commands, if needed by the orchestrator: `npm run scene -- specs/scenes/catalog/qa-l9-handover-floor.json`; `npm run scene -- specs/scenes/qa-l10-mega-arrival.json`.

## Repository state

Local `main` (`fa438787`) was merged as `4b608454` at the user's direction. Conflicts preserve the generalized campaign supplier and hygiene's reader-first validation. The perimeter tool keeps hygiene's input parsing and removes its redundant alias assertion. Hygiene's new carried-save test uses `levelsAfterFirst()` because campaign order no longer exposes `slice`. The protected production files were changed only by the main merge.

The follow-up validates string inputs in generic tools with `isLevelId`, removes redundant assertions of already typed IDs, and rejects aliases of `LevelId` such as `RunnerLevel`. Invalid external IDs now fail at the input boundary; valid invocations retain the same data and simulation path.

## Boundary enforcement

The brand-dropping operations checked are binary numeric arithmetic, unary numeric arithmetic and updates, widening into an unbranded numeric contextual/assignment/parameter/return type, numeric conversion, numeric instance methods and assertions. TypeScript rejects raw numeric inputs to branded APIs; lint rejects erasure while the source type is still branded. The campaign-order index/search/slice methods are omitted from its public type, and lint rejects order indexes and length. JS save-position property reads fail even when their receiver has type `any`. Content cannot call APIs that produce campaign positions.

The shared boundary functions implement the same generic save rules for any registered own ID; they introduce no one-level policy flag or offset. `finaleContribution` is a declared campaign handover with an explicit supplier and reader. The campaign-entry source is taken from its existing declared handover catalogue. No gameplay body was moved to a new owner; the lint implementation was extracted and corrected in place.

## Remaining integration permission

The common gate is not fully green yet: the original lane instructions explicitly prohibit editing the two remaining Game/SimWorld assertion sites. A concrete fix is prepared at `/private/tmp/r23-protected-site-fixes.patch`: guard the prepared-level rack call with `isLevelId`, and prepare registered composition layouts using `pkg.id` while retaining ordinary sandbox layouts when there is no package. The patch also removes the now-unused Game type import. The complete project was typechecked with an in-memory overlay of the two proposed files (zero diagnostics), and both proposed files were linted against that overlay (zero errors). The files on disk were not edited by this validation. This preserves the `scene-lab` path proven by smoke. Applying these changes requires authorization to edit the protected sites, or a follow-up commit on local main to merge. Lint and its ratchet then need their final rerun. No check processes remain running.
