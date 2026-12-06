# Review round 18 (Opus, read-only, main 7d87a128, 2026-12-06)

Scope: src (sim, view, debug, content), tools (level folders, shared QA/asset/audio tools), tests/helpers/architecture,
the guard suite, the catalogues (seams.ts incl. `crossLevelFields` and the new `campaignEntries`, runtimeFieldSeams.ts,
levelViewSeams.ts), eslint.config.js, tools/qa/levelPathRoots.ts. Lanes since round 17: r17-guard (6ffaa343 … 51ab966c,
merged 317fc635), r17-audio (d6a0ad2d … b84dc5e4, merged 2e7b0de8), r17-minors (6c96ee39 … 099de482, merged 96c681b4),
orchestrator 7d87a128. Not re-reported: guard runtime, L4 outside-wire time, runner slowness, R14-m8, WebM TrackUID,
look:capture reference image, the listed QA/game failures.

Method: every R17 site re-checked by file and line; `git diff fe6f7b69..7d87a128` (101 files outside docs/reports) read
per commit, with every removed line in src/levels, tools/qa/acceptance/levels and tools/playtest that named a level
compared against its replacement (task 1); read of the new `no-cross-level` matcher, `duplicateLevelMembers`,
`sharedRuntimeOwners`/`suppliedValue`, the `levelOwnedReads` changes, Campaign.ts hand-over helpers and the three
lane reports. `npx vitest run` of cross-level-references, level-owned-reads, packages-and-cycles and runtime-field-owners on 7d87a128:
**4 files, 19/19 green** (nothing written to the repo). **Lint probes** (`eslint --stdin`, existing filenames, nothing
written), tools/qa/acceptance/levels/L7/arrival.ts: `'look-l6-l9:x'` flagged (good); `s.results.L6.x`, `{ L6: 1 }`,
`'L' + 6`, `campaignNeighbor('L7', -1)` all clean. src/levels/L5/index.ts: `s.results.L6` clean.

Verdict: **3 MAJOR findings** (R18-1, R18-2, R18-3) and 9 minor. Round 17: R17-1 FIXED at its five sites, but the same
dodge returned in new places (R18-1); R17-2 PARTLY (the literal matcher and read guard are fixed; the tool fixes
re-spelled ids as offsets: R18-1); R17-3 FIXED.

## Status of round-17 findings

| # | Status | Evidence on 7d87a128 |
|---|---|---|
| R17-1 five moved/re-spelled triggers | FIXED (recurs as R18-1) | One declaring level per augmented member: `duplicateLevelMembers` (entityFieldWriters.ts:165-190) with fixture; L6/L8 no longer declare `survivors` (L6/saveRecord.ts:9 `survivorsIn/Lost`), L7 uses `evacueeKeys` (L7/saveRecord.ts:9); `escapedSurvivors` is a shared optional result field (types.ts:104-107); L10 uses the declared `campaignEntries.finaleStart` 8→10 (seams.ts:11-16, L10/preset.ts:9) with `steps` removed (Campaign.ts:285); `convoyEvacueeSeed` back in L4 with `'retreat-bus'` (L4/data.ts:3); `'clear-afternoon'` inline (release-ab-effects.mjs:25), JSON deleted; `deliveryConfirmationId = 'delivery.confirmed'` without a disable (data/dialogue.ts:7). The fingerprint re-record (dcb2cc5b) is backed by a per-case reverse-rename proof; accepted |
| R17-2 guard shapes and leftovers | PARTLY | One matcher `(^|[^A-Za-z0-9])[lL](10|[1-9])(?![0-9])` over literals and every template quasi plus an interpolation check (eslint.config.js:323-343), on src and tool level folders (:1078-1087); shared src gains `SHARED_LEVEL_ID` (:205, :234); read guard resolves type-parameter constraints (levelOwnedReads.ts:121) and unions (fixtures 700b9c7e); `keepArrivingGroup` asks the giving package (Campaign.ts:326-334); build-terrain moved to tools/assets/build-terrain.ts with options from the layout spec (L10/layoutBuild.ts:5-11); tours use `progressedSeed()`; L8/L10 playtests use the immediate predecessor. Open: seven tool sites replaced a foreign id with a campaign offset, identifier/key shapes still pass (R18-1) |
| R17-3 shared cue bank inside L1's sprite | FIXED | `street-panic` category for `streetPanicCues` + `facilityAlarmBellCue` (audioCues.ts:603-618); `panicOffsets`, `spriteDurations`, cursor skip and `offsets.delete` gone; `registerCues` is order-free (:631-639); bitrate from cue data (tools/audio/build.ts:239-240); public/assets/audio has l1arc and street-panic m4a/webm, no WAV, and the build rejects WAV; per-cue source-slice SHA-256 identical for all 20 cues |
| m1 stat list ×3 | FIXED (residue R18-1) | `missionStatKeys`/`missionStats` (types.ts:90-101) used by carryover.ts:16-19, Save.ts:12, MissionUI. Fixing the cycle it created moved `transactArsenal` to a one-file package (R18-1) |
| m2 TSImportType selector | FIXED | no `argument?.literal` left in eslint.config.js |
| m3 two rules for one concept | FIXED | `no-cross-package-import` deleted |
| m4 root list | FIXED | `LEVEL_PATH_ROOTS` (tools/qa/levelPathRoots.ts:2-6) shared by eslint.config.js:5 and level-no-self-id.test.ts:2,83; three direct importers only |
| m5 escort alarm wiring | FIXED | `installEscortAlarm` (escortAlarm.ts:24) used by L5:57, L6:28 |
| m6 Anchor catalogue entries | FIXED | `shelterEntry?: Anchor` (L4/saveRecord.ts:55); unused `crossLevelFields` fail (level-owned-reads.test.ts:41) |
| m7 hand-over by presence | FIXED in shape (regression m4 below) | L7/layout.ts:126 reads the D-SUBWAY anchor; `subwayExitView` + its two catalogue entries deleted in 7d87a128 |
| m8 dead alias | FIXED | `LevelVehicleRideMotion` gone |
| m9 recordings keyed by level stems | OPEN (accepted) | scoreRecordings.ts:3-4 unchanged; rename at the next audio regeneration |
| m10 debug mood names | FIXED | Debug.ts:34 options from `Object.keys(timeOfDay)`; viewpoint reload uses the active level |
| m11 per-file determinism exemption | FIXED | src/levels/L10/views/synthesis.ts; exemption removed; path derived from the module URL |
| m12 README | FIXED (gap minor m7) | src/levels/README.md:6, :26 |

**Syntax-dodge check (task 1, `git log fe6f7b69..HEAD`).** The five R17-1 sites are fixed honestly. 6ffaa343 and 6c96ee39
add new dodges of the same kind (R18-1): foreign level ids re-spelled as campaign offsets, prose and seed labels changed
only to satisfy the broader matcher, an anchor swapped for a neutrally named one with different coordinates, and a
progression function moved into a new one-file package to break a cycle. The terrain-builder move is a real promotion.
So are the `cameraFrame` QA parameter (viewQa.ts:33), `retreat-bus` and `delivery.confirmed`.

**Orchestrator merge notes (7d87a128).** Deleting L6 `subwayExitView` and its two catalogue entries is correct (dead after
m7). Typing L6 `result(): Partial<MissionResult>` is honest code, but it hides a guard gap rather than fixing it. The owner
scanner does not attribute writes returned through the `LevelController.result` contract. L8 writes `escapedSurvivors`
from an untyped `result()` (LevelEightZoo.ts:687-695), yet the new declaration names only `[6, 7]`
(runtimeFieldSeams.ts:405) and the suite stays green (R18-2). The ~1 dB higher panic-bank peak is an independent
sprite ceiling and is accepted.

## Major findings

### R18-1 Guard triggers re-spelled as campaign offsets, prose and moved files (the round-14/17 lesson, third time)

**Live code.**
- **Offsets instead of ids (6ffaa343).** `campaignNeighbor(level, offset)` (tools/qa/acceptance/campaignOrder.ts:27-31)
  was added so level folders can still name other levels: L3/evac.ts:8 `campaignNeighbor('L3', 4)` (was `'L7'`),
  L4/evac.ts:6 `('L4', -1)`/`('L4', 3)` (was `'L3'`/`'L7'`), L7/evac.ts:8 `('L7', -4)`, L8/evac.ts:6 `('L8', -5)`/`('L8', -1)`,
  L5/gen-scenes.mjs:9 `('L5', -1)` (L4's layout crop, file name built as `${precedingLevel.toLowerCase()}`),
  L9/edgeFixtures.ts:12 `('L9', 1)`; L7/carried-save.ts:14 `precedingCampaignLevels(target, 2)`. This is the
  `precedingCampaignEntry('L10', 2)` pattern that R17-1 rejected. Each line still depends on one specific level, no rule
  can see that, and an inserted level breaks it silently. The evac filters are the clearest case: evac-bus.ts:147 asks
  each policy `selected(REVIEW_LEVELS)`, and the L4 policy excludes the L3 and L7 reviews by offset. The fix is for the
  runner to select the policy of the reviewed level.
- **Re-spelled with a behaviour change.** L6/decor.ts:30 `new Rng(624, 'look-l6-l9:tunnel')` → `'look-l6:tunnel'` re-seeds the
  whole subway decor scatter (the stream name feeds `seedOf`, Rng.ts:28), only because `l9` appeared in a lane label.
  No capture was taken (fingerprints do not cover view-only decor). L7/layout.ts:126 now takes D-SUBWAY `night-exit`
  `[273, 3.9, 15]` instead of L6's photo anchor `photo-l6-exit-night` `[268, 3.9, 15]`. The pair camera that E24
  requires to be "the same transform in L6 and L7" moved 5 m (6c96ee39; the honest id contains `l6`).
- **Moved to escape the cycle guard (6c96ee39).** m1 made progression import missions at runtime, and
  Mission.ts → progression/arsenal closed a cycle. `transactArsenal` (rack/ownedActions mutation of `CampaignSave`, a
  progression concept) moved to src/sim/arsenal.ts. It is the only file of a new root package `sim`
  (packageGraph.ts:39-41), next to the remaining src/sim/progression/arsenal.ts. Two `arsenal.ts` files in two packages
  now share one concept.
- **Prose rewritten to pass the matcher.** QA clause and review text lost its level references: L3/batteries.ts:292 drops the
  PO trace "(the L5-08 tolerance)"; L4/L5/L7/L8/L9 nativeRows/reportPolicy/rows say "campaign hand-over" where they named
  the level. This is harmless in code but strips meaning, which shows the matcher is too coarse for human text.
- **Shapes that still pass (probes).** Identifier members and keys (`results.L6`, `{ L6: … }`), concatenation
  (`'L' + 6`) and numeric offsets. Live: L7/arrival.ts:23 `seed.results!.L6!.escapedSurvivors`.

**Fix (one lane, Terra or Sonnet; no sim change except the decor/anchor restores):**
1. Delete `campaignNeighbor` and the `count` parameter of `precedingCampaignLevels` (keep only the immediate predecessor
   and successor, as in src). Evac: `selected` defaults to "review includes my level", and the runner picks the policy
   of the reviewed level. L5 recognition pairs read L4's district through the district id L5 already declares
   (`aftermathLayout`), not an offset. L7 carried-save builds through `handedOverFrom(predecessor)` presets.
2. Matcher: also check `MemberExpression` property names, `Property` keys and `+` concatenations of a level prefix with a
   number. Add a fixture for every shape above. Let QA description fields (`clause`, `target`, review text) name
   acceptance ids (`L5-08`): one documented rule, not a per-file list. Restore the dropped references.
3. Restore `'look-l6-l9:tunnel'` (a stream label, not identity; if the matcher must stay, add a neutral constant in the
   L6 package with the same string, declared as an RNG stream id) or re-capture the L6 tunnel and accept the new scatter
   explicitly. Rename the D-SUBWAY anchor `photo-l6-exit-night` to a neutral district id (`exit-view`) used by both the L6
   photo spot and the L7 pair, so the pair is again one transform.
4. `transactArsenal` back into progression. Break the cycle by direction: Mission applies grants through
   `world.systems.progression` (an interface in the missions/level contract), or `missionStats` moves under a package
   below both. Do not leave a one-file root package.
**Lane:** R18-1 (tools + eslint + small src; Scene Lab capture of the L6 tunnel and the northgate pair).

### R18-2 The runtime-field owner scanner misses writes returned through the `result()` contract

**Live code.** `LevelController.result?(): Partial<MissionResult> & Record<string, unknown>` (level.ts:414).
`sharedRuntimeOwners` attributes a level's write when an object literal has a contextual type (recordLiteral,
sharedRuntimeOwners.ts:458-489), or when a class `implements` a contract (`suppliedValue`, :347-391). For the contract
path, `suppliedValue` stops at any expected type without `TypeFlags.Object` (:367). An intersection return type has
`TypeFlags.Intersection`, so it is never walked. An unannotated `result()` therefore writes shared result fields
invisibly. Live: L8 writes `escapedSurvivors` and `rescued` (LevelEightZoo.ts:687-695). `runtimeFieldSeams` declares
`LevelResults.escapedSurvivors` for `[6, 7]` only (runtimeFieldSeams.ts:405), and runtime-field-owners.test.ts passes
(re-run here). That is only possible while L8 goes unattributed: the declaration is false and the guard cannot see it.
The orchestrator typed L6's `result()` to make its write visible. L8, and any future level, gets the same exemption by
omitting the annotation. The `& Record<string, unknown>` arm also lets a controller return keys that no `LevelResults`
augmentation declares, which is an untyped back channel next to the typed one.

**Fix (Sonnet; guard first):**
1. `suppliedValue`: recurse into intersection (and union) members of the expected type and attribute each object part
   (`expected.isIntersection()` → walk `expected.types`). Add fixtures: an unannotated controller `result()` returning
   a shared field, an intersection contract, and a delegating wrapper (`result() { return this.level.result(); }`).
2. Contract: `result?(): Partial<MissionResult>`. Drop `& Record<string, unknown>`; level extras already come from
   `LevelResults` augmentation.
3. `escapedSurvivors` is a neutral shared result concept (R17 decision). Declare it as neutral data in
   `sharedRuntimeData` with the reason, or list `[6, 7, 8]`. It must not be a level-seam list that the guard cannot
   verify. The L6 annotation may stay.
**Lane:** R18-2 (tests/helpers + level.ts; after or with R18-3, which touches the same field).

### R18-3 The survivor hand-over is stored twice, and each package's hook returns the shared slot instead of its own group

**Live code.** r17-guard added a neutral `CampaignSave.handedOverSurvivors` (Campaign.ts:54-55) but kept the per-level
records. L6, L7 and L8 each write both in lockstep (L6/index.ts:81, L7/index.ts:133-134, L8/index.ts:198-199). Their
hooks are the same copied expression, `save.handedOverSurvivors ?? save.lNEscapedSurvivors` (L6/index.ts:79,
L7/index.ts:126, L8/index.ts:182). The hook is documented and catalogued as "each campaign package can return its own
departing survivor group" (level.ts:310-312, seams.ts:284), but all three return whichever level completed last.
Before 6ffaa343, L8's hook returned `save.l8EscapedSurvivors`, and the L7/L8 carry-ins read `l6`/`l7EscapedSurvivors`
directly. Now `campaignHandedOverSurvivors` (Campaign.ts:337-341) asks the package at `completedLevels - 1`, and that
package answers from the shared slot. `completeCampaignLevel` runs `recordCompletion` on replays too (carryover.ts:14).
So after a player replays L6 with `completedLevels = 7`, the L8 carry-in (L8/index.ts:193, L8/zoo/prepare.ts:19)
receives L6's replay group instead of L7's. `finaleRoster`'s L8 fallback (Campaign.ts:362-369) has the same fault.
Two stores, one copied accessor, one false contract comment: an agent cannot tell which record is authoritative. The
nightly test still reads `l6`/`l7EscapedSurvivors` (tests/nightly/campaign.test.ts:38-40), and the L7 QA tools read a
third place, `results[…].escapedSurvivors`, which no longer persists (minor m3).

**Fix (Sonnet; 60/60 fingerprints, save fixtures, replay test):**
1. One store. `escapedSurvivors` is now a shared result field, so `completeCampaignLevel` records the hand-over
   generically: `save.arrivingGroup = { from: level, survivors }`, written only when `n === completedLevels + 1`
   (forward progress), never on a replay. Delete `l6/l7/l8EscapedSurvivors` and the three copied `recordCompletion`
   lines, with a v3 save migration that maps the legacy records into the one store.
2. `handedOverSurvivors` hook: delete it for L6/L7/L8 (the generic record covers them). Keep it only where a level hands
   over something other than its result (L9 `crossingHandover.shelteredPassengers`). `finaleRoster` = L9 contribution ??
   `arrivingGroup`.
3. `keepArrivingGroup` copies `previous.arrivingGroup`. Add a test: complete L7, replay L6, start L8 → L8 roster = L7 group.
4. Nightly and QA tools read the store through `campaignHandedOverSurvivors`.
**Lane:** R18-3 (sim; before or together with R18-2).

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| m1 | `campaignEntries.destinationLevel` is never enforced, and unused entries do not fail | Campaign.ts:293-297 ignores `destinationLevel`; sim-seams.test.ts:19-27 checks ranges only | Check that the caller's level folder equals `destinationLevel` (scanner over `declaredCampaignEntry` calls); fail unused entries like `crossLevelFields` |
| m2 | Production code reads the guard catalogue | Campaign.ts:1 imports `levelSeams` to resolve `finaleStart` at runtime | Keep the entry data (source level) in the L10 package, with the catalogue entry naming it; or document seams.ts as runtime data |
| m3 | L7 QA tools read a result field that no longer persists | L7/carried-save.ts:37 `save.results?.[…]?.escapedSurvivors` with `assert(carried?.length)`; L7/arrival.ts:23 `results.L6.escapedSurvivors`; results keep stats only (carryover.ts:16-20). Regeneration would fail; arrival reads only legacy fixtures | Read through `campaignHandedOverSurvivors` (after R18-3) |
| m4 | Northgate pair camera regression | L7/layout.ts:126 `night-exit` [273,15] vs L6 spot `l6-exit-night` [268,15] (photoSpots.ts:58); spec epic-24:73 | In R18-1 step 3 |
| m5 | `l7-night-exit` and `pair-northgate-exit` are now the same transform under two names | L7/layout.ts:19, :125-126 | Resolves with m4 (the pair takes the L6 view) |
| m6 | README silent on `campaignEntries` and on the offset rule | src/levels/README.md:26 lists `crossLevelFields` only | One row: standalone entries from a non-adjacent level are declared in `campaignEntries`; never offsets |
| m7 | Hand-over seam reason is false | seams.ts:284 "each package … its own departing survivor group" (see R18-3) | Rewrite with R18-3 |
| m8 | `progressedSeed()` = `levelIds.at(-1)` | campaignOrder.ts:21-23; neutral and honest ("most progressed preset"), but the docstring should say tours seed from the last level's preset | Docstring |
| m9 | Delegating `result()` wrappers in five controllers | L1/L5/L6/L8 index.ts `result() { return this.level.result(); }`, L7 `?? {}` | Typed once by the contract after R18-2; no action beyond that |

## Summary

MAJOR: **3**.
- **R18-1.** The r17-guard tool fixes re-spelled foreign level ids as campaign offsets: `campaignNeighbor('L3', 4)`,
  `('L4', -1/3)`, `('L7', -4)`, `('L8', -5/-1)`, `('L5', -1)`, `precedingCampaignLevels('L7', 2)`. These are the
  `precedingCampaignEntry('L10', 2)` dodge rejected in R17-1. Other triggers were also dodged: the L6 decor RNG stream
  was renamed (it re-seeds the tunnel scatter, with no capture), L7's pair camera now uses a differently named anchor
  5 m away, and `transactArsenal` moved into a new one-file `sim` package to break the m1 cycle. Member and key shapes
  (`results.L6`) still pass the matcher.
- **R18-2.** `suppliedValue` skips intersection types, so writes returned through
  `result?(): Partial<MissionResult> & Record<string, unknown>` go unattributed. L8 writes `escapedSurvivors` while the
  declaration says `[6, 7]`, and the suite is green.
- **R18-3.** The survivor hand-over lives in a shared slot and in three per-level records written in lockstep. The three
  copied hooks return the shared slot, so a replay of an earlier level changes what L8 receives and the finale fallback.
Minor: 9.

Suggested order: R18-3 (sim, fingerprints + save migration + replay test) → R18-2 (guard helper + contract; same
field, so strictly after R18-3 or in the same lane), in parallel with R18-1 (tools, eslint, L6 decor/L7 anchor restore
with Scene Lab captures, arsenal back into progression). Minors m1/m2/m6/m7 go with R18-1, m3/m5 with R18-3, m8/m9 any lane.

What holds:
- All five R17-1 sites are fixed honestly, with one declaring level per augmented member enforced.
- `escapedSurvivors` is one shared result concept; L10's L8 start is an explicit declared entry, backed by a
  preservation test and a per-case rename proof for the 10 re-recorded fingerprints.
- The literal matcher covers bare, embedded, camelCase and interpolated ids in src and tool level folders.
- The read guard handles type-parameter and union keys.
- `keepArrivingGroup` no longer names records.
- The generic terrain builder is in tools/assets, with options from the layout specs.
- The shared panic bank has its own sprite, built through the ordinary path, with slice-identical PCM and no WAV.
- m1–m8 and m10–m12 are closed in shape.
- 19/19 on the four guard files re-run here.
