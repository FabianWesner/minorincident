# Review round 14 (Opus, read-only, main 0673d059, 2026-12-05)

Scope: src (sim, view, src/debug), tools/playtest, tools/qa (level coupling only), the split guard suite
(tests/shared/architecture/*.test.ts, tests/helpers/*), the three catalogues, eslint.config.js. Lanes since round 13:
r13-guard, r13-tools, r13-hooks, r13-minors, plus orchestrator commit 307ff33a. Not re-reported: guard runtime, L4
outside-wire time, runner slowness, L8 APC "Transport doorway unavailable", L2 tour qa:ab timeout.

Method: re-check of every R13 site by name and line; read of the r13 diffs in src (b745ba0d..0673d059, 163 files),
especially ebd0f293 (the guard lane's restructuring of shared code); read of levelOwnedReads.ts,
levelFieldDeclarations.ts, runtime-field-owners.test.ts, the no-level-identity rule and the lint blocks for tools and
src/debug; grep of shared src for level imports and level-named members; grep of tools outside
tools/qa/acceptance/levels/LN for level-service imports; grep of survivor-roster derivations across src/levels.
`npx vitest run tests/shared/architecture` on 0673d059: **10 files, 30/30 green** (26 s).
**Throwaway probes** (scratchpad only, nothing in the repo): (1) `sharedLevelReads()` on a fixture with an
L10-augmented `Actor.mega` and 22 more read/copy/write shapes; (2) `eslint --stdin` with a src/sim filename for
level-named method signatures, a template-literal key and lowercase computed keys.

Verdict: **3 MAJOR findings** (R14-1, R14-2, R14-3) and 8 minor. Round 13: R13-1 FIXED (shapes), but the copy rule it
added is miscalibrated → R14-1; R13-2 FIXED; R13-3 FIXED (shared side) with a roster residue → R14-3. Minors: 7 FIXED
(m1 with residue), R13-m6 not applied (accepted, see watch point a).

## Status of round-13 findings

| # | Status | Evidence on 0673d059 |
|---|---|---|
| R13-1 read guard misses destructuring | FIXED → copy-rule issue R14-1 | levelOwnedReads.ts:73-99 resolves every `ObjectBindingPattern` element through the pattern type, assignment targets through `assignmentType` (:40-65), rest/spread through `scanCopiedProperties` (:5-14); fixture has 19 shapes incl. for-of, nested, assignment, rest, array pattern (level-owned-reads.test.ts:19-49). Probe: all 3 R13 shapes caught |
| R13-2 tools cast into privates | FIXED | `SceneLab` `constructor(readonly game: Game)`; page global typed once (testApi.ts:268); `privateCasts/no-private-cast` (eslint.config.js:1013ff), 0 sites; tool-private-casts.test.ts; lod-pop-probe uses `labControls().useProductionPacing()`, evac-hold calls `placeCar` from course.ts; tools `as unknown as` 233 → 112. Residue: page-evaluated import in seed.ts → R14-2 |
| R13-3 Campaign names L8 / lint misses `.LN` | FIXED (shared) / roster residue → R14-3 | Campaign.ts:333-340 folds packages only; L8 index.ts:181 owns its roster; seams.ts:268 `[8, 9]`; `LEVEL_KEY = /^L\d+$/i` applied to MemberExpression, computed literals and signatures (eslint.config.js:74, 229-253); probe: `s.results['l8']` reported |
| R13-m1 diagnostics hands out live classes | FIXED (residue) | `CrowdDiagnostics`/`InteractionDiagnostics` (viewDiagnostics.ts:56-76); `labControls()` (GameView.ts:682); `getState`/`labProbes`/`crowdFigures`/`renderDiagnostics`/`renderProbe` removed. Residue: `EntityAssetsDiagnostics.updatePassengers()` and create-on-use `seat()` (viewDiagnostics.ts:22-27) are mutators on the read port → R14-m6 |
| R13-m2 `src/levels/` catalogue keys unchecked | FIXED | runtime-field-owners.test.ts:68-71 `staleLevelFieldDeclarations` over the 59 keys, negative keys asserted; levelFieldDeclarations.ts |
| R13-m3 level-load test only `setup` | FIXED | level-views.test.ts:78-83 builds `early`, `actors`, `setup` per level |
| R13-m4 two extension mechanisms | FIXED | no `installX` on Damage/InfectedSystem; all seven concerns via `world.hooks` (Damage.ts:137-169); L10 `HookSlot<T>` + `PursuitConcernHooks` (src/levels/L10/mega/HookSlot.ts, concernHooks.ts); README section |
| R13-m5 guard support placement | FIXED | tests/shared/architectureSupport.ts gone, split into tests/helpers/{architectureSupport,viewArchitectureSupport,sentinelArchitecture,policyArchitecture,…}.ts; barrels removed; `typescriptLiteralValues.ts`, `walkFiles.ts` single helpers. Placement residue → R14-m7 |
| R13-m6 `vehicleDamageModel` registry-wide | NOT APPLIED (accepted) | 307ff33a restored registry-wide dispatch with a doc comment (LevelSceneViews.ts:27-35) and an all-levels test (level-views.test.ts:84-88). See watch point a |
| R13-m7 Save validator reads L9 floor | FIXED | Save.ts:104-107 folds `LevelCampaign.admitsZeroHealthTransportActor`; L9 index.ts:133; seams.ts:267 |
| R13-m8 threat observer reads L7/L10 | FIXED (point fix) | tools/qa/acceptance/levels/{L7,L10}/threatSample.ts; same pattern elsewhere in tools → R14-2 |
| R13-m9 L3 private type twice | FIXED | tools L3/fallback.ts, batteries.ts import `testInternals`; same-level-only lint + fixture |

## Orchestrator watch points

**a) R13-m6 entity-keyed `vehicleDamageModel` — acceptable.** The sim side already works this way: Scene Lab installs
L9's durability through the registry-keyed `levelTool('vehicle-durability')` whenever a spec sets `floor`
(SceneLab.ts:351), independent of the scenario, and L9's view slot gates on its own field
(`entity.vehicle?.floor && armoured`, src/levels/L9/views/index.ts:70). The view following the same entity state is the
consistent shape; forcing `layout.level: L9` onto fixtures would couple Scene Lab rows to campaign state for no gain.
What is missing is the declaration, not the code: the catalogue row (levelViewSeams.ts:602) does not say the slot is
entity-dispatched, so the next agent adding an implementation in another level gets it consulted in every level, first
match wins (registry order). Fix (minor R14-m1): add `dispatch: 'entity'` to that row, have view-seams.test.ts assert
that only rows marked so may be looped over the registry, and keep the all-levels test. Related dead residue: the shared
`vehicle.feedback` event still carries `floor?: boolean` (src/sim/world/types.ts:277), copied in Vfx.ts:566 and read
nowhere → R14-m2.

**b) `Object.assign` in testApi — yes, a disguised bypass, and a symptom of a miscalibrated rule (MAJOR R14-1 and
R14-2).** Spread and `Object.assign` are the same data flow; the guard flags one and not the other. But the honest fix
is not to flag `Object.assign` too: a type-preserving whole-record copy names no level field, and every later named
access to the copied record is still caught because the static type keeps the level member. The rule should flag
*names* and *type-erasing flows*, not copies. For debug/test APIs that pass whole level objects through, the honest rule
is: the shared API never merges a level's tool object into a shared namespace; it exposes the level browser-tool
registry by key (`__SS__.levelTool(key)` typed by `LevelBrowserTools` declaration merging), so nothing is copied and no
level member is declared in shared code (R14-2).

**c) `creditsSurvivors` `[8, 9]` with L9 overriding L8.** The fold is deterministic, not registration-timing dependent:
`levelPackages()` returns `levelIds` order (levelRegistry.ts:26-29), so "later registered" means "higher level number".
The comment and seam reason should say that. The real coupling is elsewhere: L9's contribution reads L8's result
(`save.results?.L8?.survivors === undefined`, crossingHandover.ts:102), and L10 derives the same finale roster three more
times with its own fallbacks → MAJOR R14-3.

## Major findings

### R14-1 The level-owned read guard treats type-preserving copies as reads, so lanes bend generic code around it, while named writes and shadow types slip through

**Live code.** levelOwnedReads.ts:84-95 reports every spread/rest whose source type has a level-declared member, as if
each member were read. That is over-inclusive and inconsistent at once:
- It only looks one level deep: `{ ...entity }` passes although `entity.infected` carries L10's `megaPhase`; `{
  ...entity.infected }` fails.
- It made r13-guard restructure twelve shared src files with no semantic change (ebd0f293), each a different way to copy the
  same data without the flagged syntax: `Object.assign(game.world.getState(), …)` (src/debug/testApi.ts:778) and
  `Object.assign(depot, probes)` (:578); a `JSON.stringify` replacer that drops `levelResume` instead of
  `const { levelResume, ...campaign } = save` (src/sim/progression/Save.ts:536-539, the JSON call serializes every
  level field the rest copy did); `infected: entity.infected` + post-clone deletes instead of a spread
  (src/sim/ai/infected/pool.ts:318-325); `tickFields<InfectedState>(…)` → `{…} as const satisfies TickFields<…>`
  (src/sim/world/entityTicks.ts:38-60); `structuredClone(sceneActors)` in SceneLab.ts:69-85. This is exactly the
  "disguise" the seam rule forbids: code shape changed to satisfy a guard, behaviour identical.
- Probe 1 results for an L10-declared field read/written from shared src. **Missed:** `Object.assign(x, { mega: true })`
  (a named write), `const v: { mega?: boolean } = x; v.mega`, `function f(e: { mega?: boolean }) { return e.mega }`
  called with an Actor, `<T extends { mega?: boolean }>(x: T) => x.mega`, `Object.assign({}, x)`, `structuredClone(x)`,
  `Object.entries(x)`, `for…in`, `x[k as keyof Actor]`, `Reflect.get`, `as any`, JSON round trip. **Caught:** named
  access, element access with a literal key, all destructuring, `satisfies` shadow, `Pick<>`, `{ ...x, mega: true }`.
  The structural-parameter shadow (a shared helper whose parameter type re-declares `mega`) is ordinary TypeScript and
  invisible to both this guard and `no-level-identity` (the name has no level prefix).

**Fix (Terra, guard + revert):**
1. Drop the copy rule for type-preserving copies (spread into an object literal, rest, `Object.assign`,
   `structuredClone`, `cloneData`): the copied record keeps the level member in its static type, and every later named
   access is checked. Keep reporting a named member next to a copy (`{ ...x, mega }`, `{ mega: _, ...rest }`).
2. Add a flow check: wherever an expression whose type has a level-declared member meets a contextual/declared type
   (variable initializer, argument, return, `satisfies`, `Object.assign` source literal resolved against the first
   argument) and that target type has a same-named member *not* rooted in the level declaration, report it (structural
   shadow). Fixtures: the four shadow shapes and the `Object.assign` write above.
3. Revert the dodges to the plain form once 1 lands: rest destructuring in `checkpointRecord`, spread in
   `testApi.getState` (or the R14-2 shape), the `tickFields<…>()` call; keep the narrowing `Pick<CampaignSave,…>`
   parameters (they are good on their own). Expect fingerprints 60/60 and the checkpoint-bytes fixture unchanged.
**Lane:** R14-1 (Terra, guard only, plus the mechanical reverts).

### R14-2 Shared debug API and shared QA tools carry level members and level-service imports that the level-identity lint cannot see

**Live code.**
- `SSTestApi` (shared, src/debug/testApi.ts) declares level-named members: `npcs.l1Outbreak`, `npcs.l1Stats` (:79-80),
  `testFixtures.l8Boarding` (:168), `audio.l1Bot` (:222), and type-imports `runAudioL1Bot` from
  src/levels/L1/views/audioBot (:18, the only level import in shared src). L1 implements the shared-declared members
  (`Pick<SSTestApi['npcs'], 'l1Outbreak' | 'l1Stats'>`, src/levels/L1/views/testApi.ts:5), so the level package depends
  on a shared interface that names it. The lint misses all four because `no-level-identity` checks
  `TSPropertySignature` but not `TSMethodSignature` (eslint.config.js:252-255); probe 2: `l8Boarding(): number` and
  `l1Bot(): void` pass, `l9Thing: () => number` fails. Method signatures are the common interface member form.
- Shared tools outside tools/qa/acceptance/levels/LN import level services although the lint block says "only a
  per-level QA folder may name level identity" (eslint.config.js:986-993): tools/playtest/seed.ts:1, 44
  (`l10PursuitOf`), tools/qa/accept/checkpoints.ts:1, 142-143 and observer.ts:1, 421-422 (`l10PursuitOf`,
  `e.infected?.pursuit` — an L10-declared field; the read guard only scans `/src/`), census.ts:1, 338 and
  health-bar-fixtures.ts:1-3 (L8 `arenaBoss`/`setArenaBoss`, L10 `levelTen`), tools/qa/threat/proof.ts:39, 262
  (`l7EncountersOf`). `no-level-identifier` (which would catch `ImportSpecifier l10PursuitOf`) and the import-path
  selector are not enabled for tools. R13-m8 fixed one file of this class.
- seed.ts:44 calls the imported `l10PursuitOf` *inside* `page.evaluate`, which Playwright serializes with
  `fn.toString()`; the binding does not exist in the page, so `seed.ts … <checkpoint> <anchor>` (L10, the only level
  with a `seedAnchor`) throws a ReferenceError (by inspection; touched by eb4be009 without noticing).

**Fix (Terra or DeepSeek, mechanical):**
1. Lint: add `TSMethodSignature` (and `TSAbstractMethodDefinition`) to `no-level-identity`; enable
   `no-level-identifier` and the level import-path selector for `tools/**` and `src/debug/**` (per-level folders
   excluded). Fixtures for the three shapes.
2. testApi: replace the merged members with one keyed accessor, `levelTool<K extends keyof LevelBrowserTools>(key: K)`
   over `levelBrowserTool` (src/render/levelTools.ts); L1/L8 tool types are declared in their own packages; delete
   `l1Outbreak`/`l1Stats`/`l8Boarding`/`l1Bot` and the `runAudioL1Bot` import from `SSTestApi`; update the one caller
   (tests/e2e/smoke.spec.ts). No spread, no `Object.assign` of level objects remains.
3. Tools: move the L7/L8/L10 reads into per-level contributions in tools/qa/acceptance/levels/LN (checkpoint boss
   sample, census exclusion, pursuit grid, health-bar fixtures) by the R13-m8 pattern; seed.ts gets the anchor action
   from L10's `diagnostics.seedAnchor` contribution as a page-side lab tool (`levelTool('…')` in the page), not an
   imported function.
**Lane:** R14-2 (Terra; orchestrator runs seed.ts with an L10 anchor once and the smoke spec).

### R14-3 The finale survivor roster has five derivations with diverging fallbacks across L8, L9, L10 and shared Campaign

**Live code.** One concept — "which named survivors reached the end" — is computed in five places:
- shared `creditsSurvivors` fold (Campaign.ts:333-340) over L8 `save.results?.L8?.survivors` (L8 index.ts:181) and L9
  `crossingCreditSurvivors` (crossingHandover.ts:101-106), which itself reads L8's result to decide applicability;
- L10 three times, inline: `save?.crossingHandover?.shelteredPassengers ?? save?.results?.L8?.escapedSurvivors ?? []`
  in LevelTenEpilogue.ts:54 and views/LevelTenEndingView.ts:433, and the same plus `?? save?.results?.L7
  ?.escapedSurvivors` in LevelTenStory.ts:30 — so a save without L8 results finds Sam in the story but not Rosa in the
  epilogue or anyone in the ending shot.
- The "alive, uninfected" predicate is copied eight times in L8/L9/L10 (crossingHandover.ts:104, LevelTenStory.ts:31,
  LevelTenEpilogue.ts:55, LevelTenEndingView.ts:435, L8 zoo/escape.ts:321, 385, zoo/gates.ts:92, arenas/fight.ts:32)
  next to an exported `alive` in L9 LevelNineDriving.ts:178 that nobody else may import.
L10 reads L9's augmented `CampaignSave.crossingHandover` and L8/L7 results with no import, so the existing
`no-cross-package-import` rule cannot see the dependency. An agent changing who counts as a survivor (or adding a level
between L9 and L10) has to find five sites and will miss one; the credits and the ending can disagree today.

**Fix (Sonnet or Terra, small):** one owner. Extend the existing carry-in mechanism (`carryIn`, already used by L7/L8
for `results.L6/L7.escapedSurvivors`) with a declared `LevelCampaign.handedOverSurvivors(save)` seam: L8 returns its
escaped roster, L9 returns the sheltered passengers when its handover committed (no L8 read), and a shared
`finaleRoster(save)` takes the highest level's contribution (document "highest level number wins"). `creditsSurvivors`
becomes its keys; L10 story/epilogue/ending call it once (carry-in at level start). Move the predicate into shared sim
(`isHealthySurvivor(e)` beside the civilian types) and use it at the eight sites. Seam `[8, 9]`; fingerprints
unaffected unless L10 story differs — run L10 fingerprints and the L10 epilogue Scene Lab row.
**Lane:** R14-3 (separate from R14-1/2; touches L8/L9/L10 and Campaign).

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| R14-m1 | Entity-keyed view slot not declared as such | LevelSceneViews.ts:27-35 vs levelViewSeams.ts:602 | `dispatch: 'entity'` on the row; view-seams test allows registry loops only for such rows |
| R14-m2 | Dead L9 concept on a shared event | `vehicle.feedback.floor?` (src/sim/world/types.ts:277), written only in Vfx.ts:566, never emitted or read | Delete the field and the copy |
| R14-m3 | Credits fold comment says "later registered"; order is `levelIds` | Campaign.ts:334; seams.ts:268 | Say "highest level number wins" (or fold in by R14-3) |
| R14-m4 | Zero-health admission passes an unvalidated record into level code through a double cast | Save.ts:105 `e as unknown as EntitySnapshot` before `vehicle`/`archetype` are validated | Pass a narrow typed view (`{ archetype, vehicle?, health }`) after the shared shape checks |
| R14-m5 | src/debug ⇄ tools package cycle | src/debug/testApi.ts:1, 13 and Inspection.ts:4 import tools/qa/acceptance/levels/bots.ts, which imports src/debug/bot/* | Move the bot registry under src/debug/bot (or inject it from tools at install) so the dependency runs one way |
| R14-m6 | Read-only diagnostics port still mutates | viewDiagnostics.ts:22-27 `seat()` creates on first use, `updatePassengers()` runs the placement pass | Move both to `labControls()` |
| R14-m7 | tests/helpers mixes guard infrastructure with level fixtures | 29 guard helpers next to l10MegaFight.ts, l7Uat.ts, l8Finale.ts, l8Route.ts, l8Story.ts, r39Markers.ts, s202-field-fire.ts | `tests/helpers/architecture/` for the guard helpers |
| R14-m8 | Generic `HookSlot<T>` lives in an L10 sub-folder | src/levels/L10/mega/HookSlot.ts (only user L10 today) | Fine while single-use; move to src/core when a second package needs it, not a copy |

## Summary

MAJOR: **3** — R14-1 the read guard's copy rule flags type-preserving spreads (one level deep only) and pushed twelve
shared files into syntax workarounds (`Object.assign`, JSON replacer, alias + delete, `as const satisfies`), while named
`Object.assign` writes and structural-shadow parameter types slip through; R14-2 the shared `SSTestApi` declares
`l1Outbreak`/`l1Stats`/`l8Boarding`/`l1Bot` (lint skips `TSMethodSignature`) and six shared tool files import L7/L8/L10
services (tools lint lacks `no-level-identifier`/import paths), one of them broken (seed.ts page-evaluated import);
R14-3 the finale survivor roster is derived five times across Campaign, L8, L9 and L10 with diverging fallbacks and an
eight-fold copied "alive" predicate. Minor: 8.

Watch points: (a) entity-keyed `vehicleDamageModel` is acceptable and consistent with the registry-keyed sim tool;
declare the dispatch kind in the catalogue (R14-m1). (b) `Object.assign` is a disguised bypass, but the fix is to stop
treating copies as reads (R14-1) and to stop merging level tools into the shared test API (R14-2). (c) `[8, 9]`
precedence is deterministic (level-number order); the coupling is the duplicated roster (R14-3).

Suggested order: R14-1 + R14-2 step 1 (Terra, one guard lane: copy rule, shadow flow, method signatures, tools lint) in
parallel with R14-3 (Sonnet/Terra, roster seam) → R14-2 steps 2-3 (testApi keyed accessor, per-level tool
contributions, seed.ts) → minors.

What holds: every R13 major closed at its site; destructuring shapes fully covered (19-shape fixture); typed Scene Lab
game and the private-cast lint at 0; Campaign free of level identity; one hook mechanism (`world.hooks`) with L10-owned
slots; L9 save admission as a declared seam; all three level-view stages built in a node test; stale-checked level
catalogue keys; guard support split by concern; architecture suite 30/30 green.
