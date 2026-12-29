# Astra 5 · campaign art review

Baseline d8646aef9. Each sheet pairs the same seed 1 complete-bot ticks in headless Chromium on Metal WebGL2 at HIGH, 960 × 540. The left column shows main, the right the candidate. Each pair of rows requests zoom 1 then 1.5. Scripted and first-person lenses retain their own framing. The HUD is hidden for comparison. No changes to camera, simulation, layout, mesh counts, texture sizes or light counts.

I used the clear silhouettes and warm pavement against cool shadow in L1 and the zoo entrance’s large painted seal, foliage and colour separation in L8 as benchmarks. Reference names below refer to initial-drafts. The WebGL figures are the largest sampled draw count and approximate triangles submitted across the six views per side, including extra passes. They vary with warm-up and streaming. These are workload checks, not sustained FPS measurements.

## [L2 · Bring out the Station 3 crest and separate the rescue route from shade](L2.jpg)

The firehouse apron lost its emblem under the reflected bay light. I enlarged the roundel, painted mirrored safety shoulders below the tyre marks and reduced the spill. A higher cross light separates the road fight and fenced escape path from the tree shadows. I used the emergency services and fire FX sheets for the amber key and dark shoulder paint.

Peak draws / triangles went from 229 / 811,162 to 228 / 811,162.

## [L3 · Split the precinct lights and rake the evacuation road with low sun](L3.jpg)

The precinct had the same amber wash as the shops. The emergency services and street prop sheets suggested splitting the light at the badge into blue and red pools. A lower sun now casts shadows across the overturned van and bus lane, with lighter sky fill to keep the officers visible behind the barricade.

Peak draws / triangles went from 340 / 751,608 to 340 / 754,572.

## [L4 · Separate the sunlit fair, alarm and cellar retreat](L4.jpg)

The fair and collapse shared a heavy orange cast. I used the civic park and safe-zone drafts to separate clear daylight from the alarm. Higher sun brings out the bus and grass, practical lighting takes over during the attack, and the cool bench light splits the cellar from its amber stairwell.

Peak draws / triangles went from 219 / 778,580 to 210 / 777,452.

## [L5 · Light the cellar through the transom and cut across the ruined fair](L5.jpg)

The cellar window barely reached the steps and the fair looked flat under the dust. I extended the shafts and cooled the spill, then changed the sun angle and restored colour contrast around the awning and bomb crater. The first regrade made the far road too pale. I reduced that haze before taking the final sheet. References were decay, interiors and weather. For this capture the render clock also advances 0.72 seconds per stop to clear the cellar mask.

Peak draws / triangles went from 178 / 330,738 to 187 / 330,778.

## [L6 · Separate the shelter, emergency circuit and tunnel at eye level](L6.jpg)

The interiors sheet uses cool shadows to frame the warm signage. The opening floor was as orange as the medicine jars. I split the main circuit between cool platform lamps and warm shelter lamps, softened the amber highlight grade and deepened blue fill during the outage. The emergency side lights still read red against the tunnel. Both zoom requests preserve the first-person lens.

Peak draws / triangles went from 209 / 367,006 to 209 / 367,006.

## [L7 · Keep the boarding stencil clear of wet-road glare](L7.jpg)

The fire FX and heavy vehicle drafts pair wet reflections with readable lane markings. I lowered the moon key and shifted fill toward blue, broadened the broken reflections and strengthened the coach lane paint. The cyan reflection initially flooded the lettering. Moving it to the edge and giving BOARDING a dark backing preserved the bright pickup area.

Peak draws / triangles went from 281 / 462,747 to 281 / 462,747.

## [L9 · Frame the crossing skyline with a copper dash and a clearer horizon](L9.jpg)

The town-edge and bridge drafts have distinct silhouettes in each distance band. The cab had grey controls and a short wall of fog. I pushed fog behind the first obstacles, added thin cloud across the lower disc and painted copper trim, fasteners and amber switches into the existing cab canvas. Both requests retain the driving lens, mirror and gauges.

Peak draws / triangles went from 617 / 1,189,023 to 617 / 1,189,023.

## [L10 · Light the cordon earlier and stripe its loading zones](L10.jpg)

The highway and weather sheets separate golden fields from cooler service areas. The gate and empty parking stalls were getting lost in the brown road. I rotated the sun across the route, brought the tower and wreck pools up earlier and painted the loading zones. A round emblem stretched across wider lots in the first test, so the final apron uses bands of diagonal paint.

Peak draws / triangles went from 139 / 489,133 to 138 / 530,189.

## Validation

- Typecheck and changed-file ESLint passed on the final source. All 109 shared architecture checks passed in 13 files with one worker.
- Strict full fingerprint comparison passed for all 30 cases in the committed HIGH baseline. Direct array equality also matched all 2,068 samples and outcomes. Five baseline outcomes already use the tick budget (L3 retry, L8 complete and retry, L10 complete and retry).
- The quiet-run probe used uncapped headless WebGL2 on Metal, 1280 × 720, HIGH, zoom 1, seed 1. After advancing to the chosen tick, the bot resumed in real time. I counted animation frames for 2.4 seconds after 850 ms of settling. These are short samples, with no full-level minimum or WebGPU timing claim.

| Level | Start tick before settling | FPS |
| --- | ---: | ---: |
| L2 | 5800 | 103.3 |
| L3 | 4100 | 101.4 |
| L4 | 5200 | 49.5 |
| L5 | 4200 | 100.3 |
| L6 | 6100 | 131.1 |
| L7 | 3300 | 107.1 |
| L9 | 2700 | 80.8 |
| L10 | 5600 | 141.7 |

L4 fell below 55 FPS on the first run. A separate quiet session with the same window measured 80.3 and 79.0 FPS on d8646aef9 followed by 77.8 and 69.4 FPS on the candidate. The repeats cleared 55 but both were slower. The sampled draw and triangle peaks did not increase in L4. The cause of the timing variation remains uncertain.

An additional exclusive session repeated L4 at tick 5200 with four-second windows in candidate/main/main/candidate then main/candidate/candidate/main order. The candidate measured 84.8, 80.0, 80.7 and 78.0 FPS against 86.1, 86.1, 87.3 and 85.8 on main. All repeats cleared 55 FPS. Mean throughput fell about 6.3% in this window. The probe resumed real-time play before sampling, so the first sampled ticks varied from 5270 to 5283.
