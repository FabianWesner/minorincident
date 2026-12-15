# g-l7-finale-warm: L7 finale first-visit hitch (Opus lane, render only)

QA (verbatim): "L7 finale hitch: one frame of 383 ms on 0536c109 and 400 ms on 9618d0b9, on HIGH. I re-measured it with my
browser as the only one in the pool and no long main-thread task, so it is not an external stall. The window showed 2 shader
builds. It happens only on the first visit in a page; the two repeat runs and LOW stayed under 34 ms."

## Root cause
The 2 graphs are the coach passenger copy of the first follower who boards (`evac-passenger-<id>`,
`npc.civilian-man-b.aftermath`): its `campaign:passenger` main-pass graph and its `ShadowMaterial` graph, both built inside
the first frame it is drawn seated (tour stop: tick 5164, 63 ticks after the `corridor` restore).

`EntityAssets.readyPassengers` loads one copy per follower (prewarm roster) while the level loads, but the copies stay off the
scene graph until their actor boards. The loading warm-up only compiles what is in the scene, and the copies' own
`warmBatch` resolves at once before `scenePrepared`. So nobody compiled the passenger material until the first boarding.
The two graphs are shared by every copy (same material/geometry key), so only the first boarding paid it: that is why the
repeat runs in the same page were 17 ms although they still counted 2 builds (WGSL/pipeline already cached in the page).

## Fix
`EntityAssets.prewarmPassengers()` seats every loaded copy that is not aboard in its coach (the same seat layout, extracted
to `seatPassenger`) for the loading warm-up, and its restore takes them off again; `updatePassengers` is held while the
warm-up owns them. Registered in `SceneWarmup.prewarmHidden` next to the vehicle occupants (one restore scope). The loading
pass then builds both the main and the shadow graph behind the card. No sim change.

Tool: the playtest shader-guard build log (`PLAYTEST_SHADER_GUARD=1`, `<tag>-builds.json`) now records
`Renderer.drawBuilds` per entry, so a build inside a drawn frame can be told from a hidden compile.

## Numbers (QA build, one pool context, HIGH unless noted; before = main d0b67478, after = 86a34d2c)
Tour path (`l7-finale` stop = restore `corridor` + bus setup, follow camera, 6 s play; probe outside git:
`/private/tmp/claude-501/s/703325048040/scratchpad/l7fw/finale.mts`):

| run | draw builds in play before → after | worst frame before → after | loading node builds before → after |
|---|---|---|---|
| WebGPU HIGH, first visit | 2 → 0 | 17 → 17 ms* | 256 → 259 |
| WebGPU HIGH, repeat in page | 2 → 0 | 17 → 17 ms | 252 → 255 |
| WebGL2 HIGH, first visit | 2 → 0 | **200 → 17 ms** | 255 → 258 |
| WebGPU LOW | 2 → 0 | 17 → 17 ms | 240 → 243 |

\* The pool's Chrome had the WGSL/Metal programs cached from earlier runs, so the WebGPU "before" frame did not reproduce the
383–400 ms; the build count is the verdict. WebGL2 reproduced it (200 ms).

Real-input path (playtest driver, `--checkpoint rocket --quality high --zoom 1 --immortal`, WebGPU, through corridor,
bus boarding and departure into L8; both runs finished L7):

| | L7 draw builds after loading | which |
|---|---|---|
| before | 2 | `ShadowMaterial` of evac-passenger-46 (tick 5682) and -47 (tick 6644) |
| after | 0 | passenger graphs built during loading (evac-passenger-33 main + 2 shadow) |

Long frames (> 200 ms) in play: none in either run (only loading gaps, playMs 0).

Review round (P2): a real-input run from a fresh L7 entry (`--levels L7`, campaign preset, the same load as the L6 → L7
handover; HIGH, WebGPU, `--immortal`, finished L7) has **0 draw builds after loading**. The followers already exist at load
("Group 24/24 nearby" at tick 1), so the loading warm-up seats them (evac-passenger-33: main + 2 shadow graphs, hidden). The
later boarders reuse those graphs: in both after-runs no passenger graph was built in play, so no play-time shadow compile
was added. (In the before-run, -46 and -47 each built a `ShadowMaterial` graph because the passenger material had never met
the shadow maps; once one copy is warmed, the others share it.)

L7 cold load (tools/perf/cold-load-time.ts, menu → card closed, fresh context, WebGPU HIGH, 6 alternating pairs, quiet
pool): before mean 2877 ms, after 2893 ms (+0.6 %, within noise). L7 entry already has its followers, so this
number includes the 3 extra graphs.

L4 cold load (the other coach roster level; same tool, 6 alternating pairs, quiet pool): before mean 2741 ms, after 2735 ms
(-0.2 %, noise). L4's roster has no prewarm list (only boarded passengers), so the warm-up seats nobody there.

## Tests run
- `npx vitest run tests/shared/render/vehicle-occupancy.test.ts`: 5/5 (new: warm-up seats later passengers, a frame during the
  warm-up does not remove them, restore takes them off, restore is idempotent; mixed case: a boarded passenger stays seated
  and visible at its seat through the warm-up and restore while the follower is taken off). The restore runs the same
  placement pass as a frame, including the QA `passengerPlacement` override.
- eslint on changed files: 0 errors (1 pre-existing max-lines warning in `enterSession`).
- Remote (one runner job): `tsc --noEmit` clean; `fingerprint.ts --levels L7 --tiers high --jobs 2 --compare
  tests/fixtures/sim-fingerprint/base.json`: **3/3 cases identical** (empty, complete, retry).

## For the TEST phase
- Vitest: tests/shared/render (vehicle-occupancy, render-contracts), architecture view-seams.
- Fingerprints: L7 (render-only change; expected identical).
- Smoke: `tests/e2e/shader-warm.spec.ts` unchanged; expected green.

## Browser QA needed
- L7 HIGH, zoom 1 and 1.5: restore `corridor`, walk the group to the bus: every boarding passenger appears seated at once
  (no missing/flickering figure); passengers are never visible in the coach before they board.
- L7 LOW: same, one boarding.
- L4 (also a `coachRoster` coach): load the convoy checkpoint, the coach passengers look unchanged.
