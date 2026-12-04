# Review round 12 (Opus, read-only, main d793e7c7, 2026-12-04)

Scope: src (sim and view, plus src/debug), tools/scenelab, tools/qa, tools/perf (diagnostic coupling only), the guards
(tests/shared/architecture.test.ts, tests/helpers/sharedRuntimeOwners.ts, levelSeamScanner.ts, ruleSentinels.ts,
levelCapabilities.ts), the three catalogues (src/sim/level/seams.ts, runtimeFieldSeams.ts, src/render/levelViewSeams.ts),
eslint.config.js. Lanes since round 11: r11-guard, r11-gate-view, r11-minors, r10-mega (+fix 5377341e, tool fix f7a898c1).
In flight, not reported: R9-m11 guard split. Not re-reported: guard size/time, L4 outside-wire time, runner slowness.

Method: re-check of every R11 site by name and line; read of InteractionView's level-object path and
L6/views/serviceGateLeaf.ts; read of every r10-mega seam (seams.ts entity fields, events, commands; levelViewSeams L10
entries) and of the new ClaimPoint surfaces in Damage.ts and InfectedSystem.ts; grep of shared src for every Mega field
and rule name; count and spot-check of `as unknown as` casts on `game.view`/`world.*` in tools and src/debug against the
current GameView members; read of GameView construction and `levelViewHost()`.
`npx vitest run tests/shared/architecture.test.ts` on d793e7c7: **20/20 green** (11 s).
**Throwaway probe** (copy of HEAD via `git archive` in /private/tmp/r12probe, node_modules/public/layouts symlinked,
nothing in the repo): (1) a new shared file src/sim/ai/infected/probeOne.ts with `if (e.infected?.pursuit) return 2;
return e.infected?.megaPhase ? 3 : 1;` and (2) an exported helper appended to InfectedSystem.ts reading
`e.infected?.pursuit`. Result: architecture **20/20 green**, eslint on both files **0 findings** → R12-1b.

Verdict: **2 MAJOR findings** (R12-1, R12-2) and 8 minor. Round 11: R11-1 FIXED (both halves). Minors: 9 FIXED (two
with small residue, listed as new minors).

## Status of round-11 findings

| # | Status | Evidence on d793e7c7 |
|---|---|---|
| R11-1a guard: non-boolean value tracking, padding/positional fixtures | FIXED | sharedRuntimeOwners tracks boolean, null/undefined, number and string literals with shared defaults excluded; `Partial<T>` supply sites counted; negative fixture `assertRuntimeValueAndWriteShapeFixture` (architecture.test.ts:313-368) covers padded null/0-1/literal union, positional factory args, untyped alias push (record array + imported array), `Reflect.set`/`deleteProperty`. `PENDING_R11_GATE_VIEW` list removed after the merge (0 hits). `render.skip` owner now `[4]` |
| R11-1b L6 gate view into src/levels/L6 | FIXED | No `serviceGateArchetype`, `prepareGate`, `'prop.service-gate'`, `hinge`/`yScale` in shared view (grep 0; the remaining `hinge` at InteractionView.ts:448-449 is the ordinary interactable door leaf). L6/views/serviceGateLeaf.ts owns load, mesh material, pose, prewarm; shared InteractionView dispatches through `LevelViews.interactionObjectFactory` (InteractionView.ts:139, 222, 247-257, 475-482, 644-651), declared with all six members (levelViewSeams.ts:590-596). `BarricadeTraits` has no render switch beyond `asset`/`skip` (barricades.ts:2-7). Residue: double `prepare` → R12-m1 |
| R11-m1 catalogue sections | FIXED | Header rule (seams.ts:3-8); whole `autosave` record in `LevelCampaign.memberOwners` (seams.ts:344, 359-361); `members: [...]` and `fields: {}` gone (grep 0); `LevelSimHooks.mega` gone with r10-mega; README names all three files |
| R11-m2 barricade registry | FIXED | Package fold `registerBarricadeTraits(Object.assign({}, ...levelIds.map(...)))` (levelRegistry.ts:15); Partial overrides (barricades.ts:8, 19-25); unknown archetype throws (:27-29); `lungeRecoveryTicks` in campaignTuning.ts:47, humanBrain.ts:212. Residue: cross-package duplicate check unreachable → R12-m2 |
| R11-m3 generated reasons | FIXED | Real member reasons (seams.ts:344-363, 427-444); `templateReasons` guard (architecture.test.ts:498, 541, 694) |
| R11-m4 vocabulary residue | FIXED | `attackPursuitObstacle` (humanBrain.ts:175, 243), `wireVault`; shared grep for `service.gate|militaryWire|MilitaryPerimeter|Parked convoy|E24 service`: only catalogue reasons and the physics asset JSON |
| R11-m5 package self ids | FIXED | grep `(level?.id|def.id) === 'LN'` in src/levels: 0; `level/no-self-id` is an error for all of src/levels incl. L6 (eslint.config.js:848-852). Bypass shapes → R12-m6 |
| R11-m6 vehicle port residue | FIXED | `speedScale` end to end (grep `speedCap|speedShare`: 0); one default `?? 4` (VehiclePassengers.ts:103), L9 returns `undefined` outside evacuation (L9/index.ts:36) |
| R11-m7 owner-discovery fixtures | FIXED | see R11-1a; the live scan rejects unattributable writes and found none |
| R11-m8 obstacle cache every tick | FIXED | `if (!pursuitObstacle) return false` before the cache (humanBrain.ts:244-245) |
| R11-m9 rule-doc sentinel wording | FIXED | per r11-minors report, spot-checked `courierRingMaxM`, `outrunGapM` docs: physical meaning, no "0 disables" |

## Orchestrator watch points

**a) r10-mega.** Sim: grep of src outside src/levels for `megaPhase|.pursuit|rules.mega|megaWeak|megaRocket|megaStagger|
MegaPursuit|megaPursuit`: **0 readers** in sim/render policy; `LevelRules.mega`, `LevelSimHooks.mega`, `SimWorld.systems`
pursuit slot and `TickSlot.megaPursuit` are gone; L10Services owns the pursuit. The view keeps model recognition
(`isMega`, megaPresentation.ts:17-21; `alphaLooks['inf.mega-alpha']`, CrowdFigures.ts:152) because the L9 staged actor
uses the same model — content identity, accepted. No copied algorithm found under src/levels/L10/mega: separation.ts,
hitAdmission.ts, driveActor.ts and startSpecial.ts call shared `turnToward`, `roarTelegraph`, `alerted`,
`resetResponse`, `Status.stunned`, `alphaSupport.tryStart` and the exported lifecycle steps; the only local arithmetic is
L10 policy (20 cm shift cap, 64-entry rocket history). **Not done:** the seven Mega fields stay on the shared
`InfectedState` type and the shared tick table, and nothing stops a shared reader → **R12-1**.
Seam count: L10 now owns 132 sim entries (≈27 new `ClaimPoint` observation/command pairs: 12 in Damage.ts:124-190,
13 in InfectedSystem.ts:131-200, 2 in Combat.ts) and 95 view entries. Judgement: **not a god-interface** — each pair is
one decision point consumed by one L10 module, ClaimPoint is the project's single accepted veto primitive (ClaimPoint.ts
header), and the view side is one per-actor interface (`ActorPresentation`, 13 optional members). It is, however, a
fine-grained fan-out of one L10 policy (Mega hit response) across shared Damage's public API (`holdPoise`, `rejectHit`,
`suppressHeavy`, `completeKickSweep` read as generic Damage API) and costs one logged event per decision point for every
hit/actor in every level → R12-m3/R12-m4.

**b) Diagnostics casts — MAJOR.** Not three: at least nine call sites on main read GameView members that no longer exist
(removed by 5f2a8d12 on 12-02) and silently get `undefined`; tsc cannot see it because of the `as unknown as` cast. A
typed port already exists privately (`GameView.probeTargets(): ProbeTargets`, GameView.ts:690). → **R12-2**.

**c) Gate-view seam — one clean seam.** InteractionView keeps no gate logic; it only dispatches (`levelObject` →
`create`/`prepare`/`pose`, skips toy animation and ordinary placement). No second rendering path: L6 has no copy of
InteractionView's batching, dissolve or slot dressing; the gate leaf is a plain asset with its own material. One defect:
`prepare` runs twice per load (serviceGateLeaf.ts:15 inside `create`, then InteractionView.ts:257), so the first set of
frozen material copies is orphaned on every load/LOD swap → R12-m1.

**d) Level-load check — none.** No unit or sim test constructs `GameView` (only tools/qa/acceptance/levels/L3/runner.ts,
browser). The construction-order bug class is structural: `levelViewHost()` (GameView.ts:545-565) snapshots
`actors`, `courier`, `revealState`, `districts`, `hud`, `missionUI` by value at construction, while the other host
bundles in the same constructor use getters (GameView.ts:166-192, 204-223). The only protection is the process rule in
lessons-learned.md:464 (Scene Lab load before merge, orchestrator only). Cheapest structural fix → R12-m5.

## Major findings

### R12-1 L10's Mega actor state is still declared on the shared InfectedState, and shared readers of it are unguarded

**Live code.** src/sim/ai/types.ts:84-96 declares `pursuit`, `proximityNotice`, `megaStaggerReady`, `pipeBombReady`,
`megaRocketIds`, `megaPhase`, `megaWeakTicks` on the shared `InfectedState`, with the stale comment "movement owned by
MegaPursuit" (now src/levels/L10/mega). src/sim/world/entityTicks.ts:38-43 lists `proximityNotice`, `megaStaggerReady`,
`pipeBombReady` in the shared tick-descriptor table. Every one is "declared" (seams.ts:12-18, 99-101), but these
declarations are writer declarations: they license the field, not the read site. An agent reading `InfectedState` sees
`pursuit?: true` beside ordinary brain state and the natural code is `if (b.pursuit) …` in shared AI — exactly the shape
r10-mega removed (37 exempted occurrences). The lane itself showed the alternative works: `megaCloseGrab` moved to an
L10 module augmentation (L10/mega/movePolicy.ts), and L10 already owns its own checkpoint adapter and save migrations.

**Guard gap (probe).** A shared file branching on `e.infected?.pursuit` / `megaPhase` (probe 1) and a helper added to
InfectedSystem.ts (probe 2) pass the architecture suite 20/20 and eslint with 0 findings. The scanner tracks reads only
of `LevelRules` leaves (sentinels) and writes of runtime fields (owners); reads of single-level entity fields from
shared code are not checked. README rule 2 ("code in src/levels/LN") is therefore unenforced for entity fields.

**Fix:**
1. Ownership (Terra): move the seven fields out of src/sim/ai/types.ts into an L10-owned declaration
   (`declare module '../../../sim/ai/types'` in src/levels/L10/mega/pursuitTypes.ts, as done for `megaCloseGrab`) —
   or, preferably, into L10Services' per-actor state keyed by id with the existing checkpoint adapter, migrating old
   saves in L10 (R10-m4 precedent). L10 contributes its three tick descriptors through the package fold instead of
   entityTicks.ts naming them. Keep the serialized names; fingerprints must stay 60/60 without re-record.
2. Guard (Terra, crisp, no allowlist): any property access in a file outside src/levels whose symbol's declaration lies
   under src/levels/** fails (type-checker symbol location, so augmentations are covered). Negative fixtures: shared
   read of an augmented field, optional-chain read, destructuring read, `'field' in x`. Optionally extend to
   single-owner entity fields still declared in shared types: a shared *read* of a field whose seam owners are one
   level must be in that seam's declared invocation file.
**Lanes:** R12-1a guard (Terra) → R12-1b field move (Terra; fingerprints 60/60, L10 save-resume test, one Scene Lab
`inf-mega-arrival` load by the orchestrator).

### R12-2 Diagnostics read private game internals through unchecked casts; nine sites are already stale on main

**Live code** (each casts `game.view` to a shape GameView no longer has; members moved into `SceneActors`/
`SceneDistricts` by 5f2a8d12, GameView.ts:117 `private readonly actors`):
- tools/scenelab/evac-bus.ts:48, 56, 68, 123 `view.entityAssets` (the `npm run qa:evac-buses` gate);
- tools/qa/acceptance/levels/L4/evac.ts:32, L7/evac.ts:96 `view.entityAssets`;
- tools/qa/acceptance/levels/L8/apc.ts:54, 75 `view.vehicles`;
- tools/qa/acceptance/levels/L2/tourBrowser.ts:31 `view.districts`;
- tools/qa/acceptance/levels/L6/threatObserver.ts:44 `view.healthBars` → `missingHero` is true on every frame (:51, 63),
  so the L6 hold audit records false bar violations;
- tools/qa/acceptance/levels/L3/evac.ts:23 `view.l3Props` (exists nowhere in src since 33ef0b75);
- tools/scenelab/hat-eye-gate.ts:128 `view.accessories`.
Plus the three fixed this round (f7a898c1, db44b73b). 256 `as unknown as` casts in tools, 8 in src/debug; most are the
legitimate `window.__SCENE__` page boundary, the rest reach privates. Every render refactor silently breaks level
acceptance tools; tsc, lint and the architecture guard stay green, so lanes cannot know. This is a missing port (one
owner per concept: the diagnostic view of the scene has no owner), not a tooling nit.

**Fix:**
1. Port (Terra): publish the existing private `probeTargets()` as a typed, read-only `GameView.diagnostics():
   ViewDiagnostics` (crowd, entityAssets, vehicles, healthBars, districts, interactions, accessories, level views'
   diagnostic objects via an optional `LevelView.diagnostics`), and `SolidRegistry.diagnostics()` for hulls. Convert
   all sites above and the three fixed ones; the L3 coach passengers read comes from the L3 view's own diagnostics.
2. Lint (same lane): `no-restricted-syntax` in tools/** and src/debug/** rejecting `TSAsExpression` with
   `TSUnknownKeyword` whose operand is a member expression ending in `.view`, `.world`, `.solids`, `.systems.*`,
   `.controller` (the `window.__X__` boundary stays allowed); ratchet at the remaining count if needed and drive to 0.
3. Verify: `npm run qa:evac-buses`, L6 hold audit, L2 tour, L8 APC acceptance once each in the orchestrator's browser
   window.
**Lane:** R12-2 (Terra; tsc-only conversion, browser verification by the orchestrator).

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| R12-m1 | L6 gate leaf is prepared twice per load; the first frozen material copies are never disposed (GPU material leak per load/LOD swap, double `frozenCopy`) | serviceGateLeaf.ts:15 (`prepare` in `create`) + InteractionView.ts:257 (`levelObject.prepare?.(object)`); `userData.occluders` overwritten at serviceGateLeaf.ts:60 | Drop `prepare` from `create` (or the shared call) and keep one; release-count test with a stub registry |
| R12-m2 | Barricade trait fold: cross-package duplicate archetypes are silently merged (last wins) before the "already registered" check can fire; L6 pads `vault: null` (the default) | levelRegistry.ts:15 `Object.assign({}, ...)`; barricades.ts:21-22; L6/index.ts:57 | Pass the package list and check per entry; drop L6's `vault: null` |
| R12-m3 | Mega hit-response policy is fanned out over 12 Damage + 13 InfectedSystem claim points with generic-looking public commands; one ClaimPoint answers two different events | Damage.ts:124-190 (`holdPoise`, `rejectHit`, `suppressHeavy`, `completeKickSweep`…); InfectedSystem.ts:182-188 `supportStart` serves both `alpha.special.considering` and `support.considering` via `completeSupport` (startSpecial.ts:111, 117) | Group per concern behind one declared hook each (e.g. `hooks.infected.hitResponse(target, hit) → {interrupt?, stagger?, flinch?, heavy?, poise?, …}`), or at minimum a header block in Damage/InfectedSystem saying these commands are level seams (see seams.ts) and a separate ClaimPoint per event |
| R12-m4 | Each claim-point decision emits and logs an event for every hit and resident actor in every level (`EventBus.emit` writes a copy to the 10 000-entry ring before checking listeners), evicting real events from history | EventBus.ts:42-47; `holdsResidency` per entity per tick (ChunkResidency.ts:243, 437 → InfectedSystem.ts:150-151); up to 12 asks per hit in Damage | Skip `observe()` when the event type has no listener (ClaimPoint-level `hasListener`), keep logging only for subscribed types; measure in the next quiet perf window |
| R12-m5 | GameView construction order is load-bearing and unchecked (cause of the gate-view load failure) | GameView.ts:197 `levelScene` must follow :136-196; `levelViewHost()` :545-565 snapshots members by value; no test constructs GameView | Make `createLevelViewHost` take getters (`actors: () => …`) like the other host bundles, so order cannot matter; add a node test that builds `LevelSceneViews` for every registered level with a stub host and calls `interactionObjectFactory()` / `add('setup')` without WebGPU |
| R12-m6 | `level/no-self-id` matches only `x.level.id === 'LN'` / `def.id` binary comparisons | eslint.config.js:281-310: `switch (world.level?.id) { case 'L2' }`, `const { id } = world.level`, `['L2'].includes(...)` pass | Add `SwitchCase` and `includes` shapes; aliasing is acceptable residue (no live instance) |
| R12-m7 | Stale ownership comment after the move | ai/types.ts:84 "movement owned by MegaPursuit" (now src/levels/L10/mega) | Fix with R12-1b |
| R12-m8 | Level fixtures still bind presentation by hand in two places (bare Scene Lab Mega and the health-bar test fixture), so a new L10 presentation seam needs three edits | r10-mega report "Merge-gate follow-up" (`setupMegaAlpha` installs `drivePursuer`), bound health-bar fixture `9883dac5` | One L10 `labFixture` binder that installs hooks + presentation together, reused by the test |

## Summary

MAJOR: **2** — R12-1 the Mega pursuit moved to L10 but its seven actor fields stay on the shared `InfectedState` and
in the shared tick table, and a shared `if (e.infected?.pursuit)` passes the architecture guard and lint (probe); R12-2
diagnostics/acceptance tools reach removed GameView privates through `as unknown as` casts — nine sites already read
`undefined` on main (evac-bus gate, L2/L3/L4/L6/L7/L8 acceptance, hat-eye gate), with no typed diagnostic port.
Minor: 8.

Watch points: (a) Mega cleanly out of shared policy, no copied algorithms, seams numerous but not a god-interface;
field ownership not finished (R12-1). (b) MAJOR (R12-2). (c) One clean seam; double-prepare leak (R12-m1). (d) No check;
make the host lazy and add a stub-host test (R12-m5).

Suggested order: R12-1a guard (Terra) → R12-1b field move (Terra, fingerprints 60/60) in parallel with R12-2 diagnostics
port + lint (Terra; orchestrator runs four browser checks) → R12-m1/m2/m5/m6/m7 small cleanup (DeepSeek) → R12-m3/m4
with a perf window → the queued guard split (R9-m11).

What holds: L6 gate fully in src/levels/L6 behind one declared view seam; barricade traits are partial data folded per
package and fail loudly; value-aware owner tracking with negative fixtures for every R11 probe shape; Mega rules, hooks,
system slot and tick slot gone from shared code; catalogue sections single-owned with real reasons and a template
guard; no package tests its own level id; architecture guard green (20/20).
