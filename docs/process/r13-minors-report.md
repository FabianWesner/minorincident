# R13 minors report

## Findings

- **R13-m3:** `tests/shared/level-views.test.ts` now constructs and adds the `early`, `actors`, and `setup` stages for every registered level with a stub host. The fixture supplies the district post-effect callback and entity restore epoch needed by actual stage constructors. Focused test: 2/2 passed. Negative proof: temporarily changed the host's actors getter to return `undefined`; the expanded stage test failed during L2's `early` construction while reading vehicles. The getter was restored and the focused test passed again.
- **R13-m6:** `LevelSceneViews.vehicleDamageModel()` now iterates `levelViewsFor()`, matching the other active-level view slots. The existing all-level test now asserts an APC damage model is absent in L8 and present in L9. Negative proof: restoring the registry-wide loop made that assertion fail for L8; the active-level implementation passes. Seam audit: `levelViewSeams['LevelViews.vehicleDamageModel']` declares `[9]`, and the only implementation is L9 in `src/levels/L9/views/index.ts`; no L8 implementation exists. This remains a declared L9 seam, not a new shared branch or field.

## Gates

- `npx vitest run tests/shared/level-views.test.ts`: **2/2 passed**.
- `npx tsc --noEmit -p tsconfig.json && npx tsc --noEmit -p tsconfig.sim.json`: **passed**.
- `npm run -s lint`: **0 errors** (118 existing warnings).
- `npx tsx tools/qa/lint-ratchet.ts`: **passed**, 1 max-lines and 117 max-lines-per-function.
- `npx vitest run tests/shared/architecture`: **9 files, 27/27 passed**.
- Fingerprints, run sequentially with `node --import tsx tools/sim-runner/fingerprint.ts --levels L1,L2,L3,L4,L5 --strict-full --compare tests/fixtures/sim-fingerprint/base.json` and the corresponding `L6,L7,L8,L9,L10` command: **30/30 identical in each half**. No fingerprint fixture was changed.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=1`: **79/79 files, 358/358 tests passed** in 22m25s. Earlier runs under concurrent remote load timed out in five files; the final single-worker run passed them all, including L4 outside-wire (264 s). The first run also lacked a sparse-omitted tracked flamingo GLB; after materializing the file, `render-contracts.test.ts` passed. No test timeout was increased.
- `git fetch origin` and `git merge origin/main`: **up to date**; `origin/main` is an ancestor of this branch.

## Browser QA

Scene Lab level inspections passed for L8 and L9 at high/WebGL2 and low/WebGPU. To exercise the APC damage fixture under each active level, temporary specs were made from `veh-apc-damage-250.json` with `layout.level` set to L8 / `D-ZOO` or L9 / `D-CROSSING`. All four scenes passed with no failed assertions; the captures show the L8 APC intact and the L9 authored exhaust/deformation.

```sh
npm run scene -- --inspect-level L8 --tier high --backend webgl2
npm run scene -- --inspect-level L8 --tier low --backend webgpu
npm run scene -- --inspect-level L9 --tier high --backend webgl2
npm run scene -- --inspect-level L9 --tier low --backend webgpu
python3 -c 'import json; d=json.load(open("specs/scenes/catalog/veh-apc-damage-250.json")); d["layout"]={"level":"L8","district":"D-ZOO"}; json.dump(d,open("/private/tmp/r13-veh-apc-damage-L8.json","w"))'
python3 -c 'import json; d=json.load(open("specs/scenes/catalog/veh-apc-damage-250.json")); d["layout"]={"level":"L9","district":"D-CROSSING"}; json.dump(d,open("/private/tmp/r13-veh-apc-damage-L9.json","w"))'
npm run scene -- /private/tmp/r13-veh-apc-damage-L8.json --tier high --backend webgl2
npm run scene -- /private/tmp/r13-veh-apc-damage-L8.json --tier low --backend webgpu
npm run scene -- /private/tmp/r13-veh-apc-damage-L9.json --tier high --backend webgl2
npm run scene -- /private/tmp/r13-veh-apc-damage-L9.json --tier low --backend webgpu
```

Scene artifacts are under `test-results/scenes/veh-apc-damage-L8-low`, `...-L9-high`, and `...-L9-low`; the L8 high run used the default `veh-apc-damage-250` output path.
