# g-l3-tiers: L3 seed 1 browser complete bot, HIGH 11,785 ticks vs LOW 23,770 with 3 deaths

## Finding (verbatim, queue 12-14)
"L3 seed 1 browser complete bot HIGH finished at 11,785 ticks, LOW took 23,770 with 3 deaths (crowd on the approach near
(146.5, 2.0)). Sim is tier-independent (fingerprints), so likely browser frame-timing/input differences, but check (tiers
must play the same, PO 11-30)."

## Cause: the two runs used different camera zooms, not different tiers
The run came from Astra's script `test-results/astra/runAV.mjs` (astra-l1c worktree, outside git). It sets the zoom per
tier:

```js
a.camera.zoom(quality==='high'?1:1/1.5)
```

So HIGH played at zoom 1 and LOW at zoom 0.667 ("1.5x closer"). The PROGRESS note's "LOW WebGL2 1.5×" means 1.5x
closer, not the wider zoom 1.5.

The zoom is a gameplay input by design. The sim reads the follow camera every tick: `Game.simTick` passes
`View.simCamera` to `SpawnDirector.setFrustum`. Its pose includes the player's zoom, and its aspect comes from the
viewport. Several things read that frustum:
- spawn visibility (`visible`/`offscreen`): the L3 horde, finale and collapse spawns
- aim assist (`Combat`: `inPlayerView(point, Infinity, 1)`)
- ally fire (`AllyTactics.playerSees`/`allyOnScreen`)
- specials (`specials.ts`)

These follow the PO 10-13 rule ("can't shoot what you can't see"). The quality tier never reaches any of them.
`View`, the camera framing and the L3 camera view have no tier branch, and `ChunkResidency` uses `'high'` for both
labels.

## Evidence
### Native: the same bot, same seed, only the spawn camera zoom changed (`npm run play:headless -- run --level L3 --policy bot --zoom Z`)
| zoom | ticks | deaths | damage taken |
|---|---|---|---|
| 0.5 | 27,958 | 5 | 779 |
| 0.6667 (Astra's LOW) | 16,318 | 2 | 480 |
| 0.75 | 19,807 | 4 | 541 |
| 1 (Astra's HIGH) | 12,078 | 1 | 285 |
| 1.1 | 12,371 | 0 | 190 |
| 1.25 | 11,488 | 0 | 150 |
| 1.4 | 11,614 | 0 | 130 |
| 1.5 | 11,524 | 1 | 184 |
| 2 | 15,089 | 2 | 410 |

Closer zooms make L3 much harder for the complete bot, which matches the browser result (LOW 0.667: 23,770 ticks and 3
deaths). The numbers are not monotonic because every camera change reshuffles spawns: the outcome is chaotic in the
frame. The native camera is an approximation of the browser rig. It has no eased focus, framing or encounter scale, and
it is always 16:9 where Astra used a 1024x640 viewport. So absolute ticks differ from the browser, but the trend is the
same.

Ablation (probe outside git): view readers (`inPlayerView`/`inFrame`) and spawn visibility each on their own zoom.
- zoom 0.667 for view readers, zoom 1 for spawns: 17,326 ticks, 1 death.
- zoom 1 for view readers, zoom 0.667 for spawns: 13,818 ticks, 2 deaths.
- Aim assist alone ignoring the frame changes nothing: 16,319 vs 16,318.

Both groups of readers contribute. No single reader explains the difference.

### Browser: tiers at equal camera (tools/qa/tier-parity-browser.ts)
L3 seed 1, complete bot, stepped in chunks of 1,200 ticks, viewport 1280x720, software WebGL2. HIGH and LOW are both
real tiers (`render.quality` asserted).

| run | where | end tick | deaths (tick @ x, z) | digest vs other tier at same zoom |
|---|---|---|---|---|
| HIGH zoom 1 | Mac pool + remote | 13,789 | 1 (10,329 @ 135.8, -1.2) | identical in all 12 chunks |
| LOW zoom 1 | Mac pool + remote | 13,789 | 1 (10,329 @ 135.8, -1.2) | identical |
| HIGH zoom 0.667 | remote | 19,584 | 4 (3,756 @ -119.7, -1.3; 13,769 @ 129.7, -6.5; 15,326 @ 128.0, -13.0; 16,621 @ 148.5, 3.1) | identical in all chunks |
| LOW zoom 0.667 | remote | 19,584 | 4 (same ticks and places) | identical |

- Same camera, different tier: the full `world.getState()` digest and the sim camera pose are equal at every chunk, on
  the Mac and on the runner.
- Same tier, different zoom: the runs diverge in the first chunk (by tick 1,201). Zoom 0.667 costs 3 extra deaths and
  +5,800 ticks.
- The last zoom-0.667 death at (148.5, 3.1) is the "crowd on the approach near (146.5, 2.0)" of the finding.
- Astra's absolute numbers (11,785 and 23,770) differ from these because its runs were realtime at 1024x640, and the
  aspect also enters the frustum. The direction and the place of the deaths match.

## Fix
There is no game code change, because the sim has no tier leak. The harness gets a fix:
- New `tools/qa/tier-parity-browser.ts`. It runs the level's complete bot in the real browser game on both tiers, with
  the same zoom and viewport. It steps with `__SS__.step`, so the presentation frame rate cannot matter. It records an
  FNV digest of `world.getState()` every 1,200 ticks, plus the sim camera pose, deaths and the end tick. It names the
  first chunk where two runs differ and exits 1 when two tiers at the same camera diverge. Extra `tier:zoom[:w:h]` cases
  show how much the camera alone moves the result. It runs remotely on software WebGL2 (command in the file header).
- Rule for the AV/QA scripts: compare tiers only at the same zoom and viewport. A second zoom is a separate pair
  (HIGH@z and LOW@z), never HIGH@1 vs LOW@0.667.

## Open items
- Zoom is a real difficulty knob on L3. At close zoom (0.5-0.75) the complete bot takes 2-3x the damage and dies 2-5 times
  on seed 1, at 1-1.5 it dies 0-1 times. This follows from the PO's view rules (spawn just outside the frame, allies and
  aim assist only on what is visible). The PO plays 1-1.5 (HIGH). Whether close zoom should be this much harsher on L3 is
  a design question for the PO, not a tier bug.
- `GameView.render` consumes `cameraFrame.snap` (after `checkpoint.restored`/`player.respawned`) with `advance(0)`,
  which also re-poses `simCamera`. In realtime play, whether a render frame falls between the restore tick and the next
  tick depends on the frame rate. In theory the sim camera after a respawn can therefore depend on frame timing. By
  reading the code the two paths end at the same pose (snap to the focus, then the same eased steps), and the stepped
  browser A/B above does not exercise it. Not changed here; worth a realtime A/B with a death if a same-zoom realtime
  pair ever diverges.

## Tests run
- Native runs above (local, about 25 s each).
- `npx eslint tools/qa/tier-parity-browser.ts`, `npx tsc --noEmit -p .`: clean (0 problems, no tsc errors)
- Browser A/B: 2 cases on the Mac pool (SwiftShader, about 2 min each) and 4 cases in one remote job (926 s run).

## For the TEST phase
- No sim or render code changed: no fingerprints, no full suite needed for this lane. Only a new QA tool and this report.

## Browser QA needed
- None for gameplay. Optional for Astra's AV runs: repeat L3 seed 1 with both tiers at the same zoom (1, then 0.667)
  and expect the same end tick per zoom.
