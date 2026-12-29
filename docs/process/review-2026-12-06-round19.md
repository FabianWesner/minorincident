# Review round 19 (Opus, read-only, main 540a33d4, 2026-12-06)

Scope: src (sim, view, content, debug), tools (level folders, campaignOrder, scenelab evac), tests/helpers/architecture,
the guard suite, the catalogues (seams.ts, runtimeFieldSeams.ts, levelViewSeams.ts), eslint.config.js. Lanes since round 18:
r18-handover (6738033b, 3200e682, 98be2db0), r18-guard (587e0eeb, 33e408be, fe797915, integration ec3ca87c/7b688aaa),
merges 3e96724e/52fb6b97, orchestrator 540a33d4. Not re-reported: guard runtime, L4 outside-wire time, runner slowness,
R14-m8, WebM TrackUID, look:capture reference image, the listed QA/game failures.

Method: every R18 site re-checked by file and line; `git diff 3b0b59cc..540a33d4` (60 files) read in full, every removed
line that named a level compared with its replacement (task 1). Read of the new `no-cross-level` member/key/concat
checks and description/Rng/campaign-entry exemptions, `suppliedValue`, the campaign-entry scanner, Campaign.ts hand-over
helpers, Save.ts migration/validation, both lane reports. `npx vitest run` of level-no-self-id, sim-seams and
packages-and-cycles on 540a33d4: **3 files, 18/18 green**. **Lint probes** (ESLint API `lintText`, nothing written to the
repo): 20 shapes, results below. **Runtime probe** (tsx script in the scratchpad, nothing written to the repo):
`debugCampaign('L8' | 'L7', save)` for a save at completedLevels 9 and 10.

Verdict: **2 MAJOR findings** (R19-1, R19-2) and 10 minor. Round 18: R18-1 PARTLY (five of seven offset sites fixed
honestly, decor stream and pair anchor restored with proofs, arsenal back in progression; the L7 offset returns as a
composition of the immediate helpers and L5's scene generator was re-spelled: R19-2); R18-2 FIXED; R18-3 PARTLY (one
store, but the accessor still mixes it with L9's contribution and shared code now encodes level numbers: R19-1).

## Status of round-18 findings

| # | Status | Evidence on 540a33d4 |
|---|---|---|
| R18-1 offsets | PARTLY | `campaignNeighbor` and the `count` form deleted (campaignOrder.ts:4-29); evac offsets replaced by runner selection (evac-bus.ts:19-20); L9/L10/L8 use immediate helpers. Open: L7/carried-save.ts:14-15 composes `precedingCampaignLevel(precedingCampaignLevel('L7'))` = the old `precedingCampaignLevels(target, 2)`; L5/gen-scenes.mjs re-spelled (R19-2) |
| R18-1 matcher | PARTLY | member, key and literal `+` concat checks (eslint.config.js:379-411), fixtures level-no-self-id.test.ts:103-112. Probes still pass: `levelAt(6)`, `levelIds[5]`, `'L' + n`, `'L' + (5 + 1)`, `['L', 6].join('')`, nested immediate helpers, `{ setup: { level: 'L6' } }`, `{ target: 'L6' }` in QA folders, `declaredCampaignEntry('x', 'L3')` in tool folders (R19-2) |
| R18-1 decor stream / pair anchor | FIXED | L6/decor.ts:30 `'look-l6-l9:tunnel'` restored, 88/88 transforms identical (SHA in r18-guard report); D-SUBWAY `exit-view` [268,3.9,15] shared by L6 photo (photoSpots.ts:59) and L7 pair (L7/layout.ts:127); Scene Lab captures taken |
| R18-1 arsenal package | FIXED (judged, m1) | src/sim/arsenal.ts deleted; `transactArsenal` in progression/arsenal.ts:15; Mission calls `world.applyArsenalTransaction` (Mission.ts:545, SimWorld.ts:142-145); 0 cycles. Events dropped by the move restored in 540a33d4 with an assertion (m2) |
| R18-1 prose | FIXED | L3/batteries.ts:292, L4/L5/L7/L8/L9 rows and policies name their levels again, under a documented description exemption (eslint.config.js:335) |
| R18-2 owner scanner | FIXED | `suppliedValue` walks intersections (sharedRuntimeOwners.ts:367-370); fixture for an unannotated delegating `result()` (runtimeOwnerFixtures.ts:42-59); contract `result?(): Partial<MissionResult>` (level.ts:414); declaration `[6, 7, 8]` (runtimeFieldSeams.ts:405); L6 annotation removed and still attributed |
| R18-3 hand-over | PARTLY | One store `arrivingGroup`, written only on forward completion (carryover.ts:15-16); per-level records and copied hooks deleted; replay test and v3 fixture (save-progression.test.ts:130-150). Open: `keepArrivingGroup` and `campaignHandedOverSurvivors` still merge L9's crossing roster into the same accessor, and Save.ts bounds the store by level number (R19-1) |
| m1 destinationLevel | FIXED (gap R19-2) | sim-seams.test.ts:76-100 checks destination, source and unused entries, but scans src/levels only while the lint exemption (eslint.config.js:390) also covers tool level folders |
| m2 catalogue at runtime | FIXED | Campaign.ts imports no seams; source passed by L10/preset.ts:9 |
| m3 L7 QA readers | PARTLY | carried-save.ts:38 and arrival.ts:24 read `campaignHandedOverSurvivors`; arrival.ts reads the archived v2 save without `migrate()` and now crashes (minor m3) |
| m4 northgate pair | FIXED | pair [268,3.9,15] = L6 `l6-exit-night` |
| m5 two names one transform | FIXED | `l7-night-exit` [273,…] and the pair [268,…] differ again |
| m6 README | FIXED | src/levels/README.md:26 |
| m7 seam reason | FIXED | seams.ts:284 names L9's crossing only |
| m8 progressedSeed doc | FIXED | campaignOrder.ts:24 |
| m9 delegating wrappers | FIXED | typed by the contract |

**Syntax-dodge check (task 1, `git log 3b0b59cc..HEAD`).** No file was moved into a level folder or out of a guard's
reach; the one move (src/sim/arsenal.ts → progression) is the requested reversal. The Rng exemption fixes the guard rather
than the code, as the round-18 lesson asks. Two new dodges (R19-2): the L7 offset rebuilt from two immediate-helper calls,
and the L5 recognition scene renamed `-l4` → `-w0` with the crop switched from the predecessor to `'L5'`, which also changes
what the generator produces. One new shape in shared code (R19-1): a level bound written as `Number(from.slice(1)) > 8`,
which the shared rules flag as `'L9'` but not as a number.

**Orchestrator merge notes.** 540a33d4 is correct and needed: the lane re-typed rather than moved `transactArsenal` and lost
the `acquired` events. The new assertion in save-progression covers it. `SimWorld.applyArsenalTransaction` points the right
way: the composition root wires progression into missions, and missions keep only a type dependency on `SimWorld`. It is
not a cycle in disguise. It is a one-off forwarder on a 781-line root class, though, and the package graph cannot see the
logical missions → progression use. A declared port would show it (minor m1).

## Major findings

### R19-1 The hand-over accessor still has two sources, and shared Save.ts bounds the store by level number

**Live code.**
- `campaignHandedOverSurvivors` (Campaign.ts:333-338) returns the giving package's `handedOverSurvivors` hook (only L9:
  L9/index.ts:135 `crossingHandover.shelteredPassengers`) **or** `arrivingGroup`. `keepArrivingGroup` (Campaign.ts:324-331)
  copies that mixed value into `arrivingGroup` with `from: levelIds[previous.completedLevels - 1]`, so `from` names the
  level that completed last, not the one that handed the group over. R18-3 step 3 ("`keepArrivingGroup` copies
  `previous.arrivingGroup`") was not followed.
- Save.ts bounds the concept with level numbers in shared code: `validArrivingGroup` rejects `Number(value.from.slice(1)) > 8`
  (Save.ts:387) and `migrateSurvivorHandover` accepts only `Number(completed) < 9` (Save.ts:336). The guards cannot see this
  shape. A probe in src/sim/progression flags `s.from === 'L9'` (no-level-identity, no-restricted-syntax) but passes
  `Number(s.from.slice(1)) > 8`.
- **Live bug (runtime probe).** `debugCampaign('L8', save)` with completedLevels 10 gives `arrivingGroup.from = 'L10'`
  (L8's stale group relabelled). With a fresh `L10-default` save (completedLevels 9, crossing committed),
  `debugCampaign('L7', …)` gives `from = 'L9'` and L9's sheltered passengers as L7's arriving group. **`validateSave` is false
  in both cases**, so `SaveStore.write` throws (Save.ts:603). The path is debug level-list starts (GameUI.ts:523) and
  testApi.
- Stale contract text: Campaign.ts:332 "including legacy level-owned records"; level.ts:310-311 and Campaign.ts:355-356
  "highest level number with a contribution", while `finaleRoster` takes the first package that has a hook
  (Campaign.ts:360).
- The legacy migration exists four times. L6/L7/L8 saveRecord.ts each copy the same "legacy key or result → `arrivingGroup`
  when `completedLevels === N`" body (L6:9-19, L7:13-30, L8:47-58), and Save.ts:330-339 adds a fourth for the shared field.

An agent cannot tell from this code whether `arrivingGroup` means "the group the last forward completion handed on" or
"whatever the previous campaign boundary contributes". The validator then encodes the answer as "levels 1-8".

**Fix (Sonnet; fingerprints 60/60, save fixtures):**
1. `keepArrivingGroup` copies `previous.arrivingGroup` verbatim. `campaignHandedOverSurvivors` returns `save.arrivingGroup?.survivors`
   only. Rename the L9 hook to what it is (`finaleContribution`) and call it from `finaleRoster` alone. Fix the three comments.
2. Remove the numeric bounds. `validArrivingGroup` checks `isLevelId(from)` and `levelNumber(from) <= completedLevels`.
   The migration needs no bound once step 1 holds, because only L6-L8 codecs produce legacy groups.
3. Write one shared helper `foldLegacyHandover(raw, level, legacyKey)` in progression. Each level codec calls it with its own
   key, so the level keeps its name and the body exists once.
4. Tests: debug start of L7 and of L8 from completedLevels 9 and 10 saves gives a valid save and an unchanged arriving
   group; a fixture with a numeric level bound in shared src fails the shared rule (see R19-2 step 3).
**Lane:** R19-1 (sim/progression + three saveRecord.ts; no view).

### R19-2 The offset dodge returns through composition and a scene rename, and the matcher has realistic gaps

**Live code.**
- **Composed offset.** L7/carried-save.ts:14-15 `sourceLevel = precedingCampaignLevel(target)`,
  `predecessor = precedingCampaignLevel(sourceLevel)`, then it runs both (:22). That is `precedingCampaignLevels('L7', 2)`
  from round 18 and the `precedingCampaignEntry('L10', 2)` from round 17, spelled so the lint name ban (eslint.config.js:408)
  cannot see it. The L7 tool still depends on L5 specifically.
- **Scene renamed with a behaviour change.** L5/gen-scenes.mjs:24-29 renamed the recognition reference
  `qa-l5-pair-${key}-${precedingLevel}` → `-w0` and changed `crop(precedingLevel, …)` → `crop('L5', …)`. The note still says
  "in L4 (clean, intact)". Scene Lab prepares `layout.level` through that level's own layout hooks
  (SceneLab.ts:602-603 → `preparePresetLayouts`), so a regeneration would crop L5's prepared W5 layout as the clean half of
  every pair. The committed specs (specs/scenes/qa-l5-pair-*-l4.json, `"level": "L4"`) were not regenerated, so the
  generator and the specs now disagree. The only reason for the rename was the `l4` in the file name.
- **Matcher gaps (probes, all pass in a foreign level folder):** `levelAt(6)`, `levelIds[5]`, `'L' + n` (non-literal),
  `'L' + (5 + 1)`, `['L', 6].join('')`, `precedingCampaignLevel(precedingCampaignLevel('L7'))`. The description exemption
  (eslint.config.js:335-357) walks every ancestor property, so `{ setup: { level: 'L6' } }` passes, and `target`/`setup` are
  keys that also carry executable values. `declaredCampaignEntry(anyName, 'L3')` is exempt in tool level folders too
  (:390), but the catalogue check (sim-seams.test.ts:79) scans only src/levels, so a tool can start from any level
  without a catalogue entry. Shared src: numeric level bounds pass (R19-1).

**Fix (Terra or Sonnet; tools + eslint, no sim change):**
1. L7 carried-save: start from L7's own predecessor preset (`adjacentCampaignPreset(target, -1)`) and run only the
   immediate predecessor. If L6's run needs L5's native result, the L6 QA package owns a carried-save producer and L7
   consumes L6's artifact. A level tool never reaches two levels back.
2. L5 gen-scenes: crop the reference from the unprepared district (`level` omitted, raw D-FAIR base). Alternatively, L5
   declares its pre-fall layout source in its own data. Name the file for what it shows (`-before`), regenerate, and replace
   the committed `-l4` specs in the same commit with a capture pair.
3. Matcher: in level folders, flag numeric literal arguments of `levelAt`/`levelPackage` and numeric index access on
   `levelIds`. Flag any `+`, `concat` or `join` that combines a bare `L`/`l` literal with a non-literal. Campaign-order helpers
   accept only the own-level literal or a const bound to it, not another helper's result. Make the description exemption a
   direct property value only (no ancestor walk) and drop `target` and `setup` (QA rows can name ids in `clause`/`review`).
   Limit the `declaredCampaignEntry` exemption to src/levels, or extend the scanner to tool level folders. In shared src,
   add a no-restricted-syntax for `Number(x.slice(1))` and comparisons of `levelNumber(...)`/`completedLevels` with literals
   above 1. Add a fixture for every shape listed above.
4. Delete the dead-name ban for `campaignNeighbor`/`precedingCampaignLevels` (:408) once step 3 covers the shape.
**Lane:** R19-2 (tools + eslint + fixtures + one Scene Lab capture pair for L5); in parallel with R19-1. The shared-src
numeric rule lands after R19-1 removes Save.ts:336/387. Save.ts:270 (minor m10) is moved in the same lane or allowlisted
with a reason in the lint fixture until it is moved.

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| m1 | Arsenal mediator is a concrete forwarder on SimWorld; three entry points | SimWorld.ts:142-145; L8Gate.ts:28 uses it; L10/edgeFixtures.ts:98,146,262 and save-progression.test.ts call `transactArsenal` directly | Declare `arsenal.apply(add, remove)` on the mission/level world contract (or on `systems.progression` as a service), wired by root; all callers use it |
| m2 | The move re-typed the function and lost behaviour | 587e0eeb dropped `acquired` + `pickup.collected`; restored 540a33d4 | Lane rule: moves are `git mv` plus an import fix, diffed for an identical body |
| m3 | L7 arrival tool crashes on its archived save | arrival.ts:23-24 parses the v2 archive (`results.L6.escapedSurvivors`, no `arrivingGroup`) without `migrate()`; `campaignHandedOverSurvivors(seed)!` is undefined | `migrate()` + `validateSave` before reading, or regenerate the archive |
| m4 | `EvacPolicy.selected` is dead, and L3 lost its negative-run exclusion | every policy inherits `() => true` (evacPolicy.ts:9,23); before 33e408be L3 had `!negative && …`; evac-bus.ts:148 still calls it | Delete `selected`; if L3 must skip negative runs, add a declared `negativeFixture: false` |
| m5 | eslint reads the catalogue by text split and special-cases one field | eslint.config.js:9-13 splits seams.ts on `'crossLevelFields: {'`/`'\n  },\n  events:'`; :374 hard-codes `CampaignWorldRecords.level1`; the allowance is per member name, not per record (L8 may write `.l7Companion` on any object) | Export the catalogue as data the config imports; match the receiver type in a TS check instead of the bare name |
| m6 | Rng label exemption undocumented | eslint.config.js:360 exempts every second argument of a callee named `Rng` | One README line: RNG stream labels are not identity |
| m7 | Shared D-SUBWAY anchor id lives in the L6 photo table, and its mapping is encoded twice | photoSpots.ts:51,59; L6/mission.ts:31 hard-codes `photo-l6-exit-night` → `exitViewAnchorId` although compositions.ts:124-127 reads the tuple; L7/layout.ts:12 imports L6's photo table module for a district id | Move the id to D-SUBWAY district data; mission.ts reads the tuple's third element |
| m8 | `declaredCampaignEntry(_name, sourceLevel)` ignores its name at runtime | Campaign.ts:293-295 is `startCampaign(sourceLevel)` with an untyped name | Type `_name` as `keyof typeof levelSeams.campaignEntries` (type-only import) |
| m9 | `arrivingGroup.from` written but never read except by validation | Campaign.ts:54; readers use `.survivors` only | Keep it for diagnostics after R19-1 makes it correct, or drop it |
| m10 | Pre-existing numeric level identity in the shared v2→v3 migration | Save.ts:270 `completedLevels === 6 && unlockedLevel === 6 ? 7` (81040aa1) | Move into the L7 save codec's migrate; covered by the R19-2 shared numeric rule |

## Summary

MAJOR: **2**.
- **R19-1.** `campaignHandedOverSurvivors`/`keepArrivingGroup` still merge L9's crossing roster into the arriving-group store
  and stamp `from` with the last completed level. Shared Save.ts bounds the store by `> 8` / `< 9`, a numeric level identity
  the guards cannot see. Live: debug starts of L7/L8 from a completedLevels 9/10 save build an invalid save (`from` L9/L10),
  and `SaveStore.write` throws. The legacy migration exists four times.
- **R19-2.** The L7 carried-save rebuilds the two-level offset from nested `precedingCampaignLevel` calls. L5's recognition
  generator was renamed `-l4` → `-w0` and now crops L5's prepared layout as the "clean" half, out of sync with the committed
  specs. The matcher still passes `levelAt(6)`, `levelIds[5]`, `'L' + n`, nested helpers, ancestor-exempt description
  keys, and `declaredCampaignEntry` in tool folders.
Minor: 10.

Suggested order: R19-1 (sim; save fixtures, debug-start test, fingerprints) in parallel with R19-2 (tools, eslint,
fixtures, L5 capture pair). The shared-numeric lint rule of R19-2 lands after R19-1. Minors m3/m4/m5/m6 go with R19-2,
m1/m8/m9/m10 with R19-1, m7 any lane. m2 is a lane-brief rule.

What holds:
- R18-2 is fixed at the root: the scanner sees intersection contracts and delegating wrappers, the contract lost its
  `Record<string, unknown>` back channel, and L8's write is declared.
- One forward-only hand-over store with a replay regression test that failed before the fix, and a v3 fixture.
- The L6 decor stream and the northgate pair transform are restored with byte-identical and capture evidence.
- `transactArsenal` is back in progression with zero cycles, and the dropped events are guarded by a test.
- The campaign-entry scanner enforces destination, source and use, and shared runtime no longer imports the catalogue.
- Five of seven offset sites are fixed honestly. Evac selection is by reviewed level, and QA prose names its levels again.
- 60/60 fingerprints identical (both lanes); 18/18 on the three guard files re-run here.
