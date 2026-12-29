# Living faces with a per-frame face budget (lane/face-life, 2026-12-19)

PO (verbatim): "Btw, having different face expressions is great, but I also want some movement in the face, like blinking eyes, these things, and of course in a performant way, so when they do not look at me or are out of the screen, they should be disabled. So performance will be pretty important here, I guess."

## Face life (src/render/characters/emotion/model.ts, faces.ts, infected.ts)

- Blinks: personal mean gap 2.4-5.6 s, gaps varied (coefficient of variation > 0.3), 13 % double blinks, 14 % half blinks, a fast close and slower open. Fear/alertness and fatigue shorten the gaps; fatigue also lengthens the blink. A quick head turn (> 2.4 rad/s) carries a blink.
- Eyes: saccades at personal intervals; when alert they pull to the threat, otherwise to the courier; speakers look into the camera (at the player).
- Micro-motion: slow lid and brow drift; the jaw breathes on drawn mouths. The painted resting smile is never drawn over.
- Speech: syllables at ~4 Hz grouped into words with short rests, for exactly as long as the line's subtitle or bubble runs (`talking` comes from `speakingNpc`/`bubbleSpeaker`). There is no per-phoneme sync because the lines have no voice timing data.
- Courier: her shader blink now comes from the same model (half blinks, turn blinks, fatigue) instead of the rig's separate clock.
- Infected: lid twitches dim the red eye glow at uneven intervals (more often in rage or pain); the jaw keeps chewing (hunger) or snaps (rage). Kept-look infected in the civilian batch now carry their mood too (CivilianBatch.tintOf). Before, only the crowd-instanced infected did.

## Budget (src/render/characters/emotion/faceBudget.ts)

Per frame and per group (people: cap 24, rest below 7 px, every frame from 28 px; infected: cap 40, 9 px, 30 px):

- frustum test on the projected head;
- facing test: back of the head (face normal vs camera < -0.12) rests, profiles animate;
- projected face height in CSS px: below the minimum the face rests (eyes open, mouth shut, last brows; the dead keep their eyes closed);
- cap ranked by last frame's sizes (speakers x2), with a slack of 2; the courier is always animated;
- reduced rates: every 2nd frame from half the full size, every 4th below, staggered by id. A Hold frame repeats the last code.
  Emotion state integrates only for animated faces; a face that comes back snaps to the current cues (death -> closed eyes at once). `?faceBudget=0` disables the budget for A/B.

Animated faces at the closest game zoom: about 41 px per face (every frame); zoom 1 about 20 px (every 2nd frame); zoom 1.5 about 14 px (every 4th frame).

## Numbers (WebGPU high, this Mac, Scene Lab `metrics.perf.faces`, frames 30-300)

| Scene                                                            | Budget off: faces/frame, ms/frame | Budget on: faces/frame, ms/frame |
| ---------------------------------------------------------------- | --------------------------------- | -------------------------------- |
| face-perf-crowd (L1 rules, 24 bystanders + 6 infected, zoom 0.5) | 10.7, 0.056                       | 2.1, 0.043                       |
| face-perf-horde (140 infected + 6 bystanders, zoom 1)            | 51.3, 0.070                       | 12.4, 0.043                      |
| face-l6-eye (L6 D-SUBWAY layout, first-person eye height)        | 16.4, 0.075                       | 6.5, 0.068                       |

Candidates per frame are the same in both columns. Browser `performance.now` is coarsened to 0.1 ms, so the ms columns are sums of jittered samples: they show the order of magnitude (all under 0.08 ms, target 0.2 ms), not a precise difference. Node, per face: ~0.9 µs per person face, ~0.5 µs per infected (tools: a 300-entity scan included). At the caps the worst case is about 24 x 0.9 + 40 x 0.5 + scan ≈ 0.05 ms. Draw calls are identical with and without the budget (26 / 29 / 208); no new draw calls, attributes or materials.

The horde scene uses a synthetic asphalt slab, not the L7 level; L7's fingerprint is unchanged.

## Captures

`sheet.jpg`: frames 63-240 every 3rd tick for four figures at zoom 0.5 and two at the L6 eye height, plus two blink close-ups (woman: open, open, closed, half reopened; courier: closing, closed, reopening). Blinks are visible for the courier, the woman and the bearded man in those 3 s; the man with the cap does not blink in that window. At the L6 eye height the faces are worried (an infected is within 25 m) and dark (subway light plus the see-through fade on the near figure); blinks are hard to read there at this cell size.

## Browser QA needed

- L1 crowd at zoom 0.5 and 1 (high, then low): blinks and glances on bystanders, no frozen half-blinks when a figure turns away.
- L6 live first person with a speaking survivor: the speaker looks into the camera and the mouth stops with the subtitle.
- L7 horde: infected eye twitches, no flicker of the glow phase.
