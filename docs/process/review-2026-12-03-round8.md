# Review round 8 (Opus, read-only, main 91ddc92b, 2026-12-03)

Scope: src (sim and view), the guards themselves (tests/shared/architecture.test.ts, tests/helpers/ruleSentinels.ts,
eslint.config.js), plus src/debug and tools where they hold level code. Lanes since round 7: r7-seams, r7-sentinels,
r7-registry, r7-viewseams, r7-minors, r8-determinism. Not re-reported (owned by r8-archperf): four ts.Programs in the
architecture guard (~35 s), L4 outside-wire test (~250 s).

Method: re-check of every R7 site by name and line; read of both seam catalogues entry by entry (does the level-specific
code live in src/levels/LN, or is it a shared branch with a label?); a re-implementation of the guard's
`levelSeamOwners` scanner in a scratch script, run on src/levels as-is and then with the SimWorld root accepted under any
name (`w`, `this.w`), diffed against the catalogue; a list of the events levels subscribe to, with their handler text;
`LevelViewHost`/`LevelHudHost` member × calling-level counts; a scan for entity-component fields declared in shared
types, written only from src/levels and read in shared src; a hunt for copies between level listeners and shared steps;
`levelPackages()` uses in shared src; `?? undefined`, loose-equality and truthiness sentinel shapes. No browsers, no
full suite.

Verdict: **4 MAJOR findings** (R8-1 … R8-4) and 8 minor. Round 7: R7-3 FIXED; R7-1, R7-2 PARTLY (their rest is
R8-1/R8-2/R8-3). Minors: 7 FIXED, 2 PARTLY.

## Status of round-7 findings

| # | Status | Evidence on 91ddc92b |
|---|---|---|
| R7-1 veto events / one-caller commands; three copies | PARTLY | Catalogue exists (src/sim/level/seams.ts: 18 events, 24 commands, 3 fields); README:45-55 calls veto events, boolean `prepare*`/`begin*`, one-caller commands and sentinels seams; the three copies are gone: L5/alphaAcquisition.ts:13 → `applyAlphaAcquisition` (reactions.ts:355), L3/retreatContact.ts:13 → `tryCourierStrike` (humanBrain.ts:44), L4/movingContact.ts:13 → `tryCivilianContact` (humanBrain.ts:60); nine `standardSenses` re-supplies deleted. But the scanner only sees a root named `world` and a verb regex, and six undeclared one-caller commands plus three single-writer fields already hide behind `w.` → **R8-2**; the R8-3 `human.perceiving` seam and copies are removed (r8-focus-report); the `standardSenses` padding moved into the guard (architecture.test.ts:983-993) → **R8-1** |
| R7-2 sentinel scanner gaps; six one-level switches | PARTLY | Scanner now treats `undefined` as a sentinel, follows `??`, conditionals, arrow/return wrappers and call returns, and tests one-level nullable objects (ruleSentinels.ts:47-73, 86-93, 103-130). The six switches were not triaged into data or level code: they are declared as "L5/L10/L3/L7/L1 seam" in `levelSeams.exceptions` (seams.ts:109-120) while the branch stays in shared sim → **R8-1**. Loose `!= null`, truthiness on `number \| null` and `isFinite` still pass → **R8-2** |
| R7-3 level identity by registry search | FIXED | Shared `levelPackages().find(` 5 → 0, guarded (architecture.test.ts:179-186); routine tags neutral `civ/*` with save migration (Save.ts:235-240); `resumeCodec(id)` uses `levelPackage(id)` (Save.ts:14-15); D-GROVE landmarks in content/districts/D-GROVE.ts; GrovePopulation in sim/district (README:3). Fingerprint deltas attributed to the label rename only (r7-registry-report). Other first-wins loop shapes slip the guard → part of R8-2 |
| R7-m1 view slots/host commands unguarded | FIXED | src/render/levelViewSeams.ts + four type-checker tests (architecture.test.ts:538-829). Gap: `LevelHudHost` → R8-2 |
| R7-m2 L10 self-identity checks; Mega field resets | PARTLY | `MegaPursuit.resetPhase` (LevelTenStory.ts:273; sim/ai/megaPhaseReset.ts) FIXED. Self checks remain → R8-m4 |
| R7-m3 four travel lambdas | FIXED | `companionTravel`/`followingTravel` in sim/followers/motionStrategy.ts (L5/L7/L8/L9 hooks.ts) |
| R7-m4 kit-named mechanism traits; id sets in render | FIXED | `'boom-gate' \| 'swing-doors' \| 'gate-leaf'` (assets/viewTraits.ts:82); `DARK_DECK_ROOFS` → `darkRoofDeck` trait |
| R7-m5 orphan comment Combat.ts:485 | FIXED | comment now belongs to `launch` |
| R7-m6 level lists in shared QA/debug | PARTLY | fixtures walk tools/qa/acceptance/levels (fixtures.ts:15-25); no `scenario = 'L…'` in LabFixtures; spec uses `LevelId` (spec.ts:11, 49). Rest → R8-m5 |
| R7-m7 RenderProbes vs ViewQa | FIXED | split documented (RenderProbes.ts:1-7: cycle-avoiding direction) |
| R7-m8 README endorses events without veto caveat | FIXED | README:116-129 |
| R7-m9 `serviceGate ?? undefined` | FIXED | no `?? undefined` on serviceGate; but its catalogue entry is noise → R8-1 |
| Allowlist: entryBehindM wording | FIXED | seams.ts:137-140, README:200 |
| Allowlist: humanCorpseDetail, cooperativeLoad, courier.crash | FIXED | numeric `humanCorpseDetailBudget`/`cooperativeLoadChunkBudget` (levelViewConfig.ts:62, 159; CrowdView.ts:478; SceneWarmup.ts:101); `courier.crash` gone |

## Major findings

### R8-1 The sim seam catalogue declares shared-code branches and scanner noise as "seams"; the guard pads one strategy

The seam rule says a declared seam's code lives in src/levels/LN. `levelSeams.exceptions` (seams.ts:78-150) is the old
`singleLevelAllowlist` under a new name (architecture.test.ts:190) and mixes three kinds of entry:
- **Six one-level switches whose behaviour is shared code**, labelled "LN seam": `companion.contactYieldTicks` (L5;
  AgentMotion.ts:297 `?? undefined` wrapper, followers/goal.ts:46, 133), `perception.concealedSightM` (L10;
  ai/infected/awareness.ts:62-67), `infected.sprinterEvery` (L3; ai/infected/pool.ts:149-151), `mega.profile.trail`
  (L10; PursuitGraph.ts:146, MegaPursuit.ts:797), `companion.brakeResponse` (L7; AgentMotion.ts:132),
  `damage.courierMelee` (L1; combat/Damage.ts:361-364). The R7-2 triage ("adopt or move to the level package") was
  replaced by a label. An agent reading "L3 seam: the encounter roster alternates runners with periodic sprinters" looks
  in src/levels/L3 and finds nothing.
- **Data the scanner mis-reads**, with reasons that say so: `props.serviceGate` ("does not select a level behavior"),
  `followers.briskSwayM`/`swayM` ("Zero is the authored no-sway amplitude"), `mega.profile.armour`, `mega.arena`,
  `mega.arena.radiusM`, `props.wire`, `allies.restingDeck`, `civilians.enclosureActivity`, `director.spawnQuotas` (several
  pinned by exact `file:code` strings in `uses`, which break on any reformat). These are not seams.
- Two genuine hook exceptions (`layout.finalizeDistrict`, `layout.decor.placements`).

And the guard itself fakes the second implementer of `InfectedSenses`: "Perception defaults every level to the shared
senses functions" adds L1-L4, L6-L10 and the shared identity (architecture.test.ts:983-993), so the one-level L5 strategy
(levels/L5/senses.ts) passes rule 3 (README:56-57: "Count distinct function implementations, not levels that re-supply a
shared default"). That is R7-1's nine-line padding moved into the test.

**Fix:** (1) The six become plain data with neutral defaults consumed unconditionally (`concealedSightM: Infinity`,
`contactYieldTicks: Infinity` or 0 with the arithmetic doing the work, `brakeResponse` defaulting to the tracking
response values, `courierMelee` defaulting to the roster values, `sprinterEvery: Infinity` with `% Infinity` replaced by a
counter compare; `trail` a profile field the same code reads), or the branch moves into the level behind an event/command
seam. Fingerprints must stay identical (pure data moves) or record the adopted delta. (2) Scanner false positives are
fixed in ruleSentinels (data match / arithmetic use) or kept in a test-local `scannerExemptions` list, not in seams.ts;
seams.ts holds only seams. (3) Delete the senses injection; declare `hooks.infected.senses` as an L5 seam (or adopt the
neighbourhood hearing floor and measure). **Lane:** one Terra lane, strict fingerprints 60/60 per sub-step.

### R8-2 The seam guards are bypassed by spelling; live undeclared seams already sit behind the gaps

The sim scanners resolve a receiver only when a path segment is literally `world` (architecture.test.ts:220, 230, 330,
348). Accepting the same SimWorld under any name (`w`, `this.w`) finds, on main:
- six **undeclared one-caller commands**: `infected.props.holdSpecial` (L8, arenas/moves.ts:244 — a hold verb),
  `npcs.civilians.outbreak.completeInfection` (L8, LevelEightZoo.ts:308 — a complete verb, the `infection.started` veto),
  `infected.setInfectedBlocker`, `infected.setInfectedWalls`, `infected.nav.setPlayerMask` (L6, LevelSixSubway.ts:82,
  187, 190), `vehicles.setFloorPolicy` (L9);
- three **single-writer fields**: `infected.farBrainEveryTicks` (L3, collapse/finale.ts:51, next to the declared
  `setFarBrainCadence`), `outbreak.climbHeightM` and `npcs.companion.flowFromM` (L8, LevelEightZoo.ts:266-267, 298-299,
  709-710).
Further shapes that pass today:
- **Veto detection is a regex on the handler text** (:345 `hold|complete|reject|override|use`): a function reference
  (`events.on('civilian.bark', suppressCaptionedBark)`, L1/views/onboardingWidget.ts:13), a helper call, another verb
  (`suppress`), or a direct write to the actor the shared step just released (L6 `focus.released` rewrites
  `brain.focusId/focusUntil`, L6/index.ts:72-79) are not seen. `on(type, …)` with a non-literal name is skipped entirely
  (L1 labAccident.ts:89, L5 LevelFiveAftermath.ts:56, L6 LevelSixSubway.ts:26, L8 LevelEightZoo.ts:237).
- **One-caller command detection is a verb list** (:392); `directFollow`, `offerThreat`, `spawn*`, `install*`, `launch*`
  never count. `receiver.includes('mission')` (:351) maps any identifier named `mission` to `systems.missions`.
- **Boolean `prepare*`/`begin*`** are found only as class methods with an explicit `: boolean` annotation (:271-276).
- **Sentinels:** `rule != null`, `if (rule)` on `number | null`, `Number.isFinite(rule)` are not counted
  (ruleSentinels.ts:107-118 handles `===`/`!==` and `> 0` only; truthiness only for object types).
- **Registry search:** only `levelPackages().find(` is matched (:179-186). First-wins loops do the same:
  `levelTool` (sim/level/levelTools.ts:14-19) and `districtDecor` (sim/district/decor.ts:46-51) — the latter silently
  drops a second package dressing the same district, which README:30 says is allowed for district art.
- **View side:** `LevelHudHost` (render/levelView.ts:198-218) is not in any view test. 8 of its 11 members have one
  calling level: `suppressBark` (L1, a veto of the shared bark), `presentCompletedObjective` (L1),
  `presentInteractionHint`/`presentMapMarkers`/`showToast`/`interact` (L10), `presentVehicle`/`presentMapRegion` (L8),
  `presentVehicleHint` (L9).

**Fix:** resolve receivers by type, not name (the view tests already do this with the checker): any expression whose type
is a shared system/solid class or `SimWorld` member counts, through aliases, parameters and `this.*`; a level call on a
shared system method counts per method regardless of verb, with read-only queries excluded by return type (non-void) as
the view-service test does (:634). Veto: a handler (followed into same-file functions) of an event the shared code emits
and then reads back (emit followed by a field/Set read in the same method, whatever the method's annotation) is a seam;
non-literal event names fail the guard. Sentinels: loose equality, truthiness and `isFinite` on rule leaves. Registry:
any `levelPackages()` use in shared src outside levelRegistry/Campaign/levelTools aggregators that fold all packages
(not first-wins). Add `LevelHudHost` to the view host set. Each shape gets a negative fixture in tests/helpers proving the
guard fails on it. Declare or remove the nine sites found above. **Lanes:** R8-2a guard + fixtures (Terra, crisp:
scanner reports today's nine sites and the eight HUD commands, then catalogue them), sequenced after r8-archperf since both
touch architecture.test.ts; R8-2b converts what is not a genuine seam (`setInfectedBlocker`/`setInfectedWalls` are
generic barrier commands; `farBrainEveryTicks` write → the declared setter).

### R8-3 Focus retention: one concept, three mechanisms, four level copies

"An attracted infected on an authored approach keeps its courier focus instead of switching to a bystander" is owned by:
1. `AuthoredOrder.holdsFocus` in shared sim (InfectedSystem.ts:60; humanSearch.ts:315; reactions.ts:71, 235, 252, 269);
2. the strategy `hooks.infected.sightingFocus` (`sameTargetFocus` in L3, L4, L6, L8 hooks.ts; L7 `() => true`;
   consumed at reactions.ts:292);
3. the declared veto seam `human.perceiving` (seams.ts:5-8, emitted by `beginHumanSight`, InfectedSystem.ts:141-145) with
   listeners in the **same four levels**: L3/index.ts:65-70 and L4/index.ts:73-78 are character-identical; L6/index.ts:67-71
   drops the focus clause; L8/index.ts:128-143 re-states shared `holdsFocus = !!order?.holdsFocus && (!b.scripted ||
   brain?.focusId === order.targetId)` from reactions.ts:235/269.
Plus L6's `focus.released` listener writes the released focus back onto the brain (L6/index.ts:72-79). A change to
focus rules now needs edits in reactions.ts, humanSearch.ts and four level packages, and the catalogue reason ("Four
levels retain authored approach targets") hides that it is one shared rule with four copies — the "copies of shared
logic are forbidden" clause.

**Fixed (lane r8-focus):** shared `InfectedSystem.retainsFocus` now owns authored-order, same-target, L6 complete-approach,
and L7 unconditional retention. Level data selects the behavior; L3/L4 retain the same-target policy, L8 also requires
its authored order, L6 retains completed approaches and restores the released focus during shared respawn, and L7 retains
any prior focus. Removed the
`human.perceiving` event and all four listeners, the `sightingFocus` strategy, and L6's `focus.released` listener. The
catalogue and architecture guard describe and constrain the rule values. Both strict fingerprint halves match 30/30
against the unchanged base (60/60 total). See `docs/process/r8-focus-report.md` for checks and limitations.

### R8-4 One-level state and switches on shared entity components (incl. L8 arena ids in shared render)

`InfectedState` (src/sim/ai/types.ts) carries level-owned state that no guard looks at, and shared code branches on it:
- L8 zoo arena AI: `arenaBoss` (types.ts:36-67, ~30 fields incl. "PO 11-30" notes on monkey lobs and lion mates) and
  `arenaCarrier` (:68), written only by L8 (L8BossArenas.ts, arenas/moves.ts). Shared readers: PropThrows.ts:158
  (`arenaCarrier` excludes throw sources), render/HealthBars.ts:53 `arenaBoss?.arena === 'elephant'`,
  render/crowd/CrowdFigures.ts:458 `arena === 'monkey' && slot === 6` → scale. L8 arena ids and a slot number in shared
  render are level identity outside src/levels; `level/no-level-id-literal` cannot see them.
- L4: `clearingStreet` (:122, written L4/war/line.ts:77-98), `armyApproach` (:183, L4/approachOrders.ts:11,
  war/retreat.ts:105), `breachApproach`, `flankTarget` (:120). Shared readers: routing.ts:167 (goal radius by
  `armyApproach`/`breachApproach`), gates.ts:127-143 (scripted pace by `clearingStreet` with a literal 4.8 m/s, and a dead
  inner `b.clearingStreet ? 4.8 : 3.4` inside `retreatRun`), reactions.ts:49, 122. `AuthoredOrder` already owns per-actor
  `paceMs`, `goalRadiusM` and `leg` (R6-2), so pace/radius now have two owners.
- L10: `megaBurnTicks`/`megaArmourBroken` (:136-137, LevelTenFinale.ts:116), read by combat/Damage.ts:157.
- Pure level state never read by shared sim (`enraged`, `displayHp`, `scattered`, `ledgeThrow`, `scavengeId`, `smashId`,
  `leaderEntered`, `followUpThrow`, `megaBurnTicks`) still lives in the shared type, so an agent changing L8 arenas edits
  src/sim/ai/types.ts.

**Fix:** level-only per-actor state moves to a level-owned slot by declaration merging (the `LevelStateSnapshots` pattern:
`interface LevelActorState { l8Arena?: …; }` augmented from src/levels/L8), copied with the actor as today. Shared readers
get neutral data instead of flags: L4 publishes `paceMs`/`goalRadiusM` on its `AuthoredOrder` (delete
`clearingStreet`/`armyApproach` reads); the throw-source exclusion uses the existing `reserved()`/a generic "held by owner"
mark; armour breaking becomes a `MegaPursuit`/Damage command or profile data; health-bar visibility and figure scale become
actor render data (`healthBar: 'engaged'`, `renderScale`) written by L8. Guard: extend the single-writer scan to
entity-component fields written in src/levels and read in shared src. **Lanes:** R8-4a L4 fields → AuthoredOrder (Sol
medium; L4 fingerprints, qa:threat L4); R8-4b L8/L10 state + render data (Terra; L8/L10 fingerprints; one capture sheet
for elephant bar and monkey scale).

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| R8-m1 | Second view declaration mechanism: `singleViewAllowlist` (`presentation.story.ending`) lives in the test beside levelViewSeams.ts, with a numeric "combined view allowlist cap ≤ 4" contradicting "no numeric cap" | architecture.test.ts:193-196, 513 | Move the entry into levelViewSeams.ts; drop the cap |
| R8-m2 | Catalogues list generic one-caller capabilities as level seams (reasons describe a use, not a level difference): `MissionUI.announce` L8, `HealthBars.setAlliedEntities` L3, `Lighting.setGloom` L5, `CharacterView.showHeadAccessory` L6, `ActionView.prewarmActions` L4; sim `combat.clearLoadout` L1, `npcs.holdFacing` L3, `player.resetPose` L9. A second caller forces a catalogue edit for no design reason | levelViewSeams.ts:33-61; seams.ts:30, 54, 58 | Separate "seam" (level-owned behaviour invoked by shared code, vetoes) from "public capability with one current user"; guard only the former |
| R8-m3 | `uses` pins exact source text (`'src/sim/ai/MegaPursuit.ts:this.world.rules.mega.arena ?? undefined'`); a formatter run breaks the guard | seams.ts:87, 92; architecture.test.ts:869 | Pin by file + leaf, not code text (with R8-1) |
| R8-m4 | R7-m2 rest: level packages test their own identity | L1/views/index.ts:23, 29, 96-97; L1/views/onboardingWidget.ts:10, 19; L10/presentation.ts:98; L10/views/bossWidget.ts (`scenario === 'L10'`); L10/CureFront.ts:24; L10/LevelTenEpilogue.ts:206, 217 | Drop; the package is only installed for its own level (use the mission/state accessor's presence) |
| R8-m5 | R7-m6 rest: shared Scene Lab builds level roles through named level tools (`'rescue-data'` firefighter, `'convoy-data'` soldiers/civilians, `'collapse-data'` officers, `'door-route'`, `'army-boom'`, `'metro-shutter-pose'`) | src/debug/scenelab/LabActors.ts:516-575, 651-713; LabFixtures.ts:16; LabControls.ts:33 | A package `lab.actor(role)` factory; the shared lab asks by role |
| R8-m6 | Dead branch: `b.clearingStreet ? 4.8 : 3.4` inside `retreatRun = b.clearingStreet` | ai/infected/gates.ts:138-142 | Removed by R8-4a |
| R8-m7 | Sandbox weather keyed by scenario id in shared sim | sim/weather/WeatherSystem.ts:83; data/weather.ts:31-34 | Sandbox scenarios supply `rules.weather.timeline` like levels |
| R8-m8 | `heldByLaterSetPiece` consults every package's exclusions regardless of campaign order (documented intent, but the same "any level declares X" shape) | sim/district/continuity.ts:27-34 | Accept with the R8-2 registry rule as an explicit fold-all aggregator, or read the next levels from Campaign |

## Summary

MAJOR: **4** — R8-1 seams.ts's `exceptions` block is the old allowlist renamed: six one-level switches whose code is in
shared sim are labelled "LN seam" instead of becoming data or level code, scanner false positives sit beside them, and the
guard injects nine fake implementers so the one-level `InfectedSenses` strategy passes; R8-2 the sim guards resolve only an
identifier spelled `world` and a verb list, so six undeclared one-caller commands (incl. L8 `holdSpecial`,
`completeInfection`) and three single-writer fields already pass via `w.`, handler-reference/indirect vetoes, loose-null
sentinels, first-wins registry loops and the whole `LevelHudHost` (8 one-level members incl. the `suppressBark` veto) are
unguarded; R8-3 focus retention has three mechanisms (AuthoredOrder.holdsFocus, `sightingFocus`, `human.perceiving`) used
by the same four levels, with two identical listener copies and one copy of the shared expression; R8-4 shared
`InfectedState` carries L8 arena, L4 retreat and L10 armour state that shared sim and render branch on, including
`arena === 'elephant'` and `arena === 'monkey' && slot === 6` in render. Minor: 8.

Suggested order: R8-2a (guard, after r8-archperf) → R8-1 and R8-3 in parallel (different files) → R8-4a/b.

What holds: R7-3 done (no registry `.find`, neutral routine tags, resume by saved level, D-GROVE data in content); the
three R7-1 copies are gone; view seams are guarded by type, not spelling; the view budgets replaced the last view
switches; mechanism traits are behaviour names; the fingerprint gate now refuses stale evidence (r8-determinism).
