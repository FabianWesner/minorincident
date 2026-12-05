# R16 sim lane report

## Changes

- Replaced the L5, L6 and L7 escort alarm implementations with `raiseEscortAlarm` in `src/sim/npc/escortAlarm.ts`. The shared helper owns the serializable state shape, 300 tick lifetime, re-arm rules, lost-alarm precedence and `follower.alarm` event. Each level passes its own caption text and supported alarm kinds as data. Removed L7's event augmentation and audio reaction; the common event maps to the registered `civilian.hey` cue. L5/L6/L7 acceptance probes, lifecycle traces, the L7 ledger and UAT listen for the shared event. The prompt counter now lives in the shared level probe.
- Moved the glass, scream and panic/chaos cue definitions into the neutral `street.panic.*` bank in `src/data/audioCues.ts`; L1 and L2 use those ids. The cues retain the `l1arc` sprite category, original parameters and original registration order, so the existing `l1arc` sprite files and slices remain unchanged.
- R16-m1: `stationApronY` now supplies the L2 layout slab and axe rack height.
- R16-m3: shared vehicle telemetry has an opaque optional `ride` slot; L2 interprets it inside its own Scene Lab tool.
- R16-m4: the shared bot contract carries a string map; L2/L3/L4 declare their own option shapes.
- R16-m5: L5 save validation reuses the exported `isSaveRecord` and `isSaveStringArray` helpers from `Save.ts`.

The alarm differences are neutral data supplied by each level; there is one shared mechanism. The panic cues are neutral data in the shared cue bank, with unchanged sprite category and layout.

## Verification

- `npx tsc --noEmit -p tsconfig.json` and `npx tsc --noEmit -p tsconfig.sim.json`: passed.
- `npm run -s lint`: 0 errors (118 warnings).
- `node --import tsx tools/qa/lint-ratchet.ts`: passed, 1 max-lines and 117 max-lines-per-function ratchets.
- `tests/shared/architecture`: 12 files, 40 tests passed.
- `tests/engine/escort-alarm.test.ts` and `tests/engine/level-audio.test.ts`: 2 files, 11 tests passed.
- Strict fingerprint comparisons against `tests/fixtures/sim-fingerprint/base.json`, run sequentially: L1–L5 30/30 identical; L6–L10 30/30 identical. No re-record was needed.
- `git diff --check`: passed. `origin/main` was already at the lane base commit `4a139c6d`.
- Restored the exact tracked `assets/inf.flamingo/model.skin.glb` blob omitted by sparse checkout, then ran `node_modules/.bin/vitest run tests/engine tests/shared --maxWorkers=2`: 83 files and 376 tests passed. The required remote wrapper was also attempted, but the runner pool reports no healthy Hetzner runner and will not admit this environment to its Mac fallback.
- The `sim:fingerprint` wrapper could not create its `tsx` IPC pipe under the sandbox; the underlying strict fingerprint command completed both halves successfully.

## Browser QA needed

No browser listeners are available in this sandbox. Load the touched levels with:

```sh
npm run scene -- specs/scenes/qa-l5-group.json tests/scenes/catalog/qa-l6-audit-cohort.json tests/scenes/catalog/qa-l7-entry-night-exit.json --backend webgl2 --tier high --frames 360
```

Then run the authored levels in the headless playtest browser and retain the event log ticks for audible alarms:

```sh
npm run playtest -- --levels L5,L6,L7 --mode continue --quality high --no-skip --out artifacts/r16-sim
```

Capture the first `follower.alarm` tick and kind in each level: L5 attack/lost, L6 attack/lost, and L7 wait/attack/lost. Verify each event produces `civilian.hey`. These browser event ticks remain uncollected here.

## Open gate items

- Re-run `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` when a healthy remote runner is provisioned.
- Complete the browser QA above and record observed event ticks.
