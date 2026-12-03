# Review round 6 (Opus, read-only, main 9221d5b8, 2026-12-03)

Scope: src, plus tools/ and tests/ where they hold level code. Lanes since round 5: r5-tools, r5-ids, r5-rules (and the
R5-4 fix 69b6b3e7).
Method: `tests/shared/architecture.test.ts` on main (6/6 pass); a value scan of `defaultLevelRules` against
`level1Rules`…`level10Rules` over **every** leaf (not only booleans: numbers, nulls, string unions), then a grep of each
single-level leaf's shared consumer for sentinel tests (`> 0`, `=== 0`, `=== Infinity`, `=== null`, `?? `); the
member × implementer scan through `tests/helpers/levelPolicyImplementations.ts` (`levelHookImplementations`), extended by
hand to the literal argument values of multiplexed hooks (`point === '…'`, `mode === '…'`, `how === '…'`); a writer scan of
public fields on shared systems written from src/levels; a single-implementer scan of `LevelPresentation` members and
`LevelViewConfig` booleans; the kebab-case id scan (string literals in shared src that occur in exactly one level package);
greps for level branches in tools/ and src/debug; the value-import cycle test.

Verdict: **4 MAJOR findings** (R6-1 … R6-4) and 9 minor. Round 5: R5-2, R5-3, R5-4, R5-5 FIXED; R5-1, R5-6 PARTLY (R5-1's
rest is R6-1/R6-2). Minors: 10 FIXED, 1 PARTLY, 1 OPEN.

## Status of round-5 findings

| # | Status | Evidence on 9221d5b8 |
|---|---|---|
| R5-1 single-level boolean rules | PARTLY | Boolean fields 48 → 8; one single-level boolean left (`infected.authoredApproach`, allowlisted, architecture.test.ts:131-132); both polarities counted (:153-158). But most of the 41 flags were re-encoded as sentinel numbers, nulls and single-level enum values that the boolean-only scan cannot see, and README:50 now endorses "0 or Infinity can mean off" → **R6-1** |
| R5-2 strategy methods bypass ratchet | FIXED | Scanner resolves imported strategies, aliases and spreads (levelPolicyImplementations.ts:54-120); each `@levelStrategy` has exactly one method and ≥ 2 implementing levels (architecture.test.ts:166-189, 263-269). 19 callables, 3 single-level (all allowlisted). Evasions found: multiplexed hook arguments (R6-1c) and single-writer system fields (R6-2) |
| R5-3 identity through mission/actor/item ids | FIXED | No `'fire-shutter'`, `900_001`, `'arena-gate-switch'`, `'corgi-toy'`, `'bike-start'` in shared src; `breachApproach?: string` (ai/types.ts:116); audio synthesis no longer parses a level number (audio/synthesis.ts:10-16); `level/no-mission-id-literal` covers `actors/anchors/items/gates` access, `includes` and declared builders (eslint.config.js:94-185, 340-346, 517, 579). Residual role strings `'companion-toy'`, `'trap-switch'` in the presentation contract → part of R6-3 |
| R5-4 crowd config by time-of-day name | FIXED | render/npc/civilian/batch/CivilianRoutine.ts:345 reads `world.level`. The asked-for unit test is missing (no `waitingIdles` in tests/) → R6-m6 |
| R5-5 87-member LevelScript / session.ts | FIXED | tools/playtest/session.ts 988 lines; `LevelScript` = 8 phase policies (playtest-policy.ts:10-17; combat, navigation, exercises, captures, ending, lifecycle, search, companion), each level's policy in tools/qa/acceptance/levels/LN/playtestPolicy.ts; registry level-scripts.ts 187 lines. Small residue → R6-m4 |
| R5-6 per-level QA switches, bots in 3 homes | PARTLY (minor rest) | `level/no-level-id-literal` + `no-level-identity` over tools/** and src/debug (eslint.config.js:812-819); src/debug/bot keeps only BarricadeBot/Driver; bots in tools/qa/acceptance/levels/LN; `startCampaign(level, seed)` (sim/progression/Campaign.ts:99-101) used by accept/checkpoints.ts:36, SceneLab.ts:124. Rest → R6-m3 |
| R5-m1 allyCallouts survive reload | FIXED | reset in SimWorld.ts:731-732 |
| R5-m2 second prepare path | FIXED | sim/level/prepareLevelLayouts.ts, used by SimWorld.ts:440 |
| R5-m3 three ways to begin | FIXED | L7 declares `autoBegin: 'world'` (levels/L7/index.ts:130); `onLoaded` only prepares (:133) |
| R5-m4 L7/L9 rescue duplicate | FIXED | shared `protectEscorted` (outbreak/allyCombatStrategy.ts); L7/L9 supply only the roster |
| R5-m5 files at the 1000 limit | FIXED | `sourceSize/no-growth` with an 800-line default for new files (eslint.config.js:7-16, 872-876); largest file 972 (AudioService.ts) |
| R5-m6 `'L1-M1'` with `id: 'L1'` | FIXED | content/compositions.ts:115-116 |
| R5-m7 lint scope skips src/game, src/input | FIXED | eslint.config.js:789-790 (`src/**` minus levels/content/debug) |
| R5-m8 sim asset-id sets | FIXED | no `'veh.wreck'`/`'veh.tank'`/`'bld.shed'` in src/sim; the level packages mark destruction (L9/hooks.ts:18, L10/hooks.ts:16) |
| R5-m9 dead exports / shims | PARTLY | `l6ShelterSeats` and l1–l6 bot shims gone; two shims remain (R6-m3) |
| R5-m10 L1 section + duplicate paragraph in package README | OPEN | src/levels/README.md:165-190 (L1 section in the package index; the "Checkpoints snapshot …" paragraph twice) |
| R5-m11 `rankTarget`/`scoreTarget` | FIXED | one `orderTarget` (allyCombatStrategy.ts:15), 4 levels |
| R5-m12 round-4 leftovers | PARTLY | m4 `cureResume` FIXED (only the Save migration, Save.ts:253-255); m7 FIXED (Toys.ts:146 `anchors.bicycleParkingAnchor`); m11 FIXED (cited sets gone); m12 FIXED (sim no longer imports src/assets); m18 FIXED (5 `path.length = 0` left, all route internals in steer.ts; 70 `dropPath` uses); m16 PARTLY (viewProbes/ViewQa gone, RenderProbes.ts left); m15 PARTLY (src/game/Game.ts, cureDust gone; grove now src/sim/grove → R6-m8); m9 escalated → **R6-3** |

## Major findings

### R6-1 One-level switches re-encoded where the ratchet does not look (sentinels, enum values, hook arguments)

The guard counts boolean rule fields and hook *methods*. r5-rules satisfied it by moving the switches into three shapes
it cannot see. README:56 forbids "rename a boolean as an enum", yet README:50 allows "0 or Infinity can mean off", so the
loophole is now policy. A value scan finds 87 of 110 `LevelRules` leaves differing from the default in exactly one level;
many are honest data (pounce range, hearing radius, fog zones, finish areas). The ones below are on/off switches, because
the shared consumer tests the sentinel and runs a different branch:

- **(a) Sentinel numbers/nulls (14):** `infected.movingBiteLimitM` L4=∞ (ai/infected/humanBrain.ts:288 `> 0`),
  `retreatLungeLimitM` L3=∞ (humanBrain.ts:332), `alphaHearingRetargetM` L5=0 (reactions.ts:333), `shotRetargetTicks` L8
  (reactions.ts:292 `!== null`), `infectionClearDelayTicks` L10=∞ (InfectedSystem.ts:322); `perception.closeAwarenessM` L5
  (ai/Perception.ts:193 `> 0`; :321 `|| 12` re-hard-codes L5's value), `hearingFloorM` L5 (Perception.ts:278
  `=== null`); `allies.closeThreatM.self/leader` L7 (outbreak/Allies.ts:535-537), `runReleaseM` L4 (Allies.ts:670);
  `followers.followAimTicks` L3=∞ (locomotion/AgentMotion.ts:189 and Allies.ts:147, `=== Infinity` written twice);
  `companion.rejoinPathBudget` L10=0 (npc/Companion.ts:497 `=== 0`); `civilians.panicSpreadM` L2 (outbreak/Outbreak.ts:470);
  `respawn.retainFocusWithinM` L6=∞ (missions/Respawn.ts:103). These are R5-1's `contactBiteOnMove`, `retreatLunge`,
  `alphaKeepsTargetOnHearing`, `outliveClearedInfection`, `closeAwarenessAll`, `hearingFloor`, `closeThreatFirst`,
  `releasesRunAtPost`, `squadAimsWhileFollowing`, `rejoinNeedsSight`, `contagiousPanic`, `keepsFocus` under new names.
- **(b) Enum values used by one level (11 values):** `world.safeCompanionCast` — every value has one user: `'carried'` L8,
  `'restored'` L9, `'unarmed'` L10, which also sets the fists loadout in shared code (root/npcSystems.ts:28-45);
  `infected.arrivalHold` `'always'` L6, `'gate-press'` L8 (ai/infected/awareness.ts:77-84); `followers.routeFollowers`
  `'companion-and-squad'` L3 (followers/goal.ts:54, 115); `followers.tracking` `'leader-moving'` L6 (followers/tracking.ts:39);
  `speedClamp.catchUp` `'escort'` L5, `'courier-pace'` L7 (tracking.ts:83); `infected.sightingKeepsFocus` `'always'` L7
  (reactions.ts:282).
- **(c) Multiplexed hooks: the argument value is the switch (10 single-level pairs):** `drivesActor(world, e, point)` has
  5 implementers, but `'human-brain'` is L1 only (humanBrain.ts:139), `'companion-boarding'` L2 only (Companion.ts:222),
  `'pose'` and `'respawn'` L9 only; `courierMode(world, mode)`: `'hatch'`, `'held'` L9, `'swap-locked'` L8
  (sim/level/level.ts:170-172; combat/Combat.ts:111); `civilians.step(…, point)`: `'calm'` L3, `'hidden'` L9, `'sheltered'` L5
  (level.ts:223, 440-454). The per-method count sees 3 well-used methods; it is 10 single-level hooks.

Evidence of the gap: architecture.test.ts:153-158 (booleans only), :192-269 (methods, not argument values);
src/levels/README.md:49-56. **Fix:** (1) Extend the ratchet to the three shapes: for every rules leaf whose type is a
union of literals, count implementers per literal value (the default value counts as "every level that does not set
it"); for every number/null leaf set by one level, require the field's doc to state a physical unit and forbid sentinel
comparisons on it in shared code (lint: `rules.<path> (=== | !==) (0 | Infinity | null)` and `rules.<path> > 0 &&` in
src/sim); for hooks with a literal-union parameter, count per value. (2) Triage like R5-1: adopt for all where the
fingerprint shows a fix (followAimTicks, rejoinPathBudget, closeAwareness, hearingFloor are candidates); otherwise move the
behaviour into the level package acting through events/commands, or split the multiplexed hook into one-question
strategies with ≥ 2 implementers. (3) Replace README:50 "0 or Infinity can mean off" with "a sentinel that switches a
branch counts as a flag". **Lanes:** R6-1a ratchet + lint (Sol, crisp goal); R6-1b triage L1–L5 values, R6-1c triage
L6–L10 + multiplexed hooks (Terra/Sol each, fingerprint deltas + acceptance as in r5-rules).

### R6-2 Hooks inverted into single-writer knobs on shared systems; "authored approach" has two owners

Instead of the system asking the level, the level now writes per-tick public fields of the shared system on an event.
Each knob has exactly one writing level and no guard counts them:
`InfectedSystem.scriptPaceMs`, `scriptArrivalM`, `scriptGoalRadiusM`, `directedSearchScale` (L4 only,
levels/L4/approachOrders.ts:13-33), `scriptLegs` (L8 only, levels/L8/approachOrders.ts:9-23), `swingsHeldUntil`,
`protectedSpecials`, `holdBrain`, `stepSpecial` (L10 only, levels/L10/combatStaging.ts:5-29), declared at
sim/ai/infected/InfectedSystem.ts:61-88; `ContactGeometry` (sim/world/ContactGeometry.ts:9-18): L5 fans one `queue`
boolean out into six sentinel fields (levels/L5/index.ts:69-77: radius 0/0.9, spine 0.4/0, shift ∞/0, turn 0/∞, yield
0.1/0, contacts), which CharacterSeparation reads as switches (`companionWaitingShiftMs === 0` :253, `companionSpineHalfM >
0` :368, `courierYieldBelowMs > 0` :175); `courierDetourRadiusM` L4 only. This is R5-1/R5-2 a third time.

Worse, one concept now has two mechanisms in the same function: authored breach legs. sim/ai/infected/gates.ts:126-130
checks the L8 leg table (`ai.scriptLegs`) **and** the L4 rule (`rules.authoredApproach && b.breachApproach && b.scripted`),
and L4's version adds 8 branches in routing.ts:171, 181, gates.ts:130, reactions.ts:45, 111, 197, 203, 232. L8's leg is
recognised elsewhere by a tuning number used as an identity tag: `brain.focusBiasM === 30` (awareness.ts:82,
reactions.ts:320) matches `focusBiasM: 30` in L8/approachOrders.ts:22 and `retainedFocusBiasM: 30` in L8's rules; reactions.ts:242,
282 compare `focusBiasM === rules.retainedFocusBiasM` the same way. Changing L8's bias silently changes AI behaviour.

**Fix:** one `AuthoredOrder` model owned by InfectedSystem as per-actor data (point, next leg, pace, arrival radius, goal
radius, hit policy `'interrupt' | 'keep-until-breach'`, focus hold), written by L4 and L8 alike; delete
`rules.infected.authoredApproach` and the `focusBiasM === 30` tests (the order carries an explicit `holdsFocus`).
`swingsHeldUntil`/`protectedSpecials` become a generic "committed attack / reveal hold" command used by the Mega and any
boss. ContactGeometry gets one named mode (`companionQueue`) or the L5 queue moves into L5's own contact step. Add a guard:
public mutable fields of shared systems written by exactly one level package (TypeScript scan of assignments/`.set`/
`.add` on `world.systems.*` and `world.solids.*` from src/levels) count against the same allowlist. **Lanes:** R6-2a
AuthoredOrder (L4+L8, Sol medium, L4-03/L8 path census and 374 s escape control as acceptance); R6-2b contact mode +
reveal hold + guard (Terra).

### R6-3 The view side keeps the soup the sim side removed (LevelViewConfig, LevelPresentation)

`LevelViewConfig` (presentation/levelViewConfig.ts, 462 lines) has 76 boolean fields; **58 are set `true` by exactly one
level** (e.g. `dof` L1, `headlamp` L6, `dogVests`/`animalCast` L8, `cornField`/`skipPlayWarmup` L10, `wideRailCrossings`
L9, `skylineBackdrop` L7, `fixedCast`/`relaxedSoldiers` L4). `LevelPresentation` (presentation/levelPresentation.ts, 375
lines, 15 sub-interfaces) has ~124 member names, ~60 implemented by one level (`tide`, `tideSpreading`, `bossBar`,
`skipCredits`, `consoleAction`, `roadblockGates`, `drawsAsCrates`, `weaponTorch`, `missionActor(world, 'trap-switch')`,
`missionItemId(world, 'companion-toy')`, `hasMissionItem(role: 'companion-toy')` … all L10; `survivorCard`, `pingCue`,
`gloom` L5; `escapeVehicle`, `arenaZone` L8). Shared views branch on them: render/npc/NpcView.ts:438
(`tideSpreading ? 0.8 : 4`), render/characters/CorpseLayout.ts:369, audio/AudioService.ts:635, ui/Hud.ts:734,
render/InteractionView.ts:64, 314, 518, ui/hud/levelReads.ts:51-73, render/EntityAssets.ts:290. Round 4/5 kept this minor
(R4-m9) while the sim soup was larger; with the sim guarded, this is now the biggest unguarded level-switch surface and an
agent adding L11 view behaviour will copy it. **Fix:** apply README rules 1–3 to presentation: run the
architecture-test scans over `LevelViewConfig` booleans and `LevelPresentation` methods (same allowlist mechanism, start
with a ratchet at today's count, target 0); triage: perf/streaming knobs that are genuinely a level's budget choice become
numeric budgets; story visuals (tide, boss bar, headlamp, cure console) move into the level's own views (src/levels/LN/views
already exists) and register through generic view slots (HUD widget, world overlay, light rig). **Lanes:** R6-3a ratchet
(Terra); R6-3b HUD/objective members; R6-3c effects/courier/vehicle members + view-config booleans (Terra, Scene Lab +
smoke per touched level).

### R6-4 Catalog-id lint is blind to `kit.`, `int.`, `pickup.`, `wpn.`; level-specific kit branches remain in render

`CATALOG_KINDS` (eslint.config.js:588-589) omits these namespaces, so `catalogIds/no-id-branch` and `no-id-match` pass
22 id branches in shared views (V2b reported "115 → 0 in src/render"). Most name a kit that exists in one level:
`kit.dispersal-console`/`kit.dispersal-platform` L10 (render/district/DistrictOcclusion.ts:492, 545-546;
render/assets/DistrictAssets.ts:418), `kit.highway-onramp` L3 (DistrictAssets.ts:383, 418, 432), `kit.army-checkpoint`
L3 (render/district/DistrictMechanisms.ts:101), `kit.market-doors` L2 (:203, 220), `int.metro-exit` L7 (:226),
`int.basement-cellar` L7 (render/GameView.ts:506), `kit.rail-crossing` L9 (render/EntityAssets.ts:290, 332, 525),
`pickup.headlamp` L6 (render/InteractionView.ts:62, 317, 715); plus per-model `wpn.*` branches (render/characters/GunAim.ts:6-12,
render/assets/placeholders.ts:62, 70). **Fix:** add `kit|int|pickup|wpn` to `CATALOG_KINDS` with a ratchet; move the
traits to src/assets/viewTraits.ts (deck surface, occluder lens fraction, mechanism kind, interior bounds, wide crossing,
pickup glow, muzzle/aim offsets). **Lane:** one Terra lane (Scene Lab scenes for the six kits).

## The four "justified exceptions" (architecture.test.ts:130-142)

| Exception | Verdict | Reason |
|---|---|---|
| `rules.infected.authoredApproach` (L4) | **Not justified — level logic in disguise** | The measurement only rejects *global adoption*; it never tried option (b), moving L4's breach legs onto the leg mechanism L8 already uses. 8 branches in 3 shared AI files keep an L4-only mode. Resolve through R6-2 |
| `hooks.layout.finalizeDistrict` (L10) | Justified | A layout-pipeline stage (after decor join, before decay/bake) with a clear ordering contract; it is an extension point, not a behaviour switch. Keep, but document it as a stage of the layout pipeline beside `geometry.prepare` |
| `hooks.followers.navigation` (L6) | Partly | A level-supplied return grid is a reasonable extension point, but the stated reason is wrong: L3 also authors `navOnly` AABBs (levels/L3/layout.ts:364). Data alternative: the shared follower system builds the return grid whenever a layout has nav-only edges |
| `hooks.followers.crossesNavOnly` (L6) | **Not justified** | The predicate is "the actor is a following survivor" (levels/L6/hooks.ts:18); StaticSolids.ts:245 already lets the courier and companion cross. That is one universal rule ("followers cross nav-only edges"), measured on L3/L6. It and `navigation` are also one concept split in two because a strategy may hold only one method (R6-m1) |

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| R6-m1 | "Exactly one method per strategy" (architecture.test.ts:183) forces one cohesive concept into separate contracts (follower `navigation` + `crossesNavOnly`), the reverse of R5-2's "one question" intent | architecture.test.ts:183; level.ts:205-211 | Allow ≥ 2 methods when every implementer supplies all of them |
| R6-m2 | `Perception.ts:321` falls back to `closeAwarenessM \|\| 12`: L5's value hard-coded in shared code | ai/Perception.ts:321 | Separate `alphaCloseAwarenessM` default |
| R6-m3 | R5-6 rest: two re-export shims; "level start campaign" still hand-written in 5 places; `assembleLevel` uses `preset(\`${id}-default\`)` beside `pkg.campaign.preset` | tools/sim-runner/l10.ts, l8-contact.ts; tests/qa/invariants/world.ts:8; tools/playtest/live.ts:98; tests/engine/save-progression.test.ts:234, 321; sim/root/assembleLevel.ts:50 | Use `startCampaign`; point CLI/gate entries at the level QA folder and delete the shims |
| R6-m4 | R5-5 residue: L10-only exercise phases `'pull-away'`/`'console-walk'` with a `cureConsole` service, and `aimArmyGun` in the shared combat services | tools/playtest/exercise-policy.ts:13-14; combat-policy.ts:43 | Generic `interact(target)` / `aimMounted` services; phase names owned by the L10 policy |
| R6-m5 | `pickup-approach-fixture.ts` is an L6 fixture in the shared accept folder | tools/qa/accept/pickup-approach-fixture.ts:84 | Move to tools/qa/acceptance/levels/L6 |
| R6-m6 | No regression test for R5-4 (`waitingIdles` resolves true for an L4 world) | no `waitingIdles` in tests/ | Add the unit test asked for in R5-4 |
| R6-m7 | src/levels/README.md still holds the L1 section and its duplicated "Checkpoints snapshot" paragraph (R5-m10) | src/levels/README.md:165-190 | Move to src/levels/L1/README.md |
| R6-m8 | `src/sim/grove/` is district content shared by L1 and L4 whose header says "kept out of the shared sim" while it sits in src/sim | sim/grove/population.ts:3-6 | Move beside the other district gameplay (src/sim/district or src/content/districts/grove) |
| R6-m9 | `followAimTicks === Infinity` test written twice; render-only view-QA seam RenderProbes.ts still separate from presentation probes (R4-m16) | locomotion/AgentMotion.ts:189, outbreak/Allies.ts:147; render/RenderProbes.ts | One helper; fold with R6-1 triage |

## Summary

MAJOR: **4** — R6-1 one-level switches re-encoded as sentinel numbers (14), single-level enum values (11) and
multiplexed hook arguments (10 pairs), all outside the ratchet, with README:50 endorsing sentinels; R6-2 hooks inverted
into single-writer public knobs on InfectedSystem/ContactGeometry, with authored breach legs owned twice (L4 rule vs L8
leg table, gates.ts:126-130) and L8 identified by `focusBiasM === 30`; R6-3 the view side (58/76 single-level
`LevelViewConfig` booleans, ~60 single-implementer `LevelPresentation` members) is unguarded; R6-4 the catalog-id lint
misses `kit./int./pickup./wpn.`, leaving 22 id branches (mostly one-level kits) in render. Minor: 9.

Round 5: R5-2, R5-3, R5-4, R5-5 FIXED; R5-1 PARTLY (→ R6-1/R6-2); R5-6 PARTLY (minor rest R6-m3). Of the 4 justified
exceptions, `finalizeDistrict` is justified, `navigation` partly, `authoredApproach` and `crossesNavOnly` are not.

What holds: no value-import cycle and no forbidden package edge (architecture.test 6/6); booleans 48 → 8 and hook
callables 71 → 19 with an import-resolving scanner; level-identity lint over src/**, tools/** and src/debug;
mission/actor/anchor ids level-owned; session.ts under 1000 lines with phase policies; source-size no-growth ratchet.
