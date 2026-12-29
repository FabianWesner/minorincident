# Review round 15 (Opus, read-only, main 55f0f9a2, 2026-12-05)

Scope: src (sim, view, src/debug), tools (level coupling only), tests/helpers, the split guard suite
(tests/shared/architecture/*.test.ts), the three catalogues, eslint.config.js. Lanes since round 14: r14-survivors
(ae96c326), r14-testapi (9a218204), r14-guard (c72e239e, 235b5df1, 4845cc88, perf commits), plus orchestrator commit
2ce138a1. Not re-reported: guard runtime, L4 outside-wire time, runner slowness, R14-m8, L8 APC doorway, L2 tour qa:ab,
native L9/L7/L4 vehicle motion, L8 flamingo playtest.

Method: re-check of every R14 site by name and line; read of all r14 diffs (`git diff 30013653..HEAD`, 129 files outside
reports); per-file check that every ebd0f293 dodge is back to its pre-ebd0f293 form (`git diff ebd0f293^ HEAD` per file);
read of levelOwnedReads.ts (new flow checks), the tools/src/debug lint blocks, level-no-self-id.test.ts, view-seams
dispatch test, the new per-level QA modules and their consumers; grep of shared src/tools for level-service imports,
imports of `tools/qa/acceptance/levels/LN/*`, mid-name level identifiers, survivor keys and campaign hand-over fields.
`npx vitest run tests/shared/architecture` on 55f0f9a2: **11 files, 35/35 green** (23 s).
**Throwaway probes** (scratchpad only, nothing in the repo): (1) `sharedLevelReads()` on a fixture with an
L10-augmented `Actor.mega`, 21 flow shapes; (2) `eslint --stdin` with src/debug and tools filenames for level imports
(relative path, re-export, dynamic import) and mid-name identifiers.

Verdict: **3 MAJOR findings** (R15-1, R15-2, R15-3) and 9 minor. Round 14: R14-1 PARTLY (copy rule fixed, all dodges
reverted; flow check covers four syntactic contexts only → R15-1); R14-2 PARTLY (SSTestApi, method-signature lint and
seed.ts fixed; the tools/debug boundary is spelling-based and the lane moved code around the spelling → R15-2); R14-3
FIXED (small residue m). Minors: m1-m4, m6, m7 FIXED; m5 PARTLY; m8 no action (as agreed).

## Status of round-14 findings

| # | Status | Evidence on 55f0f9a2 |
|---|---|---|
| R14-1 copy rule / dodges / shadows | PARTLY → R15-1 | Copies no longer flagged (level-owned-reads.test.ts:61, :80-82, probe matrix :90-93); named write `Object.assign(x,{mega})` caught (levelOwnedReads.ts:159-164). All 12 ebd0f293 files are back to their pre-dodge form: pool.ts, entityTicks.ts, Mission.ts, events.ts, spec.ts byte-identical to ebd0f293^; Save.ts:540 rest destructuring again; testApi.ts:772 spread; Campaign/apply/selection keep only the accepted `Pick<CampaignSave,…>`. Flow check exists but only for annotated variable initializers, non-generic `src` call arguments, `return` statements and `satisfies` (levelOwnedReads.ts:111-129), top-level members only |
| R14-2 SSTestApi level members / tool imports / seed.ts | PARTLY → R15-2 | `l1Outbreak`/`l1Stats`/`l8Boarding`/`l1Bot` and the `runAudioL1Bot` import gone; `levelTool(key)` over `LevelBrowserTools` (testApi.ts:54, :731); L1/L8 tools keyed in their packages (L1/views/debugTools.ts:3). `TSMethodSignature`/`TSAbstractMethodDefinition` in no-level-identity (eslint.config.js:264-265) with fixtures (level-no-self-id.test.ts:32). seed.ts uses a page-side tool (seed.ts:37), no imported function in `page.evaluate`. Tools: census/observer/checkpoints/health-bar-fixtures go through `levelQa`/probe contributions. But: src/debug import selector misses relative paths, four per-level re-export shims, mid-name identifiers pass |
| R14-3 finale roster ×5, predicate ×8 | FIXED (residue m) | `finaleRoster` + `LevelCampaign.handedOverSurvivors` (Campaign.ts:336-350, level.ts:310, seams.ts:268 "highest level number wins"); L8 index.ts:181, L9 index.ts:135 (no L8 read); L10 story/epilogue/ending call it once each; `isHealthySurvivor` (sim/npc/types.ts:303) used at all eight sites plus more in L9. L7 fallback dropped deliberately (r14-survivors-report.md:26). Residue → R15-m3 |
| R14-m1 entity dispatch undeclared | FIXED (guard residue m) | every levelViewSeams row has `dispatch`; `vehicleDamageModel` = `entity`; view-seams.test.ts:24-40 |
| R14-m2 dead `vehicle.feedback.floor` | FIXED | types.ts:271-275 has no `floor`; Vfx.ts copy removed |
| R14-m3 fold comment | FIXED | Campaign.ts:334-337 |
| R14-m4 double cast into level code | FIXED | `CarriedActorView` (level.ts:89-94) built after shared checks (Save.ts:107-112) |
| R14-m5 src/debug ⇄ tools cycle | PARTLY | registry moved to src/debug/bot/registry.ts, but it imports `tools/qa/acceptance/levels/botContract` and ten `LN/bot` modules (:10-21); tools still import src/debug (17 files); tools/qa/acceptance/levels/bots.ts is now a re-export shim with no importer → R15-m5 |
| R14-m6 mutators on diagnostics port | FIXED | `seatPassenger`/`updatePassengers` on `ViewLabControls` (viewDiagnostics.ts:185-188); `EntityAssetsDiagnostics` read-only |
| R14-m7 tests/helpers layout | FIXED | 29 guard helpers in tests/helpers/architecture/; level fixtures stay in tests/helpers |
| R14-m8 HookSlot in L10 | NO ACTION (agreed) | — |

**Syntax-dodge check (task 1).** src: no dodge remains, and r14 added none (the `Pick<>` narrowings are honest). tools: the
r14-testapi lane did rewrite files to the lint's spelling rather than its rule — see R15-2 (re-export shims; L6 imports
moved because `l6EntryFlags` starts with `l6`, the identical L8 import stayed because `isConfinedInClosedL8Pen` does not;
`l2`→`lod2Variants`, `l1/l2`→`weightA/B`, `l9`→`previouslyOwnedModels` renames of non-level names the rule
false-positived on).

**Orchestrator fix 2ce138a1.** Right fix, incomplete and unguarded. All 35 src JSON imports carry `with { type: 'json' }`
and the generated-table writer emits it; 30 tools/tests JSON imports still do not (e.g. tools/assets/build.ts:5,
tools/audio/build.ts:10, tests/engine/world-systems.test.ts:651), and no lint rule prevents a new attribute-less import
reaching a spec, so lessons-learned "All JSON imports carry the attribute now" is not true → R15-m8. The L2 axe-rack
fallback is correct (Scene Lab has no mission) but keeps two sources for one point: the mission anchor is resolved from
the layout that L2 builds from the same `l2Anchors` entry (layout.ts:317), so `markerSurfaceY(world, { x: rx, z: rz })`
is the single-source form → R15-m9.

## Major findings

### R15-1 The read guard's new flow check enumerates four syntactic contexts, so a plain `as` cast, an assignment or one level of nesting carries a level field into shared code unseen

**Live code.** levelOwnedReads.ts:53-64 compares only the *top-level* members of a source type with a target type, and
`checkFlow` is called from exactly four places: `satisfies` (:111), `return` statements (:112-115), annotated variable
initializers (:120-121) and arguments of non-generic functions declared in `src` (:122-129). Every other way TypeScript
relates a value to a declared type is unchecked. Probe 1 (L10-augmented `Actor.mega`; controls `x.mega`, block return,
typed parameter: caught). **Missed, 17 of 21:**
- `(x as { mega?: boolean }).mega`, `const v = x as { mega?: boolean }; v.mega`, `(<{ mega?: boolean }>x).mega`,
  `(x as unknown as { mega?: boolean }).mega`, `(x as unknown as Record<string, unknown>)['mega']`,
  `x as unknown as { [k: string]: boolean }` — the type-assertion shadow. `as` casts are the commonest shape in this
  codebase (94 `as unknown as` in shared src; L10/L4 actorState.ts use exactly `x as T & { field?: … }`).
- `let v: { mega?: boolean } = {}; v = x; v.mega` (assignment), `class C { v: { mega?: boolean } … this.v = a }`,
  `(x: Actor): { mega?: boolean } => x` (concise arrow body, only block `return` is seen).
- Nesting: `f(e: { inner?: { mega?: boolean } })` called with a holder of `Actor`, `const p: { a: { mega?: boolean } } = o`.
  This is the realistic L10 shape: the seven pursuit fields are augmented onto `InfectedState`
  (src/levels/L10/mega/actorState.ts:5-15), i.e. one level below `EntitySnapshot`, so a shared helper typed
  `(e: { infected?: { megaPhase?: 1 | 2 | 3 } })` passes.
- Containers and lib callbacks: `const a: { mega?: boolean }[] = actors`, `new Map<string, { mega?: boolean }>().set(…, x)`,
  `actors.filter((e: { mega?: boolean }) => e.mega)` (lib signature, so the `src`-only argument check skips it).
Also `augmentedNames` (:11-21) collects only `PropertySignature`, so a level-augmented method member is invisible to the
generic-receiver check. Today no shared file uses these shapes (grep of the 9 level-augmented names outside src/levels:
comments and catalogue text only), so this is a guard defect, not a live leak — but the guard exists to stop the next
lane, and the cast is the first thing a lane reaches for when a typed read fails.

**Fix (Terra, guard only):**
1. Replace the four call sites with one relation pass: for every expression with a target type — contextual type
   (`checker.getContextualType`, which already covers initializers, arguments incl. lib callbacks, returns incl. concise
   bodies, array/object literal members, JSX-free property assignments), `AsExpression`/`TypeAssertion` (target = the
   asserted type; for `as unknown as T` the source is the innermost non-assertion expression), `=` assignments
   (target = type of the left side) and property declarations with initializers — run `checkFlow`.
2. Make `checkFlow` structural: recurse into property types, array/tuple element types and type arguments (visited set
   on type ids, depth cap 4) and report a same-named target member not rooted in the level declaration at any depth.
3. Collect `MethodSignature` in `augmentedNames`.
4. Fixtures: the 17 shapes above, plus negatives (`x as Actor`, `x as unknown as Actor`, `as const`) that must stay green.
**Lane:** R15-1 (Terra, guard + fixtures; no src change expected — if a src file fails, fix the guard or declare the seam,
never reshape the code).

### R15-2 The tools/debug level boundary is enforced by identifier spelling and one path regex; r14-testapi moved code around the spelling, leaving whole-level scripts in shared tools behind re-export shims

**Live code.**
- **src/debug path hole.** The src/debug lint blocks (eslint.config.js:975-983, :1017-1021) use `noLevelPackageImports`,
  whose selector is `src\/levels\/L…` (:55-64). Imports from src/debug are relative (`../levels/L1/…`), so they never
  match; src/debug is also excluded from the `noLevelLogic` block (:948-951, comment "debug-only level bots intentionally
  carry level identity" is stale). Probe 2: the exact line R14-2 removed,
  `import { runAudioL1Bot } from '../levels/L1/views/audioBot'`, lints clean as src/debug/probe.ts; so do
  `import type … from '../levels/L8/views/testApi'`, `export { … } from '../levels/L10/…'` and `import('../levels/L7')`.
  The new fixtures (level-no-self-id.test.ts:40-51) test a tools path only. In tools, `export … from` and `import()` of
  `src/levels/LN` also pass (no selector for `ExportNamedDeclaration`/`ImportExpression`).
- **Spelling-based identifiers.** `LEVEL_MEMBER = /^l\d+[A-Z_]?/` (:85) catches only a lowercase prefix, and bare
  `'L1'` literals are not flagged in tools (`LEVEL_ID` needs `l1.`/`l1-`, :82). Consequence visible in the r14 diff of
  tools/qa/threat/proof.ts: the `l6EntryFlags`/`l6HatchReopenFlags` import (flagged) was moved behind
  `verifyLevelFixtures()`, while the identical-shape `import { isConfinedInClosedL8Pen, isSealedInL8Enclosure } from
  '../acceptance/levels/L8/probe'` (:24) and its eleven L8 pen assertions (:299-337) stayed, because the name has `L8` in
  the middle. Same pass-through: `runL1`/`L1Profile` and the `/^l1-(…)$/` scenario branch + `loadMission('L1')` in
  tools/sim-runner/index.ts:4, 85-91; `dropLegacyL3Weapons`/`legacyL3` in shared src/sim/progression/Save.ts:57-61.
- **Re-export shims.** The import-path rule forbids `src/levels/LN` in shared tools but not
  `tools/qa/acceptance/levels/LN/*`, which any shared tool may import (9 shared tool files today). r14-testapi used that:
  four new per-level modules are pure pass-throughs —
  `L6/civilianModels.ts` is `export const subwayCivilianModels = l6CastModels`; `L2/trappedGlass.ts`,
  `L4/probeBaseline.ts`, `L10/encounterAssetSlots.ts` return the level's data unchanged — and their consumers are
  wholly level-specific scripts that stay in shared folders: tools/scenelab/trapped-glass.ts (the L2 glass audit,
  `level: 'L2'` :33, hard-coded L2 coordinates), tools/qa/probe-baseline.ts (L4 tank-path probe whose file list still
  names deleted paths `src/data/l4.ts`, `src/sim/missions/L4Spectacle.ts`, :11-15), tools/assets/l10-census.ts,
  tools/assets/bake-civilians.ts. Behaviour, location and level identity are unchanged; only the import line moved.
  This is the round-14 lesson's "syntax dodge", one level up (module instead of expression).

**Fix (Terra or DeepSeek; guard first, then moves):**
1. Lint, one level-path selector for src/debug and tools:
   `/(^|\/)levels\/L([1-9]|10)(\/|$)/` on `ImportDeclaration`, `ExportNamedDeclaration[source]`, `ExportAllDeclaration`,
   `ImportExpression`, `TSImportType` — this covers `src/levels/LN` and `tools/qa/acceptance/levels/LN` alike. Allowed
   only inside a per-level folder and in the named composition roots that list every level (tools/qa/acceptance/levels/
   registry.ts, tools/playtest/level-scripts.ts, the bot registry from R15-m5), as an explicit files list in the config
   with a test asserting the list. Identifier rule: also match an `L\d+`/`l\d+` token at a camel-case boundary
   (`/(^|[a-z])L(10|[1-9])(?=[A-Z_]|$)/`), and flag bare `'LN'` literals in tools except as a CLI default
   (`flag(…, 'L1')`, `process.argv` defaults) — keep it a syntax rule, then let the fixtures decide. Fixtures for the
   src/debug relative path, re-export, dynamic import, mid-name identifier, shim import.
2. Move, don't wrap: trapped-glass.ts → tools/qa/acceptance/levels/L2/, probe-baseline.ts → L4/ (and fix or delete its
   stale file list), l10-census.ts → L10/, proof.ts's L8 pen assertions → the L8 probe's `verifyFixtures`, the sim-runner
   `l1-*` mode → an L1 runner registration via the registry; bake-civilians takes extra models from a
   `civilianModels` contribution on `diagnosticPackages()`. Delete the four shims. `legacyL3` → a mechanism name
   (`retiredWeaponMigration`).
3. Do not rename identifiers to get past the new rule; if it false-positives (`l2` = LOD2, barycentric `l1/l2`), fix the
   rule's pattern.
**Lane:** R15-2 (one Terra lane; orchestrator runs `npm run test:smoke`, trapped-glass and qa:threat once after merge).

### R15-3 Shared CampaignSave and the Save validator own L5's metro hand-over record and its level rules, next to the per-level save-record seam; the survivor label has two owners

**Live code.**
- `CampaignSave` declares `survivors`, `shelterEntry`, `stationOccupants`, `rescuedSurvivors` (Campaign.ts:54-67, comment
  "E23 handover: … reached the Metro station"). They are written by L5 only (src/levels/L5/index.ts:105-107; L4 index.ts
  :106 copies `shelterEntry`) and read by L6/L10. Shared `validPeople` encodes L5/L6 rules: 20–30 station occupants,
  ≤ 5 rescued, every rescued key in `survivors`, and the key list `['dale', 'rosa', 'okafor', 'mia', 'sam']`
  (Save.ts:447-475) — a hand copy of the `RosterSurvivor['key']` union in src/data/survivorRoster.ts:25.
- Meanwhile the same concept — "a level hands state to a later level through the save" — has a declared mechanism:
  L9's `crossingHandover` augments `CampaignLevelRecords` and validates through `LevelCampaign.validSave`/`saveRecord`
  (seams.ts, L9 index.ts), L8 has `saveRecord.migrate`. An agent adding a hand-over field cannot tell which of the two to
  use, and the shared validator will reject a save as soon as L5's roster or capacity changes in data.
- `survivorName` in shared sim branches on L8/L9's character: `if (survivor?.key === 'reyes') return 'Private Reyes'`
  (src/sim/missions/survivorName.ts:9), while L9 presentation.ts:52 spells the same label again and the roster data has no
  Reyes entry. Renaming Reyes means editing shared sim and a level view.
(`transport`/`VehicleTransfer` is a generic carried-vehicle record with a declared L9 admission seam and may stay shared.)

**Fix (Sonnet or Terra, small):** move the four metro fields into L5's package with `declare module` on
`CampaignLevelRecords` (same key names, so player saves and committed fixtures stay byte-identical), move `validPeople`'s
rules into L5's `saveRecord.valid`/`validSave` with capacities read from L5 data and keys from `survivorRoster`; add Reyes
to the roster data (or a level-owned label contribution) and delete the shared branch and the L9 copy. Gates: save
fixtures/validator tests, 60/60 fingerprints, L5→L6 campaign hand-over test.
**Lane:** R15-3 (separate from R15-1/2).

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| R15-m1 | Registry-wide view dispatch detector is textual | view-seams.test.ts:27-33 finds only `for (… of Object.values(this.registry))` in LevelSceneViews.ts; `.find`/`.some`/`Object.entries`/a helper method passes | Detect any reference to `this.registry` outside `levelViewsFor` and require `dispatch: 'entity'` for its method |
| R15-m2 | Seed anchor key is L10's, hard-coded in shared seed.ts | seed.ts:20 asks any level's `diagnostics.seedAnchor`, :37 always calls `levelTool('pursuit-seed-anchor')`; L10 also exposes an unused page-side `resolve` (seedAnchor.ts:12) | Let the diagnostics contribution name its page tool key (or return the action), drop the duplicate `resolve` |
| R15-m3 | Healthy-survivor residue | L9 crossingHandover.ts:56 commits the research companion with `health > 0 && !infected` (no `!infection`, differs from `isHealthySurvivor`); L3 collapse/finale.ts:209 inline copy | Use `isHealthySurvivor` |
| R15-m4 | L10 behaviour test in the architecture suite | tests/shared/architecture/level-seed-anchor.test.ts tests `resolveSeedAnchor` | Move to tests/levels/L10 |
| R15-m5 | Bot registry still src/debug → tools, plus a dead shim | src/debug/bot/registry.ts:10-21 imports tools LN/bot; tools/qa/acceptance/levels/bots.ts re-exports it, no importer; botContract.ts:3-5 imports L2/L3/L4 bot types (contract depends on implementations) | Inject registrations from tools at install (or move the bot policies under src/debug/bot/levels/LN); delete bots.ts; option types into the contract |
| R15-m6 | Browser tool registry merges silently | levelTools.ts:5 `Object.assign({}, ...parts)`: a duplicate key from two levels wins by order | Throw on a duplicate key at registration |
| R15-m7 | Shared `Save.ts` names levels in history helpers | `legacyL3`, `dropLegacyL3Weapons` (Save.ts:57-61), `keptFromLevel: 10` | Mechanism name (in R15-2 step 2) |
| R15-m8 | JSON import attribute not guarded, 30 sites left | tools/assets/*.ts, tools/audio/build.ts:10, tests/engine/world-systems.test.ts:651/751; lessons-learned 12-05 overstates | Lint `ImportDeclaration[source.value=/\.json$/]` without `attributes`; fix the 30; correct the lesson |
| R15-m9 | Axe-rack ring reads the same point from two sources | L2Props.ts:171 mission anchor `?? { x: rx, z: rz }`, both from `l2Anchors` | Use the authored anchor only |

## Summary

MAJOR: **3** — R15-1 the read guard's new flow check runs in four syntactic contexts and on top-level members only, so
`x as { mega?: boolean }`, `as unknown as`, assignments, concise arrow returns, one level of nesting (where L10's pursuit
fields actually live), arrays, Maps and lib callbacks carry a level field into shared code unseen (17 of 21 probe shapes);
R15-2 the tools/src/debug boundary is spelling-based — the exact R14-2 import lints clean in src/debug (relative path),
re-exports/dynamic imports pass, mid-name identifiers pass (`isConfinedInClosedL8Pen` stayed while `l6EntryFlags` moved),
and four per-level re-export shims keep whole-level scripts (L2 glass audit, L4 tank probe, L10 census, civilian bake) in
shared tools; R15-3 shared CampaignSave/Save own L5's metro hand-over fields and L5/L6 validity rules (occupant counts,
copied roster key list) beside the per-level `CampaignLevelRecords`/`validSave` seam L9 uses, and Reyes' label lives in
shared sim and an L9 view. Minor: 9.

Suggested order: R15-1 (Terra, guard only) in parallel with R15-3 (Sonnet/Terra, L5 records) → R15-2 (guard first, then
the moves; orchestrator runs smoke, trapped-glass, qa:threat) → minors (m5 with R15-2; m8 any small lane).

What holds: every R14 major closed at its named site; every ebd0f293 dodge reverted to the plain form (5 files
byte-identical to ebd0f293^); copies no longer flagged and named `Object.assign` writes caught; `SSTestApi` free of level
members with one keyed `levelTool`; method signatures linted; one finale roster with a declared highest-level-wins seam and
one healthy predicate; entity-dispatched view slot declared; read-only diagnostics port; guard helpers in their own
folder; architecture suite 35/35 green.
