# g-l10-mega-hitch: L10 Mega phase "hitches" (Opus lane, perf / hard bug)

## Finding (real-input playtest, driver-bike run 1, verbatim)
"Frame of 2400 ms at tick 68325 (4001.4,-28); 1083 ms at 68923 (3997.3,-30.6); 1667 ms at 68928; 617 ms at 69253 (3988.6,-30.6); 1883 ms at 69737 (4005.3,-37.8); 1017 ms at 70553 (4001.4,-28.2)", during the Mega Alpha phase after the cure charge.

## Cause
**These frames were not the game.** They were frames held back in Chrome's GPU process, which the shared browser pool's single GPU Chrome gives to every context. While run 1 played the Mega phase, the Astra visual session (`astra-l1c`) held a second context in the same Chrome and loaded or rendered scenes there. The pool log shows an Astra lease for every one of the 8 long frames (12:11:22–12:12:11 and 12:12:11–12:12:34 UTC).

Evidence:

| Run (all L10, high, real input) | Other pool contexts during the session | Mega phase reached | Worst play frame |
|---|---|---|---|
| driver-bike run 1, `--checkpoint cure-complex`, WebGL (the finding) | astra-l1c during 79 % of the session, during every long frame | yes | **2400 ms** (8 frames > 200 ms) |
| gl1, `cure-disperse-ready`, WebGL, CPU profiler on | none | yes, ~3 min with deaths | < 200 ms (none logged) |
| gl2, `cure-complex` (same route as run 1: motorbike, install, charge, Mega), WebGL, 420 s | 6 % (a short overlap during the load) | yes, ~4.5 min with deaths | **133 ms** (2 frames > 100 ms) |
| gpu1, `cure-disperse-ready`, **WebGPU**, 360 s | none | yes | < 100 ms during play (one 617 ms frame came after the segment ended, at driver teardown) |
| gpu2, same as gpu1 with the corgi fix, 300 s | none | yes, 8 deaths | < 100 ms during play (one 500 ms frame, again after the segment ended) |

Controlled check of the mechanism (probe outside git, one pool context): in the game at the L10 dispersal arena, a worker in the same page compiled and drew heavy shaders on its own WebGL context for ~6.9 s. The game's frames stalled **733–817 ms each, with 0 ms main-thread long-task time and 0 shader builds**. A 1.5 s busy loop inside the page gave a 1.5 s frame with 1499 ms main-thread time. Baseline with the game alone: 0 frames > 150 ms. A plain page reproduced the same: 0.8–0.93 s frames at 0 ms main-thread time.

The CPU profile of the Mega phase (gl1, 80 s window) shows the main thread 45 % busy at steady state (sim 6 %, render 19 % of which `updateBefore` is most, scenery/lights 5 %, GC 0.4 %). Nothing in the game takes hundreds of milliseconds there.

Side effect seen in the controlled check: with the quality setting at `auto` (the default for a fresh profile), the stalled frames made the tier drop from high to low after 5 s. That rebuilt the post-FX pipeline (RenderPipeline + 4 bloom passes, 5 node builds). Under GPU contention that rebuild frame took 0.85–2.6 s because WebGL program linking waits on the busy GPU process. This is the designed one-way auto drop. The driver fixes the tier at `high`, so it played no part in run 1.

## Fixes
1. **Tooling (the false P1s):** `tools/playtest/frames.ts`, `frame-audit.ts`. Every long frame now carries `busyMs`: main-thread time from the Long Tasks API inside the gap. It also carries `frameBuilds`: renderer node builds started in the gap. A frame over 500 ms that started no shader build and spent less than 20 % (and under 50 ms) of its time on the main thread is now a **P3 `external-stall`**, not a P1/P2 `hitch`. Every hitch and stall text names the main-thread ms, the build count and the pool contexts at audit time. Real game hitches stay P1/P2: page work or a shader build in the frame counts as game, and so does a browser without Long Tasks data. `PLAYTEST_FRAME_GATE=1` is unchanged and still fails on any long frame. Documented in `tools/playtest/README.md`. Unit test: `longFrameCause` cases in `tests/tools/qa-drivers.test.ts`.
2. **Game (a real runtime shader build on every death):** `src/render/npc/NpcView.ts`. A death retry bumps the restore epoch. That recreates the companion hero, which used to make new `frozenCopy` courier-depth materials each time. So every retry rebuilt the corgi's skin/shadow program (`surface:corgi`, exactly 1 build per death: 10 in 10 deaths in gpu1, 8 in 8 in gl1), and the copies piled up until the view was disposed. The copies are now kept by source material for the view's lifetime. Result: **0 corgi rebuilds in 8 retries** (gpu2, WebGPU, shader guard on). In the profile each rebuild cost ~12 ms of JS. On WebGL it also costs a synchronous program link, which becomes a multi-second wait when the GPU process is busy. Run 1's 1883 ms frame at tick 69737 is the retry frame right after a death.

Before/after, worst gameplay frame in the L10 Mega phase: **2400 ms (shared GPU process) → 133 ms WebGL / < 100 ms WebGPU (game alone)**. Runtime node builds per death: **1 → 0**.

## Still open (not fixed here, small)
- The shader guard (`PLAYTEST_SHADER_GUARD=1`) still sees single one-off builds during play in this segment: an unnamed mesh in `l10-arena-view` (about when the charge starts), an unnamed mesh under `sunset-grove` (Mega phase), and `compound:gate` (`l10-arena`). Right after a checkpoint restore there were a few `emi_static-windows` and `ending:terrain` builds (gpu1 only). Each is one build of about 10–30 ms, not a hitch, but these are prewarm gaps for a `test:changed`-sized follow-up.
- Run-time timing verdicts on this Mac are only valid when no other pool context runs. Since the pool shares one GPU Chrome, any concurrent Scene Lab, capture or playtest stalls the others' frames. QA hitch numbers from pre-deploy rounds that overlapped Astra or other QA contexts (predeploy-qa L8 2283 ms at tick 6928 and others, all with 69–100 % overlap) should be re-read with the new `busyMs`/`frameBuilds` fields before they are treated as game bugs.

## Other levels (sweep)
I picked L8 because the earlier QA had flagged its 2283 ms frame (P1) at "Kill flamingos 0/8". `--checkpoints arena-flamingo,arena-elephant`, 200 s each, WebGL, high, alone in the pool, shader guard on:
- **arena-flamingo: one real game hitch of 300 ms** (tick 4780, main thread 280 ms, 1 shader build): the first `corpse_pal_picketWhite` build, the flamingo corpse `near` variant, in a cold program cache. Right after the restore, the level runs its deferred crowd-look warm-up: 46 builds in ~11 s (every L8 animal/Alpha look plus its corpse: 26 × `pal_picketWhite`, 20 × `corpse_pal_picketWhite`, one build per frame). Only the first build was expensive.
- arena-elephant: 0 frames > 100 ms. The same 46 deferred builds ran, probably into a warm program cache (same Chrome, after the flamingo segment).
- Follow-up suggestion (not done here): warm the first corpse-palette program behind the loading card, or slice the first deferred corpse build. The old 2283 ms L8 frame was most likely this cold build stretched by GPU-process contention (it ran with 100 % pool overlap).

## Tests
- `npx vitest run tests/tools/qa-drivers.test.ts --maxWorkers=1`: 10/10 passed.
- `npx tsc --noEmit -p .`: clean.
- eslint on changed files: 0 errors. One `max-lines-per-function` warning on the existing big test in `qa-drivers.test.ts` (it was already over the limit).
- Architecture (remote, `--project architecture --project architecture-fixtures --maxWorkers=2`): 108/109 passed. 1 timeout (90 s) in `packages-and-cycles.test.ts > shared registry consumers fold every package`, the whole-repo registry scanner. No registry or package code changed in this lane; rerun it in the TEST phase.
- Fingerprints: none needed (no sim change; NpcView is presentation only).
- Browser (one pool context, headless, high): gl1, gl2, gpu1, gpu2 runs above, plus the controlled contention probe. Evidence (outside git): `/private/tmp/claude-501/s/703325048040/scratchpad/mega-hitch/` (run dirs, `probe/contention.mts`, `probe/game-contention.mts`, `probe/correlate.py` for hitch vs pool-lease overlap).

## For the TEST phase (from `npm run test:changed -- --plan`)
- Vitest deferred: none
- Full suite needed: no
- Architecture guards: yes (an import line changed); rerun the timed-out scanner test above
- Fingerprint levels: none
- Acceptance: none

## Browser QA needed
- L10 any checkpoint with deaths (e.g. `cure-disperse-ready`), high, WebGL and WebGPU: the corgi still renders correctly after a death retry (coat colour, courier-depth reveal behind vehicles), now with reused materials. Run with `PLAYTEST_SHADER_GUARD=1`: no `surface:corgi` builds after deaths.
- When a QA round reports a `hitch`, look at its `busyMs`/`builds`/pool-context fields first.
