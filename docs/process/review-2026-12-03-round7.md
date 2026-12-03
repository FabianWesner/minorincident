# Review round 7 (Opus, read-only, main a7fea3c2, 2026-12-03)

Scope: src, plus tools/ and src/debug where they hold level code. Lanes since round 6: r6-catalog, r6-minors, r6-orders,
r6-switches, r6-view (18 commits, 267 files).
Method: `tests/shared/architecture.test.ts` on main (9/9 pass); re-check of every R6 site by name; a value scan of all
ten `levelNRules` over every leaf including object/array/null groups (one-level groups listed); a sentinel grep beyond the
scanner (`?? undefined`, `=== undefined`, wrapper returns, truthy groups); member × implementer scan of `LevelSimHooks`
strategies counting **distinct** implementations, not supplying levels; a new **event × subscriber** and
**public-command × caller** scan of every shared system's `events`/`observations` bus and public methods called from
src/levels (the shape the r6-switches lane moved the switches into); the same for `LevelView` slots and `LevelViewHost`
commands; numeric `LevelViewConfig` leaves vs their render consumers (sentinel tests); the kebab-case id scan (43 hits, all
generic vocabulary); `levelPackages()` lookups in shared src; lint (`level/*`) over src/debug, tools/qa, tools/playtest
(clean); value-import cycle test (clean).

Verdict: **3 MAJOR findings** (R7-1 … R7-3) and 9 minor. Round 6: R6-3, R6-4 FIXED; R6-1, R6-2 PARTLY (their rest is
R7-1/R7-2). Minors: 6 FIXED, 3 PARTLY.

## Status of round-6 findings

| # | Status | Evidence on a7fea3c2 |
|---|---|---|
| R6-1 one-level switches as sentinels / enum values / hook arguments | PARTLY | All 35 named leaves and hook arguments are gone (`movingBiteLimitM`, `safeCompanionCast`, `arrivalHold`, `drivesActor`, `courierMode`, … no match in src). The guard now scans literal-union values (architecture.test.ts:344-357), sentinel comparisons through aliases/parameters (:359-364, tests/helpers/ruleSentinels.ts) and literal hook arguments (:366-373); README:48 "a sentinel that switches a branch counts as a flag". But (1) the switches moved into single-subscriber veto events and single-caller commands the guards do not count, with three copies of shared logic → **R7-1**; (2) the sentinel scanner misses `?? undefined` / `=== undefined`, wrapper returns and nullable groups; four one-level switches still live there → **R7-2** |
| R6-2 single-writer knobs; authored approach owned twice | PARTLY | `AuthoredOrder` is one per-actor model on InfectedSystem (InfectedSystem.ts:49-61, 106-125) written by L4 and L8 (levels/L4/approachOrders.ts, L8/approachOrders.ts, L8/zoo/gates.ts); `authoredApproach`, `scriptLegs`, `focusBiasM === 30` gone (holdsFocus at humanSearch.ts:315); ContactGeometry has one named `companionQueue` mode + `courierYield` (ContactGeometry.ts; writers L5, L5+L7); combat holds generic (`setCombatHold`, InfectedSystem.ts:68-93). The single-writer guard exists with an empty allowlist (architecture.test.ts:175-243), but it only sees `world.systems.X.field =` and `.set/.add` written with a literal `world.` root: setter methods (`setFarBrainCadence`, `setPlayerHearingBias` L3; `setMode` L10; `buildWideGrid` L4) and aliases (`const ai = world.systems.infected!`) pass → part of **R7-1** |
| R6-3 view-side soup | FIXED | `LevelViewConfig` booleans 76 → 19, one-level ones 58 → 2 (allowlisted); `LevelPresentation` 375 → 197 lines, 8 groups, one-implementer members ~60 → 2 (allowlisted); ratchet + "remove resolved" check (architecture.test.ts:322-337); story visuals in src/levels/LN/views (L10: CureMist, BossOverlay, ArenaSwitch, …); perf switches became numeric budgets with plain `Math.min`/`<` consumers (no sentinel tests found in CrowdView.ts:263, CrowdBatches.ts:163, 233-236, CivilianCrowd.ts:250, 408, DistrictBuild.ts:433). Unguarded rest: `LevelView` slots and `LevelViewHost` commands → R7-m1 |
| R6-4 catalog lint blind to kit./int./pickup./wpn. | FIXED | `CATALOG_KINDS` includes `kit|int|pickup|wpn` (eslint.config.js:588-589); no kit/int/pickup id branch left in render/ui/audio; traits in src/assets/viewTraits.ts (mechanism :82, 122-124). Residue → R7-m4 |
| R6-m1 one method per strategy | FIXED | multi-method strategies allowed when every implementer supplies all methods (architecture.test.ts:470-476; README:50) |
| R6-m2 `closeAwarenessM \|\| 12` | FIXED | no `\|\| 12` in ai/Perception.ts; field deleted |
| R6-m3 shims, hand-written campaign start | FIXED | tools/sim-runner/l10.ts, l8-contact.ts deleted; `startCampaign` in tests/qa/invariants/world.ts:8, tools/playtest/live.ts:99; no `-default` preset in sim/root/assembleLevel.ts. Rest → R7-m6 |
| R6-m4 L10 exercise phases in shared playtest | FIXED | no `pull-away`/`console-walk`/`aimArmyGun`/`cureConsole` in tools/playtest (dfa6c86a) |
| R6-m5 L6 fixture in shared accept | FIXED | tools/qa/acceptance/levels/L6/pickup-approach-fixture.ts |
| R6-m6 no test for R5-4 | FIXED | tests/engine/level-view-config.test.ts (waitingIdles) |
| R6-m7 L1 section in package README | FIXED | src/levels/README.md 219 lines, no L1 section, no duplicate paragraph |
| R6-m8 grove code in src/sim | PARTLY | moved to sim/outbreak/GrovePopulation.ts + sim/root/groveOutbreak.ts; still shared sim, now finding L1 through the registry and holding `'l1/…'` anchors → **R7-3** |
| R6-m9 `followAimTicks` twice; RenderProbes | PARTLY | `followAimTicks` gone; src/render/RenderProbes.ts still beside src/presentation/ViewQa.ts → R7-m7 |

## Major findings

### R7-1 One-level hooks re-encoded as veto events and single-caller commands; three copies of shared logic

r6-switches followed README rule 2's third option ("move the behaviour into the level package and have it act through
the shared system's public API or events"). Many conversions are honest (facts announced, levels react). But a large set
are **veto seams**: the shared system emits `*.preparing`/`*.ready`, a listener may call `hold*`/`complete*`/`reject*`/
`use*Input`, and the shared code then skips its own step. That is "the shared system asks the level which behaviour to
run" (README:49) with the question renamed. Each has exactly one subscribing level, and no guard counts them:

| Seam (shared) | Level command | Only user | Former R6 switch |
|---|---|---|---|
| `human.ready` → `beginHumanTick` (InfectedSystem.ts:131; humanBrain.ts:139) | `holdBrain` | L1 (L1/index.ts:96-100) | `drivesActor('human-brain')` |
| `alpha.acquiring` → `prepareAlphaAcquisition` (InfectedSystem.ts:146-156; reactions.ts:337) | `completeAlphaAcquisition` | L5 | `alphaHearingRetargetM` |
| `actor.perceiving` (reactions.ts:301) | `answerCourierShot` | L8 (L8/shotResponse.ts) | `shotRetargetTicks` |
| `motor.preparing` / `respawn.preparing` (Player.ts:15-28; SimWorld.ts:325, 404; Respawn.ts:156) | `holdMotor`, `completeRespawnPlacement` | L9 | `drivesActor('pose'/'respawn')` |
| `intent/carried/attack.preparing` (Combat.ts:45-62) | `useCarriedInput`, `intent` | L9 (L9/hatchCombat.ts) | `courierMode('hatch'/'held')` |
| `loadout.preparing` | `overrideLoadoutInput` | L8 (L8/index.ts:147) | `courierMode('swap-locked')` |
| `companion.rejoining` (Companion.ts:23-34) | `rejectRejoinCandidate` | L10 | `rejoinPathBudget = 0` |
| `actor.preparing` (Companion) | — | L2 (L2/index.ts:83) | `drivesActor('companion-boarding')` |
| `human.moved` (humanBrain.ts:286, 320; emitted only for these) | `startBite`, `windup` | L3, L4 | `retreatLungeLimitM`, `movingBiteLimitM` |

Plus one-caller setters on shared systems that the single-writer guard cannot see: `setFarBrainCadence`,
`setPlayerHearingBias` (L3), `setCombatHold`/`clearCombatHolds`, `setForceSafe`, `MegaPursuit.setMode` (L10),
`buildWideGrid` (L4), `waitAt` (L8).

Worse, three listeners **re-implement the shared step they veto** — two owners per concept:
- levels/L5/alphaAcquisition.ts:9-27 is a copy of reactions.ts:338-351 minus the `newHeard && chase` branch;
- levels/L3/retreatContact.ts copies the courier strike decision of humanBrain.ts:299-304 (`strikable = LOS || ≤ 1.6`,
  `combo = 0`, `windup`);
- levels/L4/movingContact.ts copies the civilian contact test of humanBrain.ts:265-282 (reach, height, LOS, `startBite`)
  without the squad-melee branch.
A change to alpha acquisition or contact rules now has to be made in two places, and nothing points from the shared code
to the copy.

Related padding: `InfectedSenses` is optional with a shared default (`?? standardSenses`, Perception.ts:245, 270), yet nine
levels import and re-supply `standardSenses` (L1-L4, L6-L10 hooks.ts) — the strategy has one real variant (L5) but passes
"≥ 2 implementing levels" (architecture.test.ts:473) because the scanner counts supplying levels, not distinct
implementations.

**Fix:** (1) README rule 2: an event whose listener can hold, complete, reject or override the shared step is a hook; it
follows rule 3 (≥ 2 levels or allowlisted). (2) Guard: TypeScript scan of `events.on`/`observations.on` subscriptions
and public-method calls on `world.systems.*`/`world.solids.*` from src/levels, resolving aliases (`const ai = …`); a
`prepare*`/`begin*` method returning boolean, or an event whose listener calls a hold/complete/reject/override command,
counts as a hook per event type; one-caller setters count with the single-writer list; strategies count distinct
function identities (re-supplying the shared default does not count). (3) Triage the nine seams like R5-1: adopt for
all where the fingerprint shows it is a fix or neutral; otherwise keep the seam allowlisted with a one-line reason. (4) No
copies: L5/L3/L4 call the shared step (export `acquireAlpha(sys, e, seen, { retargetInChase })`, `tryCourierStrike`,
`tryCivilianContact`) instead of re-implementing it; delete the nine `senses: standardSenses` lines.
**Lanes:** R7-1a guard + README (Sol/Terra, crisp: scanner proves it finds today's 9 seams and the setters, then ratchet);
R7-1b triage + de-duplication of the three copies (Sol medium; strict fingerprints 60/60 or recorded adopted deltas,
qa:threat for L3/L4/L5).

### R7-2 The sentinel scanner misses `?? undefined`, wrapper returns and nullable groups; four one-level switches live there

`ruleSentinels` treats only `0`, `null` and `Infinity` as sentinels (ruleSentinels.ts:57-62), does not follow `??`
initializers or function return values, and exempts every object-typed operand (":84 Optional tables/groups are data
containers"). Live one-level switches it does not report:
- `companion.contactYieldTicks` (L5 only, default null): wrapper `contactYieldTicks = world => rules… ?? undefined`
  (locomotion/AgentMotion.ts:297), then `!== undefined` branches at AgentMotion.ts:223, 250, 258 and followers/goal.ts:46.
- `perception.concealedSightM` (L10 only): `?? undefined` then `concealedM === undefined ? … : …` and the cover-blocks-sight
  branch (ai/infected/awareness.ts:62-67).
- `infected.sprinterEvery` (L3 only): `?? undefined` then `cadenced = sprinterEvery !== undefined` (ai/infected/pool.ts:149-150).
- Nullable groups whose presence is the switch: `mega.profile.trail` (L10, `trail = !!profile.trail`, ai/PursuitGraph.ts:146),
  `companion.brakeResponse` (L7, AgentMotion.ts:132), `damage.courierMelee` (L1, combat/Damage.ts:361-364). Other one-level
  groups (`props.wire` L4, `allies.restingDeck` L3, `civilians.enclosureActivity` L8, `mega.arena`, `director.spawnQuotas`
  L10) are tables consumed as data and are fine.
The `?? undefined` idiom appears only on such leaves (9 sites, git grep) — it converts null to undefined and nothing else.
An agent reading a green guard believes these shapes are excluded. **Fix:** scanner: `undefined` is a sentinel; follow
`??` and single-expression arrow/return wrappers; for nullable object leaves set by exactly one level, count a truthiness
or `=== null/undefined` test as a switch unless the group is only iterated/indexed. Triage the six: adopt (measure) or
move to the level package; allowlist otherwise. **Lane:** one Terra lane (scanner + proof that it reports these six, then
triage with fingerprints).

### R7-3 Level identity by registry search: shared sim uses "the level that declares X", and L1/L2 anchor names

Shared code resolves level data with `levelPackages().find(level => level.X)` — "the first registered level that has the
field" — instead of the running level:
- sim/outbreak/GrovePopulation.ts:109 and sim/outbreak/PedestrianPopulation.ts:53 take `populationRoutineAnchors` from
  whichever package declares it (only L1: `{ walk: 'l1/walk', look: 'l1/look' }`, L1/index.ts:77) for **every** world —
  L4 and all ambient pedestrians in every level use L1's tags; :71 and :126 fall back the same way for landmarks/clear
  anchors.
- GrovePopulation.ts:228, 250, 260, 297, 299 hard-code `'l1/chat'`, `'l1/seat'`, `'l1/flowers'`; sim/outbreak/Outbreak.ts:564
  `'l2/haven'`. These are level ids in shared src the `level/no-level-id-literal` rule does not catch (lowercase, slash).
- sim/progression/Save.ts:13-17 `resumeCodec()` uses the first package with `campaign.resume` (L10): a second level with a
  mid-level resume would be silently ignored.
- `populationLandmarks` is declared identically by L1 and L4 (L1/index.ts:76, L4/index.ts:71): it is D-GROVE district data,
  not level data. GrovePopulation.ts (504 lines, "the D-GROVE morning town (L1's opening …)") is district content in the
  shared sim (R6-m8 moved it within src/sim).
**Fix:** the tags become neutral routine names in data (`civ/walk`, `civ/seat`, …; migrate saves/hash keys if stored);
landmarks/clear anchors/routine anchors move to D-GROVE's `DistrictGameplay` (content/districts) and are read from the
district, not from a level; `resumeCodec` takes the save's level (`levelPackage(save.resume.level)`); add a lint/arch
check forbidding `levelPackages().find(` in shared src outside levelRegistry/Campaign iteration, and extend
`no-level-id-literal` to `/^l\d+\//`. Move GrovePopulation beside the district content (src/content/districts/grove or
sim/district/grove) per R6-m8. **Lane:** one Terra lane (fingerprint L1/L4 + one ambient level; save round-trip test).

## Allowlist entries (architecture.test.ts:156-173)

| Entry | Verdict | Reason |
|---|---|---|
| `rules.mega.profile.entryBehindM` (L10, `> 0` at MegaPursuit.ts:176) | Partly | A sentinel switch (offscreen entry on/off) in a data profile; the stated reason argues geometry, not behaviour. Acceptable as a declared exception, but reword it to say what it is ("offscreen entry is the armoured-trail profile's choice") or measure offscreen entry for the roaming profile |
| `hooks.layout.finalizeDistrict` (L10) | Justified | Ordered layout-pipeline stage, unchanged since R6 |
| `hooks.layout.decor.placements(districtId)` | Justified | The argument keys authored placement data per district, not a behaviour mode |
| single-writer allowlist (empty) | — | Empty because the guard is blind to setters and aliases (R7-1) |
| `view.crowd.humanCorpseDetail` (L4) | Deferred debt | A perf/fidelity knob; R6-3's fix (numeric budgets) applies. Fine as a tracked exception with a lane, not as design |
| `view.loading.cooperativeLoad` (L8) | Deferred debt | Same: a load policy waiting for measurement |
| `presentation.courier.crash` (L9) | Partly | `LevelView.courierPose` and `presentCourierStage` already exist (L10); a crash is a staged courier pose plus stowed weapons — fold into that slot |
| `presentation.story.ending` (L10) | Justified | A generic campaign-ending concept with one natural user (the finale); consumers are concept-named (CampaignUI.ts:104, 197; objectiveView.ts:64) |

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| R7-m1 | View slots and host commands are unguarded: one-implementer `LevelView` slots `power` L6, `rideFocus` L2, `courierPose` L10, `soundArc`/`frame`/`flash` L1, `overview` L10; ~25 of 33 `LevelViewHost` commands have one caller, a few named after one scene (`setCompanionSitDelay` L10, `presentPassengerAttention` L9, `presentCourierVehicle` L4, `setWornLamp` L6) | render/levelView.ts:63-227 | Most are generic capabilities; extend the view ratchet to slots/commands and rename scene-named ones by concept |
| R7-m2 | L10 views test their own identity (`world.level?.id === 'L10'`) inside the L10 package; LevelTenStory resets the Mega by writing 12 brain/combat fields directly | levels/L10/views/index.ts:57, 66, 70; levels/L10/LevelTenStory.ts:273-287 | Drop the self checks; an InfectedSystem/MegaPursuit command for the phase reset |
| R7-m3 | Follower `travel` strategy: two behaviours as four copy-pasted lambdas (`routed: !!e.companion` L5/L9; `companion \|\| follow` L7/L8) — the old `routeFollowers` enum as duplicated code | levels/L5/hooks.ts:18, L9/hooks.ts:10, L7/hooks.ts:21, L8/hooks.ts:38 | Two shared exported strategies (or a data field) |
| R7-m4 | Mechanism trait values are the kit names (`'army-checkpoint' \| 'market-doors' \| 'metro-exit'`); catalog id sets still in render | assets/viewTraits.ts:82; render/assets/DistrictAssets.ts:66-77, 81 (`DARK_DECK_ROOFS`) | Behaviour names (boom gate, swing doors, gate leaf); id sets → viewTraits |
| R7-m5 | Orphan doc comment left by the hatch-aim move | sim/combat/Combat.ts:485 | Delete |
| R7-m6 | Level lists in shared QA/debug: fixture hash inputs hand-list level files and a docs/reports path; Scene Lab fixtures for L8/L9/L10 (`world.scenario = 'L10'`) in shared debug; spec level union omits L9 | tools/qa/accept/fixtures.ts:15-34; src/debug/scenelab/LabFixtures.ts:86-207; src/debug/scenelab/spec.ts:57 | Walk the level folders; fixtures into tools/qa/acceptance/levels/LN; derive the union from `levelIds` |
| R7-m7 | R4-m16/R6-m9 rest: render-only probes separate from presentation QA switches | src/render/RenderProbes.ts vs src/presentation/ViewQa.ts | Fold or document the split |
| R7-m8 | README endorses the event list (`human.ready`, `human.moved`, `Companion.events`, …) as the pattern without the veto caveat | src/levels/README.md:109-116, 198 | Update with R7-1 |
| R7-m9 | `rules.props.serviceGate` compared via `?? undefined` against archetype ids in four places (data match, not a switch, but the same idiom R7-2 flags) | ai/infected/humanBrain.ts:172, 212; interact/Barricades.ts:195, 261; render/InteractionView.ts:490 | Drop `?? undefined`; compare with the nullable value |

## Summary

MAJOR: **3** — R7-1 the one-level switches of R6-1(c) and R6-2 now live as nine single-subscriber veto events and ~8
one-caller setters that no guard counts, with three level packages re-implementing the shared step they veto (L5 alpha
acquisition, L3 courier strike, L4 civilian contact) and nine levels re-supplying `standardSenses` to pad a one-variant
strategy; R7-2 the sentinel scanner misses `?? undefined`, wrapper returns and nullable groups, leaving four one-level
switches (contactYieldTicks L5, concealedSightM L10, sprinterEvery L3, mega trail L10) plus brakeResponse/courierMelee;
R7-3 shared sim resolves level data by registry search (L1's routine anchors used in every world, `'l1/…'`/`'l2/haven'`
literals, first-level resume codec) and grove district content still sits in src/sim. Minor: 9.

What holds: no value-import cycle or forbidden edge; every R6 switch name is gone; AuthoredOrder has one owner; the view
side went from 58 one-level booleans and ~60 one-implementer members to 4 justified-or-tracked exceptions with level views
in src/levels/LN/views; catalog lint covers kit/int/pickup/wpn; lint over src/debug and tools is clean.
