# Review round 27 (Opus, read-only, main a5745c13, 2026-12-07)

Scope: src (sim/level, sim/progression, ui, audio, data, debug), tools (lint/level, sim-runner, levelSelection, qa, perf,
atmosphere, playtest), tests/helpers/architecture, tests/shared/architecture, tests/setup, vitest.config.ts. Lanes since
round 26: r26-identity (fdd8bbf0 … 50041bec, merge 8023ca2d), r26-guardcost (9823de89, merge e9a499dc, and the orchestrator's
program-count ratchet 48be8a60), and r26-registry (5d17cca0 … ae902310), with the orchestrator rework 26235dca (merge a5745c13).
Not re-reported: the known minors and QA/game failures listed in the brief.

Method: I read `git diff -M cd0793b7..HEAD` (57 files) in full for src, tools, guards and tests, plus all three lane reports.
**Lint probes:** ESLint `lintText` on an in-memory TypeScript program per case (round-24..26 harness, script and cases in
the scratchpad only). 33 cases ran in shared sim, render, ui and tools `.ts`. **Scanner probes:** `registrySearchViolations`
on in-memory programs (4 shapes). **Move/dodge check:** `git diff -M --name-status 2cfc949b..HEAD` (no renames), a grep for
added `eslint-disable`/`@ts-*` (none), and a diff of `tests/fixtures/sim-fingerprint` (untouched). **Gate reasoning:** I traced
every reader of `levelPositionOffset`/`levelOrderPadEnabled` and every `isLevelId` skip. Not run: builds, fingerprints, both
perturbation gates, the architecture suite (a gate was running on main).

Verdict: **2 MAJOR findings** (R27-1, R27-2) and 11 minor. The level-identity escalation from round 26 **triggers**; it is
scoped at the end of this file.

The lanes did real work. Both decoders are gone. The stored→runtime decoder is private to the codec, and the env is read
once. Copies, Sets, `Object.entries` and optional-chain id text are caught. The registry scanner denies registry calls
outside declared folds. R26-3 and 9 of the 12 minors are fixed cleanly. No file was moved or re-spelled to slip past a
guard.

Two problems remain, and both are structural:
- **R27-1.** `catalogueLevel` is the old public decoder under a new name. Every live caller casts its argument, so the
  `CatalogueLevel` type protects nothing. The anchored-number shape from R26-1(b) still passes lint; its fixture is caught
  only because of an unrelated literal.
- **R27-2.** The order pad does not close counters. Production code now contains five `if (!isLevelId(…)) continue` pad
  skips, and a counter that copies that idiom is identical with and without the pad. Walks anchored at
  `firstLevel()`/`lastLevel()` never see the pad at all.

## Status of round-26 findings

| # | Status | Evidence on a5745c13 |
|---|---|---|
| R26-1(a) public decoder | PARTLY | `readLevelNumber`/`declaredLevel` are deleted (level.ts, levelRegistry.ts; a grep finds no importer). `readStoredLevelNumber` is private (levelNumberCodec.ts:21). But `catalogueLevel` (seams.ts:407) is a new public offset- and pad-aware decoder, and computed arguments reach it through a cast (R27-1) |
| R26-1(b) anchored numbers | OPEN | `constant()` (sharedNumericIdentity.js:118-142) still does not evaluate `nextLevelNumber`/`noCompletedLevels`. The fixture `'nextLevelNumber(nextLevelNumber(noCompletedLevels)) > 5'` (level-no-self-id.test.ts:590) is caught only by its literal `5`. `save.completedLevels >= nextLevelNumber(nextLevelNumber(noCompletedLevels))` passes in sim and ui (R27-1) |
| R26-1(c) id text via `?.` | FIXED (lint) | `levelIdText` unwraps chains, `String()` and templates (:165-176); MemberExpression `[n]`/`.length` (:318). Probes `levelAt(x)?.slice(1)`, `String(id).length` are flagged. The live shape moved into the lint-exempt codec as `stableLevelKey` (note 2) |
| R26-1(d) copies / counters | PARTLY | Push copies, Set/Map and `Object.entries/keys/values` are caught (:29-48); `filter(isLevelId).indexOf`, `Array.from(...).filter(...).indexOf` and `findIndex` are flagged. Counters: the pad catches only an unskipped counter from the front (level-position-offset.test.ts:11-16). Pad-skip counters and anchored walks pass (R27-2) |
| R26-1 fix 2 (offset source) | FIXED | `writeRuntimeLevelNumber` deleted; the codec derives its offset from `levelNumber(firstLevel()) - 1` (codec:56-58); one env read (level.ts:54-56) |
| R26-2 registry scanner | FIXED (residual in m3) | Registry calls outside a declared fold are violations (levelSeamSurfaceScanner.ts:431-433). Return/break/yield in `levelIds`+`levelPackage` loops (:436-438). Anchored package lookups (:212-221). All R26-2 shapes are must-fail fixtures (packages-and-cycles.test.ts:146-172) |
| R26-3 test re-spelling | FIXED | save-progression.test.ts:294-310: id-keyed `satisfies Record<LevelId, …>` tables, maps gone. New `if (!isLevelId(levelId)) continue;` at :327 (R27-2) |
| m1 sandbox brand | FIXED (by decision) | 26235dca: `LabLayoutRules.compositionId: LevelId \| SandboxMissionId` (labFixture.ts:86-87). Every mint source is tested (sandbox-assembly.test.ts). The brand stays unchecked (core/ids.ts:4), which is accepted |
| m2 lost rationale | FIXED | inlineRules.js:28-29, :73, :280, restored verbatim |
| m3 family typing | FIXED | `UpgradePrerequisite` object (upgrades.ts:120, :129), `isUpgradeFamily` (:138-142), `unlocksUpgradeFamilies: readonly UpgradeFamily[]` (level.ts:384) |
| m4 fingerprint owner | FIXED | Halves only in fingerprint-gate.ts:24. Offset and pad gates are 7-line wrappers with `--env`. Campaign tests run before the halves; the halves run in parallel |
| m5 guard budget | FIXED (caveat note 4) | `isolate: false` (vitest.config.ts:39); program-count ratchet (tests/setup/architecture-cost.ts). Three budget raises this round (818→839, 42→44→57) |
| m6 level-id detection copies | PARTLY | levelTypes.js:8-11 now throws, and the scanner uses `isLevelIdType`. New copies: tools/levelSelection.ts:755-756 (`L(?:10\|[1-9])`), plus about 15 inline `/src\/levels\/(L\d+)\//` regexes in tests/helpers (m6 below) |
| m7 reader pins | FIXED | sim-seams.test.ts derives supplier members from call sites; `finaleReader` is gone (seams.ts:306) |
| m8 tools selection | FIXED | tools/levelSelection.ts; used by ab.ts:42, play.ts:54, atmosphere/capture.ts, perf/campaign-handover-time.ts, probe.ts:1 |
| m9 docs | FIXED | progression/README.md:3, :115; deploy-gate.md |
| m10 `defaultScoreLevel` | FIXED | removed from audioCues.ts; `firstLevel()` at the AudioService/AudioRegistry call sites |
| m11 decorative ternary | FIXED | level-position-offset.test.ts:6-25 |
| m12 hook discovery | FIXED | levelPolicyImplementations.ts:234-245 resolves the registered package object's `hooks` |

**Move/dodge check (`2cfc949b..HEAD`).** No renames, suppressions or fingerprint re-records.
- Save.ts renamed the inner arrow `actor` → `validTransportActor`, and seams.ts:254 re-pointed the `transportAdmission` fold
  to it. This is not a dodge: `declaredFoldCall` skips nested functions, so the declaration has to name the function that
  actually contains the fold, and the declaration now says where the fold lives.
- Six folds were newly declared (seams.ts:262-268): `districtDecor`, `resumeRecords`, `validateSave`,
  `resetCampaignStoryForReplay`, `levelToolValues` and the two GameUI pickers. Each one names an existing honest total
  fold, and none of them changed code to fit.
- The fixture edit (46 stale decoder imports removed, 65 probe bodies unchanged) checks out against round24-probes.json.

## Major findings

### R27-1 `catalogueLevel` is a public decoder again, and anchored progress numbers still pass lint

**(a) The cast exit (live pattern).** `catalogueLevel(position: CatalogueLevel)` (seams.ts:407-411) returns
`levelAt(position + levelNumber(firstLevel()) - 1)`. That is an absolute number → the same level under every offset and
pad, which is exactly the operation both behavioural gates are blind to. The literal union stops only uncast computed
numbers. Catalogue values are JSON or widened `number`s, so **every live caller casts**: Campaign.ts:318 (`sourceLevel as
CatalogueLevel`), Campaign.ts:404, levelRegistry.ts:74 and :78 (`as unknown as readonly CatalogueLevel[]`), and 7 helper
sites in tests/helpers/architecture. The lint check (sharedNumericIdentity.js:275) reports only arguments with a numeric
*constant*. Probes that **pass** lint and tsc and survive both gates:
`save.completedLevels >= levelNumber(catalogueLevel(Number('5') as CatalogueLevel))` (src/sim) ·
`id === catalogueLevel(cfg.l as CatalogueLevel)` (JSON) · the same in src/render · `catalogueLevel(Number(process.argv[2]) as
CatalogueLevel)` (tools). This is R26-1(a) with a new name; the next agent copies Campaign.ts:318.

**(b) Anchored numbers (R26-1(b), unchanged).** `save.completedLevels >= nextLevelNumber(nextLevelNumber(noCompletedLevels))`
passes in src/sim and src/ui. It means "L2 or later", and it shifts together with the save, so neither gate sees it. The
lane's fixture for this shape appends `> 5`, and that literal, not the anchored rule, is what trips the rule
(level-no-self-id.test.ts:590). The fixture therefore proves nothing.

**(c) A live absolute literal in shared UI.** GameUI.ts:554 `const unlocked = this.game.campaign?.unlockedLevel ?? 1` compares
runtime positions against the absolute `1` (:561 `locked = i > unlocked`). The same expression passes lint in src/sim and
src/ui: the BinaryExpression check sees a LogicalExpression, not a constant. Runtime positions are also shown to the player
as "Level N" (GameUI.ts:179, :187, :196, :574-575, :617; LevelTransition.ts:45). That is right only at offset 0 without the pad,
so the UI treats a test-shifted runtime position as a display ordinal.

**Why this is MAJOR under the stop rule:** (a) is used by live code and survives both gates and the scanner, and (b) survives
both gates and the scanner. Three rounds in a row have now found a public number→level decoder or an anchored-number exit
next to the codec. That is the escalation condition (see the end of this file), and the escalation fixes R27-1 by
deletion. If the orchestrator does **not** escalate, the minimal fix is:
1. Write catalogue levels as `LevelId` strings in seams.ts, crossLevelFields.json, campaignEntries.json and
   sceneReferences.json, so the catalogue files are the only place where foreign level-id literals are allowed. Delete
   `catalogueLevel`, `CatalogueLevel` and `TuplePositions`.
2. Make `constant()` evaluate `noCompletedLevels`, `nextLevelNumber`, `previousLevelNumber` and `lastLevelNumber`. Report
   any comparison between progress and an anchored value. Replace fixture :590 with the literal-free form.
3. GameUI.ts:554 `?? levelNumber(campaignStartLevel())`. Show ids in the hints (`Complete ${previousLevel(id)} first`),
   not positions.

### R27-2 The order pad does not close counters, and the skip it forces on production code is the bypass

The pad exists so that "index-based identity regardless of spelling" fails a behavioural gate (round-26 decision). The lane
report says "No counter residual is accepted". In practice the pad is visible to every consumer that iterates the order, and
the code keeps it out of rewards and UI with explicit skips:
GameUI.ts:172 and :557, Campaign.ts:237 and :335, level.ts:73/:87/:93 (`previousLevel`, `levelAt`, `firstLevel`),
levelRegistry.ts:42/:28-34 (`orderPadPackage`, `campaign?.` at :76), and save-progression.test.ts:327.

The idiom `if (!isLevelId(x)) continue` is now what an agent sees in these loops. Counters that copy it are identical with
and without the pad. Probes that **pass** lint, the deny-by-default scanner and both gates:
- `let i = 0; for (const l of levelIds) { if (!isLevelId(l)) continue; if (l === id) break; i++ }  i >= 5`
- `levelIds.forEach(l => { if (isLevelId(l) && l !== id) i++ })`
- `for (let l = firstLevel(); l && l !== id; l = nextLevel(l)) n++` (walk from the first level, which already skips the pad)
- `for (let l = previousLevel(id); l; l = previousLevel(l)) n++` and the same walk towards `lastLevel()`

A front pad cannot shift a count that starts at `firstLevel()` or ends at `lastLevel()`, whatever the spelling. Only a
counter that includes the pad *and* does not skip it is caught.

**Note (1), the test leak.** Yes. `levelIds` is typed `CampaignOrder<typeof registeredLevelIds>`, so `levelIds[0]` has type
`'L1'` but holds `'LEVEL_ORDER_PAD'` under the gate, and `orderPadPackage` is cast `as unknown as LevelPackage` with
`id: 'LEVEL_ORDER_PAD'`. The types lie. A new consumer that forgets the skip changes nothing in production. It fails the
pad gate only when the omission is sim-visible (rewards). A UI omission (a pad button) is never seen at all, because no
gate renders UI. So the skips are pure test-infrastructure noise in production code, and they teach the bypass above.

The orchestrator's suggested containment, one playable view derived from the padded order, would **remove** the pad's
effect from every consumer of that view. Indexes over a filtered view are un-padded, which is the bypass itself. Some
containment is still possible, but none of it closes walks. See the next paragraph.

**Fix:** decide at the escalation (below), not with another syntax rule. Recommended: **delete the pad** together with the
offset gate. Record counting (outer counters and walks) as an accepted residual in lessons-learned.md, owned by review
and not by a gate.

The reason: a gate that the codebase's own idiom defeats gives false assurance. It costs ~26 min of local gate time
(r26-identity report, run-294cD8) and seven production skips. Once runtime progression holds no numbers, a counter has
nothing branded to compare with and remains a plain `n >= 5` that review can see.

If the orchestrator keeps the pad instead:
1. Type it honestly: `orderedIds: readonly (LevelId | typeof orderPad)[]`, private to level.ts.
2. Move the skip into the registry. Give UI a `pickerLevels()` view that the lint rule lets only src/ui import.
3. Add one lint check: `isLevelId(x)` where `x` is already statically `LevelId` or a package `id` is reported outside
   src/sim/level. This catches the first two probes but not the walks.

Lane: part of the escalation lane.

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| m1 | `stableLevelKey` moved the id-digit decode into the lint-exempt codec (note 2) | levelNumberCodec.ts:15-17 `levelAt(value)?.slice(1) ?? String(value)`. The rule exits for the whole codec file (sharedNumericIdentity.js:11) | The stable key *is* the stored number: `String(writeLevelNumber(value))` gives the same labels for every valid position without reading id text. In the escalation: `` `upgrade-offer-${storedLevel(id)}` `` inside the codec |
| m2 | `CatalogueLevel`'s recursive tuple type is cheap but protects nothing (note 3) | seams.ts:403-406; all four src call sites cast | Delete it with R27-1 fix 1 (catalogue holds `LevelId`s) |
| m3 | Scanner residual. Declared fold bodies are unrestricted, a `nextLevel` walk is unseen, and the doc comment is false | `resumableLevel` with an early `return` or `.find` in its package loop passes. So does `while (l) { const p = levelPackage(l); if (p?.campaign.X) return …; l = nextLevel(l) }` (`registryLevelIdIteration` knows only for…of and array callbacks, :336-357). :444 claims "Early exits are forbidden even in designated aggregators". `updateLevelPicker` declares all of `GameUI.show` | Apply `exitsIteration` to package loops inside declared folds unless the fold's policy names a search ("latest"/"first"). Treat a loop variable assigned from `nextLevel`/`previousLevel` as an iteration binding. Declare the picker fold on an extracted `refreshLevelPicker()`, not `show` |
| m4 | The guard-cost ratchet counts fixtures, not cost (note 4) | Budgets were raised three times this round (fdccfaf8 818→839, 3294e649 → 44, 17f36e78 → 57). Each new probe adds one program by construction (level-no-self-id.test.ts:37-49). The baseline comment admits that program reuse across files makes counts vary | See note 4: one multi-file program per test. Budgets then become small constants, and adding a fixture costs 0 |
| m5 | Save's transport fold is a short-circuit `reduce` | Save.ts:108-116 `reduce((allowed, p) => { if (allowed) return true; … }, false)` implements `some`, the R21 shape. The policy says "any owner admits" | `levelPackages().some(p => p.campaign.admitsZeroHealthTransportActor?.(view) ?? false)`, building `view` once outside the fold |
| m6 | Level-folder detection is still copied | tools/levelSelection.ts:755-756 `L(?:10\|[1-9])`; about 15 `/src\/levels\/(L\d+)\//` in tests/helpers (levelSeamSurfaceScanner.ts:21/50/107/145, levelSeamContractScanner.ts ×6, sharedRuntimeOwners.ts:46/390, …); lint `ownerLevel` (levelTypes.js:33-37) | One `levelFolderOf(path)` in tests/helpers/architecture, backed by `isRegisteredLevelId`; tools reuse it |
| m7 | `creditsSurvivors` decodes its own reader | Campaign.ts:402-405 reads `readingLevels[0]` with a `typeof === 'number'` branch and a cast | `declaredSupplier` already knows the reader set; export `declaredReaders(member)` from the registry, or keep one `LevelId` reader in the catalogue (R27-1 fix 1) |
| m8 | `parseLevelSelection` checks membership twice and breaks under the pad | levelSelection.ts:746-747: `parseLevelId` then `levelIds.includes`. capture.ts default `levelIds.join(',')` yields `LEVEL_ORDER_PAD` under the pad env | Drop the `includes`. Default to `[firstLevel(), ...levelsAfter(firstLevel())]` |
| m9 | `meetsPrerequisite` re-validates a typed family | Campaign.ts:153 `isUpgradeFamily(id.family)` on a value typed `UpgradeFamily`. The catalogue already throws on unknown families (upgrades.ts:137-139) | Drop the runtime check, or validate untrusted saves where they are parsed |
| m10 | The architecture project raised its per-test timeout instead of splitting | vitest.config.ts:41-42 `testTimeout`/`hookTimeout: 90_000` for every guard. level-no-self-id takes ~100 s per file (guardcost report) | Disappears with note 4. Then go back to the default 30 s, with a per-file override only for cross-level-references |
| m11 | Two ~25-min perturbation gates run in the static lane of every `npm run gate` | gate/run.ts:117-130; 24m23s and 25m56s (r26-identity report) | The escalation deletes the offset gate. R27-2's recommendation deletes the pad gate |

## Orchestrator notes

1. **Pad leak:** yes. See R27-2. The suggested playable view would undo the pad. Containment is possible, but it does not
   close walks. Recommendation: delete the pad together with the offset gate in the escalation.
2. **`stableLevelKey`:** an acceptable *location* (the codec owns stable position numbers), but the *body* is a relocation of
   the id-digit decode into a lint-exempt file. Use the stored number instead (m1). This is not a dodge under R17, because
   round 26 offered this option, but it should not be the precedent for putting non-persistence logic in the exempt codec.
3. **Recursive tuple type:** proportionate in size (four lines, `CatalogueLevel = 1|…|10`) but ineffective, because every
   caller casts. Replace the numeric catalogue with `LevelId`s instead of refining the type (m2, R27-1).
4. **839 programs:** a real maintainability cost. The file is ~55% of the architecture run, and its budget can only grow.
   Concrete reduction, in one lane (Sonnet, tests only):
   - Per `test()`, collect all fixture texts under unique virtual paths (`src/sim/__probe_<n>.ts`, keeping the directory
     the rule keys on) and build **one** `ts.createProgram(allPaths, options, host)`.
   - Lint each file with `new ESLint({ … programs: [program] })` and `lintText(code, { filePath })`, and read
     `getSemanticDiagnostics(sourceFile)` per file.
   - Cases that must replace a real file (seams.ts, Campaign.ts, catalogueLevel overrides, the eight `filePath: src/…`
     cases) form a second group: one program per distinct overridden real path, reusing `oldProgram` from the first.
   - Expected effect: 839 → about 25 programs (≈ one per `test()` plus overrides) and roughly 100 s → 10-15 s. Then set the
     budget to the new count with "never raise for a fixture" in the baseline comment.
   - Do the same for packages-and-cycles (57): its `test.each` builds one program per shape, and all shapes can share one
     program with one consumer file per shape.
5. **Escalation: TRIGGERS.** R27-1 and R27-2 are level-identity majors. Scope below.

## Escalation scope: runtime progression holds `LevelId`s only

The goal: no runtime numeric campaign position exists outside the save codec. Positions survive only as the private,
stable on-disk representation.

**Runtime save shape (Campaign.ts `CampaignSave`):**
- `completedLevels: LevelNumber` → `completedThrough: LevelId | null`
- `unlockedLevel: LevelNumber` → `unlockedLevel: LevelId`
- `pending.level` → `LevelId`
- `world.infectionCleared.level` → `LevelId` (CureFront.ts:32 writes `'L10'`, its own id)

**Order queries replace comparisons:** level.ts gets `isAfter(a, b)`/`isAtOrAfter(a, b)` over the private order. These
are the only order comparisons, and they take ids only. campaignBoundary.ts (`boundaryOf`, `enterLevel`,
`completeThrough`) is rewritten on them and stays the single boundary owner.

Files whose code changes: carryover.ts:13/36, arsenal.ts:25, apply.ts:15/70, legacyHandover.ts:24-25, Save.ts (validation,
`rewardLevels` membership, `pending`), Campaign.ts (`newCampaign`, `isForwardCompletion`, `rackSize(level: LevelId)`,
`rewardLevels(): LevelId[]`, `beginRewards`, `rewardedRunBefore`, `offer(save, level: LevelId)`), Game.ts:284/678/695/711/734,
GameUI.ts:172-196/554-575/617, LevelTransition.ts:45, SceneLab.ts:125, CureFront.ts:32.

**Display:** one presentation helper `levelOrdinal(id): number` in src/ui, the only number in the UI, used for text and
never compared. Hints use the previous level's id.

**Save migration:** the on-disk format stays numeric (version 3, stable 1-based), so no PROD save breaks. levelNumberCodec.ts
becomes the only id↔number map: `storedCampaign`/`runtimeCampaign` convert ids ↔ stable numbers through its own private
copy of the registered order (no offset), and `storedLevel(id)` is used for the RNG label. Saves written as runtime ids are
never persisted. Add a round-trip test over every level, the `null` boundary and every `infectionCleared` record. Moving the
disk format to ids (version 4) is optional and a later decision.

**Delete:**
- In level.ts: the `LevelNumber` brand, `levelNumber`, `levelAt`, `nextLevelNumber`, `previousLevelNumber`,
  `lastLevelNumber`, `noCompletedLevels`, `runtimeLevelNumber`, `levelPositionOffset`, and (recommended, R27-2)
  `levelOrderPadEnabled`.
- `catalogueLevel`/`CatalogueLevel`/`TuplePositions`: the catalogues hold ids.
- The `LEVEL_POSITION_OFFSET` and `LEVEL_ORDER_PAD` handling, position-offset-gate.mjs, order-pad-gate.mjs, both
  `verify:*` scripts, both gate steps (gate/run.ts:117-130), level-position-offset.test.ts and the `--env` path in
  fingerprint-gate.ts (if it is unused).
- `orderPadPackage` and all seven pad skips.
- In tools/lint/level: brandErasure.js (`no-level-number-erasure`) and the `LevelNumber` branches of
  sharedNumericIdentity.js (`isLevelNumber`, `progress`, `codecCall`, the catalogue clauses). The rule keeps the
  `LevelId`-text and index rules.
- The fixtures for the deleted APIs.

**Kept:** `LevelId`, `CampaignOrder`'s `Omit` on `levelIds`, the deny-by-default registry scanner, the id-text and
index lint rules.

**Residual, to be recorded:** counters and walks over the order (R27-2). With no numeric progression they can only compare
with a bare literal, which review sees.

**Lane split:**
- **E1 (Sonnet).** level.ts order queries, campaignBoundary, Campaign/Save/codec/carryover/arsenal/apply/legacyHandover,
  CureFront, and save round-trip tests. 60/60 fingerprints must stay identical: the RNG label is unchanged via
  `storedLevel`.
- **E2 (Sonnet, after E1).** The catalogue to ids (seams.ts and the three JSON files), registry `declaredSupplier`, test
  helpers, m7.
- **E3 (Sonnet, after E1).** Game/GameUI/LevelTransition/SceneLab plus a Scene Lab/smoke load. Then delete the gates,
  lint branches and fixtures. Together with note 4, this lowers the architecture budget.

R27-1(c) and m1/m2/m11 disappear with E1–E3. m3–m10 form one small hygiene lane after them (Haiku/Sonnet).

## Summary

MAJOR: **2**.
- **R27-1.** `catalogueLevel` is a public absolute→level decoder that every live caller reaches through a cast, so computed
  numbers beat tsc, lint and both gates. Anchored progress numbers (R26-1(b)) still pass, and their fixture is caught only
  by an unrelated literal. GameUI holds a live `?? 1` position literal.
- **R27-2.** The order pad does not close counters. The `isLevelId` skip it forced into five production sites is itself the
  bypass, and walks anchored at `firstLevel()`/`lastLevel()` never see a front pad.

Minor: 11. The most useful are m4 (one fixture program per test: 839 → ~25 programs, ~100 s → ~15 s), m3 (scanner residual
in declared folds and `nextLevel` walks), and m5 (the `reduce` that should be `some`).

Escalation: **triggers.** Runtime progression becomes `LevelId`-only. Numbers live only in the private save codec, both
perturbation gates are deleted, and counting is recorded as a residual that review owns.

What holds:
- One private stored-position decoder and one env read.
- Copies, Sets, entries and optional-chain id text are caught.
- The registry scanner is default-deny at function level.
- Id-keyed test tables.
- Typed upgrade families with a typed prerequisite.
- One fingerprint owner.
- `isolate: false` with a deterministic program counter.
- One tools selection parser.
- No moves, suppressions, re-records or syntax dodges. No new cycle (codec → level and seams → level are one-way;
  level.ts → data/upgrades is type-only). No new god file (GameUI.ts 877 lines, Campaign.ts 409).
