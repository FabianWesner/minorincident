# Review round 26 (Opus, read-only, main cd0793b7, 2026-12-07)

Scope: src (sim/level, sim/progression, data, levels, render/audio call sites), tools (lint/level, sim-runner, qa, playtest,
perf, atmosphere), tests/helpers/architecture, tests/shared/architecture, vitest.config.ts. Lanes since round 25:
r25-registry (764d11f6, merge 2fa8dcb6), r25-positions (d100be4c, 104d37aa, 108ec1ae, merge 999969d8), r25-upgrades
(bd3d1497, d75dc6e6) with the orchestrator rework c756c65b (merge cd0793b7), and orchestrator commits 4b669e89 and 71953e70.
Not re-reported: the known minors and QA/game failures listed in the brief.

Method: `git diff -M f06d5741..HEAD` (51 files) read in full for src, tools, guards and tests. All three lane reports were
read. **Lint probes** used the round-24/25 harness (ESLint `lintText` with an in-memory TypeScript program per case, files in
the scratchpad only). 84 new cases ran in shared sim, render and tools `.ts`, the round-25 must-pass list cases were re-run, and
so were the round-25 array cases. **Scanner probes** ran `registrySearchViolations` on in-memory programs (16 shapes).
**Move/dodge check**: `git log`/`git diff f06d5741..HEAD` for renames, suppressions and rewritten call sites. `git diff
f06d5741^ HEAD` on the two restored files. Rationale comments were compared between the pre-move eslint.config.js (38723b1e^)
and tools/lint/level. **Offset check**: every exported conversion and every reader of `LEVEL_POSITION_OFFSET` was traced. One
architecture file was timed locally (runtime-field-owners, 14.0 s wall on the Mac under load 5). Builds, fingerprints, the
offset gate and the full suite were not run (a gate was running on main).

Verdict: **3 MAJOR findings** (R26-1, R26-2, R26-3) and 12 minor. R25-3 is fixed cleanly; c756c65b is sound on its own
merits. The R25-1 over-reach is gone: the two dodges were restored byte for byte, and the must-pass list cases pass. The
codec closed the write exit. The offset mechanism is **not yet contained**, though. The stored-to-runtime **decoder**
`readLevelNumber` is still public in level.ts. It is re-exported as `declaredLevel` and imported in 12 files as
`declaredLevel as readLevelNumber`. Any non-literal argument to it beats both lint and the offset gate (R26-1). The registry
scanner closed the six R25-2 shapes, but an early `return` in the very same `levelIds` + `levelPackage(id)` loop still passes,
and so do destructuring, `pop`/`shift` and a helper call (R26-2). One test was re-spelled only to pass the callback-index
rule (R26-3).

## Status of round-25 findings

| # | Status | Evidence on cd0793b7 |
|---|---|---|
| R25-1.1 codec + closed importers | PARTLY | Write side FIXED: levelNumberCodec.ts. Importers are limited to Save.ts and apply.ts (sharedNumericIdentity.js:16, 207-213, 277-282, which cover named, namespace, dynamic and re-export imports), and the four R25 probes are fixtures (level-no-self-id.test.ts:583-609). Read side OPEN: level.ts:90 `readLevelNumber` and levelRegistry.ts:51 `declaredLevel` are public stored→runtime decoders outside the codec (R26-1) |
| R25-1.2 order provenance | PARTLY | `ordered()` follows copies, spreads and casts (sharedNumericIdentity.js:29-44). Indexes from any callback (:221-225), `ArrayPattern` (:263-265), `keys()`, `.call/.apply` and `at` are caught, and the four R25 array probes are caught. Still passing: push copy, `[...new Set(levelIds)]`, `Object.entries(levelIds)` keys, and outer counters in `for…of`/`forEach` (R26-1) |
| R25-1.3 compile-time Omit | FIXED | level.ts:48-50 `CampaignOrder<T> = Omit<T, 'indexOf'\|'findIndex'\|'lastIndexOf'\|'slice'>`; probes `levelIds.indexOf`/`slice` give tsc 2339 |
| R25-1.4 revert dodges | FIXED | `git diff f06d5741^ HEAD -- tools/playtest/play.ts tests/qa/invariants/rendering/scene-lab.spec.ts` is empty; both lint clean |
| R25-1.5 fixtures incl. must-pass | FIXED | level-no-self-id.test.ts. The R25 must-pass cases (selection `length`, `levels[0]`, label, summary) pass in tools/ and tests/qa (only literal `'L1'` is flagged, by no-level-id-literal) |
| R25-2 registry scanner | PARTLY | levelSeamSurfaceScanner.ts resolves `levelPackages`/`levelPackage`/`levelPackageOf` by symbol (:299-308), catches outer writes and mutators (:248-280) and held map/filter results (:400-420). There are 12 new must-fail fixtures (packages-and-cycles.test.ts:146-172). Still passing: early return in a `levelIds` loop, destructuring, `pop`/`shift`, a helper call, a generator (R26-2) |
| R25-3 `'level.L3'` | FIXED | upgrades.ts:28-29/84 neutral `family-unlock.<family>`; L3/index.ts:108 `unlocksUpgradeFamilies: ['vehicle']`; seams.ts:247 declared fold, :294 member owner; Campaign.ts:151-159; tests/engine/upgrade-prerequisites.test.ts (before/after, `'level.L10'` rejected). Typing caveat in m3 |
| m1 offset gate self-test + gate | FIXED (caveat m11) | fingerprint.ts:45-47 asserts `levelNumber(firstLevel()) === 1 + offset`; gate/run.ts:117-122 runs `verify:level-position-offset` |
| m2 `infectionCleared.level` | FIXED | levelNumberCodec.ts:37-39 (write) and :54-55 (read); save-progression.test.ts:45-53 |
| m3 `format` flag | FIXED | campaignBoundary.ts has no flag; Save.ts:271 `runtimeCampaign` runs before every level-record migration |
| m4 fold exemption / file name | FIXED | `declaredFoldCall` exempts the single registry call of the declared function (:310-336); `continuityLaterSetPiece` declared (seams.ts:242); file test gone |
| m5 reader declarations | FIXED (caveat m7) | one key; only `finaleContribution`/`aftermathLayout` declare readers; credits read `finaleReader` (Campaign.ts:401) |
| m6 `sandboxMissionId` | PARTLY | c756c65b removed the lane's throw; core/ids.ts:4 still brands any string. The new test (sandbox-assembly.test.ts:34-39) covers only src/content/compositions, not debug/scenarios/performance.ts:88, scenelab/spec.ts:828 or missions |
| m7 `armed` flag | FIXED | Campaign.ts:330-359; test campaign-preceding-entry.test.ts:16-21 |
| m8 lint helpers | FIXED (caveat m6) | `ownerLevel` and `constant()` read registered ids (levelTypes.js:6-9, 31-35); local `parts`/`levelId` copies removed |
| m9 stateHash | FIXED | stateHash.ts knows no save fields; the snapshot converts at its owner (apply.ts:56) |
| m10 lost rationale | PARTLY | Only the no-self-id comment was restored (inlineRules.js:218-220). Three are still missing: mission-state/checkpoint names → world flag, declared-name identity (`l6GateIsCurrent`), district ids and level-keyed objects |

**Move/dodge check (`git log b17fe2e8..HEAD`).** No renames and no `eslint-disable`/`@ts-*` were added. `storedCampaign`
moved from Save.ts into the codec and was extended by the `infectionCleared` field (a stated change, an identity at offset 0).
An intermediate `onlySupplier(values) { return values[0]! }` wrapper (d100be4c) was removed again in 104d37aa. The restored
files are byte-identical. **One dodge survived (R26-3).** levelPolicyImplementations.ts:234-238 replaced the computed
`level${i + 1}Hooks` name with `endsWith('Hooks')`. That is the honest direction: it uses the root's own id, not a number, but
it is looser (m12). prepare-level-layouts.test.ts:14 replaced `index < count` with explicit fixture ids, which is
equivalent for the counts used and is legitimate fixture data. The Save.ts `raw as unknown as CampaignSave` at :323 (the
orchestrator's question) is **not new**: it dates from the squashed snapshot, and the diff only swaps the decoder on the same
line. Positions there are now already runtime, because `runtimeCampaign` runs at :271, so the line is more correct than
before. It remains an unvalidated cast into the declared `resumableLevel` fold, which is acceptable inside `migrate`.

**c756c65b on its own merits.** It is correct and simpler than the lane version. Data names no level or family, L3 declares
the family, and `upgradeFamilyUnlocked` is a declared fold with policy and reason. `boundaryOf({completedLevels})` with no
`unlockedLevel` returns `'before'` at the predecessor, as the test checks. The pending-level semantics match the old
`(pending?.level ?? completedLevels) >= n`. Weak points: `string` typing (m3), and the revert of the m6 throw without
covering the other `sandboxMissionId` callers (m6 PARTLY).

**Orchestrator notes.**
1. **Offset containment: no.** The write half is closed. The read half has three public names for one concept:
   `readLevelNumber` (level.ts:90), `declaredLevel` (levelRegistry.ts:51) and `readStoredLevelNumber` (codec:24). There are
   two implementations: level.ts uses `Number(value)` + `levelIds.find`, so `'5'` and `true` decode (`true` → L1), while the
   codec range-checks integers. There are two env reads of `LEVEL_POSITION_OFFSET` (level.ts:55, codec:61-63). The codec also
   exports `writeRuntimeLevelNumber` (:16), which has no caller. See R26-1.
2. **Guard cost.** The offset gate adds about 30 min (1,854 s measured by the lane) to `npm run gate`. It runs locally in
   the static lane, sequentially, through its own copy of the fingerprint halves (m4). The architecture project lifts
   `testTimeout` to 120 s for every guard (vitest.config.ts:33-38). That is a budget raise, not a speed-up. The comment "one
   memoized program per worker" is likely wrong under the default `isolate: true`, so each of the 13 files probably rebuilds
   the whole-repo program (m5). runtime-field-owners alone takes 14 s on the Mac. Neither cost is a major, but both grow
   silently.
3. **Beyond identity.** There is no new cycle: Campaign → campaignBoundary → level are value imports, and campaignBoundary →
   Campaign is type-only. No god file is new (largest src file is GameView.ts at 970 lines; Campaign.ts has 405 lines and 43
   exports). The catalogue is still a runtime input (`finaleReader`), as m5 intended. Two owners remain outside src:
   fingerprint halves (m4) and tools' level-selection parsing (m8). One old shared literal is still open (`defaultScoreLevel
   = 'L1'`, m10).

## Major findings

### R26-1 The offset backstop still has a public decoder exit, and anchored numbers and optional-chain id strings beat lint

**(a) Decoder exit (current code).** level.ts:89-94 exports `readLevelNumber(value: unknown)`. It turns an absolute number
into the offset-shifted position of the same level. That is exactly the operation the offset gate cannot see. levelRegistry.ts:51
re-exports it as `declaredLevel`. Campaign.ts:6, tools/qa/ab.ts:1, tools/qa/accept/probe.ts:1, tools/atmosphere/capture.ts:1,
tools/perf/campaign-handover-time.ts:1 and seven test files import it as `declaredLevel as readLevelNumber`. Lint catches
literal and `const` arguments. The following pass lint and tsc in shared src/sim, src/render and tools. Each one selects the
same level with and without `LEVEL_POSITION_OFFSET`, so fingerprints stay identical:
`save.completedLevels >= readLevelNumber(Number('5'))!` · `readLevelNumber(parseInt(process.env.X ?? '5'))` ·
`readLevelNumber(cfg.l)` (JSON number) · `readLevelNumber('5')` · `readLevelNumber(true)` (→ L1). The same calls with
`declaredLevel` behave identically. Live callers pass catalogue numbers (Campaign.ts:317, levelRegistry.ts:71/76) and CLI
digits (ab.ts:48, probe.ts:56, capture.ts:60), so the exit is in plain view for the next agent.

**(b) Anchored position numbers.** These pass lint, and each value shifts with the offset: `nextLevelNumber(nextLevelNumber(noCompletedLevels))`,
`previousLevelNumber(lastLevelNumber)` and `nextLevelNumber(levelNumber(firstLevel()))`. R24-1.4 folded anchored *id*
navigation into `constant()` (sharedNumericIdentity.js:71-107), but not the number navigation. No live use exists, but this
shape beats the gate by construction.

**(c) Id-string decoding through optional chains (live).** Campaign.ts:170 builds the RNG stream label as
`` `upgrade-offer-${levelAt(level)?.slice(1) ?? level}` ``, which reads the digits of an id. The same shape without `?.`
is caught. With `?.` on a `LevelId | undefined` receiver it passes: `maybe?.slice(1) === '5'`, `maybe?.endsWith('0')`,
`maybe?.at(-1)` and `maybe?.[1]` all pass. So do `id[1]`, `String(id).slice(1)`, `` `${id}`.slice(1) `` and
`id.length === 3` (finds L10). Ids never move under the offset, so lint is the only guard for this class.

**(d) Copies and counters outside the provenance set.** These pass and do not shift: `const a: LevelId[] = []; for (const
l of levelIds) a.push(l); a.indexOf(id) >= 5` · `[...new Set(levelIds)].indexOf(id)` · `Object.entries(levelIds)` keys ·
`let i = 0; for (const l of levelIds) { if (l === id) break; i++ }` · the same counter in `forEach`. R25-1 fix 2 asked for
"copies and spreads". Counters are a generic idiom that no syntax rule can close.

**Fix (Sonnet; level.ts, levelRegistry.ts, codec, seams.ts, Campaign.ts, the 12 importers, sharedNumericIdentity.js,
fixtures; 60/60 fingerprints + offset gate):**
1. Delete `readLevelNumber` from level.ts and delete `declaredLevel`. The codec's `readStoredLevelNumber` is the only
   stored→runtime decoder, and its importer set stays closed. Catalogue numbers (seams.ts `levels`, campaignEntries.json,
   crossLevelFields.json) decode through one `catalogueLevel(n: CatalogueLevel)` in seams.ts.
   `CatalogueLevel` is the literal union derived from the registered tuple's length. Computed numbers (`Number(…)`, JSON,
   `parseInt`) then fail tsc, and literals stay a lint error outside seams.ts. Tools parse `L<n>` text with `parseLevelId`
   and ranges with the order API (m8), never through digits.
2. Delete `writeRuntimeLevelNumber`. The codec derives its offset from `levelNumber(firstLevel()) - 1` instead of reading
   the env a second time.
3. Give the RNG label a stable key without decoding the id. Either add a codec function `stableLevelKey(level)` and make
   Campaign.ts a documented codec consumer, or re-record fingerprints once with `upgrade-offer-${levelAt(level)}`.
4. Lint: add `nextLevelNumber`/`previousLevelNumber`/`lastLevelNumber`/`noCompletedLevels` to `constant()`. Treat optional
   member and call receivers, `String(x)` and template wrappers, computed `[n]` and `.length` on LevelId-typed values like
   their plain forms. Extend `ordered()` to `push` copies, `new Set/Map(levelIds…)` and `Object.entries/keys/values`.
5. Counters: closing them takes a behavioural backstop that moves indexes, not more lint. One option: a test-only
   `LEVEL_ORDER_PAD` that makes the registry prepend one inert package, after which fingerprints must stay identical.
   **Orchestrator decision:** build that, or record counters as an accepted residual in lessons-learned.
6. Fixtures for each probe in (a)–(d). Must-pass fixtures: the catalogue decode, and `levelAt(n) ?? fallback` without a
   string operation.

**Lane:** R26-1 (Sonnet). Independent of R26-2. R26-3 can ride along.

### R26-2 The registry scanner still lets a first-match or last-match supplier search through

Scanner probes (in-memory program, undeclared member `crashTransport`). **Pass:**
- `for (const id of levelIds) { const p = levelPackage(id); if (p?.campaign.crashTransport) return p.campaign.crashTransport; }`.
  This is the R25-2 headline shape with `return` instead of an assignment. The return/break rule (:236-244) runs only for
  `for…of` over a package collection. The `levelIds` branch (:338-374, :430-435) checks only outer writes and indexing.
- `const [p] = levelPackages().filter(pkg => pkg.campaign.crashTransport)`. `findHeld` (:400-414) only holds identifiers.
- `levelPackages().map(…).filter(Boolean).pop()` / `.shift()`, and `levelIds.map(id => levelPackage(id)?.campaign.X).filter(Boolean).pop()`.
  Only `at`/`find`/`findIndex` and element access count as selections (:227, :380).
- `first(levelPackages().map(…).filter(Boolean))` with a generic `first(xs) { return xs[0] }`, and an IIFE helper.
- A generator that `yield`s from a package loop, then `.next().value`, and `new Map(levelPackages().map(…)).values().next()`.

The scanner's own report claims it covers "copied/passed/held" collections, but it covers only the fixtures listed. The
default is still "allowed unless a listed selection follows", so every unlisted extraction passes. This is a declared-seam
check (single supplier without a declaration), and no behavioural backstop exists for it. Separately,
`levelPackage(lastLevel())?.campaign.bottomlessRanged` passes the scanner and lint in shared sim. That is a cross-level read
of a single-supplier member. The sim-seams check "single-supplier shared reads declare readers" was deleted in this round
with m5. No live code does it, so this part alone would be minor.

**Fix (Sonnet; levelSeamSurfaceScanner.ts + fixtures):**
1. Invert the default. A registry collection (`levelPackages()`, a `levelIds` iteration that resolves `levelPackage(id)`,
   and their map/filter/flatMap/spread results) may flow only into: a total fold (`forEach`, `for…of` without
   `return`/`break`/`yield`/outer write, `every`, `some`, `map`/`filter`/`flatMap` whose result again obeys this rule),
   `.length`, or a `return` of the whole collection. Anything else is a violation unless it sits in the single declared
   fold call: any element extraction (index, destructuring, `pop`/`shift`/`at`/`find`/`next`), passing the collection as an
   argument, or `yield`.
2. Apply the same `return`/`break`/`yield` rule to `levelIds`/`levelPackage` iterations as to package loops.
3. Anchored package lookups (`levelPackage(firstLevel()|lastLevel()|nextLevel(…))`) in shared code count as cross-level
   reads. They need a `readingLevels` declaration, as `declaredSupplier` does.
4. Must-fail fixtures for the six passing shapes. Must-pass: `continuity.ts`, `upgradeFamilyUnlocked`, `migrate`,
   `checkpointSeams.ts:34`.

**Lane:** R26-2 (Sonnet, small). Runs in parallel with R26-1 (different files).

### R26-3 A test was re-spelled only to pass the callback-index rule

tests/engine/save-progression.test.ts:319-326 (d100be4c) replaced
`new Map(levelIds.map((id, index) => [id, expected[index]]))` with a hand-written ten-entry map: `['L1', expected[0]] …
['L10', expected[9]]`, and did the same for `expectedSides`. The data flow is unchanged. `expected`/`expectedSides` (:295-315)
are still arrays in campaign order, and the hand map pairs index *i* with the (*i*+1)-th id. Only the spelling stopped
showing the guard the position. The lane report does not mention it. Under lessons R14/R17 this is a syntax dodge. The rule
was right to flag the original.

**Fix (Haiku):** make `expected` and `expectedSides` id-keyed tables, `{ L1: [], L2: [bat], … } satisfies Record<LevelId, …>`,
as m11 did for input.test.ts in round 24. Delete both Maps. Behaviour is unchanged.

**Lane:** rides with R26-1, or a 15-minute Haiku lane.

## Minor findings

| # | Finding | Evidence | Fix |
|---|---|---|---|
| m1 | `sandboxMissionId` still brands any string | core/ids.ts:4. The test (sandbox-assembly.test.ts:34-39) covers only content compositions | Validate in the sim boundary that already knows levels: `SimWorld` (:210) and `assembleLevel` reject a sandbox id for which `isLevelId` holds. Extend the test to the debug scenarios |
| m2 | Three rationale comments are still lost from the inline-rule move | Missing: mission-state/checkpoint names → world flag; declared-name identity (`l6GateIsCurrent`, `l1Roles`); district ids / level-keyed objects (`{ L1: … }`, `state.l1`) | Restore them verbatim from 38723b1e^:eslint.config.js |
| m3 | Upgrade-family unlocks are typed `string` | level.ts:379 `unlocksUpgradeFamilies?: readonly string[]`; Campaign.ts:156 `family: string`; upgrades.ts:122 accepts any `family-unlock.*`. A typo `'vehicles'` in L3 would silently unlock vehicle tier 1 from the start | Type both as `UpgradeFamily`. Validate the prefix suffix against the families list. Use a typed prerequisite (`{ kind: 'family' }`) instead of a string prefix |
| m4 | Fingerprint halves have two owners, and the offset gate is the slow copy | position-offset-gate.mjs:17-18 and fingerprint-gate.ts:12 both hard-code `L1–L5`/`L6–L10`. The offset gate runs them sequentially and locally (~30 min in the gate's static lane), without fingerprint-gate's run-dir and verdict safety (the Dec 2 lesson) | Run `npm run sim:fingerprint` with the env (parallel halves, one owner of the split). Run it on the remote runner |
| m5 | Architecture guard budget hides growth | vitest.config.ts:33-38 sets a blanket 120 s per guard. The cache in architectureProgram.ts:22-31 is per `globalThis`; with default `isolate: true` it is likely rebuilt per file (13×). runtime-field-owners takes 14 s on the Mac (this review) and ~26 s remote | Set `isolate: false` (or a single entry file) for the architecture project and verify one build per worker. Record each guard's measured time and fail on more than 2× |
| m6 | Level-id detection is copied three times, and one copy fails silently | levelTypes.js `isLevelIdType`; levelSeamSurfaceScanner.ts:339-343 `/^L\d+$/`; sim-seams.test.ts:42 `/^L([1-9]\|10)$/`. levelTypes.js:7-9 reads `registeredLevelIds` from level.ts by regex and falls back to `[]`, which turns the `ids`-based checks off (sharedNumericIdentity.js:203) | One helper. Throw when the registered ids cannot be read |
| m7 | Reader declarations are pinned as literal lists | sim-seams.test.ts:150-160 expects exactly `['finaleContribution']`/`['aftermathLayout']` and `finaleReader === 'L10'`. seams.ts:288 states the reader twice (`readingLevels: [lastLevel()]` and `finaleReader: lastLevel()`) | Derive the expected members from `declaredSupplier` call sites. Keep one reader field |
| m8 | Tools parse level selections three ways, through digits | ab.ts:44-48 (range arithmetic + `readLevelNumber`), accept/probe.ts:53-56, capture.ts:60, and play.ts `--levels`; each hard-codes `L(10\|[1-9])` | One `tools/levelSelection.ts`: `parseLevelId` per token, ranges via `levelsAfter`. Removes the tools callers of R26-1(a) |
| m9 | The codec is undocumented, and the gate doc is stale | No README mentions stored vs runtime positions or the codec. deploy-gate.md:5 still says "run when changing campaign-position rules", though the step is in `npm run gate` | One paragraph in src/sim/progression/README.md. Update deploy-gate.md |
| m10 | Shared audio data names L1 | audioCues.ts:404 `defaultScoreLevel = 'L1'`; open since round 3 (cleanup-program.md:378) | `firstLevel()` at the audio call site, or a neutral menu score key |
| m11 | The offset self-test's offer branch is decorative | level-position-offset.test.ts:7-8: once the previous `expect` holds, the ternary always calls `offer` | Drop the ternary, or plant a real branch behind a test seam. The lane's mutation evidence was manual |
| m12 | Hook discovery takes the first `*Hooks` const | levelPolicyImplementations.ts:234-238 `.find(… endsWith('Hooks'))`. A second exported `…Hooks` in a level index would be picked silently | Resolve the package object's `hooks` initializer through the registered package symbol |

## Summary

MAJOR: **3**.
- **R26-1.** The offset gate's read-side exit is public: `readLevelNumber` (level.ts:90) and its alias `declaredLevel` decode
  any number to the same level under any offset. With a non-literal argument (`Number('5')`, JSON, `parseInt`, `'5'`, `true`)
  they beat both lint and the gate. Anchored number navigation (`nextLevelNumber(noCompletedLevels)`) and optional-chain id
  string decoding (live: Campaign.ts:170 `levelAt(level)?.slice(1)`) also pass. Push/Set/`Object.entries` copies and counters
  escape the provenance set. The offset is read twice, and the decoder exists twice.
- **R26-2.** The registry scanner still allows by default. An early `return` in a `levelIds` + `levelPackage(id)` loop passes,
  and so do destructuring, `pop`/`shift`, a helper call and a generator, so a first-match or last-match supplier search goes
  unseen.
- **R26-3.** save-progression.test.ts re-spelled positional pairing as a hand-written `L1…L10 ↔ expected[0…9]` map to pass
  the callback-index rule.

Minor: 12. The most useful are m4 and m5 (guard cost: one fingerprint owner on the runner, one program build per worker),
m3 (type the family unlocks) and m8 (one tools level-selection parser, which also removes R26-1's tools callers).

Suggested order: R26-1 (Sonnet, with R26-3, m8 and m9) and R26-2 (Sonnet-small, with m6 and m12) in parallel; disjoint
files except the fixture JSON. m1–m5, m7, m10 and m11 form one Haiku/Sonnet hygiene lane after them. Stop-rule check for
round 27: R26-1(a) and (c) are current code, (b) and (d) beat the offset gate by construction, R26-2 beats a declared-seam
check, and R26-3 is a live dodge. Once the decoder is confined to codec and catalogue and the scanner is default-deny, a new
spelling that no live code uses should be a minor, unless it again goes around the codec, the catalogue decoder or the
allowed-consumption set. That holds unless the orchestrator adds the index backstop from R26-1 fix 5, in which case counters
are covered as well.

What holds:
- The R25-3 policy is in its owner, with neutral data, a declared fold and a before/after test. c756c65b is correct.
- Persisted positions convert once, at the codec boundary, for all four fields. Level folders no longer choose a format.
  stateHash knows no save shape. The codec write side is closed and tested.
- The over-reach is fixed in the rule. Both dodges are reverted byte for byte, and the must-pass cases pass. `levelIds` has
  its compile-time `Omit` back. All four R25 array probes and all six R25-2 scanner shapes are caught.
- No suppressions or moves were added. Fold exemptions are narrowed to the single declared call, and the file-name
  exception is gone. No new cycle or god file.
