# Review round 11 (Opus, read-only, main 3550202c, 2026-12-04)

Scope: src (sim and view, plus src/debug), the guards (tests/shared/architecture.test.ts, tests/helpers/sharedRuntimeOwners.ts,
levelSeamScanner.ts, ruleSentinels.ts, levelCapabilities.ts), the three declaration files (src/sim/level/seams.ts,
src/sim/level/runtimeFieldSeams.ts, src/render/levelViewSeams.ts), eslint.config.js. Lanes since round 10: r10-guard,
r10-gates, r10-minors. In flight, not reported: R10-m10 (MegaPursuit → src/levels/L10, lane r10-mega). Not re-reported:
guard size/time and file split (R9-m11), L4 outside-wire test time, remote runner slowness.

Method: re-check of every R10 site by name and line; read of the three catalogues and of `sharedRuntimeOwners` (owner
attribution by file location, value tracking); read of every consumer of `BarricadeTraits` and of the three new L9 port
methods; `npx vitest run tests/shared/architecture.test.ts` 19/19 green on 3550202c (10 s). **Throwaway probes in
/private/tmp/r11probe** (not in the repo): (1) `dup.ts` — key overlap between `levelSeams` sections, `runtimeFieldSeams`
and the view field declarations; (2) `owners.ts` — `sharedRuntimeOwners()` on main, filtered for `BarricadeTraits` and
`LevelVehiclePolicy`; (3) `values.ts` — per-field literal values supplied by each level package (object-literal
properties with a contextual shared type), listing multi-owner fields where one value comes from exactly one level and
another value is `null`/`0`/`1`; (4) `fx/` — a fixture program (`architectureProgram(root, files)`) with a shared trait
registry, a shared positional factory, an untyped alias pushed into a shared array, `Object.assign` from an untyped
alias and `Reflect.set`, fed to `sharedRuntimeOwners()`.

Verdict: **1 MAJOR finding** (R11-1) and 9 minor. Round 10: R10-1 PARTLY (sim side and L9 fixed; the L6 view side moved
onto a nullable trait the guard cannot see → R11-1), R10-2 FIXED. Minors: 7 FIXED, 2 PARTLY, 1 in flight.

## Status of round-10 findings

| # | Status | Evidence on 3550202c |
|---|---|---|
| R10-1a service gate via `LevelPackage.barricadeArchetypes` | PARTLY | `barricadeArchetypes`, sim/level/barricadeTraits.ts and the `some()` presence test are gone; traits are archetype data in src/data/barricades.ts:1-29, registered by L4/index.ts:27-36 and L6/index.ts:22-29; hunter target and lunge exception are declared L6 hooks (`hooks.infected.pursuitObstacle`/`lungeRecovery`, L6/hooks.ts:10-15, humanBrain.ts:210, 250); `LevelPackage` members inventoried (`packageMembers`, architecture.test.ts:560-566). The view half is not converted: InteractionView still holds the whole L6 gate rendering, now selected by `render.hinge !== null` → **R11-1** |
| R10-1b L9 `Car` fields | FIXED | `Car` has no `staged*`/`engineSoundCadence`/`passengerExitSearchDepth`; three `LevelVehiclePolicy` methods (level.ts:472-474) declared L9 in `vehiclePort` (seams.ts:226-228), owners verified (probe 2: each `[L9]`); implementation in L9/index.ts:34-36. Writes through `cars.get()` are now attributed (r10-guard fixture) |
| R10-2 blanket `LevelController` entry | FIXED | Blanket gone; 37 members with discovered owner sets (seams.ts:370-425); `worldFlag()` with eight per-flag owners checked against computed owners (architecture.test.ts:524-541); same for `LevelCampaign` (seams.ts:285-330). Residue: boilerplate reasons → R11-m3 |
| R10-m1 derived sentinels | FIXED | ruleSentinels traces `+ - * /` and `Math.round/min/max`; goal.ts:121-133 has no zero-delay return; remaining identity exemptions bind file+leaf+expression+count (architecture.test.ts:234-248) |
| R10-m2 `props.wire` | FIXED | Exemptions gone; L4 wall is archetype `l4.wire-wall` with `vault` data (Barricades.ts:443-452) and declared `render.skip`/`vault.*` (runtimeFieldSeams.ts:361-372) |
| R10-m3 vehicle port duplication | FIXED | One `speedCap(car)` (level.ts:470, Vehicles.ts:107); one forwarding table `crossingVehiclePolicy` (L9/durability.ts:206-226) used by L9Controller and Scene Lab; factory-aware owner discovery. Residue → R11-m6 |
| R10-m4 save migrations | FIXED | `migrateResumeSeams` gone from progression/Save.ts; L7/L8/L10 migrate their own seam payloads |
| R10-m5 level identity in packages / Scene Lab | PARTLY | L3/L4 self checks gone; Scene Lab L10 sampling behind `levelTool` in L10/labFixtures.ts (src/debug grep for `charge-active`/`129`: 0); eslint src/debug block added. Left: self checks in L2/views/index.ts:13,16,37; L5/views/index.ts:110; L6/views/index.ts:192, L6/views/serviceGatePrompt.ts:11, L6/presentation.ts:91; L7/views/index.ts:8, L7/LevelSevenDeparture.ts:319; L8/views/index.ts:48,52,68,96,108, L8/presentation.ts:123, L8/views/vehicleWidget.ts:32, sanctuaryResting.ts:7; L9/views/index.ts:13,45,49,70 → R11-m5 |
| R10-m6 level vocabulary | PARTLY | `enclosureBoss`, `updateBoomGates`, `braceGate`/`closeGate`/`prewarmGates`, comments fixed. Left → R11-m4 |
| R10-m7 `Damage.cure` | FIXED | 0 hits |
| R10-m8 unoverridden rules | FIXED | campaignTuning.ts:33, 48; Perception.ts:280, AgentMotion.ts:239 |
| R10-m9 terminology / `intent.preparing` | FIXED | `preparationEventInventory` (levelSeamScanner.ts:606); `Combat.prepareIntent` via `ClaimPoint` (Combat.ts:45, 57) |
| R10-m10 MegaPursuit | in flight | lane r10-mega |

## Orchestrator watch points

**a) Three declaration files — one concept, one owner, physically split; no key declared twice.** `runtimeFieldSeams` is
imported as the `runtimeFields` section of `levelSeams` (seams.ts:1, 5; header says so); levelViewSeams is the view
catalogue. Probe 1: 177 sim runtime fields, 122 view fields, 86 entity fields — no key overlap between any two sections,
no runtime key duplicating an entity field, package member or contract member. Two records are declared across two
sections under different key schemes: `LevelCampaign.autosave` (`autosave`, `autosave.checkpointRestored`,
`autosave.signal` in controllerContracts; `autosave.checkpointSet` in runtimeFieldSeams.ts:704) and `LevelSimHooks.mega`
(runtimeFieldSeams.ts:688 plus `hooks.mega.*` at seams.ts:508-509). The guard reconciles both, but an agent adding the
next `autosave.*` member has no rule for which section it goes in → R11-m1. The fourth list, `sharedRuntimeData` (472
neutral-data entries, tests/helpers/levelCapabilities.ts:116) is an inventory in tests, not a catalogue; the README
names it. Clean enough; minor only.

**b) BarricadeTraits — sim side genuine, view side not.**
- `braceHeightFactor` (0.8/0.25), `attackCooldownTicks` (0/60, consumed as a floor through `Math.max`, humanBrain.ts:218)
  and `vault` (height + climbers consumed by the shared vault rule, Barricades.ts:443-452) are physical archetype data
  consumed arithmetically. Accepted. `lungeRecoveryTicks` is 30 in all three definitions and is read from the *attack
  target's* archetype even when the target is the courier (humanBrain.ts:206, 212) → a shared constant posing as
  barricade data (R11-m2).
- `render.skip` (true only for L4) is a one-level switch, but it is declared (runtimeFieldSeams.ts:361) and the drawing
  code lives in L4/views/MilitaryPerimeter.ts. Accepted as a seam; its owner list `[4, 6]` exists only because L6 must
  spell out `false` (see R11-1b).
- `render.hinge` (`null` except L6 `'gate'`) and `render.yScale` (0 except L6 1) are **not** data: `hinge !== null` is
  `serviceGateArchetype()` (InteractionView.ts:489-491), which selects the whole L6 gate rendering bundle, and `yScale`
  is a 0/1 multiplier that chooses "ground" or "entity height" (:694). Both undeclared → **R11-1**.
- Registration at import of L4/L6 index.ts: works (all levels are imported by src/levels/install), but it is a second
  contribution mechanism next to the package fold (`registerLevels` folds dialogue, levelAudio folds cues), and
  `barricadeTraitsOf` silently falls back to `ordinary` for an unregistered archetype (barricades.ts:27-29) — the
  opposite of the registry's own "never a silent fall-back" rule (levelRegistry.ts:1-5) → R11-m2.

**c) L9 `stagedTiltCapRadians` / `engineSoundCadence` / `passengerExitSearchDepth` — declared seams, accepted.** Each is a
`LevelVehiclePolicy` member with a reason and a verified `[L9]` owner (probe 2); the implementation is in L9/index.ts:34-36
and the shared code calls it by name (Vehicles.ts:630-631, 666-668; VehiclePassengers.ts:103). They are not hidden
fields. Two are per-vehicle constants for one car id (20°, 6 ticks) that could equally be data on the APC def; that is a
design choice under the seam rule, not a disguise. Residue: the default `4` is written twice (VehiclePassengers.ts:103
`?? 4` and L9/index.ts:36 `: 4`) → R11-m6.

**d) Owner discovery bypasses (probe 4).** Covered: `cars.get()` writes, contextual object literals (also inside a
`Partial<T>` argument of a shared spread factory), `Object.assign` from a literal, direct `push({...})`. Not covered:
- **default padding** — the census counts *suppliers of a field*, and only booleans get per-value tracking
  (`singleValueFields`). A level that must fill a mandatory record with the default (`hinge: null`, `yScale: 0`) makes a
  one-level value two-owned. Live today: probe 2/3 list `BarricadeTraits.render.hinge [L4, L6]`, `render.yScale [L4, L6]`,
  `attackCooldownTicks [L4, L6]`, all undeclared, each with exactly one non-default supplier. Not contrived → R11-1b.
- positional arguments into a shared factory (`gears.set(1, makeGear(0.35, 'apc'))` from L7): zero owners, no
  declaration required; an untyped alias literal pushed into a shared array (`const t = {depth: 3}; knobs.push(t)`):
  not attributed; `Reflect.set`: not attributed. No live instance found; listed for the fixture set (R11-m7).

## Major findings

### R11-1 The L6 service gate's view behaviour stayed in shared InteractionView, re-keyed onto a nullable trait the guard counts as two-owned

**a) Live code.** `serviceGateArchetype(e) = !!e.barricade && barricadeTraitsOf(e.archetype).render.hinge !== null`
(InteractionView.ts:489-491). Only L6 registers a non-null hinge (L6/index.ts:27; L4 supplies `null`, ordinary `null`).
The predicate — named after the L6 device — selects a bundle of unrelated view behaviours in shared code:
- :493-496 a separate create path (raw asset load + `prepareGate`, no static batch);
- :608-635 `prepareGate`/`gateMaterial`: frozen non-dissolving material copies and a procedural wire-mesh mask applied
  to `pal_picketWhite` (the L6 gate's steel mesh, "#30");
- :265-268 excluded from the gate-leaf dissolve bucket; :461 excluded from the ordinary interactable hinge animation;
  :696-698 leaf pose from `barricade.intact`; :704 excluded from barricade slot dressing;
- :694 `e.transform.y * render.yScale` — `yScale` is 0 for every archetype except L6 (1): a 0/1 mode switch written as a
  coefficient ("ground vs entity height"), exactly the sentinel shape README rule 1 names;
- :201-205 `prewarmGates()` hard-codes `'prop.service-gate'` (declared L6 view seam `InteractionView.prewarmGates`,
  levelViewSeams.ts:563, but its code is in shared view, not in src/levels/L6), called only from L6/views/index.ts:192
  behind an L6 self check.
None of `render.hinge`, `render.yScale` is declared in levelViewSeams.ts or runtimeFieldSeams.ts; README rule 2
(src/levels/README.md:55-61) says "sentinel/nullable switches and one-level literal-union values are seams too". This is
R10-1a's view half (round 10 listed InteractionView.ts:255-268, 305-316, 330-334, 490-494) — the asset-id test became a
null test; the behaviour did not move.

**b) Guard gap that let it pass.** `sharedRuntimeOwners` (tests/helpers/sharedRuntimeOwners.ts:30-128) attributes a
field to every package that supplies *any* value; per-value tracking exists only for booleans. A mandatory-field
registry (`registerBarricadeTraits` takes a full `BarricadeTraits`) forces L4 to spell out `hinge: null, yScale: 0`
(L4/index.ts:27-36, which also copies the three ordinary numbers verbatim), so every L6-only value is "two-owned".
Probe 3 lists exactly the three barricade fields above as undeclared multi-owner fields with a single non-default
supplier. `render.skip` was caught only because it is boolean.

**Fix:**
1. Guard (crisp, Terra): extend value tracking from booleans to `null`/`undefined` vs non-null and to literal values
   (number/string literal) per field, with the shared default (registry default object or class initializer) excluded —
   the same rule already used for booleans; a field where one level is the only non-default supplier needs a
   declaration. Accept `registerX(Partial<T>)` overrides as the supply site. Negative fixtures: padded `null`, padded
   0/1 multiplier, padded literal-union value; plus the three probe-4 shapes (positional shared factory, untyped alias
   push, `Reflect.set` → flag as unattributable write in level code). The scan must list `render.hinge`,
   `render.yScale`, `attackCooldownTicks` before any conversion.
2. Conversion (Terra or DeepSeek, after 1): move the gate rendering into src/levels/L6/views (a `GateLeafView` that
   loads the gate asset, applies the mesh material and poses the leaf), reached through one declared view seam
   (e.g. `InteractionView.objectFactory(archetype)` / `levelViews.interactionObject`), so InteractionView keeps no
   gate-specific path, no `'prop.service-gate'` and no `serviceGateArchetype`. Drop `render.hinge`/`yScale` from
   `BarricadeTraits`; `prewarmGates` moves with it. `registerBarricadeTraits` takes `Partial<BarricadeTraits>` merged over
   `ordinary` (L4 then supplies only `vault` and `render.skip`). Attack cooldown stays data and is declared or accepted
   by the extended rule as arithmetic.
Fingerprints 60/60 identical (view-only + data shape); one production L6 gate capture (`qa-l6-po-gate`), high and low.
**Lanes:** R11-1a guard (Terra, crisp) → R11-1b L6 gate view move + Partial registry (Terra; one GPU capture).

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| R11-m1 | One record split across catalogue sections with two key schemes; empty section; member list duplicated | `LevelCampaign.autosave.*` in controllerContracts (seams.ts:265, 278-279, 312, 327-328) and runtimeFieldSeams.ts:704; `LevelSimHooks.mega` (runtimeFieldSeams.ts:688) vs `hooks.mega.*` (seams.ts:508-509); `fields: {}` (seams.ts:214); `members: [...]` lists (:250, :335) repeat `memberOwners` keys; README (src/levels/README.md:19, 55) names only seams.ts | Rule in the file headers: contract members (and their sub-members) live in the contract section, runtimeFields only for non-contract records; derive `members` from `memberOwners`; delete or document `fields`; README names all three files |
| R11-m2 | Barricade trait registry: import-time side effect, silent fallback, padded defaults, one constant posing as data | barricades.ts:20-29 (`|| ordinary`); L4/index.ts:27-36 and L6/index.ts:22-29 run at module import; `lungeRecoveryTicks` 30 everywhere, read from the target archetype even for the courier (humanBrain.ts:206, 212) | Contribute traits through the package fold (`LevelPackage` data folded in `registerLevels`) and throw on an unknown `barricade` archetype; Partial overrides (with R11-1b); `lungeRecoveryTicks` → `campaignTuning.infected` |
| R11-m3 | Catalogue reasons are generated boilerplate for 43 entries, so the "one-line reason" carries no information | seams.ts:288-325 ("L1,2,3,4 supplies its authored unlocks campaign data or decision."), :371-414 ("implement update as the level-owned mission lifecycle behavior"); levelCapabilities.ts sharedRuntimeData: 10 entries with the template "value used for common timing, geometry or measurement arithmetic" | Write real reasons for the single-owner decision members at least (`keepsUnarmed`, `handedOver`, `reservedIds`, `lostWeapons`, `bottomlessRanged`, `normalizeSave`, `applyCarried`, `rackResetGrant`, `onLoaded`); lifecycle members may share one class-level sentence; guard rejects the template strings |
| R11-m4 | Level vocabulary residue in shared code after the gate/wire conversion | humanBrain.ts:175, 240-243 `attackServiceGate` + "Metro gates" (now generic: declared `pursuitObstacle`); Barricades.ts:251 "E24 service leaf", :444 `militaryWire`, :455 "Parked convoy hulls"; InteractionView.ts:201 "service-gate", :254 "Military wall segments … MilitaryPerimeter" | `attackPursuitObstacle`, `wireVault`, neutral comments (gate names go with R11-1b) |
| R11-m5 | Level packages still test their own level id (redundant; invites copying the pattern into shared code) | L2/views/index.ts:13,16,37; L5/views/index.ts:110; L6/views/index.ts:192, serviceGatePrompt.ts:11, presentation.ts:91; L7/views/index.ts:8, LevelSevenDeparture.ts:319; L8/views/index.ts:48,52,68,96,108, presentation.ts:123, vehicleWidget.ts:32, sanctuaryResting.ts:7; L9/views/index.ts:13,45,49,70 | Same treatment as r10-minors for L3/L4 (keep `world.scenario` checks); optional lint rule `level/no-self-id` in src/levels |
| R11-m6 | Vehicle port residue: default exit depth written twice; `speedCap` returns 3 for the L9 chase bus, so "cap" is a multiplier (VehicleBody.ts:118 `topSpeed * speedCap`), and the concept is still called `speedShare` in L9/Vehicles | VehiclePassengers.ts:103 `?? 4` vs L9/index.ts:36 `: 4`; L9/index.ts:31; seams.ts:225 reason "caps"; Vehicles.ts:107 `speedShare` | L9 returns `undefined` outside evacuation; rename the member `speedScale` (or `speedShare`) end to end and fix the reason |
| R11-m7 | Owner-discovery shapes with no fixture (no live instance found) | probe 4: positional args into a shared factory → 0 owners; untyped alias literal then `push` → not attributed; `Reflect.set` → not attributed | Fixtures with R11-1a; flag `Reflect.*`/untyped-alias writes on shared types in level code as unattributable |
| R11-m8 | Shared brain builds the barricade obstacle cache every tick in every level although only L6 implements `pursuitObstacle` | humanBrain.ts:175, 247-251 → Barricades.ts:371-383 (iterates all entities once per tick) | Skip when the hook is absent (`hooks?.infected?.pursuitObstacle` undefined) — ordinary seam invocation, no fingerprint change; measure in the next quiet perf window |
| R11-m9 | Neutral-data inventory justifications for `LevelRules` leaves repeat the rule doc instead of saying why the leaf is not a switch; several leaves document their own sentinel ("0 disables the ring", "null = unbounded", "Infinity retains") | levelCapabilities.ts sharedRuntimeData, e.g. `infected.courierRingMaxM`, `director.characterCaps`, `infected.outrunGapM`, `respawn.threatDelayS` | Cross-check those leaves against the sentinel scanner output (they pass today only if consumed arithmetically); drop the sentinel wording from rule docs where the value is arithmetic |

## Summary

MAJOR: **1** — R11-1 the round-10 conversion fixed the L6 service gate on the sim side, but its view behaviour stayed in
shared InteractionView (separate create path, mesh material, leaf pose, dissolve/hinge exclusions, hard-coded
`'prop.service-gate'` prewarm), now selected by `render.hinge !== null` and a 0/1 `render.yScale`, both undeclared; the
owner guard tracks per-value ownership only for booleans, so L4's mandatory `null`/`0` padding makes these L6-only values
look two-owned. Minor: 9.

Suggested order: R11-1a (guard: non-boolean value tracking + padding/positional fixtures, Terra) → R11-1b (L6 gate view
into src/levels/L6 behind one declared view seam, `Partial` trait registry, R11-m2/m4 alongside; Terra; fingerprints
60/60, one L6 capture high/low) → R11-m1/m3/m5/m6 in one small cleanup lane (DeepSeek), then the queued guard split
(R9-m11) after r10-mega lands.

What holds: one catalogue object (`levelSeams`) with the runtime-field section split only for size and no key declared
twice; every `LevelController`/`LevelCampaign`/`LevelVehiclePolicy`/`LevelPackage` member and every `LevelFlag` with
discovered, checked owners; L9 car controls on the declared port; L6 hunter/lunge decisions as declared hooks; L4 wall
as its own archetype with migrated saves; save migrations in the packages; Scene Lab L10 logic behind `levelTool`;
sentinel tracing through arithmetic; architecture guard green (19/19).
