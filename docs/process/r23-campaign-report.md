# R23 campaign lane report

## Scope and implementation

- **R23-1 / m1:** Added `enterLevel(save, ownId)` and `completeThrough(save, ownId)` to `Campaign.ts`; presets, the L9 lab fixture and L9 crossing completion now use those boundaries. Shared completion/unlock predicates and save-record helpers replace position arithmetic in L6–L10 level folders. Removed the recursive predecessor/successor position types and per-ID `LevelNumber` tag. `CampaignOrder` omits `indexOf`, `findIndex`, `lastIndexOf` and `slice`; level folders also cannot read its indexes, `length`, `levelIds` or `levelPackages`.
- **R23-1 guard:** Moved identity checks into named modules under `tools/lint/level/`: shared numeric identity, level-folder position, and branded-number erasure. The owner position is derived once from the registry tuple. The guards fail closed without TypeScript type information. Arithmetic on `LevelNumber`, widening into plain `number`, numeric conversion and assertions to `LevelNumber` are rejected outside the level contract/registry. JS save-position reads are rejected. The in-memory architecture fixtures cover the review's arithmetic, widening, order-index, content, shared-source, tool and helper probes; no files are written into `src/`.
- **m7 / m11:** The source/content and folder rules are separate from the shared numeric identity module. `src/content` is explicitly in scope. `LevelNumber` arithmetic in shared code now uses campaign boundary functions.
- **R23-2 / m12:** Declared `finaleContribution` in `seams.ts` with supplier L9 and reader L10. `finaleRoster(save, reader)` obtains it with `declaredSupplier`; the scanner now checks `Campaign.ts` and has a fixture for the first-wins `.find` regression. Shared comments describe the crossing/finale relationship without level names.
- **m2:** Removed redundant `isLevelId` conditionals at the typed `levelPackage` call sites in `Campaign.ts` only.
- **m8:** `declaredCampaignEntry(name)` reads `sourceLevel` from the runtime-reachable seams catalogue; callers pass only the entry name.
- **m9:** Folded armed and rewarded presets into one pickup fold with pickup timing; the armed rack uses the folded pickup value.

The R23-1 level-folder rule catches all `LevelNumber` expressions other than the folder's own `levelNumber(ownId)` boundary, and blocks reading campaign order. The shared type-aware rule catches branded arithmetic and widening; TypeScript catches invalid branded arguments. Assertions to `LevelId` are also rejected by the rule. The protected production call sites remain in the hygiene lane; integrating its commit is required to clear those diagnostics. The destruction rollout helper now validates its input with `isLevelId`.

## Validation

- `npx tsc --noEmit -p tsconfig.json` — pass.
- `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run lint` — initially passed with 0 errors (118 existing warnings); after enforcing the required `LevelId` assertion ban, the protected m3 sites require hygiene integration. No assertion exemption was added.
- `node --import tsx tools/qa/lint-ratchet.ts` — passed before enabling the `LevelId` assertion ban; final run pending hygiene integration.
- `npx vitest run tests/shared/architecture` — pass, 13 files / 75 tests.
- `tests/engine/save-progression.test.ts`, `campaign-credits.test.ts`, and `campaign-preceding-entry.test.ts` — pass, 32 tests.
- Fingerprints, run sequentially against the unchanged fixture: L1–L5 **30/30 identical**; L6–L10 **30/30 identical**. Total **60/60**.
- `npx vitest run tests --testNamePattern "save|campaign|handover|replay"` — 40 passed; the command also selected the known nightly L10 campaign preflight, which failed on existing authored collider overlaps at `cure-route-25 → cure-route-26` and `cure-route-40 → cure-route-43`.
- Remote common gate uses `sh tools/remote/run.sh "$PWD" --env NODE_OPTIONS=--max-old-space-size=4096 -- npx vitest run tests/engine tests/shared --maxWorkers=2`. A runner became available on continuation; the suite is running.
- Browser QA was not run. Needed commands: `npm run test:smoke`; `npm run scene -- specs/scenes/catalog/qa-l9-handover-floor.json`; `npm run scene -- specs/scenes/qa-l10-mega-arrival.json`.

## Repository state

`HEAD` and `origin/main` were the same commit (`2a24a829`) when the lane resumed. `git fetch origin` and `git merge origin/main` succeeded (already up to date) with the restored Git permissions. Hygiene commit `d8369a42` contains the protected assertion-site fixes; this lane has requested its integration into main before the final common gate. No protected files were edited here.

## Boundary enforcement

The brand-dropping operations checked are binary numeric arithmetic, unary numeric arithmetic and updates, widening into an unbranded numeric contextual/assignment/parameter/return type, numeric conversion, numeric instance methods and assertions. TypeScript rejects raw numeric inputs to branded APIs; lint rejects erasure while the source type is still branded. The campaign-order index/search/slice methods are omitted from its public type, and lint rejects order indexes and length. JS save-position property reads fail even when their receiver has type `any`. Content cannot call APIs that produce campaign positions.

The shared boundary functions implement the same generic save rules for any registered own ID; they introduce no one-level policy flag or offset. `finaleContribution` is a declared campaign handover with an explicit supplier and reader. The campaign-entry source is taken from its existing declared handover catalogue. No gameplay body was moved to a new owner; the lint implementation was extracted and corrected in place.
