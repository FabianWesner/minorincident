# Review round 21 (Opus, read-only, main bb714d7d, 2026-12-06)

Scope: src (sim, ui, game, content, levels), tools (level folders, campaignOrder, perf/qa/playtest tools touched this
round), tests/helpers/architecture, the guard suite, the catalogues (seams.ts + crossLevelFields.json +
sceneReferences.json, runtimeFieldSeams.ts), eslint.config.js. Lanes since round 20: r20-guard (dbd3543c, merge bb714d7d),
r20-progression (a78255ff, merge 928b8414). Not re-reported: guard runtime, L4 outside-wire time, runner slowness,
R14-m8, WebM TrackUID, look:capture reference image, the listed QA/game failures.

Method: `git diff -M 0ba1fed6..HEAD` (64 files) read in full. Every R20 site re-checked by file and line. Moved or
re-spelled bodies compared with their source (task 1), including the registry scanner each change had to pass. Both lane
reports read. `npx vitest run` of level-no-self-id, sim-seams and packages-and-cycles on bb714d7d: **3 files, 21/21
green**. **Lint probes** (ESLint API `lintText` from /tmp/r21, nothing written to the repo): 74 shapes in src/levels/L7,
tools/qa/acceptance/levels/L7, src/sim and tools/qa/accept. Results are below. **Runtime probe** (tsx, /tmp/r21):
`migrate()` of a legacy top-level `handedOverSurvivors` at completedLevels 6/7/8 gives `arrivingGroup.from` L6/L7/L8 and
drops the key. A current `arrivingGroup` plus a stale `l7EscapedSurvivors` keeps the current group and drops the stale key.
Spec scan: `specs/scenes/qa-l*.json` with a foreign `layout.level` matches only the four declared L5→L4 pairs.

Verdict: **2 MAJOR findings** (R21-1, R21-2) and 9 minor. Round 20: R20-1 FIXED (gaps m1, m2). R20-2 PARTLY. The
import ban and the wider rule scope landed, but the class is still closed shape by shape, and one shape was narrowed back
open (R21-2). All 12 R20 minors are FIXED. One change was re-spelled to pass a guard: the L7 aftermath lookup moved into
shared code as a first-wins `reduce` (R21-1).

## Status of round-20 findings

| # | Status | Evidence on bb714d7d |
|---|---|---|
| R20-1 `qa-l5-pair` literal exemption | FIXED | Gone. `out()` passes only when the file is listed in a `sceneReferences` entry and every id in the template is the owner or a declared `reads` level (eslint.config.js:414-420) |
| R20-1 generic `crop` pass | FIXED | Gone. `crop('<foreign>')` passes only in a declared file for the declared level (eslint.config.js:437-440, 455-457). Probe: `{ layout: crop('L4', at, r) }` and `` out(`qa-l5-pair-${key}-l4`) `` in L9 (src and tools) are flagged, also as fixtures (level-no-self-id.test.ts:179-182) |
| R20-1 declaration + test | FIXED (gaps m1, m2) | src/sim/level/sceneReferences.json (one entry, L5 reads L4, owner file, reason), imported into `levelSeams` (seams.ts:19). sim-seams.test.ts:105-119 checks the reason, the owner file and a `crop('L4'` in it |
| R20-2 level-folder offsets | PARTLY | `ImportSpecifier` ban on `levelAt/levelIds/levelNumber/nextLevel/levelPackage(s)` (eslint.config.js:1290-1307). All R20 probes are flagged. Namespace and dynamic-import member access still pass (R21-2) |
| R20-2 shared rule scope | FIXED | Rule runs on `tools/**` and `tests/helpers/**` (eslint.config.js:1236-1241) and in level folders |
| R20-2 shared rule shapes | PARTLY | New: `` `L${n}` `` (quasi exactly `L`), aliased `completedLevels` (scope lookup), `parseInt`, unary `+`, `levelIds.at(k)`, `indexOf ± k`, `nextLevel(nextLevel())`. `Number(x.slice(1))` was **narrowed** to the names `id/levelId/x/.level` (eslint.config.js:366, 369, 378). On 0ba1fed6 it flagged any receiver (R21-2) |
| R20-2 `length: 10` copies | FIXED | All eight replaced by `levelIds` / `levelIds.map` / `levelIds.flatMap`; both `n <= 10` loops use `levelIds.slice(1)` (make-checkpoint.ts, r28-pack-compat.ts). Grep finds none left in shared code |
| m1 fold guard + shared key | FIXED | legacyHandover.ts:11 `raw.arrivingGroup === undefined`; `foldSharedLegacyHandover` (:23-29) folds `handedOverSurvivors` from `levelAt(completedLevels)`, with no bound, after the level codecs (Save.ts:271-275). Runtime probe above; tests in save-progression |
| m2 arsenal port | FIXED | edgeFixtures.ts:97,145,259 use `progression!.arsenal.apply`; Mission.ts:545 throws; L8Gate.ts:28 has no `?.`; `ProgressionSystem.snapshot()` (types.ts:368, apply.ts:52-58) replaces the hand copy (SimWorld.ts:712) |
| m3 accessor name/comments | FIXED | `arrivingSurvivors` (Campaign.ts:340-344, all callers); level.ts:310 comment |
| m4 `from` doc | FIXED | Campaign.ts:55 |
| m5 start-level copies | FIXED | `campaignStartLevel()` (Campaign.ts:102); Game, GameUI ×3, LevelTransition, main ×2 |
| m6 no-op/order | FIXED | v3 no-op deleted; level codecs run before the resume fallback (Save.ts:271-274). No codec reads `levelResume` (grep) |
| m7 TS program | FIXED (m6) | `campaignRecordAt(context, …)` uses `parserServices.program` (eslint.config.js:13-18); `projectService` for level folders (:1281-1284) |
| m8 D-SUBWAY.ts | FIXED | File deleted; districts/types.ts:10 |
| m9 L7 codec stripping | FIXED (m7) | L7/saveRecord.ts:13-25 extracts only the companion |
| m10 orphans | FIXED | The three L7-carried-save files are gone from docs/reports/fix51-r10c |
| m11 in-level numbers | FIXED (bypass in R21-2) | Owner ±1 allowed, others flagged (eslint.config.js:384-387); documented in src/levels/README.md:3-5 |
| m12 key/member | FIXED | crossLevelFields.json:76 `CampaignWorldRecords.L1`; test sim-seams.test.ts:35 |

**Syntax-dodge check (task 1, `git log 0ba1fed6..HEAD`).** No file moved into or out of a guard's reach. D-SUBWAY's one
line moved verbatim. The L7 save codec lost only the stripping that the shared fold already does (m9, intended). The tool
edits are honest: `levels.includes` → `.some` and `indexOf` → `findIndex` in play.ts/ab.ts are readonly-`LevelId[]`
typing changes with the same behaviour. Two changes were shaped by a guard rather than by the design:
1. **L7 layout lookup.** L7 can no longer import `levelPackages`. The scan `levelPackages().find(level =>
   level.aftermathLayout)?.aftermathLayout` with a `throw` moved into shared `prepareLevelLayouts` as
   `levelPackages().reduce((found, candidate) => found ?? candidate.aftermathLayout, undefined)`, and L7 now uses
   `aftermathLayout!`. In shared src, `registrySearchViolations` (levelSeamSurfaceScanner.ts:161-230) rejects `.find`
   ("early exits are forbidden") and accepts `reduce`. A `found ?? candidate` reduce is a `.find` spelled to pass. The lane
   report says so: "the architecture scan now sees a complete registry fold". The body is not identical: the named
   `throw` is gone. This is **R21-1**.
2. **`Number(x.slice(1))`.** The rule now runs on tools level folders, so it would have flagged honest code
   (trapped-glass.ts:119 `Number(s.id.slice(1))`, a glass-actor index). The rule was narrowed to a receiver-name list
   instead of being made type-aware. That reopened `Number(missionId.slice(1))` and `Number(mission.def.id.slice(1))` in
   shared src (probe), which the rule flagged on 0ba1fed6. The guard was fixed in the wrong direction (part of **R21-2**).

**Orchestrator questions.**
- a) `prepareLevelLayouts` passing the first registered `aftermathLayout` to every geometry hook is **not a declared
  neutral seam**. It is a hidden L5→L7 dependency (R21-1). `packageMembers.aftermathLayout` (seams.ts:240) declares only
  the supplier (L5). No catalogue says L7 reads it. All ten levels receive it through a generic `@levelStrategy`
  signature. L7 asserts it non-null, so without L5 registered it fails with a bare TypeError. The old code did the same
  thing undeclared in L7. Now it is undeclared in shared code and disguised as a full fold.
- b) `sceneReferences.json` is **a real seam catalogue, not an allowlist under a new name**. Each entry names the owner
  level, the levels it reads, the owner file and a reason. The rule accepts a foreign id only in that file, only in
  `crop()`/`out()`, and only for the declared `reads`. The test checks that the declaration is backed by code. Gaps:
  JSON scene specs are not checked (m1), and file matching depends on cwd and other details (m2).

## Major findings

### R21-1 A first-wins registry `reduce` in shared preparation hides L7's dependency on L5's aftermath layout

**Live code.**
- src/sim/level/prepareLevelLayouts.ts:13-14: `levelPackages().reduce<AftermathLayout | undefined>((found, candidate) =>
  found ?? candidate.aftermathLayout, undefined)`. The first package with the member is passed to **every** level's
  `geometry.prepare`. This is a `.find`. The registry scanner forbids `.find` in shared src (levelSeamSurfaceScanner.ts:161,
  "early exits are forbidden") and accepts this spelling (`reduce` is in the allowed list, :216). This is a syntax dodge
  under the R14/R18 lessons. The scanner also cannot tell a real fold from a first-match one.
- src/sim/district/layoutGeometryStrategy.ts:8-16: the generic `LayoutGeometryStrategy.prepare` now carries one level's
  concept as a third parameter (`aftermathLayout?: AftermathLayout`), next to an unrelated `carry: LevelCarryIn['aftermath']`.
  The signature has two "aftermath"s with different meanings.
- src/levels/L7/hooks.ts:15 `levelSevenLayouts(layouts, aftermathLayout!)`. The old named error
  (`'No aftermath layout registered'`) is gone. L7/layout.ts:52 and :66 type the same thing two ways (`AftermathLayout` via
  an inline import vs `LevelPackage['aftermathLayout']`).
- Nothing declares the reader: seams.ts:240 `packageMembers.aftermathLayout: { levels: [5] }`, and no crossLevelFields,
  campaignEntries or sceneReferences entry names L7. A third copy of the lookup sits in
  tests/nightly/content-invariants.test.ts:373 (`levelPackages().find(…)`).

An agent reading `prepareLevelLayouts` sees a neutral registry fold. In fact L7 reaches L5's layout code, and a second
package declaring `aftermathLayout` would be silently ignored.

**Fix (Sonnet; sim types + seams + scanner + one test, fingerprints 60/60 must stay identical):**
1. Declare the reader. Extend the `packageMembers.aftermathLayout` seam with `readingLevels: [7]` (same shape as
   crossLevelFields), and have sim-seams check it: the supplier set equals `levels`, and every hook that uses the
   parameter belongs to a declared reader.
2. Shared resolution as an honest fold: `const suppliers = levelPackages().flatMap(p => p.aftermathLayout ?
   [p.aftermathLayout] : [])`. Throw on more than one. Pass it only to a declared reader, through a named field on the
   preparation context (e.g. `prepare(layouts, { carry, priorDistrict })`), not a positional third parameter given to all
   ten levels. L7 throws a named error when it is missing, with no `!`.
3. Scanner: in `registrySearchViolations`, treat a `reduce` whose callback returns `acc ?? x` / `acc || x` /
   `acc !== undefined ? acc : x` as an early exit, and add a fixture.
4. content-invariants uses `prepareLevelLayouts('L7', …)` instead of its own lookup. Type `l7Retire` with
   `AftermathLayout`.

**Lane:** R21-1 (sim + scanner). It can run in parallel with R21-2 (eslint only).

### R21-2 The level-index ban and the shared numeric rule are still shape lists, one is narrowed back open, and a live construction slipped through

**Probes (all lint clean on bb714d7d).**
- Level folders (src/levels/L7 and tools/qa/acceptance/levels/L7): `import * as order from '../../sim/level/level';
  order.levelAt(5)` and `order.levelIds[5]`; `(await import('../../sim/level/level')).levelIds[4]`; `import * as reg from
  '../registry'; Object.values(reg.levelPackages)[4]`; `lastLevelNumber - 3`; `const { completedLevels: c } = save; c < 4`;
  `save['completedLevels'] > 9`; `save.completedLevels + 3 === 9`; `const FIVE = 5; … === FIVE`. The R20-2 fix banned
  the *named import*, not the *use*. A namespace import is an ordinary, realistic spelling.
- Shared src and tools: `Number(missionId.slice(1))` and `Number(mission.def.id.slice(1))` (flagged on 0ba1fed6, open
  again after the name-list narrowing at eslint.config.js:366/369/378); `` `src/levels/L${n}/hooks.ts` `` and any
  template whose `L` is not the whole first quasi (the rule tests `quasis[0] === 'L'` only, :380); `'L'.concat(n)`,
  `['L', n].join('')` (closed in level folders, not in shared); `levelAt(5 + 1)`, `levelAt(SIX)`, `levelIds.slice(5)[0]`,
  `levelPackages()[5]`; destructured and computed `completedLevels`.
- **Live instance:** tools/perf/campaign-handover-time.ts:143 and :146,
  `` `${levelAt(target - 1)}-L${target}.cpuprofile` `` / `.jpg`. The lane rewrote the half of the template the rule
  flagged (`L${target - 1}`) and left `-L${target}` in the same template, because the rule does not see it.

The intent of R20-2 was to close the class. Agents now learn that `import *` or a `-L${…}` prefix is the way through.

**Fix (Sonnet; eslint + fixtures, no sim change):**
1. Level folders: ban by **resolved symbol**, not by import spelling. The member check already has `parserServices.program`,
   so report any Identifier or member access that resolves to `levelAt/levelIds/levelNumber/nextLevel/lastLevelNumber/
   levelPackage(s)` (level.ts, levelRegistry.ts, src/levels/registry.ts). For .mjs files without type information, also
   ban `import *` and dynamic `import()` of those three modules.
2. Shared template rule: flag every template where a quasi **ends** in `(^|[^A-Za-z0-9])[lL]` followed by an expression.
   That is the predicate the level-folder rule already uses (eslint.config.js:521). Add `.concat`/`.join` of a bare `'L'`,
   same as level folders.
3. `Number`/`parseInt`/unary `+` of `.slice(1)|.substring(1)|.replace`: decide by the receiver's **type** (`LevelId`, or a
   string flowing from `MissionDef.id`/`.level`) instead of its name. That keeps trapped-glass.ts:119 honest and closes
   `missionId`.
4. Numeric comparisons and `levelAt` arguments: constant-fold (literal, literal arithmetic, `const` with a numeric
   initialiser), and read `completedLevels`/`unlockedLevel` from a computed key or an ObjectPattern too.
5. Fix campaign-handover-time.ts:143/146 to `` `${levelAt(target - 1)}-${levelAt(target)}` ``. Add a fixture for every
   probe above in src/levels, a tools level folder, src/sim, tools and tests/helpers.

**Lane:** R21-2 (eslint + fixtures + one tool line). Merge it after R21-1 or before, never both in one merge.

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| m1 | Scene JSON specs are outside the scene-reference check | Only generator JS is linted. A hand-written `specs/scenes/qa-l9-*.json` with `layout.level: 'L3'` passes. Today only the four declared L5→L4 pairs exist (scan) | sim-seams: every `specs/scenes/qa-lN-*.json` whose `layout.level` is not LN must match a declared `reads` of `LN` |
| m2 | Scene-reference matching details | The file match uses `path.relative(process.cwd(), file)` (eslint.config.js:415, 439, 457), so editor or other-cwd runs false-flag. `crop` uses `reads.some(...)` (`crop('L4-L9')` passes in the declared file) while `out()` uses `every`. The test checks only `crop('L4'`, not that the `out()` names match the spec files. A tools-only catalogue lives in src/sim/level, and sim-seams skips it in the discovery loop (:21) | Resolve against `import.meta.dirname`; use `every` for crop; test that the generated spec names exist; one-line note in seams.ts on why a tool reference lives there |
| m3 | Real level files excluded from type information | `ignores: ['src/levels/*/probe.ts', 'src/levels/*/*Fixture.ts', 'tools/qa/acceptance/levels/*/probe.ts']` (eslint.config.js:1282) exists for the virtual test paths but also matches ~10 real `probe.ts` and the `performanceFixture.ts` files. The member check fails closed there (no program), so this is not a bypass, but declared hand-overs in those files would be false-flagged | Have the tests lint real temp files under a fixture dir, or use `allowDefaultProject` for the virtual names only |
| m4 | `levelIds.at(-1)` exemption and duplicated "last level" | The rule special-cases `-1` (eslint.config.js:359); campaignOrder.ts `progressedSeed` uses it; `lastLevelNumber` already exists, and browser-worker.ts:104 uses `levelIds.length` | Export `lastLevel()` once from level.ts and drop the `-1` special case |
| m5 | `foldLegacyHandover` keeps a dead array branch | legacyHandover.ts:5,10: `string \| readonly string[]`, but all three callers pass one string | Take `legacyKey: string` |
| m6 | Mission error text is wrong | Mission.ts:545 says "needs campaign progression and combat" but checks only progression | Fix the text, or check combat too |
| m7 | L7 validator rejects a field the codec never strips | L7/saveRecord.ts:32 rejects `results.L7.evacueeKeys`. Neither the old nor the new codec deletes it. It could only be stored between 6ffaa343 and 6c96ee39 (12-05, dev-only; PROD 07d0fe8d stored `survivors` keys, which the fold strips) | Strip `evacueeKeys` in the L7 codec, or drop it from the validator since `missionStats` never stores it |
| m8 | Test double does not project | player.test.ts:380 `snapshot: () => ({ pickups: ['bat', 'medkit'] })` returns a constant and ignores later `pickups` changes | `snapshot() { return { pickups: [...this.pickups] }; }` |
| m9 | `subwayExitViewAnchorId` is a value in a types module | districts/types.ts:10 sits next to the district-id consts, which are also values, so it is consistent, but the anchor is not a district id | Accept, or move the anchor and the id consts to districts/ids.ts at the next district touch |

## Summary

MAJOR: **2**.
- **R21-1.** `prepareLevelLayouts` re-spells the forbidden `levelPackages().find` as a first-wins `reduce` to pass the
  registry scanner. It hands L5's aftermath layout to every level through a generic strategy parameter. L7 consumes it
  with `!`, and no catalogue declares L7 as a reader. Declare the reader, resolve exactly one supplier with a real fold,
  pass it only to declared readers, and teach the scanner that `acc ?? x` is an early exit.
- **R21-2.** The level-index ban matches import spelling (namespace or dynamic import passes). The shared rule still lists
  shapes (`-L${n}`, `.concat`, constant-folded arguments, destructured `completedLevels`). The `Number(x.slice(1))` check
  was narrowed to a name list and reopened `missionId`. A live `-L${target}` survives in campaign-handover-time.ts. Ban
  by resolved symbol, use the level-folder template predicate, and decide by type.
Minor: 9.

Suggested order: R21-1 (Sonnet, sim + scanner, 60/60 fingerprints) and R21-2 (Sonnet, eslint + fixtures), merged one
after the other. m1/m2/m3/m4 go with R21-2, m5/m6/m7/m8 with R21-1, and m9 can wait.

What holds:
- R20-1 is fixed at the root: no literal or generic exemptions, one declared scene reference that the rule reads as data,
  and the L9 probes are rejected as fixtures.
- Progression is clean. One fold per level key plus one shared fold, both guarded by `arrivingGroup === undefined`; level
  codecs run before the resume fallback; the arsenal port is used everywhere and throws when missing; the snapshot has one
  owner; one `campaignStartLevel()`; honest names and comments.
- The level list has one owner. Every `length: 10` and `n <= 10` copy in shared tools and helpers now derives from
  `levelIds`.
- eslint reuses the typescript-eslint program. The orphaned carried-save artifacts are deleted. The crossLevelFields keys
  match their members, with a test.
- 21/21 on the three guard files re-run here. Both lanes report 60/60 fingerprints identical.
