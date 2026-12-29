# fp-eye-height (PO 12-17)

PO: "I am still much higher than the other people here. Feels like I'm twice as high. This is totally wrong."

| View | Before | After |
|---|---|---|
| L6 eye over her floor (shelter, x < 18) | 1.17 m | 1.40 m |
| L6 eye over her floor (tunnel) | 1.635 m (1.17 + 0.465 "escort hat" lift) | 1.40 m |
| L6 eye over the step (escalator) | up to 1.955 m (+0.32 stair rise) | 1.47 m (capsule rides ~7 cm over the 29° step line) |
| L6 eye vs an adult survivor's eye, same track bed | +0.27 m | -0.001 m (1.951 vs 1.952 world) |
| L9 APC cab eye over ground | 2.16 m | 2.06 m (driverSeat socket 1.46 + eye-over-hip 0.60) |

Eye = 0.93 × drawn courier height 1.506 m = 1.40 m (`courierEyeHeight` in src/render/npc/figureHeight.ts).
Checkpoints stage the courier on the side walkway (floor 0.87) while the column walks in the track bed (0.55): there her eye
is 0.32 m above theirs, which is the curb, not the lens.

Sim/aim: unchanged. First-person aim uses the eye heading only (src/game/playerInput.ts); no sim code reads the eye height.
LOW/HIGH: the lens has no tier input.

`before-after.jpg`: gate-90 and mid-tunnel, courier 2.4 m behind the column in the track bed, HIGH, WebGL, 1280×720.

## Browser QA needed
- L6 gate-90 / mid-tunnel / exit-platform, HIGH then LOW, zoom 1 and 0.5: walk behind and beside the column; heads at the
  reticle line, axe/bat/pistol in view, no arm through the floor, no wall/ceiling clipping at gates and end piers.
- L6 escalator up to Northgate (x 250–258): eye follows the steps, the exit header boards stay above the eye.
- L9 cab (mid-crossing): hood/hull not filling the lower view after the 10 cm drop (one shot looked fine).
