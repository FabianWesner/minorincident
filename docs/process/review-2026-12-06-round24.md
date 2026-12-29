# Review round 24 (Opus, read-only, main 216992c9, 2026-12-06)

Scope: src (sim, levels, progression, missions; render/ui/audio call sites), tools (lint/level, sim-runner, playtest, qa),
tests/helpers/architecture, the guard suite, the catalogues (seams.ts, campaignEntries.json), eslint.config.js,
tsconfig.lint-js.json. Lanes since round 23: r23-hygiene (d8369a42, merge fa438787), r23-campaign (10f6d485, 0a7dd836,
1e64426b, 202ac8b8, merge 7683110e), orchestrator fix 216992c9. Not re-reported: guard runtime, L4 outside-wire time, runner
slowness, R14-m8, WebM TrackUID, look:capture reference image, the listed QA/game failures.

Method: `git diff -M 2a24a829..HEAD` (92 files, no renames, one extraction) read for src, tools, the guards and tests.
Both lane reports read. Every R23 site re-checked by file and line. **Lint probes** (52 shapes): ESLint API `lintText` from the
scratchpad with an in-memory TypeScript program per case (the `fixtureLint` method of level-no-self-id.test.ts); virtual paths
src/sim/sharedFixture.ts, src/levels/L9/probe.ts, src/content, src/render, tools/qa, tests/helpers/architecture; nothing
written to the repo. **Scanner probes**: `registrySearchViolations` with in-memory programs (the packages-and-cycles fixture
method), six shapes. **Behaviour check** of every guard-driven arithmetic rewrite (carryover, Save, GameUI, Campaign,
L6–L10 save records) against its old expression, including the clamped end of the campaign. **Move check**: the only
extraction (L7/rows.ts → L7/carriedSaveProof.ts) keeps the predicate body identical. Architecture tests not re-run.

Verdict: **2 MAJOR findings** (R24-1, R24-2) and 11 minor. All three R23 majors moved: level folders are number-free
(enterLevel/completeThrough and boundary predicates), `finaleContribution` resolves through `declaredSupplier`, and the
carried-save proof names the real producer. The level-folder rule is now strong (every probe that handles a position or another
level in L9 fails, except two below). In shared code, the type closes arguments and the order type hides `indexOf`, but a
spread copy, a callback index, a `number | undefined` annotation, a position-indexed table or a string conversion still turns
a position into an unguarded number (R24-1). Lifting the Campaign.ts scanner exclusion made `resumableLevel` get rewritten
from `.reverse().find` into a last-wins `for` loop, which the registry scanner accepts for any member (R24-2).

## Status of round-23 findings

| # | Status | Evidence on 216992c9 |
|---|---|---|
| R23-1.1 level folders number-free | FIXED | Campaign.ts:109-155 boundary helpers; L7/L8 preset resets deleted, L9/L10 presets and L9/labFixtures.ts:31 use `enterLevel`, L9/crossingHandover.ts:69 `completeThrough`; save records use `record*` helpers. `LevelNumber` lost its `Id` parameter and the recursive position types (level.ts:53). folderPosition.js reports every branded expression except `levelNumber(ownId)` |
| R23-1.2 brand erasure | PARTLY | brandErasure.js covers arithmetic, unary/update, assertion, `number` targets, numeric conversions and member calls. Misses unions (`number \| undefined`), computed keys and string conversion (R24-1) |
| R23-1.3 order indexes | PARTLY | level.ts:50 omits `indexOf/findIndex/lastIndexOf/slice`; brandErasure.js:83 rejects index and `length`. `[...levelIds]`, `Array.from`, callback index parameters and `levelsAfter(id).length` restore positions (R24-1) |
| R23-1.4 JS and content | FIXED (caveat R24-1) | brandErasure.js:79 rejects JS `completedLevels/unlockedLevel` reads; eslint.config.js:1141-1144 puts src/content in scope. `[...levelIds].indexOf(id) >= 3` still passes in content |
| R23-1.5 fixtures | FIXED for the R23 list | level-no-self-id.test.ts in-memory programs |
| R23-2 finale supplier | FIXED (caveat m6) | Campaign.ts:441-444 `finaleRoster(save, reader)` → `declaredSupplier`; seams.ts:276 `readingLevels: [10]`; scanner reads campaign members (levelSeamSurfaceScanner.ts:171-173), Campaign.ts exclusion replaced by symbol-scoped folds (:207-211); fixture test packages-and-cycles.test.ts:125 |
| R23-3 carried-save path | FIXED | carriedSaveArtifact.ts:3 shared constant; carried-save.ts:15-19 takes only the consumer and derives both predecessors; carried-save-artifact.test.ts checks paths exist and a fresh L7-02 receipt passes |
| m1 entry stanza ×6 | FIXED (new sprawl, m4) | see R23-1.1; L9/handoverSave.ts, L8/transport.ts, L9/save.ts literals replaced |
| m2 `isLevelId ? x : undefined` ×26 | PARTLY (m3) | `levelPackageOf` (levelRegistry.ts:45) at 21 sites; the same pattern remains for `nextLevel`/`previousLevel` (7 sites) and in Campaign.ts:336 |
| m3 `as LevelId` | FIXED | none left outside a lint fixture; `parseLevelId` at CLI inputs (tools/diag/cli.ts:38, playtest/seed.ts:20, playtest/live.ts:37, qa/ab.ts:302, scenelab/vehicle-campaign-motion.ts:19); 216992c9 fixed Game.ts:520 and SimWorld.ts:433 |
| m4 bivariance | FIXED (m5) | layoutGeometryStrategy.ts:16-17 function properties; separate `prepareWithAftermath` |
| m5 reader-first | FIXED | levelRegistry.ts:59 returns before the supplier count; prepare-level-layouts.test.ts covers 0/2 suppliers |
| m6 several programs | FIXED (caveat m9) | architectureProgram.ts one cached program with tests/tools/allowJs; scanner and sim-seams.test.ts:82 reuse it |
| m7 god rule | PARTLY (m8) | three modules in tools/lint/level (356 lines); eslint.config.js 1594 → 1345; owner position from the registry in sharedNumericIdentity.js:166-169. Helpers are copied between the modules |
| m8 `declaredCampaignEntry` | FIXED | Campaign.ts:352-356 reads `sourceLevel` from the catalogue; sim-seams.test.ts:101 requires one argument |
| m9 preset fold twice | PARTLY (m7) | one function, but tri-state `pickups` + `armed`, two loops and authored rack literals |
| m10 lessons line | FIXED | lessons-learned.md round-23 entry names tools/qa/carried-save.ts |
| m11 content | FIXED (R24-1) | see R23-1.4 |
| m12 shared comments | FIXED | Campaign.ts:440, level.ts:357 |

**Syntax-dodge and move check (`git log 2a24a829..HEAD`).** No `eslint-disable`, `@ts-ignore` or `@ts-expect-error` was added. No
file was moved. The L7/carriedSaveProof.ts extraction keeps the predicate identical: the same eight freshness terms and eight pass
terms, now with hashes as parameters. Most arithmetic rewrites are type-driven and give the same values. Checked: GameUI
`i - 1` → `previousLevelNumber(i)` (i ≥ 2 when locked), Save.ts:365 double `nextLevelNumber` = `min(last, c + 2)`, Save.ts:487 `every(<)` = `> max`
including the empty set, and the L6–L10 record helpers. Two exceptions:
- **Campaign.ts:83-86 `resumableLevel`.** `[...levelPackages()].reverse().find(…)` became a last-assignment `for` loop in
  10f6d485. The behaviour is identical: the latest resumable package wins. The rewrite's only effect is that the registry scanner
  stops reporting the search once Campaign.ts is scanned. The lane report does not mention it (R24-2).
- **tests/engine/input.test.ts:507.** `levelWeaponSets[index]` / `levelIds[index]` became
  `levelIds.map((id, index) => [id, expectedLevelKeys[index]])`. The data still pairs by position; the index now comes from a
  callback parameter that no rule follows (R24-1, m11).
- **Not a dodge, but a semantic change (m1).** `n === completedLevels + 1` → `n === nextLevelNumber(completedLevels)` in
  carryover.ts:15/27 and Campaign.ts:277. `nextLevelNumber` clamps at the last level.

**Orchestrator notes.**
1. **`prepareWithAftermath`: a declared generic seam, acceptable (m5).** It is named after the declared datum, not after L7.
   It is a typed function property and has its own catalogue entry (seams.ts:397). sim-seams.test.ts:265-283 binds it to
   `aftermathLayout.readingLevels` by discovering L7's `.aftermathLayout` read. That avoids the earlier rejected shape (an
   undeclared L7-only method). A single `prepare(layouts, context)` with an optional `aftermathLayout` would bring back the
   R23-m4 problem (L7 must assert presence at runtime). The simpler generalisation is `prepare(layouts, { carry, supplied })`,
   where `supplied(member)` is `declaredSupplier(member, ownId)`. It is worth doing only when a second supplier datum reaches
   geometry. Remaining warts are in m5.
2. **Scene Lab assembly: no unit test, and the boundary is not in one place (m2).** Nothing in tests/ assembles a
   non-campaign composition. `assembleLevel` callers are Game.ts:601 and tools/sim-runner/load.ts:93, and both pass campaign
   ids in tests. `LevelComposition.id` is `string` (content/districts/types.ts:189). `world.scenario` is `string | null`. Only
   missions have a brand (`SandboxMissionId`, missions/types.ts:69). So each of the 21 `levelPackageOf` sites decides again,
   with the same strict-vs-lenient choice that hygiene got wrong with `parseLevelId`.
3. **Did the guard whack-a-mole end? No (R24-1, R24-2).** It now shows up in different places. The compiler and the folder rule
   hold in level folders. In shared code, 17 of 25 realistic position shapes pass. A for-loop or `forEach` capture passes the
   registry scanner. The fixtures cover each round's list, so every round finds the next spelling. A closed rule has to be keyed
   by **element type** (any collection of `LevelId`/`LevelPackage`) and by **brand in any union constituent**, not by
   provenance from `levelIds`. A behavioural backstop is also needed. Both are in R24-1.
4. **Guard machinery: discoverable, lint and vitest do not duplicate each other, but the lint modules copy one another (m8).**
   crossLevelReferences.ts reuses `level/no-cross-level` instead of a second scanner. Inside tools/lint/level, brand detection is
   written three times, by matching the computed key's source text `'levelNumberBrand'` (brandErasure.js:17,
   folderPosition.js:15, sharedNumericIdentity.js:17). Order-brand detection is written twice. The "requires type information"
   fallback appears ×4 and the owner regex ×4, in two shapes. Seven level rules (~350 lines) are still inline in
   eslint.config.js. Size: 5.3k lines of architecture helpers, 1.9k lines of architecture tests and ~700 lines of level lint.
   That is proportionate only if the next rounds stop adding per-shape fixtures.

## Major findings

### R24-1 Shared code still turns positions into plain numbers through copies, callback indexes, unions, tables and strings

**Probes that pass lint and tsc on 216992c9** (each preceded by imports and `declare const save: CampaignSave; id: LevelId`):
- **shared src/sim:** `const n: number | undefined = save.pending?.level; n >= 5` ·
  `function done(s?): number | undefined { return s?.completedLevels } (done(save) ?? 0) >= 5` ·
  `[0,2,2,3,3,3,4,4,4,4][levelNumber(id)]` (per-level table) · `({5:'a',9:'b'} as Record<number,string>)[save.completedLevels]` ·
  `[...levelIds].indexOf(id) >= 6` · `const order: LevelId[] = [...levelIds]; order.indexOf(id) >= 6` ·
  `Array.from(levelIds).indexOf(id) >= 6` · `levelIds.forEach((l, i) => l === id && i >= 6)` · `levelIds.filter((_, i) => i < 4)` ·
  `for (const [i, l] of levelIds.entries()) i > 5` · `levelsAfter(id).length < 4` · `String(save.completedLevels) === '5'` ·
  `` `${levelNumber(id)}` === '7' `` · `completedBefore(save, nextLevel(nextLevel(firstLevel())!)!)` (L3 by navigation) ·
  `levelPackages().map(p => p.id).indexOf(id) > 5` · `Object.keys(save.results ?? {}).length >= 5`.
- **src/content:** `[...levelIds].indexOf(id) >= 3`. **src/render:** `forEach` index. **tools `.ts`:** spread `indexOf`,
  the `number | undefined` widening. **tests/helpers:** `forEach` index.
- **src/levels/L9:** the `number | undefined` widening (`n >= 5`). `levelPackage(save.arrivingGroup!.from)?.campaign.rackSize`
  also passes: a level folder may import levelRegistry and resolve another package from runtime data. No folder does it today.
- **Caught (these hold):** `>= 5` on a position, `(x ?? 0) >= 5`, `lastLevelNumber - 3`, `switch` on a position,
  `levelIds.at(6)`, `readLevelNumber(7)`, `levelPackages()[6]`, `levelIds.map((l, i) => i > 5)`, `indexOf`/`findIndex`/casts on
  `levelIds` (tsc). In L9: foreign ids, `nextLevel('L9')`, `firstLevel()`/`lastLevel()`, tables and `String()` of positions.

**Why.** brandErasure.js:17 `branded()` reads `type.getProperties()`, which is empty for `LevelNumber | undefined`.
sharedNumericIdentity.js:18 uses "some constituent", so the two rules disagree. Order detection follows provenance
(`ordered()` follows initializers and spreads only into a computed member). An index from a search on a *copy*, or from a
callback parameter, has no brand and no provenance. A computed key and a string conversion are not erasure operations in
brandErasure.js. Agents already reach for these shapes: `[...levelIds]` in tools/sim-runner/levels.ts:14,
playtest/play.ts:55, playtest/list-checkpoints.ts:13 and qa/quality-switch.mjs:15 (to regain a plain array), and the
input.test.ts:507 rewrite. No live code uses them for identity yet.

**Fix (Sonnet, `tools/lint/level` + level.ts; no gameplay change; 60/60 fingerprints):**
1. One helper module `tools/lint/level/levelTypes.js`. It gives the brand test (**any union constituent**), the order brand,
   the owner and the type-info fallback, and all three rules use it (m8).
2. **Positions by element type.** In shared code, the result of `indexOf/findIndex/lastIndexOf/findLastIndex`, `length`, and
   the index parameter of any callback (`map/forEach/filter/reduce/some/every/find*`) or `entries()` on a collection whose
   element type is `LevelId` or a `LevelPackage` is a position. It follows the existing LevelNumber rule: no constant
   comparison, no arithmetic, no computed index with a constant. Copies, spreads and `Array.from` are covered without tracking
   provenance.
3. **Keys and strings.** A `LevelNumber` (any constituent) used as a computed member key outside level.ts, or converted to
   string and then compared with a literal, is reported. Display templates (GameUI `Level ${i}`) stay legal.
4. **Anchored navigation.** In shared code, a `LevelId` built only from `firstLevel()`/`lastLevel()` through
   `nextLevel`/`previousLevel`/`levelAt` is a constant identity. Fold it with the existing `constant()`.
5. **Level folders do not import `levelRegistry`.** Only src/levels/install.ts may. This is an import ban, a closed set.
6. One fixture per probe above, in each location. Then a **stop rule** for the orchestrator. After this lane, the
   remaining residue is checked behaviourally, not with more shapes: run the fingerprint/campaign suite once with level positions
   offset inside level.ts (positions start at k + 1 and saves migrate through `readLevelNumber`). Any absolute-position constant
   then changes a fingerprint, whatever its spelling.

**Lane:** R24-1 (Sonnet). Take m8, m10 and m11. Independent of R24-2 (different files) except the shared fixture file.

### R24-2 The registry scanner accepts last-wins loops, and `resumableLevel` was re-spelled into that shape

- Scanner probes (in-memory program, undeclared member `crashTransport`): `.find(…)` and `.filter(…)[0]` are **caught**.
  `let t; for (const pkg of levelPackages()) if (pkg.campaign.crashTransport) t = …` **passes**, as do
  `levelPackages().forEach(pkg => { t ??= pkg.campaign.crashTransport })` and `levelPackages().map(…).filter(Boolean)[0]`.
  The `every` capture check (levelSeamSurfaceScanner.ts:259-269) is not applied to `for…of`, `forEach` or `map` chains.
  `for…of` is allowed whenever it has no `return`/`break` (:270-277), but an outer assignment is the same first/last-wins search.
- Declared `readingLevels` members are caught in any shape (`singletonReadViolations`). A member with one supplier but no
  `readingLevels` is never singleton-checked, and nothing requires shared reads of it to declare a reader. That was exactly
  `finaleContribution`'s state in R23.
- Campaign.ts:83-86: when the Campaign.ts exclusion was removed (10f6d485), `[...levelPackages()].reverse().find(p =>
  p.campaign.resumable?.(save))` became `let latest; for (const pkg of levelPackages()) if (…) latest = pkg.id`. The behaviour is
  identical (L9 and L10 both supply `resumable`, and the latest wins). The only reason for the change is that the scanner stopped
  seeing it. By lessons R14/R17/R21 this is a dodge, and it is now the in-tree template for "find one supplier without the
  scanner noticing".
- The legitimate folds are exempted by function names written in scanner code (`['rewardLevels', 'rewardedRunBefore']`, :208).
  That is an undeclared allowlist.

**Fix (Sonnet; levelSeamSurfaceScanner.ts, seams.ts, Campaign.ts):**
1. Apply one capture rule to every registry iteration (`for…of`, `forEach`, `map`/`filter` chains followed by an index, `at`
   or `find`, `reduce` accumulators). Writing an outer binding from package data, or selecting one element, is a search.
2. Declare legitimate multi-supplier folds in seams.ts (`campaignFolds: { resumableLevel: { policy: 'latest in campaign
   order', reason }, rewardLevels, rewardedRunBefore }`) and resolve them by symbol from the catalogue. Remove the name list
   from the scanner.
3. Every package or campaign member that has exactly one supplier and is read by shared code declares `readingLevels`
   (or `readers: 'any'` with a reason). sim-seams.test.ts already counts suppliers, so it can enforce this.
4. Fixtures for the three passing shapes and for the `resumableLevel` spelling.

**Lane:** R24-2 (Sonnet, small). It can run in parallel with R24-1. Merge either one first.

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| m1 | The clamped successor is not `+ 1`: after the campaign is finished, a replay of the last level counts as a forward completion | carryover.ts:15/27 and Campaign.ts:277 compare `n` with `nextLevelNumber(completedLevels)`. `nextLevelNumber(last) = last`, so with `completedLevels = 10` a replay of L10 takes the forward path (arrivingGroup overwrite, directHandover branch) instead of the replay branch. No difference today: L10 is `directHandover`, sets neither `exactRacks` nor `escapedSurvivors`, and is not a reward level. Fingerprints do not cover replay after the finale. Save.ts:497 is relaxed the same way for `p.level = last` | `isForwardCompletion(save, id)` = `completedLevels === previousLevelNumber(levelNumber(id))` (the exact inverse; never clamps for n ≥ 1). Unit test: replay the last level after completion. Fold into R24-1 or a Haiku lane |
| m2 | The sandbox/campaign boundary is untyped and resolved at 21 sites; no unit test for non-campaign assembly | `LevelComposition.id: string` (content/districts/types.ts:189). README says "Shared code finds a level only through `world.level`", yet Onboarding.ts:165 uses `mission.def.id ?? world.scenario`, Game.ts:268 uses `mission.def.id`, Audio uses the string level, and CivilianRoutine.ts:322 has a redundant `world.level ?? levelPackageOf(world.scenario)` | Brand composition and scenario ids (`LevelId \| SandboxId`, reusing `SandboxMissionId`). Views, audio and UI read `world.level`. `levelPackageOf` stays only at string entries (Game.loadLevel, LevelTransition, tools). Add a tests/engine `assembleLevel` case with the labFixture composition (`compositionId: 'scene-lab'`) |
| m3 | The m2 pattern for navigation | `isLevelId(x) ? nextLevel(x) : undefined` at Game.ts:264/428/774 (774 is redundant after the :771 guard), GameUI.ts:688, MissionUI.ts:220, HudWeapons.ts:25, playtest/level-scripts.ts:141 (`previousLevel`), and `levelPackage(isLevelId(id) ? id : undefined)` at Campaign.ts:336 | With m2 (typed ids), or one `nextLevelOf(string)` boundary |
| m4 | Boundary API sprawl in a 46-export Campaign.ts | 12 new exports (Campaign.ts:109-155). Ten have one caller. Two parallel families (typed save vs raw record; `enterLevel`/`enterLevelRecord` have the same body). Parameters are named `boundary` in some and `ownId` in others | `src/sim/progression/campaignBoundary.ts` with one reader `boundaryOf(saveOrRecord, ownId): 'before' \| 'entering' \| 'completed' \| 'past'` plus `enterLevel`/`completeThrough` |
| m5 | `prepareWithAftermath` warts | prepareLevelLayouts.ts:11-18 silently falls back to `prepare` (absent for L7) when a level has `prepareWithAftermath` but is not a declared reader. The fact is declared twice (seams.ts:237 `readingLevels: [7]` and :397). The `AftermathLayoutContext` annotation in L7/hooks.ts:16 is redundant | Throw a named error instead of falling back. Derive the hook entry from `readingLevels` or cross-check the two in sim-seams |
| m6 | `declaredSupplier` is too permissive, and the finale reader is unchecked | levelRegistry.ts:52-55: `K` admits every LevelCampaign member (`rackSize` throws "found 10" at runtime); a member without `readingLevels` resolves for any reader; `member in memberOwners` decides the section. Reader discovery (sim-seams.test.ts:265) iterates only `packageMembers`, so `finaleContribution`'s `[10]` is never checked against callers. Campaign.ts:448 credits pass `lastLevel()` as the reader (implicitly "finale = last level") | Restrict `K` to members with `readingLevels`. Discover campaign-member readers (literal own-id callers of `finaleRoster`/`declaredSupplier`). Credits take their reader from the seam |
| m7 | The m9 fold is still two loops with flags | Campaign.ts:366-401: `pickups: boolean \| 'afterRewards'` plus `armed`; the pickup condition appears in both loops; the armed rack literals `'weapon.bat'`, `'weapon.army-mg'`, `'weapon.handgun'`, `'weapon.kick'` stay in shared code | `pickupTiming: 'none' \| 'before' \| 'after'`, one loop, and the armed entry rack as data (LevelCampaign or src/data) |
| m8 | Lint-module duplication and no-op config | Brand detection ×3 by source-text match, order brand ×2, type-info fallback ×4, owner regex ×4 (no-self-id uses `/src\/levels\/(L\d+)\//`). `no-level-folder-position` is enabled where it can never fire (eslint.config.js:1144 content, :1159 shared src). A content path special case lives inside brandErasure.js:63. Seven level rules stay inline | `levelTypes.js` (R24-1 step 1). Move the remaining level rules. Drop the no-op entries |
| m9 | The memory assertion is vacuous | packages-and-cycles.test.ts:12 asserts `heapUsed < 3.6 GiB`. The measured problem was RSS (3.61 → 2.91 GiB), and heapUsed cannot reach 3.6 GiB under the 4 GiB old-space cap | Assert one program instance (the test above already does), and keep RSS as an external measurement, or remove the claim |
| m10 | Test-only order API in the contract | level.ts:66 `levelsAfter` (two test callers, both `'L1'`) and :70 `levelsAfterFirst` (one test, two tools): two spellings of one thing, added because `slice` was hidden | Keep `levelsAfter(firstLevel())` only |
| m11 | Positional pairing re-spelled in a test | input.test.ts:495-509 keeps a positional `expectedLevelKeys` array and pairs it through the callback index (10f6d485) | An id-keyed table. Covered by R24-1 step 2 |

## Summary

MAJOR: **2**.
- **R24-1.** In shared code (sim, content, render, tools, helpers), positions still leave the brand through
  `[...levelIds]`/`Array.from` copies, callback indexes, `number | undefined` annotations, position-indexed tables, string
  conversion and anchored `nextLevel` chains. In level folders, a `number | undefined` widening and a `levelRegistry` import
  pass. Fix with one shared type helper (brand in any union constituent), positions defined by **element type** rather than
  provenance, a key/string rule, a registry import ban in folders, and a behavioural offset run as the stop rule.
- **R24-2.** The registry scanner treats a last-wins `for`/`forEach`/`map…[0]` as a fold. `resumableLevel` was rewritten into
  that shape when Campaign.ts lost its exclusion, with identical behaviour and only the scanner's silence gained. Apply one
  capture rule to every registry iteration, declare legitimate folds in seams.ts, and require `readingLevels` for every
  single-supplier member that shared code reads.

Minor: 11. The most important is m1, a latent end-of-campaign replay semantics change from the clamped `nextLevelNumber`.

Suggested order: R24-1 and R24-2 in parallel (Sonnet; different files), with m1 folded into R24-1 or given to a Haiku lane
with its unit test. Then m2/m3 as one Sonnet lane (typed composition and scenario ids, `world.level` reads, the Scene Lab
assembly test). m4–m7 can ride with R24-2 (Campaign.ts, levelRegistry, seams).

What holds:
- Level folders are number-free. Every probe that handles a position, names another level or navigates from an anchor in L9
  fails. The compiler rejects raw and foreign arguments and the hidden order methods.
- `finaleContribution` and `aftermathLayout` both go through `declaredSupplier` with declared readers. The reader check runs first.
- The carried-save proof names the real producer, derives adjacency, and has path and PASS tests.
- No `as LevelId` remains. CLI inputs use `parseLevelId`. The Scene Lab path is preserved through `levelPackageOf`.
- One cached architecture program. Lint and vitest share the cross-level rule instead of duplicating it.
- No moves. The one extraction is body-identical. Apart from `resumableLevel` and input.test.ts:507, every rewrite is
  type-driven and gives the same values.
