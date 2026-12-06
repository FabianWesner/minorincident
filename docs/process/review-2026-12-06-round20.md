# Review round 20 (Opus, read-only, main 879920b7, 2026-12-06)

Scope: src (sim, ui, game, content, levels), tools (level folders, campaignOrder, carriedSaveArtifact, scenelab evac),
tests/helpers/architecture, the guard suite, the catalogues (seams.ts + crossLevelFields.json, runtimeFieldSeams.ts),
eslint.config.js. Lanes since round 19: r19-handover (6910aaee, merge fed698fd), orchestrator 2342fff4, r19-guard
(5d941255, merge 879920b7). Not re-reported: guard runtime, L4 outside-wire time, runner slowness, R14-m8, WebM TrackUID,
look:capture reference image, the listed QA/game failures.

Method: `git diff -M 0b860c33..HEAD` (49 files) read in full. Every R19 site re-checked by file and line. Every moved or
consolidated body compared with its source (task 1). Read both lane reports and the new lint rule, the type-aware member
check and the new exemptions. `npx vitest run` of level-no-self-id, sim-seams and packages-and-cycles on 879920b7:
**3 files, 19/19 green**. **Lint probes** (ESLint API `lintText` from /tmp/r20, nothing written to the repo): 45 shapes in
level folders, shared src, tools and tests/helpers; results below. **Runtime probe** (tsx in /tmp/r20): `migrate()` of
legacy top-level `handedOverSurvivors` at completedLevels 6/7/8, a save with both a current `arrivingGroup` and a stale
legacy key, and `debugCampaign('L7' | 'L8', save)` from completedLevels 9 and 10.

Verdict: **2 MAJOR findings** (R20-1, R20-2) and 12 minor. Round 19: R19-1 FIXED (two stale comments left: m3).
R19-2 PARTLY. The composed offset and the `-w0` rename are gone, and most matcher shapes are closed. The L5 to L4 pair
now passes through a hard-coded, level-specific exemption in the shared rule (R20-1). Offset arithmetic still passes, and
the new shared numeric rule does not run on tools/ or tests/helpers/ (R20-2).

## Status of round-19 findings

| # | Status | Evidence on 879920b7 |
|---|---|---|
| R19-1 two sources | FIXED | `keepArrivingGroup` copies `previous.arrivingGroup` verbatim (Campaign.ts:328-334); `campaignHandedOverSurvivors` returns `arrivingGroup.survivors` only (:337-340); L9 hook renamed `finaleContribution` (L9/index.ts:135), read only by `finaleRoster` (Campaign.ts:360-363); seam reason updated (seams.ts:277) |
| R19-1 numeric bounds | FIXED | `> 8` gone from `validArrivingGroup` (Save.ts:372-375); `migrateSurvivorHandover` deleted. The suggested `levelNumber(from) <= completedLevels` check was not added (m4) |
| R19-1 live bug | FIXED | Probe: debug L7/L8 starts from completedLevels 9 and 10 give `validateSave` true; test save-progression.test.ts:157-171 |
| R19-1 four migrations | FIXED (gap m1) | One `foldLegacyHandover` (progression/legacyHandover.ts:4-17) called by L6/L7/L8 codecs with their own keys. The body is not identical: the `arrivingGroup === undefined` guard was dropped, and the shared legacy key is now L7-only (m1) |
| R19-1 comments | PARTLY | Campaign.ts:336 still "Ask the immediately preceding package … legacy level-owned records"; level.ts:310-311 still "hands to the next campaign entry … highest level number" (m3) |
| R19-2 composed offset | FIXED | Producer moved to tools/qa/acceptance/levels/L6/carried-save.ts (runs L5, L6 from the L5 hand-over); L7 consumes via `carriedSaveArtifactFor` (carriedSaveArtifact.ts:5-13); nested helpers flagged (`checkCampaignArgument`, eslint.config.js:444-466) |
| R19-2 L5 scene rename | PARTLY | gen-scenes.mjs:24-29 back to `-l4` + `crop('L4', …)` (identical to the pre-R17 literal), specs and generator agree, capture pair in r19-guard-l5-pairs.jpg. It passes only through a new shape exemption (R20-1) |
| R19-2 matcher | PARTLY | Now flagged: `levelAt(6)`, `levelPackage(6)`, `levelIds[5]`, `'L' + n`, `['L', 6].join('')`, `.concat`, `` `L${n}` `` in level folders, nested helpers, `let` bindings, ancestor-walk and `target`/`setup` (direct property only, eslint.config.js:371-377), tool-folder `declaredCampaignEntry`. Open: offset arithmetic and shared-rule scope (R20-2) |
| R19-2 shared numeric rule | PARTLY | `level/no-shared-numeric-level-identity` (eslint.config.js:343-362) on `src/**` only; misses `` `L${n}` ``, aliased `completedLevels`, `parseInt/+x.slice(1)`, `levelIds.at(k)`; not applied to tools/** or tests/helpers/** (R20-2) |
| R19-2 dead-name ban | FIXED | Deleted |
| m1 arsenal mediator | PARTLY | `ProgressionSystem.arsenal.apply` (world/types.ts:361-368, wired at apply.ts:49), used by Mission.ts:545 and L8Gate.ts:28. L10/edgeFixtures.ts:98,146,262 still call `transactArsenal` directly; Mission's `?.` now skips silently where the old call threw (m2) |
| m2 move rule | FIXED | lessons-learned.md R19 line |
| m3 L7 arrival crash | FIXED | arrival.ts:28-31 `migrate()` + `validateSave` |
| m4 `EvacPolicy.selected` | FIXED | removed; L3 declares `negativeFixture: false` (L3/evac.ts:7); bus filters (evac-bus.ts:20-22) |
| m5 text-split catalogue | FIXED (new m7) | eslint imports crossLevelFields.json; member check by declaring interface. It builds a second TS program (m7) |
| m6 Rng exemption doc | FIXED | src/levels/README.md:73 |
| m7 D-SUBWAY anchor | FIXED (shape m8) | `subwayExitViewAnchorId` in src/content/districts/D-SUBWAY.ts; L6/mission.ts:30-31 reads the tuple's third element |
| m8 typed entry name | FIXED | Campaign.ts:297 `keyof typeof …campaignEntries` |
| m9 `arrivingGroup.from` | FIXED | documented as provenance (Campaign.ts:54-58) |
| m10 v2→v3 numeric fix | FIXED (order m9) | moved to L7/saveRecord.ts:27 |

**Syntax-dodge check (task 1, `git log 0b860c33..HEAD`).** Two moves. (1) L7/carried-save.ts → L6/carried-save.ts (76 %
similarity). This is the re-ownership R19-2 asked for, not a pure move: the same two native runs (L5, L6 from the L5
hand-over), with the output renamed L7-* → L6-*. The old L7-* archives and provenance are left as orphans in
docs/reports/fix51-r10c/ (m10). (2) `exitViewAnchorId` → `subwayExitViewAnchorId`: same value, district file. The
consolidated `foldLegacyHandover` is **not** body-identical to the three bodies it replaces (m1). Eight `levelIds[0]` sites
were rewritten (seven to `levelAt(newCampaign().unlockedLevel)!`) because the new rule bans numeric `levelIds` indexes. The value
is unchanged and the meaning is honest ("where a new campaign starts"), but the rule forced a copied expression (m5). The
L5 generator was restored rather than re-spelled. The rule, though, gained an exemption that matches exactly that file's
two expressions (R20-1). No file moved into or out of a guard's reach.

**Orchestrator merge note 2342fff4.** Correct. The type was renamed (`GameStateSnapshot.progression` →
`ProgressionSnapshot`), so the catalogue keys follow it. Adding `ProgressionSnapshot.pickups` documents a field that was
previously uncatalogued. `getState()` now hand-copies the three snapshot fields to strip the service (SimWorld.ts:712-718).
A field added to `ProgressionSnapshot` must also be added there (minor, part of m2).

**Orchestrator suspicions.**
- a) Confirmed but not live. The probe shows legacy top-level `handedOverSurvivors` at completedLevels 6 or 8 is deleted
  with no `arrivingGroup` (the save stays valid). A current `arrivingGroup` plus a stale `l7EscapedSurvivors` is overwritten
  by the stale group. The top-level field existed on main only from 6ffaa343 (12-05 23:03) to 6738033b (12-06 02:35). The
  last PROD deploy was 11-30 (deploylog), and the only committed shape (round18 v3 fixture) is at completedLevels 7. So
  dev-only saves are affected, not players. Minor m1.
- b) Confirmed. The comment is stale, and the name now lies: it returns the latest forward group, whichever level wrote it
  (an L7 replay from a completedLevels 9 save gets L8's group, by design). Eight callers. Keep one accessor, but rename it
  (`arrivingSurvivors`) and fix the comment. Minor m3.
- c) Not a declared seam: **R20-1**. The TS program is minor m7.
- d) The district is the right owner. The file shape is wrong: every other `D-*.ts` exports `gameplay: DistrictGameplay`
  and is registered in districts/index.ts. This one holds one string, next to `subwayDistrictId` in districts/types.ts:9.
  It is not a guard dodge, because the id carries no level identity. Minor m8.

## Major findings

### R20-1 The shared no-cross-level rule carries a hard-coded L5 exemption and a generic `crop` pass

**Live code.**
- eslint.config.js:379-382 exempts an `out()` call whose template starts with the literal `'qa-l5-pair-'` and ends in
  `-l4|-l5`. That puts one level's scene names in the shared guard and acts as a per-file exemption. The R17 lesson forbids
  new per-file exemptions, and the seam rule forbids allowlists in disguise.
- eslint.config.js:383-385 exempts any `layout: crop('<id>', …)` in **any** tool level folder ("not a code dependency"). R19-2
  established the opposite: Scene Lab prepares `layout.level` through that level's own hooks (SceneLab.ts:602-603 →
  `preparePresetLayouts`), so `crop('L4')` runs L4's layout code. Probe: in tools/qa/acceptance/levels/L9/gen.mjs, both
  `{ layout: crop('L3', at, r) }` and `` out(`qa-l5-pair-${key}-l4`, {}) `` lint clean.
- No catalogue records that L5's QA reads L4's prepared layout. `seams.ts` has `campaignEntries` for exactly this kind of
  declared cross-level tool start, and sim-seams.test.ts already checks its source, destination and use.

The generator code itself is now honest (the original literal). The guard, however, accepts it by shape instead of by
declaration. Any level tool can copy the shape to load another level's prepared layout without a catalogue entry.

**Fix (Terra or Sonnet; eslint + seams + one test, no sim change):**
1. Delete both exemptions (eslint.config.js:379-385).
2. Declare the pair once: a `sceneReferences` (or `layoutReferences`) entry in seams.ts, e.g.
   `'L5.recognition-pairs': { level: 5, reads: [4], files: ['tools/qa/acceptance/levels/L5/gen-scenes.mjs'], reason }`.
   The rule reads it like crossLevelFields (the JSON import), and a literal in a declared file passes only when it names a
   declared `reads` level.
3. sim-seams.test.ts: every declared reference is used, and every `crop('<foreign>')` / foreign `layout.level` in
   specs/scenes or tool folders is declared (same three checks as campaignEntries).
4. Fixtures: the L9 probe above fails, and L5's generator passes only through the declaration.
**Lane:** R20-1 (eslint + seams + fixtures), in parallel with R20-2.

### R20-2 Offset arithmetic still passes in level folders, and the shared numeric rule skips tools and test helpers

**Live code and probes.**
- Level folders (all lint clean, src/levels/L7 or tools/qa/acceptance/levels/L7): `levelAt(levelNumber('L7') - 2)`,
  `levelAt(levelNumber(target) - 2)`, `levelIds[levelIds.indexOf('L7') - 2]`, `nextLevel(nextLevel('L5'))`,
  `levelIds.at(5)`, `levelIds.slice(5, 6)[0]`, `levelPackages()[5]`, `const P = 'L'; P + n`. These are the round-17/18/19
  offset dodges spelled with the level-index API instead of the banned helpers. The matcher still lists shapes instead of
  closing the class. No level folder imports `levelAt`, `levelIds`, `levelNumber` or `nextLevel` today (grep), so the class
  can be closed with no code change.
- Shared rule scope: eslint.config.js:1177-1187 applies it to `src/**` only. Probe: in tools/qa/acceptance/campaignOrder.ts,
  tools/scenelab/evac-bus.ts and tests/helpers/architecture/*.ts, `levelAt(6)`, `completedLevels > 8` and `'L' + n` all
  pass. In src the rule misses `` `L${n}` ``, `const c = save.completedLevels; c < 9` (the exact R19-1 shape,
  Save.ts:336 before the fix), `parseInt(id.slice(1))`, `+id.slice(1)` and `levelIds.at(5)`.
- Concrete duplication the scope hides: the level list is re-derived as `Array.from({ length: 10 }, (_, i) => \`L${i + 1}\`)`
  in 8 shared files: tools/qa/quality-switch.mjs:13, tools/qa/accept/evaluate.ts:119,129,138,
  tools/qa/accept/report.ts:362,431,501, tools/qa/accept/reviews.ts:46, tools/playtest/play.ts:54,
  tools/playtest/list-checkpoints.ts:11, tests/helpers/architecture/levelPolicyImplementations.ts:147, plus `L${n}` loops
  to 10 in tools/qa/make-checkpoint.ts:88 and tools/qa/r28-pack-compat.ts:22. That gives the level list a second owner,
  `levelIds`, while the count of 10 sits in shared code.

**Fix (Sonnet; eslint + fixtures + mechanical tool edits, no sim change):**
1. Level folders: forbid importing `levelAt`, `levelIds`, `levelNumber`, `nextLevel`, `levelPackage(s)` (no-restricted-imports
   / the level rule), allowing only the campaignOrder helpers with the own-level argument. This closes the class instead of
   the shape list. Add fixtures for every probe above.
2. Shared rule: apply it to `tools/**` and `tests/helpers/**`, minus `tools/qa/acceptance/levels/**`, which keeps
   no-cross-level. Flag `` `L${…}` `` templates and `'L' + …`, `parseInt`/`Number`/unary `+` of `.slice|substring|replace`
   on a level id, `levelIds.at(<number>)`, and comparisons of a variable initialised from `.completedLevels`/`.unlockedLevel`
   (scope lookup, as `checkCampaignArgument` already does).
3. Replace the eight `length: 10` copies and the two `n <= 10` loops with `levelIds` / `levelIds.map`. For the acceptance
   ids (`L${i + 1}-NN`), use `levelIds.flatMap`.
4. Fixtures for each newly covered shape in a tools path and a tests/helpers path.
**Lane:** R20-2. It can run with R20-1, but both edit the no-cross-level rule, so merge them one after the other.

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| m1 | Fold is not body-identical: it overwrites a current group, and the shared legacy key is L7-only | legacyHandover.ts:13 writes whenever a group exists (the old bodies required `raw.arrivingGroup === undefined`); L7/saveRecord.ts:14 owns `handedOverSurvivors` (a key L6/L7/L8 all wrote in 6ffaa343) and deletes it at every boundary; probe: at completedLevels 6/8 the group is dropped, and a stale `l7EscapedSurvivors` replaces a current group. Dev-only shapes | Restore the `arrivingGroup === undefined` guard; fold `handedOverSurvivors` in progression with source `levelAt(completedLevels)` (no bound), not in one level's codec; add both probe shapes to the fixture test |
| m2 | Arsenal port half-adopted; silent no-op; service mixed into snapshot type | L10/edgeFixtures.ts:98,146,262 call `transactArsenal`; Mission.ts:545 `progression?.arsenal.apply` skips where `transactArsenal` threw "needs campaign progression" (3b0b59cc); L8Gate.ts:28 redundant `?.` inside a checked branch; SimWorld.ts:712-718 hand-strips the service | Edge fixtures use the port; Mission throws (or emits a mission error) when progression is absent; give `ProgressionSystem` a `snapshot()` instead of the hand copy |
| m3 | Hand-over accessor name and two comments are stale | Campaign.ts:336-340; level.ts:310-311 ("hands to the next campaign entry", "highest level number") | Rename to `arrivingSurvivors`; comment "the group recorded by the latest forward completion"; level.ts: "L9-style finale contribution; the first package declaring one wins" |
| m4 | `arrivingGroup.from` accepts any level id | Save.ts:372-375; L7/L8 presets copy `from: 'L8'` into completedLevels 6/7 starts (by design) | State in the doc that `from` may be later than `completedLevels` on replays, or validate `isLevelId` only (current) with that note |
| m5 | Seven copies of `levelAt(newCampaign().unlockedLevel)!` replace `levelIds[0]` | Game.ts:283 (:678 correctly reads the new campaign); GameUI.ts:38,615,688; LevelTransition.ts:19 (new ui → progression import); main.ts:27,59 | One `campaignStartLevel()` in Campaign.ts; callers use it |
| m6 | No-op and reordered migration step | Save.ts:269 `version === 3 → { ...raw, version: 3 }`; the 6→7 unlock fix now runs after the resume-codec fallback `levelAt(unlockedLevel)` (Save.ts:311), so a legacy completed-6/unlocked-6 resume without `level` picks L6's codec | Delete the line; let the L7 codec own it, but note the ordering, or check the fallback after level codecs |
| m7 | eslint config builds its own TS program from disk at load | eslint.config.js:10-28: a stale view under `--fix`/editors, unrelated tests need a fake tsconfig (mission-id-lint.test.ts:143-144), and typescript-eslint's project service already provides `parserServices.program` | Use `context.sourceCode.parserServices` for the member check; drop the module-level program |
| m8 | D-SUBWAY.ts breaks the `D-*.ts` gameplay-module shape | One string; siblings export `gameplay` and are registered in districts/index.ts | Move it next to `subwayDistrictId` in districts/types.ts (or start a real D-SUBWAY gameplay module) |
| m9 | L7 codec repeats the fold's result stripping | L7/saveRecord.ts:15-25 re-unwraps `results.L7` and deletes `escapedSurvivors`/`survivors` that the fold already removed | Keep only the companion extraction |
| m10 | Orphaned carried-save artifacts | docs/reports/fix51-r10c/L7-carried-save-provenance.json, L7-{low,high}-carried-save.json.gz: no tool reads them after the producer moved | Delete, or note them in the r19-guard report as superseded |
| m11 | In-level numeric comparisons to other levels' numbers are invisible | probe: `save.completedLevels === 6` in L7 and `>= 8` in L5 pass; current uses are boundary data (presets, L7/saveRecord.ts:27, L8/transport.ts:8, L9/crossingHandover.ts:70) | Folded into R20-2 step 1 if levels derive boundaries via `precedingCampaignLevel` (QA) / a `levelNumber` own-id helper; otherwise document "own boundary numbers only" in the README |
| m12 | crossLevelFields key and member disagree for one record | crossLevelFields.json: `CampaignWorldRecords.level1` with `members: ["L1"]` | Key the record by its member (`CampaignWorldRecords.L1`) or add a test that each key's last segment equals a member |

## Summary

MAJOR: **2**.
- **R20-1.** The shared `no-cross-level` rule exempts `` out(`qa-l5-pair-…-l4|l5`) `` by literal and any `layout: crop('<id>')`
  in any tool level folder. That is a level-specific allowlist in disguise. The crop pass lets an undeclared tool load another
  level's prepared layout (probe in L9 lints clean). Declare the L5 to L4 reference in seams.ts and check it like
  campaignEntries.
- **R20-2.** Offset arithmetic (`levelAt(levelNumber(x) - 2)`, `levelIds[indexOf ± k]`, `nextLevel(nextLevel())`,
  `levelIds.at(k)`) passes in level folders. The new shared numeric rule skips tools/** and tests/helpers/** and misses
  `` `L${n}` `` and aliased `completedLevels`. Eight shared tool/helper files re-derive the level list as `length: 10`.
  Close the class with an import ban in level folders, extend the rule's scope, and replace the copies with `levelIds`.
Minor: 12.

Suggested order: R20-1 and R20-2 (both eslint + fixtures; merge one after the other). m1/m2/m3/m4/m6/m9 go into one small
progression lane (Sonnet; save fixtures, fingerprints 60/60). m5/m7/m8/m10/m12 go with R20-1 or R20-2, and m11 with R20-2.

What holds:
- R19-1 is fixed at the root: one forward-only store, L9's finale roster under its own name, no numeric bounds, the live
  debug-start bug gone (probe and test), and one shared fold instead of four.
- The arsenal reaches missions through a declared progression service. The package graph has no cycle, and the
  `acquired` events stay guarded.
- The L7 tool no longer reaches two levels back: L6 produces and L7 consumes through `carriedSaveArtifactFor`.
- The matcher closes every R19-2 literal shape, plus nested helpers and `let` bindings. The description exemption is
  direct-only, and the catalogue is imported as data with a typed member check.
- L5's generator and specs agree again, with a capture pair. Evac selection is declared data. The district anchor has one
  definition.
- 19/19 on the three guard files re-run here; both lanes report 60/60 fingerprints identical.
