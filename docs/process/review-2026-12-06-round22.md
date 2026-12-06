# Review round 22 (Opus, read-only, main 1689c8b8, 2026-12-06)

Scope: src (sim, levels, render/presentation grep sweep), tools (level folders, accept, perf, `.mjs` tools), tests/helpers/architecture,
the guard suite, the catalogues (seams.ts incl. packageMembers, sceneReferences.json, crossLevelFields.json), eslint.config.js.
Lanes since round 21: r21-layout (db2c68fb, 3e9535b4, 4d5311a0; merge 952c529c) and r21-guard (60eb0235; merge 1689c8b8). Not
re-reported: guard runtime, L4 outside-wire time, runner slowness, R14-m8, WebM TrackUID, look:capture reference image, the
listed QA/game failures.

Method: `git diff -M 48d7cf40..HEAD` (26 files, no renames) read in full. Both lane reports read. Every R21 site re-checked
by file and line. **Lint probes** (ESLint API `lintText` from /tmp/r22, in-memory text on existing or allow-listed paths;
nothing written to the repo): 63 shapes in src/levels/L9, tools/qa/acceptance/levels/L7 (`.ts`) and L5 (`.mjs`), shared src
(src/sim/progression), shared tools `.ts` and `.mjs`. **Scanner probes** (tsx, /tmp/r22/scan; the in-memory program technique
of packages-and-cycles.test.ts): 8 registry-search shapes against `registrySearchViolations`. **Bundle check:** dist/build
index-BIeackRe.js (built after 1689c8b8). **Tests:** level-no-self-id, sim-seams, packages-and-cycles and
prepare-level-layouts were run four times together (`--maxWorkers=2`). Two runs passed 28/28. Two runs failed 1 and 2 tests
in packages-and-cycles: `Architecture program does not contain …/src/levels/L5/__r21Fixture.ts` (m1). Run alone, packages-and-cycles passes 6/6.

Verdict: **2 MAJOR findings** (R22-1, R22-2) and 8 minor. R21-1 is FIXED at the call site. The scanner part of R21-1 was
implemented as three spellings, and the same class still passes in other spellings (R22-2). R21-2 is PARTLY fixed. Access to the
order APIs is now decided by resolved symbol, but the symbol set is a hand list. It misses `lastLevel()`, which was added in
the same round. Numeric identity is still a shape list, untyped shared tools regressed to fail-open, and live presets in L4, L7
and L8 pass non-adjacent level numbers to shared level-number helpers (R22-1). R21 minors: m1–m8 FIXED; m9 accepted.

## Status of round-21 findings

| # | Status | Evidence on 1689c8b8 |
|---|---|---|
| R21-1 first-wins reduce in prepareLevelLayouts | FIXED | prepareLevelLayouts.ts:14-20. `flatMap` collects every supplier and throws on 0 or more than 1. The layout goes only to `readingLevels` via `{ carry, aftermathLayout }`. Undeclared levels get `{ carry }` |
| R21-1 declare the reader | FIXED | seams.ts:241 `aftermathLayout: { levels: [5], readingLevels: [7], … }`. sim-seams.test.ts:258-276: owners equal `levels`, and type-discovered readers equal `readingLevels` |
| R21-1 positional 3rd parameter / two "aftermath"s | FIXED | layoutGeometryStrategy.ts:16 `prepare(layouts, context: { carry; aftermathLayout? })`. L2/hooks.ts:21 destructures `carry` |
| R21-1 L7 `!` and named error | FIXED | L7/hooks.ts:15-19 throws `No aftermath layout registered`. L7/layout.ts:53,67 both use `AftermathLayout` |
| R21-1 scanner `acc ?? x` | PARTLY | levelSeamSurfaceScanner.ts:239-263 rejects only `acc ?? x`, `acc \|\| x` and `acc !== undefined ? acc : x`. Reversed or truthy ternaries, block guards, `every` and `forEach` capture, and `flatMap(…)[0]` all pass (R22-2) |
| R21-1 content-invariants third lookup | FIXED | content-invariants.test.ts:384 `prepareLevelLayouts('L7', layouts)` |
| R21-2 ban by resolved symbol (level folders) | PARTLY | eslint.config.js:465-475 and 586-597. Named, aliased, namespace-dot and typed dynamic-import uses are flagged (probes). Still pass: `o['levelAt'](5)`, `o[k][4]`, `Reflect.get(o,'levelIds')`, `lastLevel()`, `campaignStartLevel()`, `armedRun(4)`, `rewardedRun(3, 2)`, `rackSize(4)`, `offer(s, 4)`. Untyped `.mjs`: only literal import specifiers are banned, so `import('…/level/' + 'level.ts')` passes |
| R21-2 shared template predicate | FIXED (gaps in R22-1) | eslint.config.js:441 checks every quasi before an expression. Still pass: `` `${'L'}${n}` ``, `` `L` + n ``, `const L = 'L'; L + n` |
| R21-2 `Number(x.slice(1))` by type | PARTLY | isLevelIdString (:381-395) flags `Number`/`parseInt`/`+` of `.slice(1)`/`.substring(1)` on LevelId. Still pass on LevelId: `Number(id.split('L')[1])`, `Number(id.match(/\d+/)![0])`, `id.slice(1) === '4'`. `missionId: string` passes by design (typed `string`) |
| R21-2 constant folding / computed progress | PARTLY | numericConstant (:362-380) folds literals, arithmetic and same-file `const`. Still pass: imported consts, `as const` object members, `lastLevelNumber - 3`, `levelIds[levelIds.length - 4]`, `s[k]` with a const key, `Math.max(s.completedLevels, 4) === 4`, `[4,5].includes(s.completedLevels)`, `switch (s.unlockedLevel) { case 7: }`, `levelNumber(id) === 7` / `> 6` (all in shared src or L9) |
| R21-2 campaign-handover-time `-L${target}` | FIXED | campaign-handover-time.ts:143,146 `${levelAt(target - 1)}-${levelAt(target)}`. Same output string |
| m1 scene JSON specs | FIXED | sim-seams.test.ts:386-394 checks every `qa-lN-*.json` foreign `layout.level` against `sceneReferences` (the only level field in those specs; scan) |
| m2 scene-reference details | FIXED (m7) | eslint.config.js:488, 511-512 and 529 resolve against `import.meta.dirname`. `crop` uses `every`. The generated spec names are checked to exist (sim-seams.test.ts:378-383). Note in seams.ts:19 |
| m3 real level files without types | FIXED | `ignores` removed. `allowDefaultProject` lists only virtual names (eslint.config.js:1320, 1330, 1372) |
| m4 `lastLevel()` / `at(-1)` | FIXED (gap in R22-1) | level.ts:62-64. campaignOrder.ts:28. The `-1` special case is gone. `lastLevel` is missing from both API lists (:356, :472) |
| m5 dead array branch | FIXED | legacyHandover.ts:5 `legacyKey: string` |
| m6 Mission error text | FIXED | Mission.ts:545 |
| m7 L7 `evacueeKeys` | FIXED | L7/saveRecord.ts:32. The check was dropped (option 2 of the fix) |
| m8 test double | FIXED | player.test.ts:380 `snapshot() { return { pickups: [...this.pickups] }; }` |
| m9 `subwayExitViewAnchorId` | ACCEPTED | Unchanged (districts/types.ts:10), as the R21 note allowed |

**Syntax-dodge check (task 1, `git log 48d7cf40..HEAD`).** No file was moved (`--summary` shows no renames). No body was
re-spelled to get past a guard.
- destruction-rollout.fixture.ts and content-invariants.test.ts now call the shared `prepareLevelLayouts` instead of
  their own lookups. That is deduplication with the same result.
- browser-worker.ts:104 `levelIds.length` → `lastLevelNumber` gives the same value. campaign-handover-time gives the same
  file names.
- crossLevelReferences.ts:9-18 (`ruleFilter`, `lintFiles` for real files) runs the same rule on the same text.
- mission-id-lint.test.ts turns off `projectService` for its virtual snippets. The rules it asserts are syntax-only.
- One test-harness choice changes what fixtures mean. level-no-self-id.test.ts:20-25 injects imports and
  `declare const id/x: LevelId` into fixture code before linting. So a fixture that reads `Number(x.slice(1))` is tested as a
  typed LevelId, not as written. This is honest given the type-based rule, but the visible fixture text no longer shows
  what the test checks (m1).

**Orchestrator questions.**
- a) **Does resolved-symbol close the class? No, it still enumerates, now over symbols instead of spellings.**
  - What it closes: *access to the seven named exports in typed files*. Alias, namespace dot, re-export and typed
    `await import()` are flagged.
  - It does not cover:
    1. Computed namespace members (`o['levelAt']`, `o[k]`).
    2. Any other shared function whose parameter or result is a level position: `lastLevel`, added this round and
       absent from both lists; `campaignStartLevel`; `armedRun`/`rewardedRun`/`rackSize`/`offer`, which take a level
       number. Live code uses these (R22-1).
    3. Numeric identity. It is still a list of meeting shapes: comparison with `completedLevels`, the argument of a listed
       API, `.slice(1)`. `levelNumber(id) === 7`, `includes`, `switch`, `Math.max` and imported constants all pass.
    4. Untyped files. Without a program, `isLevelApi` returns false, so shared `.mjs`/`.js` tools lost the name-based checks
       they had on 48d7cf40 (fail-open regression).
  - The class is "a value that denotes a campaign position". It can only be closed by **type**: a branded `LevelNumber`
    plus `LevelId`, with the rule firing wherever a numeric constant meets a `LevelNumber`-typed expression or parameter.
- b) **Is `packageMembers.readingLevels` a real catalogue contract? Yes.** It is enforced at runtime: only declared readers
  receive the layout, and an undeclared reader gets `{ carry }`. A test checks it in both directions: discovered readers
  equal declared readers, and suppliers equal `levels`. A runtime test covers 0 and 2 suppliers. The weakness is that it is
  wired by hand to one member (m6). Reader discovery matches the identifier text `aftermathLayout`, so
  `context['aftermathLayout']` is invisible to the test. The runtime still denies that reader the value, so this is not a bypass.
- c) **Is `prepareLevelLayouts` reading `levelSeams` at runtime the right direction? Yes.** It is the same package
  (sim/level), and seams.ts is pure data with no imports back into sim. The declaration now *is* the dispatch, so it
  cannot drift from the code. The bundle tree-shakes the catalogue to `{packageMembers:{aftermathLayout:{readingLevels:[7]}}}`
  (dist/build/index-BIeackRe.js), so no reasons or tool paths ship. Add one line to seams.ts saying that `readingLevels` is
  runtime-load-bearing.

## Major findings

### R22-1 Level-position identity is still guarded by symbol and shape lists; live presets slip through and untyped tools regressed

**Live code (lint clean).**
- src/levels/L7/preset.ts:7 and src/levels/L8/preset.ts:6 `armedRun(5)`; src/levels/L4/preset.ts:5 `rewardedRun(3, 2)`.
  `rewardedRun(through, axeBefore)` (Campaign.ts:314-321) takes **level numbers**. It applies `autoRewards(levelAt(1..through))`,
  and before level `axeBefore` it picks up the fire axe. L8 therefore encodes "rewards through L5". If L6 or L7 ever gain an
  automatic reward, L7 and L8 presets silently skip it. L4 encodes "the axe is picked up in L2". Both numbers are outside the
  owner ±1 rule documented in src/levels/README.md:3-5, and neither is declared (no `campaignEntries` entry). Probes confirm
  the rule cannot see them: `armedRun(4)` in L9 and `armedRun(3)` in tools/qa/acceptance/levels/L7 pass.

**Guard gaps (probes, all lint clean on 1689c8b8).**
- Level folders: `lastLevel()` (new in 60eb0235, not in the lists at eslint.config.js:356/:472), `campaignStartLevel()`,
  `o['levelAt'](5)`, `o[k][4]`, `Reflect.get(o, 'levelIds')`, `Object.keys(compositions)[3]`, `s[k] > 4` with
  `const k = 'completedLevels'`, `Math.max(s.completedLevels, 4) === 4`, `[4,5].includes(s.completedLevels)`,
  `switch (s.completedLevels) { case 4: }`, `completedLevels > FIVE` (imported const).
- Shared src: `levelNumber(id) === 7`, `levelNumber(id) > 6`, `levelAt(lastLevelNumber - 3)`,
  `levelIds[levelIds.length - 4]`, `levelAt(o.five)`, `Number(id.split('L')[1])` / `.match(/\d+/)` / `id.slice(1) === '4'`
  on a LevelId, `` `${'L'}${n}` ``, `` `L` + n ``, `const L = 'L'; L + n`.
- **Regression, shared `.mjs`/`.js` tools** (tools/qa/quality-switch.mjs path): `levelAt(5)`, `levelIds[4]` and
  `levelIds.at(4)` pass. On 48d7cf40 the name-based checks (`['levelAt','levelPackage'].includes(callee.name) &&
  numeric(arg)`, `levelIds[<literal>]`, `levelIds.at(k)`) flagged them. The new checks need `parserServices.program`, and the
  projectService block (:1328-1331) covers only `tools/**/*.ts`. In level `.mjs` (gen-scenes.mjs path),
  `await import('…/level/' + 'level.ts')` passes because ImportExpression (:593) checks only Literal sources.
- Two copies of the API list (eslint.config.js:356 and :472) and a third in the README (src/levels/README.md:3) drifted
  apart in the same commit that added `lastLevel`.

**Fix (Sonnet; eslint + level.ts types + three presets; 60/60 fingerprints must stay identical):**
1. **Type the concept.** In level.ts, add `type LevelNumber = number & { readonly __level: true }`. `levelNumber()`,
   `lastLevelNumber`, `CampaignSave.completedLevels`/`unlockedLevel` and every shared parameter that means a level position
   (`rewardedRun`, `armedRun`, `rackSize`, `offer`, `levelAt`) use it.
2. **One rule, by type.** Report wherever a numeric constant (folded, including imported consts and `as const` members via
   the checker's literal type) meets a `LevelNumber` operand, argument, `switch` discriminant, `includes`/`indexOf`
   receiver element or `Math.min`/`max` argument. In level folders the owner's ±1 boundary stays allowed. Report any
   expression typed `LevelId` or `LevelPackage` that is produced in a level folder from anything but the owner's own id
   (covers `lastLevel()`, `campaignStartLevel()`, computed namespace members and `Object.keys(levelRecord)[k]`). Keep a single
   API list exported from one place if one is still needed.
3. **Fail closed without types.** Add `tools/**/*.{js,mjs}` to the projectService block (`allowJs`), or have the rule report
   "no type information" when `program` is missing in any file it covers. A non-literal `import()` of anything under
   src/sim/level is reported.
4. **Presets.** Replace `armedRun(5)` (L7, L8) and `rewardedRun(3, 2)` (L4) with owner-relative building blocks
   (`armedRunBefore(ownId)`, rewards of every level before the owner). Move the axe pickup level into L2's campaign data (for
   example `campaign.optionalPickup`), folded by `rewardedRun`. If a level really skips the rewards of its predecessor, declare
   it in `campaignEntries`.
5. Add a fixture for every probe above in src/levels, a tools level folder (`.ts` and `.mjs`), src/sim, tools (`.ts` and
   `.mjs`) and tests/helpers. Update README.md:3 to "level-position APIs and LevelNumber values".

**Lane:** R22-1 (eslint + level.ts/Campaign.ts types + L4/L7/L8 presets). Fingerprints 60/60. Merge separately from R22-2.

### R22-2 The registry scanner still recognises first-match searches by spelling

**Probes (in-memory program, `registrySearchViolations`):** flagged only `reduce((acc, item) => acc ?? item.x)`. Passing:
- `reduce((acc, item) => acc === undefined ? item.x : acc)` (the most natural ternary), `reduce((acc, item) => acc ? acc : item.x)`;
- `reduce((acc, item) => { if (acc) return acc; return item.x; })`;
- `reduce((acc, item) => item.x && !acc ? item.x : acc)`;
- `every(item => { if (item.x) { f = item.x; return false; } return true; })` (`every` is in the allowed list at :216 and *is*
  an early exit);
- `forEach(item => { f ??= item.x; })`;
- `flatMap(item => item.x ? [item.x] : [])[0]`, the first half of prepareLevelLayouts without its length check.
Also: Campaign.ts is excluded from the scan entirely (:204), and tools/tests/helpers are not scanned.
levelSeamSurfaceScanner.ts:239-263 implements exactly the three spellings the R21 fix listed. That is the same pattern as R21-2:
the fix's examples became the guard.

The class is semantic: "shared code selects one package's member". No syntax list over `reduce`, `every` and `forEach` bodies
can close it.

**Fix (Sonnet; levelRegistry + scanner + fixtures, no sim behaviour change):**
1. Add one resolver in levelRegistry.ts, `declaredSupplier(member, reader: LevelId)`. It reads `levelSeams.packageMembers[member]`,
   collects every supplier, throws on any count other than 1 and returns `undefined` for an undeclared reader.
   prepareLevelLayouts calls it, and any future single-supplier member reuses it (m6).
2. Scanner by **resolved symbol**: in shared code, any property access whose symbol is a `LevelPackage` member declared in
   `packageMembers` with `readingLevels` is a violation outside `declaredSupplier`. That covers any iteration shape. Drop the
   `every` allowance (or keep it only when the callback has no assignment to an outer binding), and drop the Campaign.ts
   exclusion or list why.
3. Add a fixture for each probe above.

**Lane:** R22-2 (scanner + levelRegistry). It can run in parallel with R22-1 (different files), but merge them one after the
other.

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| m1 | Guard test writes temp files into src and races the architecture graph | level-no-self-id.test.ts:16-28 writes and deletes `src/levels/LN/__r21Fixture.ts`. packages-and-cycles reads the file list and then fails on the vanished file: 2 of 4 combined runs here. A killed run leaves the file in src. The harness also rewrites fixture text (:20-25) | Lint against an in-memory project service, or a fixture root excluded from the architecture program (e.g. tests/fixtures/lint-sandbox with its own tsconfig). Show the injected declarations in the fixture text |
| m2 | README out of date | src/levels/README.md:3 lists banned *imports* without `lastLevel`/`lastLevelNumber`. :13 places `aftermathLayout.ts` under content/districts/fairhaven, read by "L4, L5 and L7"; it is src/levels/L5/aftermathLayout.ts, supplied through `packageMembers.aftermathLayout` and read only by L7 | Rewrite both sentences from seams.ts |
| m3 | Level count hard-coded in tests outside the rule's scope | tests/nightly/campaign.test.ts:20, content-invariants.test.ts:372 (`n <= 10` + `` `L${n}` ``), tests/qa/invariants/contract.test.ts:489, sim-seams.test.ts:39 (`level <= 10`) | Use `levelIds` / `lastLevelNumber`, and extend `no-shared-numeric-level-identity` to `tests/**` minus fixtures |
| m4 | Duplicate missing-supplier check | L7/hooks.ts:16-17 repeats the throw that prepareLevelLayouts.ts:17 already makes, and uses `context?.` on a required parameter | Keep the shared throw. L7 reads `context.aftermathLayout`, typed through a reader context, or keep one guard |
| m5 | `readingLevels` is a one-member contract | prepareLevelLayouts.ts:14 and sim-seams.test.ts:264-276 name `aftermathLayout` and the strategy file path. Other `packageMembers` entries have no reader field | Take the generic `declaredSupplier` (R22-2), and have the test iterate every member that declares `readingLevels` |
| m6 | Scene generator run by regex surgery | sim-seams.test.ts:379-381 strips one exact `import { writeFileSync } from 'node:fs';` line and evaluates the rest in a vm. Any other import or a reformatted line throws instead of reporting | Export a pure `scenes()` list from gen-scenes.mjs and import it in the test |
| m7 | seams.ts is now runtime-load-bearing without saying so | prepareLevelLayouts.ts:5,14 is the first runtime reader of `levelSeams` (bundle keeps `readingLevels:[7]`). The header still describes a guard catalogue | One header line: `readingLevels` drives preparation at runtime |
| m8 | Type-based `Number()` check accepts untyped mission ids | `Number(missionId.slice(1))` with `missionId: string` passes (by type). This is acceptable only while `MissionDef.id` reads stay typed | Covered by R22-1 step 1 (`LevelId` on every level-id parameter). No separate lane |

## Summary

MAJOR: **2**.
- **R22-1.** The resolved-symbol ban closes access to seven named exports in typed files, but the class "a value that
  denotes a campaign position" is still a symbol list plus shape list. `lastLevel()` (added in the same commit) and every
  level-number helper are outside the list. L4/L7/L8 presets pass non-adjacent level numbers (`armedRun(5)`,
  `rewardedRun(3, 2)`). `levelNumber(id) === 7`, `includes`, `switch` and imported constants pass. Shared `.mjs` tools
  regressed to fail-open. Fix by a branded `LevelNumber` type and owner-relative presets, and fail closed without types.
- **R22-2.** The registry scanner rejects the three `reduce` spellings named in R21 and accepts the reversed ternary, block
  guards, `every`/`forEach` capture and `flatMap()[0]`. Fix with one `declaredSupplier` resolver, and a scanner that flags
  any read of a declared single-supplier member outside it.
Minor: 8.

Suggested order: R22-1 (Sonnet, eslint + types + presets, 60/60 fingerprints) and R22-2 (Sonnet, scanner + levelRegistry),
merged one after the other. m2/m3/m8 go with R22-1. m4/m5/m7 go with R22-2. m1/m6 (test harness) go with whichever lane
lands first, and m1 should land first because it makes the gate flaky.

What holds:
- R21-1 is fixed where it mattered. There is one honest fold, exactly-one-supplier errors, delivery only to declared
  readers, a named-context signature, a runtime test and a type-discovered reader test. The catalogue drives the dispatch.
- R21-2 moved the level-folder ban from import spelling to resolved declarations (alias, namespace and typed dynamic import
  are caught). The template rule now checks every quasi, and the live `-L${target}` is gone.
- All R21 minors are fixed or accepted. Scene JSON specs are checked against the catalogue, and scene-file matching no
  longer depends on cwd.
- No moves and no syntax dodges in 48d7cf40..HEAD. The guard tests pass 28/28 when run alone. Both lanes report 60/60
  fingerprints identical.
