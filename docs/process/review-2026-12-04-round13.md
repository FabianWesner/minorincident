# Review round 13 (Opus, read-only, main b745ba0d, 2026-12-04)

Scope: src (sim and view, plus src/debug), tools/scenelab, tools/qa, tools/playtest (diagnostic coupling only), the split
guard suite (tests/shared/architecture/*.test.ts, tests/shared/architectureSupport.ts, tests/helpers/levelSeam*Scanner*.ts,
*Catalog.ts, levelOwnedReads.ts, entityFieldWriters.ts, sharedRuntimeOwners.ts), the three catalogues, eslint.config.js.
Lanes since round 12: r12-mega-state, r12-diagnostics, r12-minors, r9-guardsplit (+ orchestrator port b745ba0d, play.ts
fix 872f8fe9). Not re-reported: guard runtime, L4 outside-wire time, runner slowness, L8 APC "Transport doorway
unavailable", L2 tour qa:ab timeout.

Method: re-check of every R12 site by name and line; diff of r12-mega-state's guard edits (872f8fe9..bb1847ef) against
the split files; read of GameView's QA surface, viewDiagnostics.ts, LevelSceneViews, levelViewHost and the new
level-views test; read of the Damage/InfectedSystem concern hooks, entityTicks fold and Campaign credits; grep of every
`as unknown as` in tools and src/debug, filtered for reach into private or removed members; grep of shared src for
level identity (`'LN'`, `.LN`, `levelServices.LN`); duplicate-name scan across the guard helpers.
`npx vitest run tests/shared/architecture` on b745ba0d: **9 files, 27/27 green** (22 s).
**Throwaway probes** (scratchpad only, nothing in the repo): (1) `sharedLevelReads()` from tests/helpers/levelOwnedReads.ts
on a fixture with an L10-augmented `Actor.mega` and 13 shared read shapes; (2) the same symbol test applied to the real
HEAD program for the binding shapes the guard skips (102 such binding elements in shared src, 0 level-declared today).

Verdict: **3 MAJOR findings** (R13-1, R13-2, R13-3) and 9 minor. Round 12: R12-1 FIXED (ownership) with a guard
residue → R13-1; R12-2 PARTLY → R13-2. Minors: 6 FIXED, 1 PARTLY, 1 FIXED with residue.

## Status of round-12 findings

| # | Status | Evidence on b745ba0d |
|---|---|---|
| R12-1 Mega fields on shared InfectedState, unguarded reads | FIXED (move) / guard gap → R13-1 | src/sim/ai/types.ts has no Mega field (grep `pursuit|megaPhase|megaWeak|pipeBombReady`: 0); the seven fields are an L10 module augmentation, src/levels/L10/mega/actorState.ts:5-15; the three deadlines come through the package fold, `l10EntityTicks` (actorState.ts:17-23) → `getEntityTicks()` (src/sim/world/entityTicks.ts:224-242), shared table names none. Read guard: tests/helpers/levelOwnedReads.ts + tests/shared/architecture/level-owned-reads.test.ts (5 tests, plain/optional/destructured/`in`/mapped/const-key fixtures). Destructuring shapes slip → R13-1 |
| R12-2 diagnostics casts | PARTLY → R13-2 | `GameView.diagnostics(): ViewDiagnostics` (GameView.ts:674-676, src/render/game/viewDiagnostics.ts), `SolidRegistry.diagnostics()` (SolidRegistry.ts:173); all 11 R12 sites converted; lint rule eslint.config.js:888-897 (member-expression operand). Other cast shapes still reach privates, two already stale → R13-2 |
| R12-m1 double prepare | FIXED | serviceGateLeaf.ts:14 (no prepare in `create`), single call InteractionView.ts:257; `releaseGateLeaf` + tests/shared/level-gate-leaf.test.ts |
| R12-m2 barricade fold | FIXED | levelRegistry.ts:18 passes the package list; per-entry duplicate check + test (barricade-traits.test.ts); L6 `vault: null` gone (grep 0) |
| R12-m3 Mega hit-response fan-out | FIXED (residue → R13-m4) | Damage: 3 declared concern hooks `installHitResponse/HitAdmission/CrowdImpact` (Damage.ts:124-142), one ClaimPoint per request (:150-196); InfectedSystem: 4 hooks (:113-136); alpha-special vs support split; event unions in damagePolicy.ts / infectedPolicy.ts |
| R12-m4 claim logging | FIXED | `EventBus.observe` returns before clone/log without listener (EventBus.ts:55-56, `hasListener` :84); scanner recognises `observe` (levelSeamScannerCore.ts:206-207) |
| R12-m5 GameView construction order | PARTLY → R13-m3 | Host is getter-based (levelViewHost.ts:13-33, GameView.ts:541-561); tests/shared/level-views.test.ts builds every level's `setup` views and interaction factory with a stub host. `early`/`actors` stages untested |
| R12-m6 no-self-id shapes | FIXED | SwitchCase and `[...].includes` (eslint.config.js:238-240, 312-316) + level-no-self-id.test.ts |
| R12-m7 stale comment | FIXED | gone with the move |
| R12-m8 two fixture binders | FIXED | `bindL10LabFixture` (src/levels/L10/labFixtures.ts:52), reused by tests/engine/l4-contact.test.ts:892 |

## Orchestrator watch points

**a) Diagnostics port.** `diagnostics()` itself is not a god-object: eight members, each the owner's own small
diagnostics object (`EntityAssets.diagnostics()`, `VehicleView.diagnostics()`, `HealthBars.diagnostics()`,
`DistrictView.diagnostics()`, `CrowdAccessories.diagnostics()`, `LevelView.diagnostics` declared for L3). Two members
break the read-only claim: `crowd` and `interactions` hand out the live `CrowdView`/`InteractionView` classes, and
`entityAssets.setPassengerPlacement` / `accessories.fit` mutate (R13-m1). It is also the seventh QA surface on GameView
beside `getState()`, `labProbes()`, `crowdFigures()`, `renderDiagnostics()`, `renderProbe()` and private
`probeTargets()` (GameView.ts:646-762), which already lists the same `entityAssets`, `vehicles`, `interactions`, `crowd`
(R13-m1). **Other cast shapes: yes, in current code → MAJOR R13-2.** The rule only sees `<member ending .view/.world/
.solids/.systems/.controller> as unknown as`. It misses the allowed page-boundary cast that then names a private
(`(window.__SCENE__ as unknown as { game: … }).game` — 104 sites, `SceneLab.game` is `private readonly`,
SceneLab.ts:46), casts of call results (`l3Of(mission)! as unknown as {checkFallback…}`) and casts of local variables
(`d as unknown as { placeCar … }`). Two of these are stale today. No `as any` or bracket access on these members found.

**b) runtime-field-owners exclusion of src/levels/.** The exclusion itself is sound in intent: fields declared in a level
package are level-owned and the declaration-location read guard (levelOwnedReads.ts) replaces the owner audit for them.
Mental and real probe of the hole: the read guard only resolves (1) property access, (2) constant element access,
(3) `'x' in y`, and (4) binding elements whose pattern sits directly on a `VariableDeclaration` with initializer or a
`Parameter` (levelOwnedReads.ts:29-33). Fixture probe results for an L10-augmented field read from shared src:
plain, optional, spread copy, callback parameter → caught; **`for (const { mega } of actors)`, nested
`const { infected: { mega } } = e`, assignment destructuring `({ mega: m } = x)`** → missed; also missed (accepted as
non-idiomatic): `as any`, `keyof` variable key, union key, generic `pick(x,'mega')`, `Reflect.get`, structural shadow
cast. For-of destructuring is idiomatic here (47 sites in shared src). → **MAJOR R13-1**. Side effect: the 59
`'src/levels/…'` keys in runtimeFieldSeams.ts are now filtered out of `sharedDeclarations`
(runtime-field-owners.test.ts:48), so the stale-declaration check (sharedRuntimeOwners.ts:317) no longer runs on them
(R13-m2).

**c) Split suite.** The orchestrator port is faithful: every hunk of r12-mega-state's guard diff is present
(`registration` command discovery levelSeamSurfaceScanner.ts:28-30; `typedPreparationHooks` levelSeamClaimScanner.ts:341
+ sim-seams.test.ts:24-30; `src/levels/` filter runtime-field-owners.test.ts:47-49; callable-only view slots
view-seams.test.ts:130, 140; catalogue rows runtimeFieldCatalog.ts:3-7, 57-58; `observe` emission core:206). Test names
1:1 with the monolith plus 7 new (concern-hooks, level-owned-reads ×5, no-self-id). Concern files are one concern each;
`sim-seams.test.ts` is broad but coherent. Placement residue: a 691-line `tests/shared/architectureSupport.ts` (fixtures,
catalogue adapters and assertions for all concerns, outside tests/helpers) is the new monolith every file destructures
~30 names from; two compatibility barrels (`levelSeamScanner.ts`, `levelCapabilities.ts`) give every helper two import
paths; `literalValues` exists twice with different encodings (sharedRuntimeOwners.ts:428, scopedLiteralTypes.ts:40);
two recursive file walkers (packageGraph.ts:35, architectureSupport.ts:215) → R13-m5. No duplicated scanner *logic*
between core and concern scanners found.

**d) Level-load check — partly.** The construction-order bug class is gone for level views (getter host), and every
registered level builds its `setup` views and `interactionObjectFactory()` in a node test. Not covered: `add('early')`
(L1, L2, L8, L9, L10 create views there) and `add('actors')` (L4, L7), and nothing constructs GameView → R13-m3.

## Major findings

### R13-1 The level-owned read guard misses destructuring shapes that are idiomatic in this codebase

**Live code.** tests/helpers/levelOwnedReads.ts:29-33 resolves a binding element only when
`node.parent.parent` is a `VariableDeclaration` **with initializer** or a `Parameter`. A shared file can therefore read
any level-declared field (e.g. L10's `megaPhase`, L9's `VehicleState.floor`) with
`for (const { megaPhase } of …)`, `const { infected: { megaPhase } } = e` or `({ megaPhase: m } = x)`, and the
same function backs the single-owner invocation-file check (`singleOwnerInvocations`), so both rules share the hole.
The guard is now the *only* enforcement for level-declared fields, since runtime-field-owners excludes them
(runtime-field-owners.test.ts:47-49). The seam rule requires guards to detect every shape; for-of destructuring occurs
47 times in shared src. No live violation today (probe 2: 0 of 102 skipped binding elements are level-declared).

**Fix (Terra, crisp):** resolve every `BindingElement` in an `ObjectBindingPattern` through
`checker.getTypeAtLocation(node.parent)` (covers for-of, nested patterns, catch), and every `ShorthandPropertyAssignment`
/ `PropertyAssignment` inside an `ObjectLiteralExpression` that is an assignment target
(`isAssignmentTarget`/destructuring assignment) through the type of the right-hand side. Add the three shapes to
`level-owned read guard catches …` (expected count 7 → 10) and to the invocation-file fixture. Optional: ban
`as any` over a receiver whose type has level-declared members (lint), no allowlist. **Lane:** R13-1 (Terra, guard only).

### R13-2 Tools still reach private and removed game internals through cast shapes the R12 lint rule cannot see

**Live code.**
- `SceneLab.game` is `private readonly` (src/debug/scenelab/SceneLab.ts:46) and `window.__SCENE__` is typed
  `SceneLab` (:597); 104 tool sites cast `window.__SCENE__ as unknown as { game: … }` to get it (e.g.
  tools/scenelab/trapped-glass.ts:49, 70, 87, 99, 154; tools/playtest/fight.ts:207). The cast type is hand-written per
  site, so tsc does not check what follows.
- **Stale now:** tools/qa/lod-pop-probe.ts:62 `(… { game: { view: { params: URLSearchParams } } }).game.view.params
  .delete('test')` — GameView has no `params` since aa244ef5 (QA switches moved to debug/viewQa); `--production-pacing`
  throws in the page. tools/qa/acceptance/levels/L9/evac-hold.ts:158 `(d as unknown as { placeCar(…) }).placeCar(…)` —
  `LevelNineDriving` has no `placeCar` method since 2dd7b50f (free function, src/levels/L9/driving/course.ts:209);
  `SETUP=wall` throws a TypeError.
- Private controller members via call-result casts: tools/qa/acceptance/levels/L3/fallback.ts:10 and
  L3/batteries.ts:81 (`checkFallback`/`fallback`, private at LevelThreeCollapse.ts:417, 436) re-type what the existing
  `testInternals` seam already exposes (LevelThreeCollapse.ts:790-800); L6/edgeFixtures.ts:30 (`guide`, private at
  LevelSixSubway.ts:341).
Same failure class as R12-2: a refactor breaks acceptance tools silently, tsc/lint/guards stay green.

**Fix (Terra; tsc-only):**
1. Port: make the Scene Lab's game public and typed (`readonly game: Game` on SceneLab, or a `lab.inspect()`
   returning `{ world, view, clock, audio }`), and type the page globals once (one `declare global` for
   `__SCENE__`/`__SS__` in src/debug, delete the per-file `declare global { __SCENE__?: { game: Game } }` copies in
   L3/L4 threatObserver, final-audit, frames, capture, physical-input).
2. Convert the 104 casts to the typed access; fix lod-pop-probe (use `viewQa`'s switch) and evac-hold (call
   `placeCar(controller, …)` from course.ts or a declared L9 lab tool); route L3/L6 private calls through the L3
   `testInternals` seam extended to tools/qa/acceptance/levels/LN (same level only), or a level lab tool.
3. Lint: extend the R12 rule to any `TSAsExpression[typeAnnotation.type="TSUnknownKeyword"]` whose outer type literal
   names `game`, `view`, `world`, `controller` members, and to `as unknown as` over a call result or identifier whose
   declared type is a class with private members (ratchet at 0 after step 2).
**Lane:** R13-2 (Terra; orchestrator runs lod-pop-probe `--production-pacing` and L9 evac-hold `SETUP=wall` once).

### R13-3 Shared Campaign names L8 as the credits roster, and the level-identity lint cannot see `.LN` members

**Live code.** src/sim/progression/Campaign.ts:333-338 (added by 7df223d2 when L9's credits moved out of CampaignUI):
```ts
export function creditsSurvivors(save: CampaignSave): string[] | undefined {
  for (const pkg of levelPackages()) {
    const roster = pkg.campaign.creditsSurvivors?.(save);
    if (roster !== undefined) return roster;
  }
  return save.results?.L8?.survivors;
}
```
The "ordinary" roster is L8's result: level identity in shared sim, while L9's part of the same decision is a declared
seam (seams.ts:274). It passes lint because `level/no-level-identity` checks member names only against
`LEVEL_MEMBER = /^l\d+[A-Z_]?/` (eslint.config.js:75, 248-252), so a capitalised level-keyed member (`results.L8`,
`levelServices.L7`) is invisible; `LEVEL_KEY` (:74) is applied to object keys and literals only. It is the only such
read in shared src today (grep `\.L(10|[1-9])\b` outside src/levels, src/content: Campaign.ts:338 only).

**Fix (DeepSeek or Terra, small):** L8 implements `campaign.creditsSurvivors` returning its own result roster (seam
`creditsSurvivors.levels: [8, 9]`, L9 first by registry order or explicit precedence documented in the seam reason);
shared returns `undefined`. Extend `no-level-identity`'s `MemberExpression` and `TSPropertySignature` checks with
`LEVEL_KEY`, plus a fixture (`save.results?.L8`, `x.levelServices.L7`). Fingerprints unaffected (UI only).
**Lane:** R13-3, can ride with R13-1.

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| R13-m1 | "Read-only" diagnostics port hands out live classes and mutators; GameView keeps seven overlapping QA surfaces | viewDiagnostics.ts:58-75 (`crowd: CrowdView`, `interactions: InteractionView`), EntityAssets.ts:130 `setPassengerPlacement`, CrowdAccessories `fit`; GameView.ts:646-762 `getState`/`labProbes`/`crowdFigures`/`renderDiagnostics`/`renderProbe`/`probeTargets`/`diagnostics`; orphan doc comment GameView.ts:667 | Narrow `crowd`/`interactions` to diagnostic interfaces; move mutators into a `labControls()` beside it; fold `labProbes`/`crowdFigures`/`renderDiagnostics` into `diagnostics()` over time |
| R13-m2 | 59 `'src/levels/…'` keys in runtimeFieldSeams.ts are no longer checked for staleness (filtered before the `!owners.has` check) and blur the catalogue's purpose | runtime-field-owners.test.ts:48; sharedRuntimeOwners.ts:317; runtimeFieldSeams.ts:31-33, 94, 103-128 | Either delete level-declared keys from the shared catalogue (the read guard owns them) or keep them and assert they still resolve to a declaration |
| R13-m3 | Level-load test covers only the `setup` stage | level-views.test.ts `add('setup')`; `early` used by L1/L2/L8/L9/L10 views, `actors` by L4/L7 (views/index.ts) | Call `add('early')` and `add('actors')` with the same stub host (stub assets where needed) |
| R13-m4 | Two level-extension mechanisms on the same systems, and seven copies of the install/restore boilerplate | Damage.ts:124-142 + InfectedSystem.ts:113-136 (`installX` with `previous` restore ×7) next to `world.hooks.actorCombat/damage/damageScale/infected.*` (Damage.ts:223-346, InfectedSystem.ts:264-559); `decide` wraps a single hook in a ClaimPoint | One `HookSlot<T>` helper; a README line in src/levels/README.md saying when a rule is a `LevelSimHooks` hook vs a system concern hook |
| R13-m5 | Guard support placement and small duplicates | tests/shared/architectureSupport.ts (691 lines, all concerns, outside tests/helpers); barrels levelSeamScanner.ts, levelCapabilities.ts; `literalValues` ×2 (sharedRuntimeOwners.ts:428, scopedLiteralTypes.ts:40, different encodings); file walkers packageGraph.ts:35, architectureSupport.ts:215 | Move fixtures beside their concern test, helpers into tests/helpers; import concern scanners directly and drop the barrels; one literal-value and one file-walk helper |
| R13-m6 | `vehicleDamageModel` dispatch ignores the active level (loops the whole registry), unlike every other `LevelViews` slot | LevelSceneViews.ts:27-33 vs `levelViewsFor()` :19-22; seam levels [9] (levelViewSeams.ts:602) | Use `levelViewsFor()`; if L8's APC should deform too, declare [8, 9] or make it a vehicle trait in shared render |
| R13-m7 | Shared transport-save validator encodes L9's floor rule on an untyped record (invisible to the read guard) | Save.ts:104-107 `armoured && e.vehicle.floor === true && health 0` (field declared by L9, durability.ts:247-251) | Let L9 contribute the zero-health admission through its save codec/carry-in validator |
| R13-m8 | Shared playtest observer reads L7 and L10 internals by name | tools/playtest/threat-observer.ts:162-169 (`levelServices.L7 … encounters.corridorGroup`, `l10PursuitOf`) | Per-level observer contribution in tools/qa/acceptance/levels/LN (R9 precedent) |
| R13-m9 | Same L3 private-member type exposure written twice (test seam and tool cast) | LevelThreeCollapse.ts:790-800 `testInternals` vs tools L3/fallback.ts:10, L3/batteries.ts:81 | Folded into R13-2 step 2 |

## Summary

MAJOR: **3** — R13-1 the new level-owned read guard skips for-of, nested and assignment destructuring (idiomatic, 47
for-of sites in shared src) and is the only protection for level-declared fields; R13-2 tools reach `SceneLab.game`
(private, 104 casts) and private/removed controller members through cast shapes the R12 rule cannot see — two stale today
(lod-pop-probe `view.params`, L9 evac-hold `driving.placeCar`); R13-3 shared Campaign falls back to `results.L8.survivors`
and `no-level-identity` misses capitalised `.LN` members. Minor: 9.

Watch points: (a) port is a clean set of small owner diagnostics, not a god-object, but other cast shapes reach privates
→ R13-2. (b) Exclusion is sound in intent; the read guard behind it misses destructuring shapes → R13-1, and the
catalogue keys it filtered are now unchecked → R13-m2. (c) Port faithful, concern files clean; support file is a new
monolith → R13-m5. (d) Partly: getter host + setup-stage test; early/actors stages open → R13-m3.

Suggested order: R13-1 + R13-3 (Terra, one guard lane: read-guard shapes, `.LN` lint, L8 credits seam) in parallel with
R13-2 (Terra, typed Scene Lab game + cast conversion + lint; orchestrator runs two tool checks) → R13-m1/m2/m3/m6
(DeepSeek, small) → R13-m4/m5/m7/m8 cleanup.

What holds: Mega state fully L10-owned (augmentation + tick fold, fingerprints 60/60 reported); Damage/Infected Mega
policy behind seven declared concern hooks with distinct claim slots; claim observations free without listeners;
typed diagnostics port replaced every R12 stale site; getter-based level host; one gate-leaf prepare with a release
test; self-id lint covers switch/includes; guard split faithful with the mega-state port and 27/27 green.
