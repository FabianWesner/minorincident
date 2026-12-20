# Infected expressions

[Expression sheet](sheet.jpg) · [16-second reel](reel.mp4)

The quickest comparison is **Strike → Contact** on the worker or crawler. Watch the lower jaw drop and the two tooth rows meet. In the reel the first rake resolves at tick 175, about 4.75 seconds in. The full game camera takes over at 10 seconds.

## Reading the evidence

The sheet shows the worker, cashier, screamer, crawler, Alpha and a turned resident in every row. Each row uses the same body poses, with staged snapshot cues fed through the expression controller. The last two rows apply screamer cues to all six skins for comparison. The down/dead row shows the slack face and the rise row samples recovery partway through. The two game columns are crops from 1920 × 1080 frames. Zoom is a camera radius multiplier in this build. **1.5 is the widest setting**, 1 is the default and 0.5 is the closest.

The reel starts with a staged Scene Lab encounter at 0.6× speed. A following camera tracks a wandering worker through detection, pursuit, two attacks, a scripted hit and death. The capture delays detection, sets a target and hides the courier model to keep the lens clear. The second shot shows a live bat fight against five infected at normal speed and zoom 1.5. Scene Lab scripts the attack inputs. Both shots use the game's combat and animation clocks.

- **Close up** the slow chew and head roll, sudden stare, narrowed hunting eyes, bite, pulled cheek and dark sockets are distinct. The howl has a rounder mouth and open eyes. The shriek has a wider, tighter snarl.
- **Zoom 1** shows the head lift, red eyes widening or going dark, and the change from an open mouth to a tooth line on front-facing bodies. A wince is easier to see than which cheek pulled. Notice and burning look similar in a still.
- **Zoom 1.5** keeps the head motion and strongest eye and jaw changes on larger, unobstructed faces. In the full fight, fine chewing, brow angle, wound side, gradual lid lift and the two calls are hard to distinguish. Smoke, back views and helmet brims obscure faces. The construction worker's helmet can hide the entire expression. The hazmat mouth is constrained by the respirator.

## How it works

The renderer samples each body's existing awareness, target, strike, grab, status, wound and recovery data. Attack openings follow windup and hold through extended travel. The resolved strike tick drives closure. A recent left or right wound steers the wince, with reaction direction and then a stable side as fallbacks. Each actor's appearance seed varies the rhythm, eyelid twitches and temper. No simulation or combat rules changed.

The existing portrait field carries jaw opening, lid aperture, expression and signed turn above the nine appearance bits. The two crowd materials share one shader implementation. It moves the jaw, brow area and skull before skinning. The mouth, teeth, lid edges and glow follow the original face in bind space. The native fits cover all 31 human infected entries in the face bands, including the Alpha variants. Turned residents use the resident panel layout. The face budget skips sampling for distant, offscreen and back-facing heads, prioritizes strikes and keeps its existing cap. A zero code skips the detailed face branches.

## Cost with 200 infected

Scene Lab on this Mac, headless Chromium with Metal, WebGL2 HIGH, 1280 × 720, zoom 1. Start with `specs/scenes/face-perf-horde.json`, omit pedestrians and set the two infected groups to 100 each with spreads of 6 and 9 metres. Both repeats loaded a fresh scene, warmed up for 60 steps and measured the next 120. Each run confirmed 200 infected and averaged 172.03 face candidates.

| Revision | Mean step, ms | Median, ms | p95, ms | Face CPU, ms/step | Face updates/step | Draw calls/step |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Before `c766040fc` · 1 | 8.18 | 8.1 | 9.0 | 0.049 | 22.64 | 29.38 |
| Before · 2 | 7.85 | 7.8 | 8.7 | 0.038 | 22.64 | 29.38 |
| After `c15945735` · 1 | 7.81 | 7.7 | 8.8 | 0.050 | 23.51 | 29.38 |
| After · 2 | 7.21 | 7.1 | 8.0 | 0.052 | 23.50 | 29.38 |

Mean step time went from **8.01 to 7.51 ms**. Run-to-run variation on the shared machine makes a speedup inconclusive. The face computation timer rose by **0.008 ms/step** on average. Draw counts were unchanged. Scene Lab's step time includes simulation, view work and render submission. The face timer covers sampled CPU updates. Neither isolates GPU execution time.

## Checks

The HIGH WebGPU sheet and reel, LOW WebGPU native skin inspection, LOW WebGL2 expression samples and HIGH WebGL2 horde ran through the headless browser lock with no reported console errors. The skin inspection checked one view per native model. The six-skin sheet covers the full set of expressions.

The texture dependency check initially failed because the shader read its inputs through a closure. Commit `307cfe93a` passes the albedo and iris directly into the shader function so the material graph can see them before compilation. After this change, the unchanged campaign albedo test and the other 41 focused tests passed. I repeated the six-skin browser samples on HIGH WebGPU and LOW WebGL2 and checked the worker and turned resident side by side. Both backends showed the same changes with zero console errors. The timings and media above precede this graph change.

- TypeScript passed both the main and simulation projects.
- `npm run verify -- E07` passed typecheck and lint, then the test wrapper timed out at 240 seconds during the initial run. The gate remains over budget on this Mac.
- After the texture fix, the complete default Vitest project passed directly with `--maxWorkers=2` in 537.96 seconds, with 1,099 tests in 258 files. No tests were skipped to meet the budget.
- `git merge --no-edit main` reported that the branch already contained local main at `c766040fc`. The weapon-effects tip `bd97ce236` was still on its separate lane during these checks.
- `npm run lint:ratchet` passed with 0 errors and 117 warnings across 2,648 files, within the existing baseline.
