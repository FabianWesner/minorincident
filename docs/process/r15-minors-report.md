# R15 minors lane — R15-m2, m3, m4, m6, m8, m9

Branch: `lane/r15-minors` (base `87f8730f`, `origin/main` unchanged before the final gates; no merge needed).

Scope: the six minor findings from `docs/process/review-2026-12-05-round15.md`. No fingerprint baseline change: 60/60
cases identical. No save fixture change.

## Findings

### R15-m2 — the shared seed script named L10's page tool

**Fixed.** The page tool key now comes from the level's diagnostics contribution.

- `tools/qa/acceptance/levels/diagnostics.ts` has a `seedAnchorTool` field, typed as the key of any installed
  `LevelBrowserTools` entry whose bound tool has `introduce(at)`. The default is `null`.
- `tools/qa/acceptance/levels/L10/diagnostics.ts` names `seedAnchorTool: 'pursuit-seed-anchor'` beside its existing
  `seedAnchor` resolver.
- `tools/playtest/seed.ts` passes `diagnostics.seedAnchorTool` into the page and calls
  `a.levelTool(seedAnchorTool)()`; it no longer contains `'pursuit-seed-anchor'`. A level that resolves an anchor
  without installing the page tool now fails with a clear message.
- `src/levels/L10/views/seedAnchor.ts` drops the unused page-side `resolve` member. `resolveSeedAnchor` remains the
  Node-side resolver used by the diagnostics contribution and the L10 test.

Design classification: this is **(b) a declared contribution**, not a one-level branch hidden in a new field. The
diagnostics object is the existing per-level QA seam; `LevelBrowserTools` is the existing declared page-tool registry.
Shared code no longer branches on a level id or an L10-owned key: it asks the level's contribution for the key.

### R15-m3 — healthy-survivor residue

**Fixed.** Both remaining inline copies now use `isHealthySurvivor`.

- `src/levels/L9/crossingHandover.ts:57` (research companion) was `health > 0 && !infected`; it is now
  `isHealthySurvivor(researchCompanion)`, which also requires `!infection`.
- `src/levels/L3/collapse/finale.ts:209` was `!infection && !infected && health > 0`; it is now
  `isHealthySurvivor(e) && !!e.civilian && !e.hidden && …`. This is exact: the removed conjunction is the predicate.
- `isHealthySurvivor` now accepts `null` as well as `undefined` (`getEntity` returns `null`), which is a widening only.

Fingerprint: **60/60 identical** (halves below). The L9 change is inert in the recorded cases because the research
companion is not in the infected-but-not-turned state at the crossing hand-over in the L9 complete case; if it were,
L9 would now correctly stop handing an infected companion to L10. No case delta, so no re-record.

### R15-m4 — L10 behaviour test in the architecture suite

**Fixed.** Moved `tests/shared/architecture/level-seed-anchor.test.ts` to
`tests/levels/L10/level-seed-anchor.test.ts` (import paths adjusted, same four assertions). `vitest.config.ts` default
project now includes `tests/levels/**/*.test.ts`; without that the moved test would silently never run. The old file is
deleted.

### R15-m6 — browser tool registry merged duplicates silently

**Fixed.** `registerLevelBrowserTools` (`src/render/levelTools.ts`) walks the contributed keys first and throws
`Duplicate level browser tool: <key>` when two parts name the same capability, before `Object.assign` writes anything.
A duplicate therefore cannot win by registration order, and a failed registration leaves the previous registry intact.

Test: `tests/shared/architecture/level-browser-tools.test.ts` registers two contributors of one key, asserts the throw
and that the key stayed uninstalled, then registers one part and reads the tool back.

### R15-m8 — JSON import attribute unguarded, 30 static + 2 dynamic sites

**Fixed.**

- New lint rule `jsonImports/require-json-attribute` (`eslint.config.js`), error in `src`, `tools` and `tests` for
  `ImportDeclaration` and `ImportExpression`; it requires an import attribute `type: 'json'`. Static and dynamic
  imports are both covered (the two `tests/engine/world-systems.test.ts` layout imports were attribute-less too).
- All remaining sites fixed: **30 static** and **2 dynamic** imports now carry `with { type: 'json' }` (src already
  had all 35 from 2ce138a1). No syntax rewrite beyond the attribute.
- Fixture test `tests/shared/architecture/json-import-attributes.test.ts`: un-attributed static and dynamic imports
  in src/tools/tests are flagged; attributed ones and non-JSON imports are clean.
- `docs/process/lessons-learned.md` 2026-12-05 entry corrected: it now says the first fix covered only `src`; 30
  tools/tests imports and two dynamic imports were still missing, and the new lint rule guards all of them.

### R15-m9 — L2 axe-rack ring had two sources for one point

**Fixed.** `src/levels/L2/views/L2Props.ts` now calls
`markerSurfaceY(world, { x: rx, z: rz })` with the authored `l2Anchors['l2-axe-rack']` point only. The
`world.systems.missions?.def.anchors[...]` fallback is gone, so the live mission and a mission-less Scene Lab fixture
use one source. The ring's height is resolved from the world support at that point instead of the mission anchor's
authored `y`; the mission comment records that the point stands on the 0.4 m apron slab, which is what `supportBelow`
returns. View-only, no sim change.

## Gates

All run from this worktree.

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | pass |
| `npx tsc --noEmit -p tsconfig.sim.json` | pass |
| `npm run -s lint` | 0 errors, 118 warnings |
| `npx tsx tools/qa/lint-ratchet.ts` | ok `{"max-lines":1,"max-lines-per-function":117}`, 1963 files |
| `npx vitest run tests/shared/architecture` | 12 files, 36/36 tests |
| `npx vitest run tests/levels` | 1 file, 1/1 test |
| local `npx vitest run tests/engine tests/shared tests/levels --maxWorkers=4` | 83 files, 370/370 tests (134.7 s) |
| fingerprint L1–L5 `--strict-full --compare base.json` | 30/30 identical |
| fingerprint L6–L10 `--strict-full --compare base.json` | 30/30 identical |
| remote `sh tools/remote/run.sh $PWD --with assets/inf.flamingo/model.skin.glb -- npx vitest run tests/engine tests/shared --maxWorkers=2` | 78/82 files, 365/369 tests; 4 TS-program guard tests timed out at 30 s (see below) |

Remote runner note (no timeout increase, per lane rule): the timeouts are the known guard-runtime cost, not code
failures. The same `level-owned-reads.test.ts` times out on `origin/main` on the same runner (1 failed / 10 passed
files), and every one of those files passes locally (the architecture suite is 36/36 locally and the full local
run is 370/370). The remote architecture-only run on this tree reported 2 timeouts
(`level-owned-reads`, `runtime-field-owners`); on `origin/main` it reported `level-owned-reads`. `assets/inf.flamingo/
model.skin.glb` is a sparse-checkout omission in this worktree, restored locally and supplied with `--with` remotely.

No fingerprint or save baseline was re-recorded.

## Changed paths

- `tools/qa/acceptance/levels/diagnostics.ts`, `tools/qa/acceptance/levels/L10/diagnostics.ts`,
  `tools/playtest/seed.ts`, `src/levels/L10/views/seedAnchor.ts` — R15-m2.
- `src/levels/L9/crossingHandover.ts`, `src/levels/L3/collapse/finale.ts`, `src/sim/npc/types.ts` — R15-m3.
- `tests/shared/architecture/level-seed-anchor.test.ts` → `tests/levels/L10/level-seed-anchor.test.ts`,
  `vitest.config.ts` — R15-m4.
- `src/render/levelTools.ts`, `tests/shared/architecture/level-browser-tools.test.ts` — R15-m6.
- `eslint.config.js`, `tests/shared/architecture/json-import-attributes.test.ts`, 22 tools + 8 tests JSON imports,
  `docs/process/lessons-learned.md` — R15-m8.
- `src/levels/L2/views/L2Props.ts` — R15-m9.

## Browser QA needed

The sandbox has no browser listeners, so these were not run here:

- `npm run test:smoke` (JSON import attributes; the seed page tool is not in a smoke path).
- `npm run scene:gate`.
- Headless Scene Lab L2 load of the start/axe-rack fixture, high and low, to confirm the axe ring still reads on the
  apron (its y now comes from `supportBelow` rather than the mission anchor's authored 0.4 m).

## Open items

- None for the six findings. The remote guard-runtime timeouts are pre-existing (proved on `origin/main`) and are
  left alone because timeout increases are forbidden in this lane.
