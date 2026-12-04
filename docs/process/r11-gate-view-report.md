# R11 gate view lane report

## Changes

- Moved the L6 service-gate asset load, steel-grid material treatment, leaf pose and detail-tier prewarm to `src/levels/L6/views/serviceGateLeaf.ts`. Shared `InteractionView` resolves the level's `LevelViews.interactionObjectFactory` from the active view registry; the seam is declared once in `src/render/levelViewSeams.ts`. This behavior belongs to L6's gate asset and cannot be expressed as neutral barricade data.
- Removed `render.hinge` and `render.yScale` from `BarricadeTraits`. Ordinary barricades retain ground placement in shared code; the L6 factory poses its gate at the entity height and owns its leaf animation.
- Added `LevelPackage.barricadeTraits` data and folded package contributions in `registerLevels`. `registerBarricadeTraits` resets to ordinary defaults and merges partial overrides, including nested render fields. L4 supplies only its vault data and `render.skip`; L6 supplies its brace height and attack cooldown. Unknown or missing barricade archetypes now throw.
- Moved the shared 30-tick missed-lunge recovery value to `campaignTuning.infected.lungeRecoveryTicks`.
- Renamed the shared pursuit helper to `attackPursuitObstacle`, renamed the vault decision to `wireVault`, and neutralized the relevant shared comments. The brain returns before requesting an obstacle target when the pursuit hook is absent, so it does not build the obstacle cache in levels without that hook.
- Removed L6 package self-ID checks while retaining the `world.scenario` checks. Added focused coverage for package-folded defaults and unknown-archetype rejection.

## Verification

- `npx tsc --noEmit -p tsconfig.json` — pass.
- `npx tsc --noEmit -p tsconfig.sim.json` — pass.
- `npm run -s lint` — 0 errors, 118 warnings; `node --import tsx/esm tools/qa/lint-ratchet.ts` — pass.
- `npx vitest run tests/shared/architecture.test.ts` — 19/19 pass.
- `npx vitest run tests/engine/barricade-traits.test.ts --maxWorkers=2` — 2/2 pass.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=1` — merged tree: 67 files and 337 tests pass on runner 91.98.42.75. An earlier two-worker run on 94.130.181.173 timed out six tests; all five affected files passed on isolated reruns without timeout increases.
- `npm run -s build` — pass; 1,047 source modules, no QA/test modules or markers in the production build.
- Strict full fingerprints against `tests/fixtures/sim-fingerprint/base.json`, without re-recording: L1–L5 30/30 identical; L6–L10 30/30 identical.
- Architecture owner guard: 19/19 on the review baseline and 19/19 after this lane.

## Capture handoff

No browser capture was run in this sandbox because its filesystem/runtime policy prevents opening the Scene Lab listener. On the capture runner, use the production L6 fixture `qa-l6-po-gate` with headless WebGL2 at both tiers. Run these four commands against the before and after revisions and compare the resulting shots:

```sh
E2E_UNITS=1 sh tools/e2e-lock.sh tsx tools/scenelab/cli.ts tests/scenes/catalog/qa-l6-po-gate.json --backend webgl2 --tier high --out test-results/r11-gate-view/before/high
E2E_UNITS=1 sh tools/e2e-lock.sh tsx tools/scenelab/cli.ts tests/scenes/catalog/qa-l6-po-gate.json --backend webgl2 --tier low --out test-results/r11-gate-view/before/low
E2E_UNITS=1 sh tools/e2e-lock.sh tsx tools/scenelab/cli.ts tests/scenes/catalog/qa-l6-po-gate.json --backend webgl2 --tier high --out test-results/r11-gate-view/after/high
E2E_UNITS=1 sh tools/e2e-lock.sh tsx tools/scenelab/cli.ts tests/scenes/catalog/qa-l6-po-gate.json --backend webgl2 --tier low --out test-results/r11-gate-view/after/low
```

## Integration status

Merged `origin/main` at `39861743` before the final gates. The L6 exclusion was removed from `level/no-self-id`; lint passes with the rule applied. The merged tree passed both TypeScript projects, lint and its ratchet, architecture 19/19, production build, remote engine/shared suite, and both strict fingerprint halves (60/60).
