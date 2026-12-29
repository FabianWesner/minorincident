# Review round 25 (Opus, read-only, main f06d5741, 2026-12-06)

Scope: src (sim, levels, progression, render/ui/audio call sites), tools (lint/level, sim-runner, playtest, qa), tests/helpers,
the guard suite, seams.ts with its JSON catalogues, eslint.config.js. Lanes since round 24: r24-sandbox (f5549edc, 051f3a2e,
d5aa6936), r24-folds (d5f9315c, 0f888ee0, merge d27928bd), r24-positions (38723b1e, 5dd2d9de, 3c933269, 1a86daf4,
bf2b3d78, a1e2563c, merge f06d5741). Not re-reported: guard runtime, L4 outside-wire time, runner slowness, R14-m8, WebM
TrackUID, look:capture reference image, the listed QA/game failures.

Method: `git diff -M 8ec2148e..HEAD` (77 files) read for src, tools, guards and tests. All three lane reports were read.
**Lint probes**: the round-24 harness (ESLint `lintText` with an in-memory TypeScript program per case, files in the scratchpad
only). The 65 committed round-24 cases were re-run and all were caught. 44 new cases ran in shared sim, render, tools `.ts`
and L9, plus 10 cases in tools/tests with non-campaign `LevelId[]` lists. **Scanner probes**: `registrySearchViolations` with
in-memory programs (14 shapes). **Move check**: the 548-line move from eslint.config.js to tools/lint/level/inlineRules.js
was compared line by line against the removed block. **Offset check**: every reader and writer of `positionOffset` and
`writeLevelNumber`/`writeRuntimeLevelNumber` was traced, along with every persisted `LevelNumber` field. Architecture
tests, builds and fingerprints were not re-run (a gate was running on main).

Verdict: **3 MAJOR findings** (R25-1, R25-2, R25-3) and 10 minor. Every round-24 finding moved. R24-2 and most minors are
FIXED. The offset backstop exists and is mostly contained, but level.ts exports an exit from it that no rule watches (R25-1).
The element-type rule from R24-1 is too broad. It flags any `LevelId[]`, so a user selection, a parity alternation and a
progress label are flagged too, and the lane changed behaviour in two files to get past it (R25-1). The registry scanner
looks only at `levelPackages()`, so iterating `levelIds` and calling `levelPackage(id)` skips it (R25-2). One older
level-identity shape is live in shared code and was never reported: `'level.L3'` (R25-3).

## Status of round-24 findings

| # | Status | Evidence on f06d5741 |
|---|---|---|
| R24-1.1 one type helper | FIXED | tools/lint/level/levelTypes.js:3-25 (`carries` checks every union constituent); brandErasure, folderPosition and sharedNumericIdentity import it |
| R24-1.2 positions by element type | PARTLY | sharedNumericIdentity.js:98-160 covers `indexOf/findIndex/at`, `length`, callback index for 8 named methods, `entries()`. Not covered: `flatMap` index, array destructuring, a rank `Map` built from a callback index, `Array.prototype.indexOf.call`. The rule also over-reaches onto non-campaign lists (R25-1) |
| R24-1.3 keys and strings | FIXED | computed `LevelNumber` key (:232), `String/Number(position)` (:201-202), template comparison (:263) |
| R24-1.4 anchored navigation | FIXED | `anchoredIdentity`/`constant` fold `firstLevel/lastLevel/nextLevel/previousLevel/levelAt` (:53-97) |
| R24-1.5 no levelRegistry in folders | FIXED | folderPosition.js:8-13, the import ban applies to the whole src/levels tree with install.ts as the only exception (bf2b3d78) |
| R24-1.6 fixtures + offset stop rule | PARTLY | round24-probes.json (65 cases, all caught). `LEVEL_POSITION_OFFSET` in level.ts:56. The gate is tools/sim-runner/position-offset-gate.mjs. Its exit through `writeLevelNumber` is open (R25-1). The gate's self-test is tautological, and the gate is not in `npm run gate` (m1) |
| R24-2.1 one capture rule | PARTLY | levelSeamSurfaceScanner.ts:214-260 covers callbacks and `for…of` with outer identifier writes. `levelIds` + `levelPackage(id)`, a split statement, `push`+`at(-1)`, a property write and a `Map.set` all pass (R25-2) |
| R24-2.2 folds declared in seams.ts | FIXED (caveat m4) | seams.ts:241-249 `campaignFolds` (7 entries with policy and reason), resolved by symbol (:273-283). The name list is gone. A hard-coded file exception for `continuity.ts` `some` is left at :222 |
| R24-2.3 readers for single suppliers | FIXED (caveat m5) | sim-seams.test.ts:172-178 requires `readingLevels` or `readers`. levelRegistry.ts:56-62 restricts `K` |
| R24-2.4 fixtures | FIXED | packages-and-cycles.test.ts:121-155 |
| m1 clamped successor | FIXED | Campaign.ts:110-112 `isForwardCompletion` is the exact inverse; used in carryover.ts:15/29 and Campaign.ts:236; Save.ts:507 `previousLevelNumber(unlocked) !== p.level`; test save-progression.test.ts:149 |
| m2 sandbox boundary | FIXED (caveat m6) | core/ids.ts `SandboxMissionId`; `LevelComposition.id` and `SimWorld.scenario` are `LevelId \| SandboxMissionId`; views, audio, onboarding and routine read `world.level`; tests/engine/sandbox-assembly.test.ts. `levelPackageOf` is down to 6 sites |
| m3 navigation boundary | FIXED | levelRegistry.ts:51 `nextLevelOf`; Game.ts:264/428, GameUI.ts:688, MissionUI.ts:219; Game.ts:774 calls `nextLevel` directly after its guard |
| m4 boundary sprawl | FIXED (caveat R25-1/m2) | progression/campaignBoundary.ts: `boundaryOf`, `enterLevel`, `completeThrough`, one `ownId` parameter. All three now take a `format: 'runtime' \| 'stored'` flag |
| m5 prepareWithAftermath | FIXED | prepareLevelLayouts.ts:14-15 throws a named error; the reader is declared once (seams.ts:238) and cross-checked (sim-seams.test.ts:334-349) |
| m6 declaredSupplier | FIXED (caveat m5) | levelRegistry.ts:56-62 restricts `K` to members with `readingLevels`. Credits read the reader from the seam (Campaign.ts:399) |
| m7 preset fold | FIXED | `pickupTiming: 'none' \| 'before' \| 'after'` and one loop (Campaign.ts:325); rack data in src/data/armedEntryRack.ts (used by L5–L8 presets) |
| m8 lint duplication | FIXED (caveat m8) | levelTypes.js; seven rules moved to inlineRules.js; the no-op config entries are gone; eslint.config.js lost 555 lines |
| m9 vacuous heap assertion | FIXED | packages-and-cycles.test.ts checks that the program is memoized |
| m10 `levelsAfterFirst` | FIXED | removed; tools use `levelsAfter(firstLevel())` |
| m11 positional pairing | FIXED | input.test.ts:495 id-keyed table with `satisfies Record<LevelId, number[]>` |

**Syntax-dodge and move check (`git log 8ec2148e..HEAD`).** No `eslint-disable`, `@ts-ignore` or `@ts-expect-error` was
added. The move to inlineRules.js keeps every rule body. The only differences are the injected catalogue dependencies,
`repoRoot` in place of `import.meta.dirname`, the shared `ownerLevel`/`missingTypeInfo`, and shorter comments. Rationale was
lost, e.g. "Keep `world.scenario` checks (a sandbox may run the package's mission on another scenario)". `ownerLevel` now
matches only `L1`–`L10` (levelTypes.js:20). no-self-id used to match `L\d+`, so a future L11 folder would get no folder
rules (m8). `resumableLevel` keeps its last-wins spelling and is now a declared fold, which is legitimate. **Two rewrites were
made only to get past the new rule, and both changed behaviour (R25-1):**
- **tests/qa/invariants/rendering/scene-lab.spec.ts:124-129 (1a86daf4).** The load-time A/B used to alternate
  candidate-first and baseline-first by test index (`index % 2`) to cancel order bias. Now the candidate always runs first.
  The comment was changed to match. The lane report calls this "removes positional identity from QA methodology". The index
  only chose the order; it never identified a level.
- **tools/playtest/play.ts:55-76, 85, 98, 180, 202-224, 260 (38723b1e).** `levels` is the user's `--levels` selection. The
  rewrite turned `levels[0]` into `levels[Symbol.iterator]().next().value`. It turned `levels.length !== 1` into an
  iterator-counting `onlySelectedLevel()`, and the `entries()` index into two flags. It also removed the denominator from the
  summary line (`N/M levels finished` → `N levels finished`).

**Orchestrator notes.**
1. **The offset mechanism adds a hidden concept: runtime vs stored positions.** Production impact is nil. At offset 0,
   `writeLevelNumber`, `readLevelNumber` and the `stateHash` canonicalisation are identities. The env read is guarded the same
   way as Clock.ts. Save migration is sound for completedLevels, unlockedLevel and pending.level. The decode step (Save.ts:326-335)
   runs after the per-level record migrations. That is why every folder migration passes `'stored'` (L6–L9 saveRecord/save).
   The concept is not contained, though:
   - it adds a `format` flag to all three boundary functions;
   - five level folders have to pick the right format, and production can never tell a wrong pick;
   - the generic `canonicalJson` matches campaign fields by name (stateHash.ts:14-24);
   - a third persisted position, `world.infectionCleared.level` (Campaign.ts:76; written at L10/CureFront.ts:32), is never
     translated (m2);
   - `writeLevelNumber` is a public exit that no rule watches (R25-1).
   A contained version converts once, right after the version steps in `migrate` and right before `encodeSave`. Level
   migrations then always see runtime numbers, and the `format` flag goes away.
2. **campaignFolds are real declarations.** Each names a policy and a reason, the scanner resolves them by symbol, and
   `resumableLevel`, `rewardLevels`, `rewardedRunBefore`, `lostWeapons` and `saveMigration` are real multi-supplier folds. Two
   flaws remain. The exemption covers the whole function, and `migrate` is 90 lines (Save.ts:250-338), so any search added
   there is unchecked. The `continuity.ts` `some` exception is still a file name written in scanner code (m4).
3. **Guard machinery: discoverable, but the lint rules now over-reach.** There is one levelTypes.js, and lint and vitest do
   not duplicate each other. tools/lint/level is 1018 lines (548 of them the moved inline rules). The cost moved from
   duplication to over-reach. `levelCollection` treats every `LevelId[]` as campaign order, and that has already produced two
   behavioural dodges (R25-1). Small leftovers: `parts` and `levelId` are redefined in sharedNumericIdentity.js:16-17 next to
   `isLevelIdType`. The member-name special case `isRoster = member === 'finaleContribution'` sits in the guard
   (sim-seams.test.ts:190).
4. **Beyond identity.** No new god file (largest src file is 970 lines; Campaign.ts is down to 403 lines and 42 exports). No
   new cycle, but two new edges: seams.ts → level.ts (value import, `lastLevel`) and world/stateHash.ts → level.ts. The
   catalogue is now a runtime input: credits read `readingLevels[0]` from seams.ts as their reader (Campaign.ts:399, m5). The
   sandbox split is clean: `world.level` is the one binding, and `assembleLevel` applies a campaign only with a package
   (assembleLevel.ts:48). `sandboxMissionId` brands any string without validation, including `'L3'` (m6).

## Major findings

### R25-1 The offset backstop has an exit nobody watches, and the element-type rule's false positives are forcing behaviour-changing rewrites

**(a) Exit.** level.ts:97-105 exports `writeLevelNumber` and `writeRuntimeLevelNumber`. They return a plain `number` that
does not move under `LEVEL_POSITION_OFFSET`. These probes pass lint and tsc in shared src/sim, src/render and tools `.ts`:
`writeLevelNumber(save.completedLevels) >= 5` · `writeLevelNumber(levelNumber(id)) === 7` ·
`writeRuntimeLevelNumber(save.completedLevels) === 5` · `[0,…,10][writeLevelNumber(levelNumber(id))]`. Each gives the same
value with and without the offset, so the offset gate cannot see them by construction. That meets the round-24 stop rule
for MAJOR. In L9, `>= 8` is caught and `writeLevelNumber(levelNumber('L9'))` passes. The functions have five live callers
(Save.ts:537-539, campaignBoundary.ts, levelRegistry.ts:68/72, stateHash.ts:6, and the RNG stream label at Campaign.ts:165),
so the exit is in plain view for the next agent.
**Array-index class.** The offset does not move array indexes, so lint is the only guard there. These pass:
`const [, , third] = levelIds` · `new Map(levelIds.map((l, i) => [l, i])); rank.get(id)! > 5` ·
`levelIds.flatMap((l, i) => i > 5 ? [l] : [])` · `Array.prototype.indexOf.call(levelIds, id) > 5`. levelIds also lost its
compile-time protection. level.ts:50-51 now intersects `readonly LevelId[]`, so `levelIds.indexOf`/`slice` type-check, and
only lint rejects them. Round 22 had decided the compiler enforces this.

**(b) Over-reach.** `levelCollection` (sharedNumericIdentity.js:39-42) treats any array whose element type is `LevelId` as
campaign order. The following are flagged in tools/ and tests/qa, and none of them is a campaign position: a user
selection's `levels.length !== 1`, a parity alternation `index % 2` over `levels.entries()`, and a progress label
`` `${i + 1}/${levels.length}` ``. Two changes in this round were made only to get past it, and both changed behaviour:
scene-lab.spec.ts lost the order alternation in its A/B load-time measurement, and play.ts lost `N/M` and gained
iterator-counting stand-ins for `[0]` and `length` (see the move check). Lessons R17–R19 forbid exactly this. The R24-1 fix
text, which said "any collection whose element type is LevelId", caused it.

**Fix (Sonnet; tools/lint/level, level.ts, the two rewritten files; no gameplay change; 60/60 fingerprints + offset gate):**
1. Move `writeLevelNumber`/`writeRuntimeLevelNumber` into a persistence codec, `src/sim/progression/levelNumberCodec.ts`, that
   only Save.ts, campaignBoundary.ts, stateHash.ts and levelRegistry.ts may import. Enforce that with a closed import ban in
   folderPosition/sharedNumericIdentity. Treat the codec's result as a position, so `writeLevelNumber(x) >= 5` is reported
   everywhere. Give the catalogue comparison in levelRegistry.ts a registry helper, `declaredLevel(n) = readLevelNumber(n)`, so
   it stops calling the codec. Keep the RNG label as the codec's one documented consumer, or derive it from the id.
2. Key "campaign order" on **provenance from the order API** (`levelIds`, `levelPackages()`, `levelsAfter`, `CampaignOrder`,
   and their copies and spreads), not on element type alone. A `LevelId[]` built from CLI input, `split`, a literal list or
   `filter` is a plain list. Inside order provenance, report an index from **any** callback (parameter ≥ 1 of any method
   call on the collection, not a list of 8), `ArrayPattern` destructuring, `keys()`, and `Function.prototype.call/apply` of
   array methods.
3. Restore the compile-time type of `levelIds` (`Omit<…, 'indexOf'|'findIndex'|'lastIndexOf'|'slice'>`). If the lint
   rule needs the element type, read it from `CampaignOrder<T>`.
4. Revert both dodges: scene-lab.spec.ts gets its `index % 2` alternation back, and play.ts gets `levels[0]`,
   `levels.length`, the `entries()` loop and the `N/M` summary back. The new rule must accept all of these.
5. Add fixtures for each probe above (pass/fail), including the three non-campaign list shapes as **must-pass** cases.

**Lane:** R25-1 (Sonnet). Independent of R25-2 and R25-3.

### R25-2 The registry scanner never sees the `levelIds` + `levelPackage(id)` iteration, and outer writes other than plain identifiers pass

Scanner probes (in-memory program, undeclared member `crashTransport`):
- **Pass:** `for (const id of levelIds) { const p = levelPackage(id); if (p?.campaign.crashTransport) t = … }` ·
  `levelIds.map(id => levelPackage(id)).find(p => p?.campaign.crashTransport)` ·
  `const xs = levelPackages().map(…).filter(Boolean); return xs[0];` (split over two statements) ·
  `forEach(pkg => { if (…) out.push(…) }); out.at(-1)` · `for (…) s.t = pkg.campaign.crashTransport` (property write) ·
  `for (…) m.set('t', …)`.
- **Caught:** `.find`, `.filter()[0]`, `map().filter(Boolean)[0]`, outer identifier writes in `for…of`/`forEach`,
  `[...levelPackages()]` and `Array.from(levelPackages())`.

Why: `isRegistryCall` (levelSeamSurfaceScanner.ts:284-292) matches only the `levelPackages` symbol and its aliases.
`levelPackage(id)` inside a loop over `levelIds` is the same registry search through the other documented entry point. The
`for…of` capture rule reports only `ts.isIdentifier(child.left)` (:254), and the callback rule only checks assignments
(:229-235). `singletonReadViolations` adds campaign members only when some code already calls `declaredSupplier(name)`
(:172-185), so it does not cover this. No behavioural backstop exists for supplier searches. This is a guard gap on a
declared-seam check through a realistic shape. checkpointSeams.ts:34 already iterates `levelIds` into per-level services;
that is a fold today.

**Fix (Sonnet, small; levelSeamSurfaceScanner.ts + fixtures):**
1. A registry iteration is any iteration whose element is a `LevelPackage`, or a `LevelId` that is passed to `levelPackage`/
   `levelPackageOf` inside the body. That covers `levelPackages()`, `levelIds` and their copies.
2. Capture = **any write to state declared outside the iteration**: assignment, compound assignment, property assignment,
   and mutating calls (`push`, `unshift`, `set`, `add`, `splice`, `Object.assign`) on outer bindings. Also report a chain or
   a variable that holds a registry `map`/`filter` result and is later indexed, `.at`'d or `.find`'d (follow the variable's
   uses, not only its initializer).
3. Narrow the fold exemption from the whole function to the declared loop. Either declare the iteration's line through the
   symbol of a small extracted fold function (an extraction with an identical body is allowed), or check the policy
   against the loop the declaration names. Declare the `continuity.ts` `some` in `campaignFolds` and remove the file-name test
   at :222.
4. Add fixtures for the six passing shapes.

**Lane:** R25-2 (Sonnet, small). Can run in parallel with R25-1 (different files).

### R25-3 Shared upgrade data names L3 and decodes it by its last character

- src/data/upgrades.ts:82: `prerequisites: … f.family === 'vehicle' ? ['level.L3'] : []`. The rule "the vehicle family
  unlocks after L3" is level-specific gameplay policy written into shared data. :120 validates `/^level\.L[1-6]$/`, a second
  hard-coded level range.
- src/sim/progression/Campaign.ts:151-153 `meetsPrerequisite` turns that id into a position with
  `readLevelNumber(Number(id.at(-1)))`. It reads the last character of a string. For `'level.L10'` that gives `0`, which is
  `noCompletedLevels`, so the prerequisite would always be met. Today only the `L[1-6]` validation at :120 stops that.
- No guard sees it. `'level.L3'` is not a bare id literal, `Number(id.at(-1))` is a string operation, and the offset gate
  stays green because the stored number goes through `readLevelNumber`. Lint passes on main. Live in every build.

**Fix (Sonnet or Haiku; data, Campaign.ts, L3 package, seams.ts):** move the policy to its owner. Either add a declared
LevelCampaign member on L3, `unlocksUpgradeFamilies: ['vehicle']` (memberOwners entry with a reason), or reuse the existing
`unlocks` seam with an upgrade-family grant. `meetsPrerequisite` then asks `completedThrough(save, owner)` for the declaring
package. If a `level.` prerequisite has to stay, parse it with `parseLevelId(id.slice('level.'.length))` and compare through
`boundaryOf`, and replace the `L[1-6]` regex with `isLevelId`. Add a unit test that checks vehicle tier 1 before and after L3
and rejects a malformed `level.` prerequisite. Fingerprints must stay identical.

**Lane:** R25-3 (Haiku-sized). Independent.

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| m1 | The offset gate's self-test proves nothing, and the gate is optional | level-position-offset.test.ts:6-13 hashes `{absoluteBranch: p === 5}` for p = 5 and p = 6. It never runs sim code and cannot detect an offset that fails to reach the fingerprint process. deploy-gate.md:5 says "run … when changing campaign-position rules". It is not in tools/qa/gate/run.ts | Under the env var, the fingerprint tool asserts `levelNumber(firstLevel()) === 1 + offset` at start. Replace the self-test with a planted branch inside a real campaign call (e.g. `offer()` with a test seam), or drop the claim. Put the gate in `npm run gate`, or state it as a per-batch orchestrator step |
| m2 | One persisted position is not translated | `world.infectionCleared.level: LevelNumber` (Campaign.ts:76, written at L10/CureFront.ts:32) is neither in `storedCampaign` (Save.ts:534-541) nor in `migrate` (:326-335). Save.ts:438 validates it with runtime `levelAt` against a stored value. No harm today because the value is only validated | Convert once in the codec for every `LevelNumber` field (R25-1 fix 1), or store `LevelId` here (it is always L10's own id) |
| m3 | The stored/runtime `format` flag leaks into level folders | campaignBoundary.ts:7/20/27, 'stored' in L6/L7/L8/L9 saveRecord/save. A wrong pick cannot be seen at offset 0 | Convert right after the version steps in `migrate`, before level record migrations, and drop the flag |
| m4 | Fold exemptions are too coarse, and one file-name exception is left | levelSeamSurfaceScanner.ts:331 skips the whole declared function (Save.ts `migrate`, 90 lines); :222 `continuity.ts` | R25-2 fix 3 |
| m5 | Reader declarations: two keys, unchecked values, the catalogue as runtime input | `lostWeapons` uses `readers: 'any'` (seams.ts:307); everyone else uses `readingLevels`; sim-seams.test.ts:177 accepts both. The numeric `readingLevels` of startsUnarmed/keepsUnarmed/onLoaded/bottomlessRanged/normalizeSave/applyCarried/rackResetGrant/resume are never checked against code, because the check at :201 runs only for `declaredSupplier` callers. They are also own-level dispatch, not cross-level reads, yet they make `declaredSupplier('bottomlessRanged', …)` type-check. `finaleContribution.readingLevels: [lastLevel()]` mixes ids with numbers, and credits use `readingLevels[0]` (Campaign.ts:399) | One key. `readingLevels` only for members resolved through `declaredSupplier`. Own-level dispatch members get no reader field. Give credits an explicit seam value, `finaleReader: 'L10'`, or `finaleRoster(save, world.level)` |
| m6 | `sandboxMissionId` brands any string | core/ids.ts:4 is a cast. `sandboxMissionId('L3')` gives an id that `levelPackage` resolves to L3 | Throw when `isLevelId(id)`. One test |
| m7 | `armed` boolean still rides next to `pickupTiming` | Campaign.ts:325 `rewardedRunBefore(entry, pickupTiming, armed)`; `armedRunBefore` is the only caller with `true` | Make `armedRunBefore` compose `rewardedRunBefore(entry, 'after')` with the rack assignment |
| m8 | Lint helpers: hard-coded level range and leftover copies | levelTypes.js:20 `L(?:10\|[1-9])` (no-self-id used `L\d+`); sharedNumericIdentity.js:16-17 redefine `parts`/`levelId` next to `isLevelIdType`; the union order of `LevelId` stands in for campaign order in `constant()` (:91-97) | `ownerLevel` from the registered ids. Use the shared helpers. Read the order from `registeredLevelIds` |
| m9 | stateHash knows the campaign save shape | stateHash.ts:14-24 rewrites any object that has numeric `completedLevels` + `unlockedLevel`; world/ now value-imports level/ | With the codec (R25-1), snapshot the stored save through `storedCampaign` at the snapshot site instead of in `canonicalJson` |
| m10 | Rationale comments lost in the inline-rule move | inlineRules.js comment headers shortened (e.g. the `world.scenario` sandbox note for no-self-id) | Restore the original comments verbatim |

## Summary

MAJOR: **3**.
- **R25-1.** `writeLevelNumber`/`writeRuntimeLevelNumber` are public, and code that uses them stays the same under
  `LEVEL_POSITION_OFFSET`. Their results pass lint, so `writeLevelNumber(save.completedLevels) >= 5` beats both lint and the
  offset gate. Array-index shapes (destructuring, rank map, `flatMap` index) still pass, and levelIds lost its compile-time
  protection. Going the other way, the element-type rule flags non-campaign `LevelId[]` lists. That already caused two
  behaviour-changing dodges: the scene-lab A/B order alternation was removed, and the play.ts summary and indexing were
  rewritten.
- **R25-2.** The registry search scanner matches only `levelPackages()`. A `levelIds` loop with `levelPackage(id)`, a
  two-statement `map…[0]`, and property, `push` or `Map.set` writes all find one supplier unseen. Fold exemptions cover whole
  functions.
- **R25-3.** src/data/upgrades.ts gates the vehicle upgrade family on `'level.L3'`, and Campaign.ts decodes it with
  `Number(id.at(-1))`. That is level policy in shared data, and the parse breaks for two-digit levels.

Minor: 10. The most useful are m1 (make the backstop provably active and part of the gate) and m2/m3 (convert once at the
codec, so `format` and the untranslated `infectionCleared.level` go away). Both ride with R25-1.

Suggested order: R25-1, R25-2 and R25-3 in parallel (Sonnet, Sonnet-small, Haiku; disjoint files except the fixture JSON).
m1–m3 and m9 go with R25-1. m4 goes with R25-2. m5–m8 and m10 form one small Haiku/Sonnet hygiene lane after them. Stop-rule
check for round 26: R25-1(a) and R25-2 are guard gaps that no behavioural backstop covers, and R25-1(b) and R25-3 are live
code. After the R25-1 provenance change and the codec confinement, any new spelling no live code uses is a minor, unless it
goes around the codec or the order-provenance set.

What holds:
- All 65 round-24 probes are caught. Level folders cannot import levelRegistry, handle positions or name other levels.
- `isForwardCompletion` is exact at the last level and has a regression test. Sandbox assembly is typed and unit-tested,
  `world.level` is the one binding, and the 21 `levelPackageOf` sites are down to 6.
- Multi-supplier folds are declared with policy and reason and resolved by symbol. `resumableLevel` is a declared fold, not
  a dodge. `declaredSupplier` requires declared readers.
- Production behaviour is unchanged by the offset (identities at 0). The fingerprint halves and the offset gate are 60/60 per
  the lane evidence.
- No suppressions were added. The inline-rule move keeps every body. No new god files or cycles.
