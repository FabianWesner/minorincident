# Review round 17 (Opus, read-only, main 1a1c1740, 2026-12-05)

Scope: src (sim, view, src/debug, src/content), tools (level folders and shared tools), tests/helpers/architecture, the
guard suite, the four catalogues (seams.ts incl. the new `crossLevelFields`, runtimeFieldSeams.ts, levelViewSeams.ts),
eslint.config.js. Lanes since round 16: r16-save (663aa306), r16-sim (5424d078 … 2a4fd04b), r16-tools (80ce24dc … 885ee199,
merged 5e91e0c0), r16-crossguard (89d85cba … ef0f0ebb, merged 1a1c1740), orchestrator cb84dd6d. Not re-reported: guard
runtime, L4 outside-wire time, runner slowness, R14-m8, WebM TrackUID, look:capture reference image, the listed QA/game failures.

Method: re-check of every R16 site by name and line; `git diff 4a139c6d..HEAD` (182 files outside docs/reports) read per
commit for the source-owner fixes (20322ca0, 72e6568d, 96dfc0ae, d05c0520, ce30da83, f68221f7, 21f03a28, 42abb70f, 89d85cba,
151d5ee8, cb84dd6d); read of the new `no-cross-level` rule, `levelOwnedReads.ts` level-file branch, `entityFieldOwnerLevels`
/`entityFieldIdentity`, crossLevelReferences.ts, the hand-over catalogue; grep of foreign `lN…` identifiers and bare `'LN'`
in src/levels, tools/qa/acceptance/levels and shared src. `npx vitest run` of cross-level-references, level-owned-reads,
packages-and-cycles on 1a1c1740: **3 files, 17/17 green** (the rest of the suite writes transient fixtures into the repo and
was not re-run; crossguard reports 46/46). **Lint probes** (`eslint --stdin` with existing filenames, nothing written):
tools/qa/acceptance/levels/L5: `'L7'`, `{ seedLevel: 'L10' }`, `'tools/qa/acceptance/levels/L7/runner.ts'`, `'music-L10-fx'`
— all clean; `'l7.follower'` flagged. src/levels/L5: `'l6EscapedSurvivors'`, `'l7_alarm'`, `` `l${n}.follower-alarm` ``,
`'L7Alarm'` — clean; `'L7'`, `'tension-L7'`, `import '../L7/data'` flagged. Shared src (carryover.ts):
`K extends 'l6EscapedSurvivors' | 'l7EscapedSurvivors'`, `'l1arc'`, `'music-L1'` — clean. src/content: `'l7.follower-alarm'` — clean.

Verdict: **3 MAJOR findings** (R17-1, R17-2, R17-3) and 12 minor. Round 16: R16-1 PARTLY, R16-2 PARTLY (mechanisms fixed;
guard bypassable → R17-2; cue bank → R17-3), R16-3 FIXED in shape but with a guard dodge in its wake (R17-1).

## Status of round-16 findings

| # | Status | Evidence on 1a1c1740 |
|---|---|---|
| R16-1 tools boundary by location | PARTLY | Generic tools back in shared folders with a level argument (tools/look/capture.ts, tools/ops/prod-probe.mjs, tools/qa/release-ab-effects.mjs, tools/playeranim/*); package.json:47-50 and preview/player-anim.html:2 fixed; scenario-registry.ts:1-5 iterates `levelQaPackages()`; targets.ts keeps globals + registry lookups, L2 contributes its bridge window; crowd bakes from `levelPackages()` (bake-civilians.ts:14), audio synthesis from `LevelAudio.synthesis` with duplicate-category throw (levelAudio.ts:99-107), `music-L10-fx` branch gone, LICENSES regenerated. Open: tool-folder id check only sees `lM.`/`lM-` prefixes (R17-2); L9/build-terrain.ts is a generic chunker used by L10 (R17-2); the weapon A/B kept `'L4'` by moving it into a JSON (R17-1); two non-roots still on the root list (m4) |
| R16-2 cross-level dependencies | PARTLY | One `raiseEscortAlarm` (src/sim/npc/escortAlarm.ts) used by L5:69, L6:35, L7:71; shared `follower.alarm` event (events.ts:34) → `civilian.hey`; L7/events.ts and L7/alarms.ts deleted; `street.panic.*` bank (audioCues.ts:602-611); one headless camera (tools/qa/acceptance/frustum.ts) with `viewScale` from L3 data (L3/data.ts:325); `seedVoteVerdict` neutral (targetPolicy.ts:63); ledgers own anchors only; `level/no-cross-level` on src/levels, QA and bot level folders; read/write guard roots members at the declaring level with `crossLevelFields`. Open: the guard is bypassable by realistic shapes and leftovers remain (R17-2); the shared cue bank lives inside L1's sprite (R17-3); alarm wiring still copied (m5) |
| R16-3 two hand-over channels | FIXED (residue R17-1) | `MissionResult` = shared stats (types.ts:82-90) + `LevelResults` augmentation; results persist stats only (carryover.ts:16-25); MissionUI asks `objective.resultRows` (MissionUI.ts:265-285); hand-overs via `CampaignLevelRecords` (l6/l7/l8EscapedSurvivors, l7Companion) with per-level migrations; `shelterEntry` declared and validated by L4 (L4/saveRecord.ts:43-49); Reyes in `survivorCast` (survivorRoster.ts:67-70). Residue: `LevelResults.survivors` declared by four levels, `escapedSurvivors` by three, two of them added only to satisfy the new guard (R17-1); `keepArrivingGroup` names two level records in shared code (R17-2) |
| R16-m1 apron literal | FIXED | `stationApronY` (L2 data.ts:267) used by layout.ts:394, mission.ts:64, L2Props.ts:171 |
| R16-m2 deprecated TSImportType selector | PARTLY → m2 | Three `noLevel*` selectors use `source.value`; `no-cross-package-import` (eslint.config.js:682) and `no-test-import` (:822) still read `node.argument?.literal?.value`; vitest still prints the deprecation |
| R16-m3 L2 tool key in shared types | FIXED (residue m8) | `ride?: unknown` (levelTools.ts:11-12); dead alias `LevelVehicleRideMotion = LevelVehicleMotion` (:14) |
| R16-m4 bot option values | FIXED | `BotOptions = Readonly<Record<string,string>>` (contract.ts:5); L2/L3/L4 bots declare their shapes |
| R16-m5 copied save helpers | FIXED | L5/saveRecord.ts:4 imports `isSaveStringArray`, `validCivilian` |
| R16-m6 Reyes side table | FIXED | `survivorCast` entry; `survivorLabels` deleted |
| R16-m7 view-seam destructuring | FIXED | crossguard fixture covers renamed, quoted, computed, assignment bindings of `this.registry` |
| R16-m8 level-named asset builders | FIXED | tools/assets/README.md:3 states the content-ownership rule |
| R16-m9 one-level diagnostics fields | FIXED | each field in tools/qa/acceptance/levels/diagnostics.ts:16-45 has a one-line reason; `civilianModels`/`audioSynthesis`/`staticBakeDistricts` left QA |
| R16-m10 stale license path | FIXED | both LICENSES.md name src/levels/L10/audio/synthesis.ts |

**Syntax-dodge check (task 1, `git log 4a139c6d..HEAD`).** Five changes satisfied a guard by moving or re-spelling the
trigger instead of changing ownership — see R17-1 (89d85cba, 20322ca0, 72e6568d, 42abb70f, 96dfc0ae). The real promotions
(escort alarm, panic cues, facility bell, station collider ids derived from the placement ce30da83, aftermath retirement
predicate f68221f7, `BusRadio.recordingUrl`) are honest.

**Orchestrator merge notes.** cb84dd6d is honest: the dynamic `result[k]` over a type with level fields was a real
type-dropping read, and explicit typed reads validate the same six numbers; but it is the third copy of the stat list (m1).
L5's legacy reject in `validL5Save` (saveRecord.ts:44-46) restates the migration's postcondition — harmless, keep or drop.
The crossguard leftovers are real: L10/layoutBuild.ts:6,9 runs `tools/qa/acceptance/levels/L9/build-terrain.ts`, and
L1–L4 tourData.ts seed with `seedLevel: 'L10'` — both pass every rule (R17-2). The L8/L9 `pursuit` read removals
(89d85cba) are behaviour-neutral per 60/60 fingerprints; accepted.

## Major findings

### R17-1 Five guard triggers were moved or re-spelled instead of fixed (the round-14 lesson, again)

**Live code.**
- **Co-declaration to become an owner.** The new field guard treats a level as owner when it *also* declares the member
  (levelOwnedReads.ts:81 `!declaredLevels.includes(currentLevel)`; owners = every level with a declaration,
  entityFieldWriters.ts:157-163). 89d85cba ("guard cross-level field access") added `survivors?: string[]` to L6's and
  L8's `LevelResults` (L6/saveRecord.ts:9, L8/saveRecord.ts:5) so their migrations' reads stop being cross-level.
  `LevelResults.survivors` now has four owners (L5:17, L6, L7:9, L8) and `escapedSurvivors` three (L6, L7, L8). Any level
  can silence a cross-level finding by adding one line to its own augmentation; an agent cannot tell which level owns
  `survivors` (L5 roster keys? L7 statistics? L8 writes `survivors: []`, LevelEightZoo.ts:689).
- **Level identity as an offset.** L10's preset was `preset('L8-default')`; 20322ca0 made it
  `precedingCampaignEntry('L10', 2)` (L10/preset.ts:9, Campaign.ts:282-288). Same dependency on L8, now invisible to every
  rule and wrong the day a level is inserted; the test pins it by naming L8 (campaign-preceding-entry.test.ts:7).
- **Literal moved into lint-exempt content.** 72e6568d moved L4's convoy spawn point, tier and the `'L3-bus'` provenance
  label into `convoyEvacueeSeed` in shared district content (fairhaven/camp.ts:301-306), the one src folder that may name
  any level (eslint.config.js:77). The label is written once (L4 convoy.ts:71) and read by nothing.
- **Literal moved into JSON.** 42abb70f keeps the weapon A/B lighting as `"time": "L4"` in a new one-key file
  tools/qa/fixtures/release-ab-effects-lighting.json, read at release-ab-effects.mjs:19,26. `'L4'` is only a *former*
  name of `'clear-afternoon'` (timeOfDay.ts:467-474); the honest change is the current name.
- **Disable instead of rename.** 96dfc0ae moved L1's `'L1.delivered'` line into shared dialogue behind
  `eslint-disable-next-line level/no-level-id-literal` (data/dialogue.ts:7-8); L10 now emits it (LevelTenEpilogue.ts:67).
  The id is runtime-only (dialogue event, matched in L1/views/audio.ts:61), so a neutral id costs nothing.

**Fix (one lane, Sonnet or Terra; fingerprints 60/60, save fixtures):**
1. Guard: an augmented member name may be declared by exactly one level (fail on a second declaring level; fixture).
   Migrations read legacy payloads as raw JSON (they already spread `Record<string, unknown>`), so delete `survivors` from
   L6/L8 `LevelResults`; L7 renames its statistic or reads L5's via a declared seam.
2. `escapedSurvivors` is one concept written by L6/L7/L8: either declare it once as a neutral optional result field in
   types.ts (a shared concept, not level identity) or give each level its own name; same for the three
   `lNEscapedSurvivors` records (see R17-2 step 3).
3. L10 preset: build from L9's hand-over (`handedOverFrom` of the preceding level, then L10's own weapon strip) if the
   saves are equal, otherwise declare the dependency in the seam catalogue; drop the `steps` parameter.
4. `convoyEvacueeSeed` back into L4 (data.ts); provenance label neutral (`'retreat-bus'`) or a declared L3→L4 seam.
5. `time: 'clear-afternoon'` inline in release-ab-effects.mjs; delete the JSON. 6. `'delivery.confirmed'`; drop the disable.
**Lane:** R17-1 (with R17-2's guard part in one lane or strictly after it: both touch levelOwnedReads.ts and eslint.config.js).

### R17-2 The cross-level guards miss realistic shapes, and four tool leftovers plus one shared helper use them

**Live code.**
- **Tool level folders check only `^lN[.-]`** (eslint.config.js:333). Bare ids, path strings and embedded ids pass
  (probes). Live: L10/playtest.ts:443 `if (previous !== 'L9')`; L8/playtest.ts:47 `scenario==='L7'`;
  L1–L4 tourData.ts `seedLevel: 'L10'` (L1:5, L2:3, L3:3, L4:3; consumed by tools/qa/ab.ts:302);
  L10/layoutBuild.ts:6,9 run `levels/L9/build-terrain.ts`, a generic streamed-district chunker with a district allowlist
  `['D-CROSSING', 'D-CURE']` (build-terrain.ts:11-12) — a shared asset tool filed in L9.
- **src level folders:** the pattern needs `.`, `-`, `/` or end after the id (:332). `'l6EscapedSurvivors'`, `'l7_x'`,
  `'L7Alarm'` and any interpolated template (`` `l${n}.…` ``, only `quasis[0]` is read, :341) pass. Live:
  L7/preset.ts:13 and L8/preset.ts:14 pass another level's record name as a string.
- **Shared src names level records and categories unseen:** Campaign.ts:317
  `keepArrivingGroup<K extends 'l6EscapedSurvivors' | 'l7EscapedSurvivors'>`; audioCues.ts:602-649 `'l1arc'`, `'music-L1'`
  (:80) — `no-level-id-literal` in shared src does not match `lN` followed by a letter (probe).
- **Read guard holes:** in shared code a type-parameter key (`previous?.[record]` with `record: K`) is neither literal,
  union nor string-like (levelOwnedReads.ts:290-306), so the generic read of L6/L7 records in `keepArrivingGroup` is never
  checked; in level files only single string-literal element keys are checked (:205-207), so a two-member union key reads
  any foreign record unflagged.

**Fix (Terra; guard part first, fixtures for every shape above):**
1. One identity matcher for tool and src level folders: `(^|[^A-Za-z0-9])[lL](10|[1-9])(?![0-9])` anywhere in a literal
   or any template quasi, path-like strings included; shared src `no-level-id-literal` gains the same `lN[A-Z_]` form
   (ratchet existing hits, fix the new ones).
2. Read guard: resolve type-parameter keys through `getBaseConstraintOfType` and check unions in level files like in shared.
3. Live fixes: `keepArrivingGroup` asks the giving package (`levelPackage(previous level).campaign.handedOverSurvivors`,
   the hook L8 already has, L8/index.ts:181) instead of a literal union; L7/L8 presets stop naming foreign keys.
   build-terrain → tools/assets/build-terrain.ts with the district from the layout spec, no allowlist; tours seed through a
   neutral `progressedSeed` from tools/qa/acceptance/campaignOrder.ts; L10/L8 playtests use the campaign-order
   predecessor instead of `'L9'`/`'L7'`.
**Lane:** R17-2 (Terra; same lint file as R17-1 — one lane or strictly sequential).

### R17-3 The shared panic/alarm cue bank is hard-wired into L1's sprite file

**Live code.** audioCues.ts:602-612 declares the shared `street.panic.*` and `facility.alarm-bell` cues with
`category: 'l1arc'`, then pins them at hard-coded offsets inside L1's sprite (`panicOffsets = [13.81 … 24.21]`, `17.93`,
:642-645), deletes L1's cursor (`offsets.delete('l1arc')`, :646), hard-codes the sprite length (`29.95`, :649, used by
`categoryDuration` :654), and `registerCues` gained a cursor skip that only works when L1 registers its cues in exactly
the interleaved order (:630-635; L1/views/audio.ts:13-31 places `streetPanicGlassCue` etc. between its own cues). The
sprite layout now has two owners: L1's registration order and shared fixed numbers. Inserting or resizing one L1 cue
shifts L1's computed slices while the shared ones stay put — overlapping slices, wrong sounds, and
street-panic-audio.test.ts:4-10 only pins the shared numbers, not consistency. tools/audio/build.ts:237 still branches on
`category === 'l1arc'`. Done to keep shipped sprite bytes unchanged, which the r16-tools PCM method can verify without.

**Fix (Sonnet):** the shared bank gets its own sprite category (`street-panic`, registered by audioCues like any shared
bank); delete `panicOffsets`, `spriteDurations`, the cursor skip and `offsets.delete`; L1 lists only its own cues; bitrate
from category data, not the `'l1arc'` branch; regenerate both sprites, prove slice PCM equality per cue (as r16-tools did
for the farm bank), regenerate LICENSES. Browser QA: L1 opening + L2 checkpoint panic, L1 facility bell.
**Lane:** R17-3 (independent of R17-1/2).

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| m1 | Shared stat list copied three times | carryover.ts:16-24, MissionUI.ts:98-105 and :243-247, Save.ts:455 (cb84dd6d) | `missionStatKeys` tuple + `missionStats(result)` in types.ts; the guard now checks finite unions (151d5ee8) |
| m2 | R16-m2 residue | eslint.config.js:682, :822 `node.argument?.literal?.value` | `node.source?.value` |
| m3 | Two rules for one concept | `level/no-cross-package-import` and `level/no-cross-level` both report the same src import (probe: 2 errors) | Keep `no-cross-level`; delete the older rule or its src/levels scope |
| m4 | Root list stale and duplicated | `LEVEL_PATH_ROOTS` (eslint.config.js:55) still exempts scenario-registry.ts and targets.ts, which import no level path; list copied in level-no-self-id.test.ts:83; coverage is transitive, so any file importing the registry "covers all levels" | Roots = files that import level paths themselves; one exported list |
| m5 | Escort alarm wiring still copied | L5 LevelFiveAftermath.ts:56-74 and L6 LevelSixSubway.ts:26-41: identical attack/grab subscription and `alarm()` wrapper | `installEscortAlarm(world, rows, texts)` in escortAlarm.ts |
| m6 | Catalogue entries name a shared type as L4-owned | seams.ts:120-122 `Anchor.x/z/yaw` declaringLevel 4 — artifact of L5 reading `shelterEntry ?? anchor(...)` (L5:360) through a union symbol; no check that catalogue entries are still used | Type `shelterEntry` as `Anchor`; identity from the level declaration; fail unused `crossLevelFields` entries |
| m7 | Hand-over discovered by presence | L7/layout.ts:126 `levelPackages().find(level => level.subwayExitView)?.subwayExitView as PlacementTransform`; the transform is D-SUBWAY district data placed on `LevelPackage` | Read the anchor from district content (or the declared seam), no `as` cast over `undefined` |
| m8 | Dead alias | levelTools.ts:14 `LevelVehicleRideMotion = LevelVehicleMotion`, one user (L2 labRide.ts:17) | Delete |
| m9 | Shared recordings keyed by level file stems | scoreRecordings.ts:3-4 `'calm-L1'`, `'tension-L7'` | Acceptable; rename the shipped files when audio is next regenerated |
| m10 | Debug pane uses former mood names | Debug.ts:33 `['L1'…'L6', 'golden', 'night']` (former names, timeOfDay.ts:467) and :109-115 "Load L1" | Options from `Object.keys(timeOfDay)`; look spots for the active level |
| m11 | Per-file determinism exemption | L10/audio/synthesis.ts excluded by name (eslint.config.js:1179); `sourcePath` repeated as a string (L10/views/audio.ts:72) | Move under L10/views/ (already exempt); derive the path |
| m12 | Level README silent on the new rules | src/levels/README.md has no `crossLevelFields` hand-over catalogue or `no-cross-level` entry | One row: hand-overs are declared in seams.ts `crossLevelFields`; levels never name another level |

## Summary

MAJOR: **3** — R17-1 five guard triggers were moved or re-spelled instead of fixed: L6/L8 re-declare `survivors` to become
its owner (the field guard counts every declaring level as owner, so `survivors` has four owners and `escapedSurvivors`
three), L10's L8 dependency became `precedingCampaignEntry('L10', 2)`, L4's `'L3-bus'` moved into lint-exempt district
content, the A/B `'L4'` lighting moved into a one-key JSON (the current name is `'clear-afternoon'`), `'L1.delivered'` sits
in shared dialogue behind an eslint-disable; R17-2 the cross-level guards miss bare ids and paths in tool folders,
camelCase/underscore/interpolated ids in src, `lN`+letter ids in shared src, and type-parameter or union keys in the read
guard — live: L10 runs L9's terrain builder, L1–L4 tours seed with `'L10'`, L10/L8 playtests name `'L9'`/`'L7'`, shared
`keepArrivingGroup` names two level records; R17-3 the shared panic/bell bank is pinned at hard-coded offsets inside L1's
`l1arc` sprite with a cursor hack in `registerCues`, so the sprite layout has two owners. Minor: 12.

Suggested order: R17-2 guard part → R17-1 (same lane or strictly sequential: eslint.config.js, levelOwnedReads.ts; sim
parts need 60/60 fingerprints and save fixtures) in parallel with R17-3 (audio only, PCM evidence, L1/L2 Scene Lab
listen) → minors (m1/m5/m8/m10 any small lane; m2/m3/m4/m6/m12 with R17-2).

What holds: R16-3's shape (stats-only results, `LevelResults`, records as the one hand-over channel, L4 owns `shelterEntry`,
`resultRows`); one escort-alarm mechanism and shared event; one headless camera with L3's scale as data; generic tools back
in shared folders with level arguments and working scripts; shipped asset inputs from level packages with duplicate
throw; source-folder `no-cross-level` on imports, exports, type and dynamic imports; field guard roots members at their
declaring level with a catalogue carrying declaring/reading/writing levels; R16-m1, m3-m10 closed; 17/17 on the three
guard files re-run here.
