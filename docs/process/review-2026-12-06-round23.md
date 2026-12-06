# Review round 23 (Opus, read-only, main f1430da6, 2026-12-06)

Scope: src (sim, levels, progression, missions, render/ui/audio call sites), tools (level folders, shared `.ts`/`.mjs`,
carried-save producer), tests/helpers/architecture, the guard suite, the catalogues (seams.ts, campaignEntries.json),
eslint.config.js, tsconfig.lint-js.json. Lanes since round 22: r22-registry (52c28bbc, merge 24a20ab8) and r22-types
(9e378996, bd381b14, 73a4588f, 5b143d28, 1e2c247f; merge f1430da6). Not re-reported: guard runtime, L4 outside-wire time,
runner slowness, R14-m8, WebM TrackUID, look:capture reference image, the listed QA/game failures.

Method: `git diff -M cdf93c98..HEAD` (125 files; one rename) read for src, the guards and the moved tool. Both lane reports
read. Every R22 site re-checked by file and line. **Lint probes** (ESLint API `lintText` from /tmp/r23, in-memory text on
allow-listed virtual paths or existing files; nothing written to the repo; per-case minimal imports): 68 shapes in
src/levels/L9, tools/qa/acceptance/levels/L7, shared src/sim, src/render, src/content, tools `.ts` and `.mjs`, and
tests/helpers. **Behaviour check** of the preset rewrite by reading `rewardedRun`/`armedRun` (cdf93c98) against
`rewardedRunBefore`/`armedRunBefore` and the `directHandover` catalogue. **Move check**: rename diff of carried-save.ts and
grep for its old path. Architecture tests were not re-run (the lane reports five green runs; the probes above cover the
questions).

Verdict: **3 MAJOR findings** (R23-1, R23-2, R23-3) and 12 minor. The brand closes *passing* a raw number or foreign id
(TS2345), and the presets are now owner-relative with identical behaviour. The lint residual still recognises
level-position arithmetic by constant folding. Any arithmetic on a `LevelNumber`, any widening (`Number()`, `as number`, a
`number` annotation) and `levelIds.indexOf` erase the brand, and the result passes in level folders, shared src, tools and
helpers (R23-1). R22-2 is fixed for `readingLevels` members, but a second L9→L10 cross-level read still uses a first-wins
`.find` in Campaign.ts, which the scanner still excludes (R23-2). The carried-save move kept an identical body but left the
L7 acceptance row pointing at the deleted file (R23-3).

## Status of round-22 findings

| # | Status | Evidence on f1430da6 |
|---|---|---|
| R22-1.1 type the concept | FIXED | level.ts:43-103 `LevelNumber<Id>`, `CampaignOrder<T>`. Campaign.ts:43-44,72,74 save fields, `rackSize(level: LevelNumber)` :124, `offer(…, level: LevelNumber)` :155, `levelAt<Position extends LevelNumber>` level.ts:77 |
| R22-1.2 one rule by type | PARTLY | eslint.config.js:345-597. Compiler covers arguments. Comparisons use `progress()` (:415: type is LevelNumber) against `constant()` (:393: literal folding). Arithmetic results, widened values and order indexes are neither, so they pass (R23-1) |
| R22-1.3 fail closed without types | FIXED | :351 reports when `program` is missing. tsconfig.lint-js.json puts `tools/**/*.{js,mjs}` into a typed project. Probe: `levelAt(5)` and `levelIds[4]` in quality-switch.mjs are flagged. Untyped `any` values still pass (R23-1) |
| R22-1.4 presets | FIXED | L4/L7/L8 preset.ts use `rewardedRunBefore`/`armedRunBefore`. L2 `campaign.optionalPickup` (L2/index.ts:97, seams.ts:279). Behaviour is identical: the pickup comes before L2's rewards, as `axeBefore = 2` did. L6 and L7 are `directHandover` (seams.ts:289), so the new loop sets the same 6/7 and 7/8 boundaries that `armedRun(5)` plus the preset lines produced |
| R22-1.5 fixtures | FIXED | level-no-self-id.test.ts in-memory programs. Every R22 shape is present |
| R22-2.1 `declaredSupplier` | FIXED | levelRegistry.ts:40-48. prepareLevelLayouts.ts:13 |
| R22-2.2 scanner by symbol | PARTLY | levelSeamSurfaceScanner.ts:176-206 resolves `LevelPackage` members that declare `readingLevels` (property, element and binding forms). `every` capture check :267-277. The Campaign.ts exclusion stays (:250) with a comment that is not true for `finaleContribution` (R23-2) |
| R22-2.3 fixtures | FIXED | twelve forms reported in shared src, Campaign, TS/JS tools and helpers (lane report). Not re-probed |
| m1 temp files in src | FIXED | level-no-self-id.test.ts writes nothing. Injected declarations are visible |
| m2 README | FIXED | src/levels/README.md:3-8 and :16 |
| m3 level counts in tests | FIXED | campaign.test.ts:6, content-invariants.test.ts:373, contract.test.ts:489 and sim-seams.test.ts:39-40 use `levelIds`/`lastLevelNumber`. The rule covers `tests/**` except fixtures |
| m4 duplicate L7 throw | FIXED (new gap, m4 below) | L7/hooks.ts:16-18 |
| m5 one-member contract | FIXED | sim-seams.test.ts:267 iterates every member with `readingLevels` |
| m6 regex surgery | FIXED | gen-scenes.mjs:4 `export function scenes()`, CLI guard :200 |
| m7 seams header | FIXED | seams.ts:9 |
| m8 untyped mission ids | FIXED (caveat m3) | missions/types.ts:67-73 `MissionDef<Id = LevelId>`, `SandboxMissionId` |

**Syntax-dodge and move check (task 1, `git log cdf93c98..HEAD`).** No `eslint-disable`, `@ts-ignore` or
`@ts-expect-error` was added. Two new `as unknown as` casts are type plumbing (levelRegistry.ts:30 and the test
double). Rewrites that look like dodges are type-driven. `Math.max(9, c)` → `c > levelNumber('L9') ? c : …`
(L9/crossingHandover.ts:70) and `Math.max(…, Math.min(last, n + 1))` → `nextLevelNumber(n)` (carryover.ts:34) are there
because `Math.max` returns plain `number`. Both produce the same values. The one move, `tools/qa/acceptance/levels/L6/carried-save.ts` →
`tools/qa/carried-save.ts`, keeps the simulation/save loop **identical**. The rename diff changes only imports, the argv
setup and the `method` text. The direction is defensible: it is a three-level chain producer, not L6 logic. The move is
incomplete, though (R23-3).

**Orchestrator notes.**
1. **Is "another level by number/offset" closed by the compiler? No. The compiler closes the arguments, and lint still
   enumerates comparisons.** The compiler rejects raw numbers, imported constants, arithmetic and foreign ids as
   arguments. A `LevelNumber` stays branded only until the first `+`/`-`, `Number()`, `valueOf()`, `as number`, a `number`
   annotation or `levelIds.indexOf`. After that, the value is a plain number, which lint folds only when it is literal.
   Probes are listed under R23-1.
2. **Is the type machinery proportionate? The brands are. The tags and the rule are not.** `LevelId` as a literal union,
   `LevelNumber` as a brand and `CampaignOrder` as a brand are small and readable. Several parts exist only so that level folders can
   do arithmetic on positions:
   - the recursive `PreviousPosition`/`NextPosition` (level.ts:53-61);
   - the per-id tag `LevelNumber<Id>`;
   - the rule's `position()`/`input()`/`ordered()` data-flow tracking (eslint.config.js:478-534, 365-379);
   - the 26 copies of `levelPackage(isLevelId(x) ? x : undefined)` (m2).

   That arithmetic lives in exactly six stanzas (m1). A simpler equivalent: give the shared campaign code
   `enterLevel(save, ownId)` and `completeLevel(save, ownId)` boundary helpers. Then level folders hold no `LevelNumber`
   except `levelNumber(ownId)`, and the level-folder rule becomes one check: "a LevelNumber/LevelId expression whose type
   is not the owner's". `LevelNumber` can then drop the `Id` parameter and both recursive types. One 250-line
   `create()` with 15 nested type-tracing helpers inside a 1594-line config is not something an agent can extend (m7).
3. **L7 bivariance hole: confirmed, minor (m4).** `prepare?(…)` is method syntax (layoutGeometryStrategy.ts:21), so
   L7's narrower `context: LayoutReaderContext` (L7/hooks.ts:16) compiles. If L7 left `readingLevels`, it would get
   `{ carry }` and fail inside `levelSevenLayouts` without a named error. sim-seams.test.ts:267-282 (discovered readers
   equal declared readers) catches that drift today. The type does not.
4. **Guard cost: yes, it is now a maintainability issue (m6).** `registryConsumerProgram` (levelSeamSurfaceScanner.ts:164-175)
   builds a second whole-repo program (tsconfig.json: src+tests+tools, `allowJs`) next to the cached `architectureProgram`.
   sim-seams.test.ts:82 builds a third. Typed ESLint builds two more projects. One shared, cached program
   factory would remove the duplicate type graphs. Runtime itself is a known minor.
5. **`declaredSupplier` for every level with a geometry hook: low risk, dismissed as a finding (m5).** Only
   src/levels/install.ts and one test call `registerLevels`. A non-reader still fails when the global supplier invariant
   is broken, because the reader check (levelRegistry.ts:46) runs after the count check (:43).
6. **carried-save "identical body": verified.** The path references were not updated (R23-3).

## Major findings

### R23-1 Level-position brands are erased by arithmetic, widening and order indexes; the residual rule still folds constants

**Probes (all lint clean on f1430da6; tsc accepts them because comparisons of `number` are legal):**
- **Level folder** (src/levels/L9): `s.completedLevels >= levelNumber('L9') - 4` (means "has finished L5"),
  `s.completedLevels > levelNumber('L9') + 3`, `Number(s.completedLevels) >= 5`, `(s.completedLevels as number) >= 5`,
  `const n: number = s.completedLevels; n >= 5`, `s.completedLevels.valueOf() >= 5`, `levelIds.indexOf('L9') - 4`,
  `Object.values(s.results ?? {})[4]`. In tools/qa/acceptance/levels/L7: `s.completedLevels >= levelNumber('L7') + 3`
  and the `: number` widening.
- **Shared src** (src/sim, src/render/assets/prefetch.ts): `levelIds.indexOf(id) >= 6`, `levelIds.indexOf(id) + 1 === 7`,
  `levelIds.findIndex(x => x === id) > 5`, `levelIds.slice(0, 4).includes(id)`, `s.completedLevels >= lastLevelNumber - 3`,
  `const n: number = levelNumber(id); n > 6`, `Number(levelNumber(id)) === 7`, `(levelNumber(id) as number) > 6`,
  `const seven = 7 as LevelNumber; levelAt(seven)`, `[...id][1] === '5'`.
- **tools `.ts`** (tools/qa/ab.ts) and **tests/helpers** (architectureSupport.ts): `levelIds.indexOf(id) >= 6`,
  `: number` widening. **tools `.mjs`**: `(s) => s.completedLevels >= 4` and `Number(levelNumber(id)) > 6` (untyped `any`).
- **src/content** is outside the rule: `s.completedLevels >= 4` and `levelAt(levelNumber('L4'))` pass in compositions.ts.

`levelIds.indexOf(id) >= 6` is the most natural way to write "after L6". level.ts:65/70/74 uses `indexOf` itself. No
live code uses these shapes yet. The arithmetic that does exist is legitimate: Campaign.ts:227, carryover.ts:15/27,
Save.ts:365. The type does not protect it, though. The rule (eslint.config.js:415-416) recognises a progress operand only by
type and a forbidden value only by `constant()` folding. This is the R22 pattern again: the enumeration moved from spellings to "which expressions keep the brand".

**Fix (Sonnet; level.ts + Campaign + eslint; 60/60 fingerprints identical):**
1. **Make level folders number-free.** Add `enterLevel(save, ownId)` (completed = predecessor, unlocked = own) and
   `completeThrough(save, ownId)` (the max-and-unlock-next stanza) in Campaign.ts. Replace the six stanzas (m1). Then drop
   the `Id` parameter of `LevelNumber`, `PreviousPosition`/`NextPosition` and the rule's `position()`/`input()` tracking.
   In level folders, report any `LevelNumber`-typed expression other than `levelNumber(ownId)` and any read of `levelIds`,
   `levelPackages` or `CampaignOrder`.
2. **Report brand erasure outside level.ts/levelRegistry.ts.** Report any `LevelNumber` operand of an arithmetic operator,
   any `LevelNumber` expression whose contextual or target type is a non-branded `number`, and any type assertion to
   `LevelNumber`/`LevelId`. That covers annotations, `Number()`, `as number`, parameters and `Math.*`. Rewrite the few live
   arithmetic sites with `nextLevelNumber`. This is a closed set of TypeScript erasure operations, not a list of spellings.
3. **Order indexes.** Type `CampaignOrder`'s `indexOf`/`findIndex`/`lastIndexOf` to return `LevelNumber`-like positions,
   or omit them from the type (`Omit<readonly T[], …>`) and use `levelNumber`/`nextLevel`. Treat `slice`/`length` the same
   way.
4. **JS and content.** In `.mjs`/`.js`, an `any`-typed property read named like a `CampaignSave` position field is
   reported, or tools that touch saves move to `.ts`. Add src/content to the rule, or ban `sim/progression` imports there.
5. A fixture for every probe above, in each location.

**Lane:** R23-1 (Sonnet). Fold m1, m2, m3, m7 and m11 into it. Merge before R23-2, because both touch Campaign.ts.

### R23-2 L9→L10 `finaleContribution` is a second cross-level supplier mechanism, picked by first-wins `.find` in an excluded file

- Campaign.ts:374-377: `finaleRoster` does `levelPackages().find(pkg => pkg.campaign.finaleContribution)?.campaign.finaleContribution?.(save)`,
  under the doc comment "L9's crossing contribution wins". level.ts:356 says "the first package declaring one wins".
  Readers: L10/LevelTenEpilogue.ts:57, L10/LevelTenStory.ts:27 and L10/views/LevelTenEndingView.ts:435.
- This is the same concept as `aftermathLayout`: one level supplies data that another level reads. The aftermath route goes
  through `declaredSupplier` (exactly one supplier, declared readers only, runtime-enforced). This route is first-match,
  with no declared reader (seams.ts:276 has `levels: [9]` and no `readingLevels`).
- The guard cannot see it. The singleton scan only covers `packageMembers` that declare `readingLevels`
  (levelSeamSurfaceScanner.ts:178-181). The first-match scan still skips Campaign.ts (:250), with the comment
  "Campaign performs ordinary non-singleton policy searches". That comment is false for this member.
- This is the R21-1 defect class on a second member. An agent adding a second contributor gets silent first-wins.
  An agent adding the next single-supplier seam has two patterns to copy.

**Fix (Sonnet; levelRegistry + Campaign + scanner + seams):**
1. Generalise `declaredSupplier` to campaign members (or a `(section, member)` key). Declare `finaleContribution`
   `readingLevels: [10]`. `finaleRoster(save, reader: LevelId)` resolves through it, and the L10 callers pass `'L10'`.
2. The scanner treats a member as single-supplier when it declares `readingLevels`, in either section. Remove the Campaign.ts
   exclusion, or limit it to the named fold functions (`rewardLevels`, `rewardedRunBefore`) by symbol.
3. Remove the level names from the shared comments (Campaign.ts:374, level.ts:356).

**Lane:** R23-2 (Sonnet). Take m4, m5, m6, m8 and m12. Merge after R23-1.

### R23-3 The carried-save move left the L7 acceptance proof pointing at the deleted producer

- tools/qa/acceptance/carriedSaveArtifact.ts:10 still returns `producerTool: tools/qa/acceptance/levels/${producer}/carried-save.ts`.
  L7/rows.ts:120 hashes it: `producer.toolSha256 === sha(carriedSave.producerTool)` with `readFileSync`. The file is now
  tools/qa/carried-save.ts. As soon as an L7-arrival receipt exists (`existsSync(proofPath)`, :86), evaluating L7-02
  throws ENOENT. Even with a guarded read, the hash could never match, so L7-02 can never PASS. Under the PO rule, a PROD
  deploy needs every acceptance row PASS.
- The generalised producer takes three arbitrary ids (carried-save.ts:12-14) with no adjacency check. `consumer` only
  labels the provenance, and the old order derivation (`precedingCampaignLevel`/`followingCampaignLevel`) is gone. So
  `L2 L9 L4` produces an "L9" artifact without complaint.
- No test checks that the paths returned by `carriedSaveArtifactFor` exist.

**Fix (Haiku 5.5 or Sonnet, small):** point `producerTool` at tools/qa/carried-save.ts (one exported constant shared by
both files). Take one argument, the consumer, and derive the source and through-level with `previousLevel`, so
adjacency holds by construction. Add a unit test that every `carriedSaveArtifactFor(id)` tool path exists. Regenerate the
L6 provenance (toolSha256 changed) in the next QA round.

**Lane:** R23-3. It can run in parallel with R23-1 (different files) and merge first.

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| m1 | The entry-boundary stanza is copied six times, two of them dead | `completedLevels = previousLevelNumber(levelNumber(own)); unlockedLevel = levelNumber(own)` in L7/preset.ts:9-10, L8/preset.ts:8-9, L9/preset.ts:9-10, L9/labFixtures.ts:32-33, L10/preset.ts:12-13, plus the completion stanza in L9/crossingHandover.ts:70-71. In L7/L8 the lines repeat what `armedRunBefore` already set (L6/L7 `directHandover`). The same boundaries are still written as literals elsewhere (L9/handoverSave.ts:13 `>= 9`, L8/transport.ts:8 `< 7`, L9/save.ts:95 `unlockedLevel: 10`) | `enterLevel`/`completeThrough` (R23-1 step 1). One spelling |
| m2 | 26 copies of `levelPackage(isLevelId(x) ? x : undefined)` | Game.ts:268/413/671, SimWorld.ts:147/177/429, AudioService.ts:189/587/594, Onboarding.ts:166/182, Campaign.ts:107/226/286/359 … The Campaign sites already take `level: LevelId`, so the check is redundant there. `levelPackage` narrowed its parameter, and every caller now repeats the check the function used to do | Keep `levelPackageOf(id: string \| null \| undefined)` for scenario ids and the generic one for typed ids. Remove the redundant checks |
| m3 | `as LevelId` on unvalidated strings | 20 sites, e.g. SimWorld.ts:433, assembleLevel.ts:27, Game.ts:771-772, tools/diag/cli.ts:33, tools/qa/visual-p1-bounds.ts:15, tools/qa/ab.ts:302-323, tools/playtest/seed.ts:20/36. That contradicts "arbitrary strings cannot enter registry lookups" (r22-types report) | Parse with `isLevelId` at the CLI/env/composition boundary. The assertion ban comes with R23-1 step 2 |
| m4 | Method bivariance lets L7 require `aftermathLayout` | layoutGeometryStrategy.ts:21 `prepare?(…)` vs L7/hooks.ts:16. `LayoutReaderContext` (:14-17) restates the context shape | Declare `prepare` as a property (`prepare?: (…) => …`) with `LayoutContext`, and add a separate `prepareWithAftermath?: (layouts, LayoutReaderContext) => …` chosen by `declaredSupplier`. `LayoutReaderContext = LayoutContext & { aftermathLayout }` |
| m5 | Supplier invariant checked before reader membership | levelRegistry.ts:43 throws for any level with a geometry hook before :46 decides that the level is not a reader | Check the reader first, or keep the order deliberately and say so in the doc comment |
| m6 | Guards build several whole-repo programs | levelSeamSurfaceScanner.ts:164-175 (tsconfig.json program with tests/tools/allowJs), sim-seams.test.ts:82, plus `architectureProgram`. Peak around 3.6 GB per worker | One cached program factory (architectureProgram with tools/tests and `allowJs` roots) shared by every scanner. A memory assertion in the gate |
| m7 | `no-shared-numeric-level-identity` is a god rule | eslint.config.js:345-597 is one `create()` with ~15 nested helpers. The owner position is computed twice, once from the folder digit (`Number(owner)`, :416) and once from the registry (`ownerPosition`, :478). eslint.config.js grew from 1495 to 1594 lines | Move the level identity rules to `tools/lint/level/*.js` modules with their own fixtures. After R23-1 step 1, one owner notion (the registry) |
| m8 | `declaredCampaignEntry` ignores its name at runtime | Campaign.ts:302 `_name` is unused. The source id is written twice (campaignEntries.json and the call argument), and only lint (:697) and sim-seams.test.ts:99-105 bind the two. levelRegistry.ts imports seams.ts at runtime, but the lane report says "Campaign runtime does not import the guard catalogue" | `declaredCampaignEntry(name)` reads `sourceLevel` from the catalogue (it is already runtime-reachable). Drop the second argument and its lint exemption |
| m9 | The preset fold is written twice | `armedRunBefore` (Campaign.ts:331-339) calls `rewardedRunBefore(entry, false)` and then repeats the optional-pickup loop. The two differ only in pickup timing. The rack literal still names `'weapon.fire-axe'`, though the pickup is now L2 data | One fold with a `pickupTiming` option. The armed rack takes the folded pickup |
| m10 | carried-save producer location vs consumer helper | Covered by R23-3. Listed so that the README/lessons line about generic chain producers names tools/qa/carried-save.ts | Lessons line with R23-3 |
| m11 | src/content outside the numeric identity rule | eslint.config.js block for `src/**/*.ts` ignores `src/content/**`. Probe: `s.completedLevels >= 4` passes in compositions.ts | R23-1 step 4 |
| m12 | Level names in shared comments | Campaign.ts:374 "L9's crossing contribution wins", level.ts:356 "L9-style finale contribution" | With R23-2 |

## Summary

MAJOR: **3**.
- **R23-1.** The brands close raw and foreign *arguments*. Arithmetic on a `LevelNumber`, widening and `levelIds.indexOf`
  erase the brand, and the residual rule still folds constants. `levelNumber('L9') - 4`, `levelIds.indexOf(id) >= 6`,
  `Number(x) > 6`, `as number` and `const seven = 7 as LevelNumber` pass in level folders, shared src, render, tools and
  helpers. Fix by making level folders number-free with `enterLevel`/`completeThrough`, reporting brand erasure as a closed
  set of TypeScript operations, and typing or hiding the order's index methods. That also removes the recursive position
  types.
- **R23-2.** `finaleContribution` (L9→L10) is a second cross-level supplier path, picked by first-wins `.find` in
  Campaign.ts. The scanner still excludes that file. Route it through `declaredSupplier` with declared readers.
- **R23-3.** The carried-save move kept an identical body, but `carriedSaveArtifact.producerTool` still names the deleted
  L6 file. The L7-02 acceptance row throws or can never PASS. The new producer accepts non-adjacent ids.

Minor: 12.

Suggested order: R23-3 first (small, independent, unblocks L7-02), then R23-1 (Sonnet; level.ts, Campaign.ts, eslint and
the six stanzas; 60/60 fingerprints), then R23-2 (Sonnet; levelRegistry, Campaign.ts, scanner, seams). Merge them one after
the other, because R23-1 and R23-2 both touch Campaign.ts.

What holds:
- The compiler now rejects raw numbers, imported constants, arithmetic results, computed namespace calls and foreign ids
  as level-position arguments. No API list remains.
- The presets are owner-relative. The behaviour matches cdf93c98, and the axe timing is L2 data.
- `declaredSupplier` is the single resolver for `readingLevels` members. The scanner resolves symbols across property,
  element and binding reads in src, tools and tests.
- All R22 minors are fixed. The guard tests no longer write into src.
- No syntax dodges in cdf93c98..HEAD. The one move keeps an identical body.
