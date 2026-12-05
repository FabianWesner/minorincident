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
- Restored the exact tracked `assets/inf.flamingo/model.skin.glb` blob omitted by sparse checkout, then ran `node_modules/.bin/vitest run tests/engine tests/shared --maxWorkers=2`: 83 files and 376 tests passed. The required remote wrapper subsequently passed: 83 files and 376 tests on the Hetzner runner (exit 0, 727.38 s).
- The `sim:fingerprint` wrapper could not create its `tsx` IPC pipe under the sandbox; the underlying strict fingerprint command completed both halves successfully.

## Browser QA needed

Headless Scene Lab loaded all three scenes successfully (L5 419 frames, L6 and L7 360 frames; all passed) using:

```sh
npm run scene -- specs/scenes/qa-l5-group.json tests/scenes/catalog/qa-l6-audit-cohort.json tests/scenes/catalog/qa-l7-entry-night-exit.json --backend webgl2 --tier high --frames 360
```

The following playtest attempt did not produce alarm evidence: L5 was locked in the fresh profile, and L6 reported stuck navigation at tick 1237. The run was stopped during L6. A debug entry with cue scheduling enabled is needed to collect the alarm ticks:

```sh
PLAYTEST_AUDIO_CUES=1 npm run playtest -- --levels L5,L6,L7 --mode campaign --entry debug --quality high --no-skip --out artifacts/r16-sim
```

A bounded L5 debug run with `PLAYTEST_AUDIO_CUES=1` reached 3/5 survivors but did not finish in 240 seconds; it reported navigation issues at ticks 7900 and 8560 and produced no recorded alarm event. A 120-second L7 debug run with cue scheduling also ended unfinished and its output contained no recorded alarm; it reported an immobile infected at tick 457. Capture the first `follower.alarm` tick and kind in each level: L5 attack/lost, L6 attack/lost, and L7 wait/attack/lost. Verify each event produces `civilian.hey`. These browser event ticks remain uncollected here.

A controlled headless browser check with real level controllers and audio graph passed on WebGL2/Metal. At tick 1 it marked an existing survivor as following, moved the L7 survivor out of frame, and emitted an `infected.attack` to that survivor. Each controller emitted `follower.alarm` and the audio graph logged `civilian.hey` at the same tick: L5 actor 12, L6 actor 3, L7 actor 33. Playback was muted at the browser output; nonzero voice gain and active voice IDs confirm graph scheduling, not a human listening assessment. The temporary browser script used port 3357 and `--use-angle=metal`; it loaded each level with `__SS__.loadLevel`, began the mission, unlocked audio, and emitted the staged attack through the world event bus. The check stages the attack; it is not a natural playthrough.

## Open gate items

- Shared panic slices now register independently of level audio at their original sprite offsets; the full sprite duration remains available before L1 installs. Focused standalone and installed-layout tests pass. The remote engine/shared suite passed 84 files and 377 tests after this change.

- A natural playthrough with audible output remains useful for human listening; the controlled browser event and graph scheduling check above covers all three controllers.
