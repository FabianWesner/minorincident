# Review round 16 (Opus, read-only, main 63f4ab5d, 2026-12-05)

Scope: src (sim, view, src/debug), tools (level coupling), tests/helpers, the split guard suite
(tests/shared/architecture/*.test.ts), the three catalogues, eslint.config.js. Lanes since round 15: r15-guard (4683db82 …
34a33684), r15-minors (03b55b5b), r15-save (8574f3bf … 89bddaf7), r15-tools (498f45a0, committed by the orchestrator),
orchestrator fix c262d955. Not re-reported: guard runtime, L4 outside-wire time, runner slowness, R14-m8, the listed
pre-existing QA/game failures.

Method: re-check of every R15 site by name and line; read of `git diff 87f8730f..HEAD` (153 files outside docs/reports)
with the per-commit diffs of 498f45a0, c262d955 and the r15-save commits; read of levelOwnedReads.ts (whole relation pass),
the view-seams detector, the new `level/no-level-path` and identifier rules and `LEVEL_PATH_ROOTS`; every moved tool read
for its level dependence; reference check of moved paths (package.json, preview/, LICENSES); grep of cross-level ids
(`'lM.…'` inside `LN` folders) and cross-level imports (`../LM/`) in src/levels, src/debug/bot/levels and
tools/qa/acceptance/levels; hand-over channels (CampaignLevelRecords, MissionResult, `save.results[LN]`).
`npx vitest run tests/shared/architecture` on 63f4ab5d: **12 files, 40/40 green** (25.7 s).
**Throwaway lint probes** (`eslint --stdin` with existing filenames, nothing written): (1) in
tools/qa/acceptance/levels/L4/probe.ts `import … from '../L3/runner'` and `… from '../../../../../src/levels/L10/data'` —
clean; (2) in src/levels/L5 `'l7.follower-alarm'` — clean; (3) in shared tools/qa/threat/report.ts `{ time: 'L4' }` —
flagged (no-level-id-literal), `'music-L10-fx'` and `'tests/scenes/catalog/qa-l10-title-credits.json'` — clean;
(4) control `import … from '../acceptance/levels/L3/runner'` in report.ts — flagged.

Verdict: **3 MAJOR findings** (R16-1, R16-2, R16-3) and 10 minor. Round 15: R15-1 FIXED; R15-2 PARTLY (lint holes closed,
but the fix moved generic tools into level folders and put two non-roots on the root list → R16-1); R15-3 PARTLY (save
fields moved; the result-side twin and a second hand-over channel remain, L4 now writes an L5-declared field → R16-3).
Minors m1-m4, m6-m8 FIXED; m5 FIXED; m9 FIXED by c262d955 (residue m).

## Status of round-15 findings

| # | Status | Evidence on 63f4ab5d |
|---|---|---|
| R15-1 read-guard flow contexts | FIXED | levelOwnedReads.ts:166-183 one relation pass: contextual type on every expression (lib callbacks, concise bodies, literal members), callback parameters, `as`/`<T>` with the assertion chain unwound (:175-178), `=` (:180), initialized class properties (:182); `checkFlow` recurses into property types, type arguments and element types with a visited set and depth 4 (:91-120); `MethodSignature` collected (:16). Fixtures for the 17 shapes plus `x as Actor`/`as unknown as Actor`/`as const` negatives (level-owned-reads.test.ts). The one src change it forced (L2 ride telemetry → `LevelVehicleMotion`, levelTools.ts:6-12) is a real contract, not a dodge |
| R15-2 tools/debug boundary | PARTLY → R16-1 | One `level/no-level-path` rule over import/re-export/`import()`/`TSImportType` (eslint.config.js:302-318), camel-boundary identifiers (:292), bare `'LN'` in tools (:226-236), src/debug covered, shims deleted, trapped-glass/probe-baseline/census/L8 pen/L7 observer moved, `legacyL3` renamed. But: per-level folders are blanket exemptions and absorbed generic tools to get past the new rule; `LEVEL_PATH_ROOTS` (:55) lists two files that are not composition roots |
| R15-3 L5 metro record in shared save | PARTLY → R16-3 | Four fields now in L5's `CampaignLevelRecords` (L5/saveRecord.ts:7-15) with `saveRecord.valid`/`validSave`; roster keys from `survivorRoster`; Reyes label once (survivorRoster.ts:33, used by survivorName.ts:9 and L9 presentation.ts:53). Shared `MissionResult` still declares `survivors` ("keys of `l5Survivors`"), `stationOccupants`, `rescuedSurvivors` (types.ts:95-104) and stores them again in `save.results.L5`; `shelterEntry` (L4's doorway) is now declared by L5 and written by L4 |
| R15-m1 registry detector textual | FIXED (residue m) | view-seams.test.ts:24-39 structural `this.registry` / `this['registry']` with owning method |
| R15-m2 seed tool key | FIXED | seed.ts:48 passes `diagnostics.seedAnchorTool`; key only in L10 (diagnostics.ts:9, debugTools.ts:4) |
| R15-m3 healthy residue | FIXED | L9 crossingHandover.ts:57, L3 finale.ts:209 use `isHealthySurvivor` |
| R15-m4 L10 test in arch suite | FIXED | tests/levels/L10/level-seed-anchor.test.ts; vitest.config.ts includes tests/levels |
| R15-m5 src/debug → tools | FIXED | no `tools/` import in src; policies under src/debug/bot/levels/LN; contract.ts has no implementation import (option unions → R16-m4) |
| R15-m6 tool registry silent merge | FIXED | levelTools.ts:6-11 throws on duplicate key (but see R16-1: audio synthesis repeats the pattern) |
| R15-m7 level names in Save.ts | FIXED | `retiredWeaponMigrations`/`migrateRetiredWeapons`/`minimumUnlockedLevel` (Save.ts:57-66) |
| R15-m8 JSON attribute lint | FIXED | `jsonImports/require-json-attribute` static + dynamic, fixture test, lesson corrected |
| R15-m9 axe ring two sources | FIXED (residue m) | c262d955: `axeRackY` (L2 data.ts:267) read by mission.ts:64 and L2Props.ts:171 |

**Syntax-dodge check (task 1).** src: none. r15-save's L4 change (collapse.ts:262-263: `setShelterEntry` deleted, direct
write) is honest code but removed the declared runtime seam `CampaignSave.shelterEntry: levels [4]` by moving the
declaration into L5, where no guard checks writers → R16-3. tools: the r15-tools lane did satisfy the new rules by
*location* rather than ownership — see R16-1 (the module-level form of the round-14 lesson).

**Orchestrator decisions.** c262d955 is right: r15-minors' claim that `supportBelow` returns the 0.4 m apron was wrong for
the live player layer, and one named constant shared by mission and view is the single-source form; residue: the same slab
height is still a literal for station dressing (L2 layout.ts:393 `d.kind === 'station' ? 0.4`) → R16-m1. The tool moves
are mixed (below); the audio `Object.assign` is a silent override and a production build reading the QA registry
(R16-1). The `isLevelOwned` resolution (levelOwnedReads.ts:9, src/debug/bot/levels/LN counts as level code) is correct:
bot policies are per-level packages and are linted as such (eslint.config.js:1011, :1025, :1039).

## Major findings

### R16-1 The tools level boundary is now satisfied by location: per-level folders and the "composition root" list are blanket exemptions, generic tools were filed into level folders, two non-roots sit on the root list

**Live code.**
- **Exemption by folder.** Every file under tools/qa/acceptance/levels/LN and src/debug/bot/levels/LN is exempt from all
  level rules (eslint.config.js:1069-1070, :1084-1085, and `no-level-path` returns `{}` for them, :305). A shared tool
  that trips `'L4'`/`L1Begin…` is "fixed" by moving it, and probe 1 shows a level folder may import any other level.
- **Generic tools misfiled to pass the rule** (each moved by 498f45a0; trigger in brackets):
  - L4/release-ab-effects.mjs — a weapon-effects A/B over seven weapons (:16-30) plus an L10 scene
    (`qa-l10-title-credits.json`, :31); nothing L4 about it [`time: 'L4'` lighting preset, :22 — probe 3].
  - L1/prod-probe.mjs — the PROD deploy probe (menu → L1 → Begin, load time) [`L1BeginSeconds`, :22].
  - L1/look-capture.ts — the look-dev capture, split from its own package: tools/look/sheets.ts, score.ts and README stay,
    `npm run look:capture` (package.json:47) and tools/look/README.md now name the deleted tools/look/capture.ts
    [`loadLevel('L1')`, :84]. Its viewpoints are L1 coordinates in shared src/data/lookViewpoints.ts:1-9, read by shared
    render/game/SceneCameraFrame.ts:86 for every level.
  - L1/playeranim/* — courier animation capture (a character tool that uses L1 as a stage); preview/player-anim.html:2
    still loads `/tools/playeranim/playback.ts` (deleted) [`loadLevel('L1')`, shared.ts:51].
  (L5/survivors-ai-compare.ts, L2/trapped-glass.ts, L4/probe-baseline.ts, L10/l10-census.ts are genuinely level-owned.)
- **Non-roots on the root list.** `LEVEL_PATH_ROOTS` (eslint.config.js:55; asserted in level-no-self-id.test.ts:79) is
  meant for files that compose every level. Two do not:
  tools/sim-runner/scenario-registry.ts:1-4 imports only `L1/simScenario` (the old `l1-*` branch, one file away);
  tools/qa/acceptance/targets.ts:9-15 imports L2/L3/L5/L6 targets by name, re-exports L3/L4 targets nobody imports
  through it, and exports `skilledTargets = { bridge, look, checkpoint, retreat }`, of which threat/report.ts:91-93 uses
  `bridge` and finds its level by a proxy (`diagnostics.glassDistrict`). That is a one-level branch with an allowlist entry.
- **Production builds on the QA registry.** tools/audio/build.ts:11 (shipped audio sprites) and
  tools/assets/bake-civilians.ts:12 (shipped crowd bakes) now import `diagnosticPackages()` from the acceptance registry;
  L10's farm synthesis is a "diagnostics" field (L10/diagnostics.ts:11). build.ts:11 merges with `Object.assign`
  (silent override, the R15-m6 defect again) and build.ts:251 still branches on `category === 'music-L10-fx'`, which no
  rule sees (probe 3). The generated assets/audio/LICENSES.md still names the old path.

**Fix (Terra, one lane):**
1. Lint: inside an LN folder (tools/qa/acceptance/levels/LN, src/debug/bot/levels/LN, src/levels/LN) forbid paths into
   another level (`levels/LM`, `../LM/`) and `lM.`/`LM-` id literals of another level (shared with R16-2's rule).
   `LEVEL_PATH_ROOTS` admits only files whose level imports cover all ten levels (assert that in the test, not the list).
2. Move generic tools back and parameterise: release-ab-effects → tools/qa/release-ab-effects.mjs with the lighting preset
   as data (`time` taken from the fixture spec, not a literal), L10 scene path from the scene catalogue; prod-probe →
   tools/ops with `--level` (CLI default exception); look-capture → tools/look/capture.ts with viewpoints from a level
   contribution (`reviewSpots` on L1's package or QA diagnostics; delete src/data/lookViewpoints.ts and let
   SceneCameraFrame ask the active level); playeranim → tools/playeranim with the stage level as a flag; fix package.json
   and preview/player-anim.html.
3. scenario-registry.ts iterates `levelQaPackages()` for an optional `simScenario`; targets.ts keeps globals and registry
   lookups only, the bridge spec becomes an L2 `extraThreatWindows`-style contribution with `mode: 'skilled'`.
4. Shipped-asset inputs come from the level package (src side), not QA diagnostics: `castModels` and audio `synthesis`
   on the level's content/audio contribution (L6 data, L10 views/audio); duplicate category throws; the license line takes
   its source path from the contribution.
**Lane:** R16-1 (Terra; orchestrator runs `npm run look:capture` once, smoke, qa:threat).

### R16-2 Level packages depend on each other with no guard: L5/L6 copy L7's escort alarm and emit L7's event, L2 plays L1's cues, and every level's native runner uses L3's camera frustum (with L3 branches inside)

**Live code.**
- **Escort alarm ×3.** L5 LevelFiveAftermath.ts:67-82, L6 LevelSixSubway.ts:33-48 and L7 LevelSevenEncounters.ts:67-88 (`warn`)
  are the same mechanism (re-arm window, lost-beats-attack precedence, 300-tick `until`, caption text, event) — L5 and L6
  byte-for-byte except the key prefix. All three emit `'l7.follower-alarm'`, declared by L7 (L7/events.ts:8) and voiced by
  L7's audio package (L7/views/audio.ts:9-19). L5/L6 alarms are audible only because every audio package is installed;
  renaming L7's event silently mutes L5/L6. Copies of shared logic are forbidden by the seam rule; this one is three copies
  plus a cross-level owner. Tools mirror it: L5/probe.ts:1 and L6/probe.ts:1 import `countFollowerAlarms` from L7/alarms.ts;
  L5/L6 lifecyclePolicy trace `'l7.follower-alarm'`.
- **L2 plays L1's cue bank.** L2 rescue/checkpoint.ts:45-47, :67-68 and phases.ts:237 play `'l1.glass.rattle'`,
  `'l1.scream'`, `'l1.chaos.*'`, registered by L1/views/audio.ts:19-24. A shared "street panic" bank owned by one level.
- **Camera frustum owned by L3.** tools/qa/acceptance/levels/L3/runner.ts:74-89 `followFrustum` is imported by L4, L5, L6,
  L7, L8 and L10 runners/natives (10 imports). It is the generic headless game camera, yet carries L3's rescue predicate
  and attack zoom (:76-84, gated by `world.scenario === 'L3'`); the same zoom formula is copied at :100 and in the L3 view
  (L3/views/index.ts:60-62), and L2's runner uses a third camera (`view.simCamera`, L2/runner.ts:349-351).
  Also: L5/evaluateSeeds.ts:5 imports L3's `l3SeedVerdict`; L4/ledger.ts:7-8 and L5/ledger.ts:7-8 read each other's anchors.
- **Guard gap.** No rule or test forbids one level package importing, naming or writing another's ids, events, cues or
  augmented fields (probes 1, 2). The read guard roots ownership at "any src/levels file", so a cross-level read/write
  passes as level-owned (also how L4 writes L5's `shelterEntry`, R16-3).

**Fix (Sonnet or Terra; sim part needs 60/60 fingerprints):**
1. Promote the escort alarm to one shared mechanism (src/sim/npc/escortAlarm.ts: state shape, precedence, timing, shared
   event `follower.alarm` in the shared event map, shared cue in data/audioCues); levels supply only texts and the
   `wait` kind as data. Delete the three copies, L7's event and audio branch, L7/alarms.ts (move the counter to a shared
   probe helper).
2. Move the panic/chaos cues to a shared cue bank (data/audioCues) under neutral ids; L1 and L2 reference them.
3. One headless camera for tools (tools/qa/acceptance/frustum.ts or `view.simCamera` everywhere) with a level view-scale
   contribution; L3's rescue/attack scale becomes one pure function in L3 data used by its view and its contribution.
   `l3SeedVerdict` → a neutral seed-vote helper in targetPolicy.ts.
4. Guard: lint rule `level/no-cross-level` (paths and other-level id literals inside any LN folder) and, in the read/write
   guard, root augmented members at their declaring level and fail a read/write from a different level unless declared as
   a hand-over seam (catalogue entry: field, declaring level, reading levels). Fixtures for each shape above.
**Lane:** R16-2a guard + tools (Terra), R16-2b sim (alarm + cues; Sonnet/Terra, fingerprints, L5/L6/L7 audio check in Scene Lab).

### R16-3 The campaign still has two hand-over channels, and L5's hand-over has a shared twin in MissionResult

**Live code.**
- Shared `MissionResult` (src/sim/missions/types.ts:95-104) declares L5's `survivors` (comment "keys of `l5Survivors`"),
  `stationOccupants`, `rescuedSurvivors` (written only by L5 LevelFiveAftermath.ts:808-818), L6's `survivorsIn`/
  `survivorsLost` (read by shared MissionUI.ts:104-105) and `escapedSurvivors` (L6/L7/L8). completeCampaignLevel stores the
  whole result (carryover.ts:16), so L5's 24 occupant snapshots are saved twice (L5 record and `results.L5`), and shared
  Save.ts:459 still validates `result.survivors`.
- `escapedSurvivors` is a hand-over through `save.results[LN]`, not through `CampaignLevelRecords`: shared
  Campaign.ts:306-309 `keepArrivingGroup`, read by L7 index.ts:127, L7 LevelSevenEncounters.ts:104, L8 index.ts:181/:192,
  L8 zoo/prepare.ts:18 (`results?.L6`, `results?.L7`). L5 and L9 use records. An agent adding a hand-over cannot tell
  which channel is the rule — exactly R15-3's complaint, still true.
- `shelterEntry` is L4's doorway (written by L4 war/collapse.ts:263 and index.ts:106) but declared in L5/saveRecord.ts:10
  and validated by L5's `validL5Save`. The former runtime seam (`levels: [4]`) was deleted with the move; nothing checks it now.

**Fix (Sonnet or Terra):** add a `LevelResults` augmentation (like `LevelStates`): `MissionResult` keeps the shared
stats only; L5/L6/L7/L8 declare their result fields; MissionUI asks the level presentation for extra result rows. One
hand-over channel: `escapedSurvivors` becomes a declared `CampaignLevelRecords` field of the giving level (migrate old
`results.LN.escapedSurvivors` on load, fixture byte checks), `keepArrivingGroup` uses it; `results` stores stats only
(strip snapshots; migration). Declare `shelterEntry` in L4. Gates: save-progression, committed save fixtures,
60/60 fingerprints, L5→L6→L7→L8 hand-over (nightly campaign once the L10 collider preflight is green).
**Lane:** R16-3 (separate; touches saves).

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| R16-m1 | Apron slab height still has a second literal | L2 layout.ts:393 `d.kind === 'station' ? 0.4` vs `axeRackY` (data.ts:267) | One `stationApronY` used by both |
| R16-m2 | Deprecated selector in the TSImportType import rules | eslint.config.js:62, :73 use `argument.literal.value`; vitest prints the typescript-eslint deprecation; the rule silently stops matching on the next major | Use `source.value` (as no-level-path :316 does) |
| R16-m3 | L2's tool key in shared types | `LevelVehicleRideMotion = … & { ride: LevelTool<'truck-ride-state'> }` (sim/level/levelTools.ts:12), LabState.ts:42 | Generic `ride?: unknown` telemetry slot or a level-keyed contribution |
| R16-m4 | Level option values in the shared bot contract | contract.ts:4-7 `street: 'blvd'\|'commerce'\|'oak'`, `route: 'harbor'\|'lakeshore'`, `opening` | Each policy declares its options; contract carries `Readonly<Record<string,string>>` |
| R16-m5 | Copied validation helpers | L5/saveRecord.ts:17-20 redefines `record`/`strings` from Save.ts:31-32 | Export and reuse |
| R16-m6 | Reyes label as a side table | survivorRoster.ts:33 `survivorLabels = { reyes: … }` beside the roster | A roster/cast entry with `name` (acceptable as is) |
| R16-m7 | View-seam detector misses destructuring | `const { registry } = this` in LevelSceneViews.ts passes view-seams.test.ts:28-31 | Also match `ObjectBindingPattern` on `this` |
| R16-m8 | Level-named asset builders in shared tools/assets | build-l8-monkeys.ts, l10-vignettes.ts, pack-l10-farm.ts, l5-military-evidence.ts, living-adult-qa.ts, traffic-evidence.ts | State in tools/README that asset builders are content-owned, or rename by content |
| R16-m9 | Diagnostics contribution grows one-level fields | ordinaryDiagnostics: `seedAnchor(Tool)`, `glassDistrict`, `civilianModels`, `audioSynthesis`, `staticBakeDistricts` each set by one level (tools/qa/acceptance/levels/diagnostics.ts:16-31) | After R16-1 step 4, keep only QA fields; give each a one-line reason |
| R16-m10 | Stale path in generated license file | assets/audio/LICENSES.md, public/assets/audio/LICENSES.md name tools/audio/l10-farm-synthesis.ts | Regenerates with R16-1 step 4 |

## Summary

MAJOR: **3** — R16-1 the R15-2 fix moved the rule's trigger instead of the behaviour: per-level tool folders are blanket
exemptions, generic tools went into them (weapon-effects A/B to L4 because of `time: 'L4'`, PROD probe, look capture with a
now-broken `npm run look:capture`, player-anim capture with a broken preview page), two one-level files sit on the
composition-root list (scenario-registry = L1 only; targets.ts = L2/L3/L5/L6 targets and the L2 bridge found by proxy), and
shipped audio/crowd builds read the QA registry with a silent `Object.assign`; R16-2 level packages depend on each other
unguarded — L5/L6/L7 carry three copies of one escort alarm and emit L7's event, L2 plays L1's cue bank, all native runners
use L3's frustum with L3 branches inside, and no lint/guard rule forbids LN → LM; R16-3 two hand-over channels remain
(`CampaignLevelRecords` vs `save.results[LN].escapedSurvivors`), L5's hand-over has a shared twin in `MissionResult` saved
twice, and L4's `shelterEntry` is declared by L5 with its seam deleted. Minor: 10.

Suggested order: R16-2a (guard + tools cross-level rule, Terra) with R16-1 (Terra; same lint file — one lane or strictly
sequential) → R16-2b (escort alarm + cue bank, fingerprints) in parallel with R16-3 (results/hand-over, save fixtures) →
minors (m1/m2/m5 any small lane; m3/m4/m9 with R16-1).

What holds: R15-1 closed properly (one relation pass, structural recursion, method signatures, assertion chains; the only
src change it forced is a real contract); the import-path lint covers imports, re-exports, `import()` and type imports in
src/debug and tools; camel-boundary identifiers; src no longer imports tools; shims gone; L8/L7 assertions live in their
probes; `isHealthySurvivor` everywhere; duplicate browser tools throw; JSON import attributes guarded in src/tools/tests;
the L2 ring has one height source; no syntax dodge in src; architecture suite 40/40 green.
