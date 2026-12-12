# Stale visual findings on main

Tested source revision `a4fe5318` (2026-12-12), seed 1. No game code changed. This supersedes the initial arrival-only investigation.

## Verdicts

| # | Old finding | Verdict | Measurement and limits |
|---|---|---|---|
| 1 | L8 dead zebras become crumpled striped shards | **STILL PRESENT** | Native bot reaches zebra combat by t12000. Dead zebra 48 remains near (57.92,18.78). Focused HIGH and LOW views show an angular folded torso with limbs crossing/collapsing into its striped body. Visible at camera scales 1 and 1.5. [Contact sheet](01-zebra-corpses.jpg). |
| 2 | L8 monkey arena crowns hide monkeys and group | **CANNOT REPRODUCE** | Sampled L8 at t12000, 12600, 13200, 14500, 16000, 18000 and requested historical ticks. Zebra and gorilla fights were reached; no captured monkey combat view establishes crown occlusion. This is not a clearance of that arena. |
| 3 | L9 APC hull see-through under damage smoke | **CANNOT REPRODUCE** | HIGH/LOW early driving at t1000/2000/3000 and hatch sequence at t6000, both zooms. Cab interior is visible, but sampled frames do not establish the reported damage-smoke condition. Source `VehicleView.updateReveal` explicitly keeps the ridden roof visible and disables its own hull-disc reveal; do not assume any missing hull is intentional solely because cutaways exist. |
| 4 | L10 farmhouse roof black void and loose windows, t24981 | **CANNOT REPRODUCE** | HIGH/LOW t24981 now reaches military region (courier about 2241,-72), not farmhouse. Additional t6000/8000 farm-route samples and fixed-camera attempt at authored farmhouse-rifle (698,25) did not establish the original roof/window view. Graph-walk load of `cure-residential` rejects the checkpoint. |
| 5 | L7 Aboard 0/13, Waiting for Marcus, 3 m for about 3 minutes | **CANNOT REPRODUCE** | Native complete route reaches result at t15704 (261.72 s), HIGH and LOW; 37 rescued, three deaths. No prolonged boarding stall was observed. This is a seed-1 route result, not a proof over all boarding states or seeds. |
| 6 | L9 APC nose catches hedge at (-325,-338), corner (-350,-330) | **CANNOT REPRODUCE** | Native route progresses from (-402.93,-113.93) at t1000 through (-330.97,-297.90) at t2000 to (-137.75,-317.79) at t3000 in both tiers, and completes at t10540. No persistent catch on this approach; exact original steering input unavailable. |
| 7 | L8 reduced damage and no stagger reads as no damage outside exposure | **CANNOT REPRODUCE** | Zebra/gorilla combat samples show bright hit effects and health bars, including a nearly empty zebra bar at t12600. Samples do not isolate an attack outside an exposed window; no verdict about that specific hit-feedback state is justified. |
| 8 | “They're inside!” overlaps objective | **CANNOT REPRODUCE** | Sampled objective/subtitle combinations remain spatially separate, but the quoted subtitle was not captured. Exact original dialogue trigger/checkpoint is unavailable. |

CANNOT REPRODUCE means the specific defect was not demonstrated by this run; it does not mean GONE. No item receives GONE without matched evidence.

## Evidence reviewed

![Dead zebra comparison](01-zebra-corpses.jpg)

I inspected this sheet and its full-size source images. The same corpse shape appears in HIGH and LOW. The sheet uses HIGH t14500 and LOW t18000, after zebra combat; historical t23640/t26687 cannot be reached in the current seed-1 route because L8 has entered progression by t22517 (375.27 s). For corpse close-ups, Inspection camera offsets are (10.87,11.17,10.87) divided by scale, targeted at the corpse; ordinary route captures use the production camera zoom API. The debug overlay stays in the captures so the inspection context is explicit.

Raw PNGs and entity/mission dumps remain local in `test-results/g-qa-stale/`; they are not committed. These include HIGH/LOW zoom 1/1.5 route samples, actual tick values, health and transforms. Requested ticks beyond completion capture the actual stopped state, not a fabricated later tick. L9 completes at t10540 (175.65 s); L8 at t22517; L7 at t15704. No new player, companion or driven-vehicle defect was confirmed from the inspected samples.

## Method and validation

- `npm run build`: PASS, including public-build checks.
- Browser: existing headless browser pool, Metal/WebGL2 on private ports 4321/4322. Reservations use `tools/e2e-lock.sh`, each bounded by the pool's ten-minute limit. HIGH was sampled before LOW in the initial four-level pass; focused follow-up samples supplement that pass.
- Scene Lab `SceneSession.inspectLevel(level, true)`, pause, disable inspection camera, then `__SS__.step` in batches of at most 600 ticks with a no-progress bound. Capture with `camera.zoom(1)` and `camera.zoom(1.5)` and `screenshotReady()`.
- Historical `tools/qa/diag/l8board.ts` exists at `c305f41c` and was deleted at `a2a05ccd`; it diagnoses L8's boarding queue, whereas finding 5 concerns L7. Current campaign replay was used instead of restoring the obsolete script.
- Report-only change: no simulation, asset or source edits; typecheck/lint/unit/sim fingerprints are not relevant validation for these documentation and JPEG files.

## Browser QA needed

Open follow-ups: matched monkey-arena group combat; damaged/smoking L9 APC; farmhouse interior/cutaway from an actual campaign Resume; L8 attack known to land outside exposure; the exact “They're inside!” dialogue/objective combination. Retain the original saves and input histories when available: old build tick numbers alone no longer locate those states on this revision.
