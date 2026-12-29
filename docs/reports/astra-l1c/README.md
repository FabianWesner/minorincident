# Minor Incident · Campaign art review

**Current branch** · [Paired HIGH frames before and after the asset migration](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/restructure.jpg) · [Registered figures and LOD counts](FIGURES.md) · [Work log](PROGRESS.md)

The normal first mission now uses the approved scenery. There is one first mission in the picker. The 1c name in the archive below denotes the earlier comparison build. The current restructuring run used WebGL2 HIGH, Metal, seed 1 at 1440 × 900. The campaign bot reached the same L1 result and L2 progression with unchanged end ticks and health. Historical timing and art studies below predate that work.

## 14 Dec · The Cure and updated rail encounter

[Farm road shelter](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l10-shelter.jpg) · [Searchlight, release and recovery](l10-second.jpg) · [Frame timings](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l10-second-times.csv)

On the farm road at (990, 80), the camera looks past the duplex eaves toward a lit bus stop. The cooler fields catch the searchlight. Copper branches mark the dispersal pump, two streams of light rise as the wave leaves, and the camera settles on the people in the field as they recover.

All four standard runs reached progression at 75,482 ticks with 100 HP. Six matched windows held 60 fps. Eight more windows per configuration reached a minimum of 59.51 fps with a worst p95 of 16.8 ms. The CSV predates the final harvest framing. The separately retested harvest at tick 66,030 measured 60 fps on both tiers and renderers. The close replays reached 85,382 before the last cinematic adjustment.

Merge 32216157 includes main 791fca4b. The 15-second L9 rail encounter replaces the earlier timing in the historical comparisons below. WebGPU HIGH and WebGL2 LOW both finished with 100 HP at tick 10,236. All 60 strict comparisons matched main through the recorded horizons.

## 14 Dec · The Crossing at moonrise

[Cab and railway comparisons](l9-second.jpg) · [Matched timings](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l9-second-times.csv)

From the driver’s seat, look for the moon over the industrial skyline and the wind turbines on the ridge. The headlights pick up harvested rows across the pasture. The rail signal lights a red box junction. Teal loading bays mark the handoff and a line of white lamps ends at the hinged bridge. Both renderers held 60 fps on HIGH and LOW across the five measured scenes. All four default runs reached the result at tick 10,571 with 65 HP. The two close runs matched their own baselines at 10,581.

## 14 Dec · Zoo night trail

[Arrival, lagoon and lions](l8-second.jpg) · [Five matched windows per renderer and tier](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l8-second-times.csv)

Follow the pennants over the ticket counter to the green compass mosaic. A cool reflection moves across the lagoon and the warm patches on the savanna give the lions a clearer outline. The yard lights lead back to the evacuation truck. These comparisons use the same merged gameplay on both sides.

All four standard runs finished at tick 33,642 with about 77 HP. The close camera runs finished at tick 33,268 with 100 HP on both tiers. The slowest HIGH windows averaged 58.54 fps on WebGL2 and 59.01 on WebGPU. LOW measured 59.02 and 58.54 respectively. The worst p95 was 16.8 ms. A single LOW WebGPU frame took 66.6 ms at the plaza. The separate full HUD run held 60 fps at the booth and promenade with three infected pins at each.

## 14 Dec · QA integration and zoo clearance

Merge 1681f1a1 includes main be902d85. All 60 strict simulation cases matched main through their recorded horizons. [L7 lighting review](l7-second.jpg) · [Matched frame timings](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l7-second-times.csv)

Choose **The Ruined City**. Follow the cold pools down the broken road and the teal studs around the bend to the lit coach. All 16 post-merge windows measured 60 fps. The first WebGL2 HIGH setup took 12.2 s, then 3.22 and 3.32 s on repeat. The before pictures and measurements predate the main gameplay merge. Dense encounters can briefly hide the courier.

Open **The Zoo** and follow the promenade from the ticket counter toward the lagoon. [Fence clearance comparisons](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/zoo-clearance.jpg) show the old positions on the left and the new ones on the right. [Escape measurements](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/zoo-escape.csv) cover the merged build and the refit. Both held 60 fps on LOW WebGPU at the booth with 54 infected and 45 living civilians. The exact reported crowd was not reproduced. Merge 1bd322e8 brings in main be783373 with the minimap fix. The full HUD showed 3 infected pins near the booth and 11 in the plaza. Empty CSV pin counts indicate that the compact HUD omitted the map.

## L6 · Second pass · 14 Dec

[Platform, gate and climb](l6-second.jpg) · [32 timing windows across both builds](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l6-second-times.csv)

Choose **The Subway**. The first-person view follows the escort above the hats. When the overhead lights fail, follow the inset platform lights and the tunnel chevrons. The sector numbers face the direction of escape. Up close, the objective marker gives way to lit escalator rails. Heads can still cross the reticle in a tight crowd.

Keyboard, pointer and both touch orientations passed live checks. HIGH and LOW held 60 fps in all four sampled scenes on both renderers at 1440 × 900. Worst p95 was 16.8 ms. Four setup samples took 1.85–1.97 s. The close bot run ended with 75.97 HP and default ended with 100 HP, both matching their own baselines.

## L5 · Second pass · 14 Dec

[Arcade, plaza fire and shutter](l5-second.jpg) · [24 timing windows across both builds](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l5-second-times.csv)

Choose **Aftermath**. The first light through the basement window falls across a collapsed bench. Along Harbor Street, a sold-out sign and salvaged planks mark the bakery. Sam’s flashlight pulses across abandoned luggage. In the square, broken stall beams lie across the scorched mosaic. The rescue ends under six lamps at the metro.

The 1440 × 900 Metal sample held 60 fps on HIGH and LOW with WebGL2 and WebGPU at the lane, plaza and stairs. Worst p95 was 16.8 ms. Setup took 2.02–2.38 s in four single samples. The moving group reached progression with full health at both zooms.

## L4 · Second pass · 14 Dec

[Convoy, arrival and last refuge](l4-second.jpg) · [64 timing windows across both builds](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l4-second-times.csv)

Choose **The Safe City Falls**. Follow coach 04 into the sunlight on Harbor Street. City Hall still wears its festival ribbons over a camp with striped registration booths and numbered bus bays. As smoke covers the square, the view rises and cools. Look for the two pools of light beneath the Kessler’s sign on the way out. Downstairs, the same name hangs above the workbench.

At 1440 × 900 on headless Metal, WebGL2 and WebGPU held 60 fps across the eight sampled scenes at HIGH and LOW before and after. The highest p95 was 16.8 ms. Setup took 3.14–3.35 s after the change, ranging from 21 ms faster to 216 ms slower across four single samples. The courier can still be briefly obscured by the crowd at the breach.

## L3 · Second pass

[Precinct, traffic jam and final defence](l3-second.jpg) · [64 paired timing windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l3-second-times.csv)

Choose **The Police Collapse**. The precinct now has a standing-seam canopy, paired lanterns and carved jambs. The camera clears the ramp signs and moves closer to the checkpoint on wide screens. Passing tyres expose bands of asphalt under the ash. The camera change keeps the actors in view while the sign edge can still enter the foreground.

On the 1440 × 900 headless Metal run, checkpoint HIGH went from 60 to 59.51 fps on WebGL2 and 59.51 to 60 on WebGPU. Both LOW results were 60 fps after the changes. Worst p95 was 16.8 ms. One WebGL2 HIGH frame took 33.3 ms. Measured setup took 3.02–3.21 s, 48–200 ms slower than the paired baseline. Each setup is a single sample.

## L2 · Second pass · 14 Dec

[Before and after at the station, market and café](l2-second.jpg) · [Four runners at the garden junction](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l2-sightlines.jpg) · [72 timing windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l2-second-times.csv)

The station haze now starts behind the widened shot. The reel rack carries the spare helmets and pipework. The rotating alarms and alternating police lights spill onto the ground. The market has lit window displays and a sliced orange above the two entrances. The café terrace has a teal mosaic border around a quieter tiled floor.

The group at (20, 48) is in the newer gameplay data on main. This branch still has the earlier Maple encounters. For the sightline check I placed four runners in a separate QA scene. The landscape camera includes the junction down both streets. One tree has a smaller leaf crown on every tier. The comparison covers WebGPU desktop. Phone framing keeps the tighter centre and has not been tested for 12 m visibility.

The completion bot reached the checkpoint on WebGPU and WebGL2 at both tiers. The four HUD runs matched the first pass at each lens. The close camera deliberately widens for the junction before coming back in. The market badge is shaded and the white police roofs still catch a strong highlight.

At 1440 × 900 on the headless Mac, the slowest mean stayed at 60 fps and worst p95 was 16.8 ms across all four configurations. The apron had the most triangles on HIGH (992,295 WebGL2 and 991,967 WebGPU). Market arrival was the LOW peak (431,807). Eight paired windows per configuration plus two extra after-only runs at 9325 and 9600. Each window had 30 settling and 120 measured frames. The 60 Hz cap limits the comparison. Level setup in the ready game was slower in each single observation.

| Renderer | HIGH setup before → after (ms) | LOW setup before → after (ms) |
| --- | ---: | ---: |
| WebGL2 | 3208 → 3456 | 3108 → 3206 |
| WebGPU | 3044 → 3202 | 2811 → 2973 |

## L1 · Second pass · 14 Dec

[Three before and after pairs](l1-second.jpg) · [80 timing windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l1-second-times.csv)

Open the first mission from the ordinary level picker. The WebGPU HIGH pairs show the Annex handover, first pursuit and workshop on the same seed and ticks. The left column is the version that finished the first campaign pass. The right column is the new delivery route.

- The corgi trots to the side and follows the parcel with its head. The narrow west approach looks over the gate lamp. The companion's live path, pickup range and targeting stay unchanged.
- Light from the depot and cold light from reception fall on the people outside. The glass moves with the doors. The lab badge, entrance, glass and landing change together on alarm.
- The normal landscape view brings the action closer. Houses and vehicles use the residential models, with planted screens, topiary and occasional tin lawn birds. Water catches morning light along the kerbs.
- The workshop keeps a bicycle, work light, drawers and a short joist when the walls open. The filling station shows prices on the return trip.

Measured on the headless Mac at 1440 × 900, seed 1. Setup is the level load in a ready game. Each of the ten stops per configuration ran for 30 settling frames and 120 timed frames without screenshots. The Annex yard at tick 3000 was the busiest timed scene. HIGH rose from 1,077,336 to 1,289,856 triangles. The runs reached the display's 60 Hz limit, so these numbers cannot tell us how much performance headroom remains.

| Renderer | Tier | Setup before → after (ms) | Lowest mean fps before → after | Worst p95 after (ms) |
| --- | --- | ---: | ---: | ---: |
| WebGL2 | HIGH | 2390 → 2408 | 60 → 60 | 16.8 |
| WebGPU | HIGH | 2158 → 2131 | 60 → 60 | 16.8 |
| WebGL2 | LOW | 2408 → 2458 | 60 → 60 | 16.8 |
| WebGPU | LOW | 2443 → 2196 | 60 → 60 | 16.8 |

The timing run preceded the final corgi interpolation fix. The comparison images include that fix. On both tiers the largest measured root height error at the handover fell from 22 cm to 4.5 mm on the paving. The skip route peaked at 5.6 cm crossing a step.

The capture tools use two different meanings of zoom. `field-play.mjs` uses normal magnification and 1.5× magnification (radius ⅔). The static survey and wider comparison use the game's literal radius multiplier of 1.5. Compare matching lenses. Both close runs already had a different end tick and remaining health from default before this pass.

## Player movement · 14 Dec

[HIGH frame strips](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/stride-high.jpg) · [LOW frame strips](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/stride-low.jpg)

Each pair follows the same commands at 1.5×. The first six pairs cover starting, walking, accelerating, running, stopping and reversing a turn. The next four cover a stair, a slope and both bike transfers. The last two pairs are the WebGPU campaign bot at Station 3. Labels give the starting frame (f) or game tick (t) and spacing in ticks. Black space beyond the staircase is the edge of that isolated test scene.

The equipped hand now carries the weight close to the thigh. The elbow gives and the wrist counters the swing on the same step clock. A short interruption at a stair continues the step. The leading hand takes the bars first and releases last. This changes presentation only.

| Peak movement per tick at 60 Hz | Before | After |
| --- | ---: | ---: |
| Walk, hand rotation | 12.92° | 2.66° |
| Run, hand rotation | 31.09° | 4.67° |
| Walk, axe tip | 15.86 cm | 4.18 cm |
| Walk to run, axe tip | 39.19 cm | 6.58 cm |
| Run, axe tip | 32.87 cm | 6.49 cm |
| Stop, axe tip | 26.22 cm | 8.36 cm |
| Turn reversal, axe tip | 25.42 cm | 9.19 cm |

These measurements use the delivery uniform on WebGL2 at 1600 × 1000. Tip distances are relative to the avatar, excluding travel and heading. The hand angles are world angles. HIGH and LOW agree at the displayed precision. Gameplay speed, attack timing, damage and collisions stay on the original simulation.

[Field equipment at 1.5×](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/equipment.jpg) shows two walk and two run frames per model in both qualities. The sheet rotates through five illustrated tiers. The underlying sweep checks every tier for every item, including the displayed skin index count. All 520 combinations retained the same grip transform throughout each continuous carry. In Scene Lab the report script selects the field outfit through CharacterView. The Station 3 run loads the normal campaign without this override.

The campaign bot crossed Station 3 on WebGPU at 1.5×. From tick 1,432 through 1,480, peak tip displacement per tick fell from 33.61 to 13.58 cm. It settled to 6.68 cm from tick 1,443. All 378 sampled horizontal player positions matched on each tier.

The staircase still requires a fast step. Peak vertical ankle travel dropped from 39.68 to 17.89 cm per tick. The shoe anticipates the upper tread while the opposite foot bears the load. Contact errors measured against rolling ankle targets stayed below 0.01 cm horizontally on consecutive supported ticks.

To reproduce the strips, run [stride.mjs](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/stride.mjs) against both headless QA builds with the same seed. The script accepts the local port, output tag, quality and scene. Run flat, stairs, slope, bike and apron. Use the extra `survivor` argument for the rack scene. [stride-sheets.mjs](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/stride-sheets.mjs) takes the two lab and two campaign tags, in before and after order. [stride-rack.mjs](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/stride-rack.mjs) takes the campaign outfit rack tag.

## L10 · The Cure · 14 Dec

Select **The Cure** from the level picker. In a QA build, `?debug=true&inspect=1&level=L10&bot=complete` runs the full route.

[Eight game-camera pairs](cure.jpg) · [The cure crossing the valley](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/sunrise.jpg) · [Field margins and the return to the lab](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/margins.jpg)

The courier sets out before dawn. Wheel tracks cut through the tilled ground, leaves collect under the orchard trees and six irregular borders join the seven landscapes. [The farm and service yards](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/headland.jpg) lead to the [hospital and quarantine gantry](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cordon.jpg). [Open checkpoints](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/open-lanes.jpg) keep their lights and towers in view when the player passes underneath. The [lab and plant](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/plant.jpg) share the same teal enamel, amber warning bands and steel walkways. During the release, a warm front crosses the places the team has visited. The last pullback traces the route through the fields to the river.

The WebGPU 1.5× survey covered 4,132 positions on each quality setting. The two follow-up surveys covered the 854 affected checkpoint stops and 33 samples across the field boundaries. All 5,324 placement records matched the starting build. The final bot runs covered 81 positions at both zooms in all four render configurations. All reached progression at tick 87,019 with 100 HP. All 324 marks matched the original replay for tick, position, health, phase and visibility, with zero render errors. Six strict simulation comparisons, 498 asset checks, typecheck, changed-file ESLint, 15 focused tests and 109 architecture tests passed. The local changed-test plan passed 206 tests in 58 files. It deferred 37 files to the integration phase.

| Renderer | Tier | Load s | Lowest matched fps | Lowest of 14 fps | Worst p95 ms | Slowest frame ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | HIGH | 12.74 → 5.25 | 54.96 → 60.00 | 59.51 | 16.8 | 33.5 |
| WebGPU | HIGH | 7.31 → 4.58 | 53.34 → 60.00 | 59.51 | 16.8 | 33.3 |
| WebGL2 | LOW | 4.92 → 4.67 | 60.00 → 60.00 | 59.51 | 16.8 | 33.4 |
| WebGPU | LOW | 4.49 → 4.42 | 60.00 → 60.00 | 59.51 | 16.8 | 33.3 |

Each run had one frame of 33.3–33.4 ms over the valley. WebGL2 HIGH also had a 33.5 ms frame during dispersal. The remaining 6,715 measured frames on the new build took at most 25 ms. The figures describe one Mac and do not establish phone performance.

[Full timing log](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cure-times.csv). Timed in one headless Chromium on Metal, 1440 × 900, seed 1. Each window uses the normal game camera and live bot, with 30 warm-up frames and 120 measured frames. Both runs enter the six matched windows at the same tick, position, health, phase and visibility. Load includes level setup after the harness becomes ready. Cache state varied between launches.

The remaining eight entry ticks cover the checkpoint fight (26,000), hangar (34,300), evacuation road (43,850), stair crowd (56,980), plant (65,120), release (77,100), town (78,930) and valley (80,900). HIGH peaks at 1,011,085 triangles in town and 226 draw calls in the valley. The last three columns include all 14 windows from the new build.

To reproduce the new run against a local QA preview on 4673, run the two commands sequentially. The comparison script also needs the earlier build’s raw timing data. The committed CSV keeps the numeric results after capture cleanup.

```sh
node docs/reports/astra-cast/rescue-route.mjs 4673 cure-review '' L10
node docs/reports/astra-cast/rescue-route.mjs 4673 cure-review '' L10 --timings --extra=26000,34300,43850,56980,65120,77100,78930,80900
```

## L9 · The Crossing · 14 Dec

[Steering, wipers and rear feed](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cab.jpg). Pick **The Crossing** or open `?debug=true&inspect=1&level=L9&bot=complete` in the QA build. Driving starts in the cab. Use the camera binding (V by default) or tap the view button to cycle through overhead, chase and cab. With mouse-only controls hold the pointer on a point on the road to drive and release to brake. Sky has no steering point. The left stick works in both orientations.

The rear camera updates every three ticks. It uses the same scene without front-facing beam and particle depth effects. The monitor goes away during the overhead hatch hold and crash. Wipers sweep while moving and on impacts. Fractures appear near the sides when durability drops. Damage and steering commands are unchanged.

The four rows show WebGL2 keyboard, WebGPU mouse, WebGPU landscape touch and WebGL2 portrait touch. Each row samples ticks 72, 103, 135 and 144, with a round trip through the exterior views before the last image. See [the work log](PROGRESS.md) for kit geometry and limitations. [Eight paired moments](crossing.jpg) show the opening road, fork, chase, pursuit, rail hold, handoff, bridge and collapse. Both columns use the same WebGL2 HIGH route. The baseline already had an earlier cab.

[Eight WebGPU comparisons at 1.5×](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/roadsides.jpg) cover both quality tiers. These are survey cameras positioned on the course, including roadside lots that the bot bypasses. The blue hour skyline now follows the driver. Look for red work lights on the rail crossing, the diner windows and garage shutters on the northern road, and illuminated bridge abutments above the rock channel. The overhead views during the rail hold and transfer keep the action around the vehicle in view.

The four full runs matched all 156 baseline samples, including position, visible count, phase and HP. They ended at tick 10,571 with 65 HP and no render errors. All six strict simulation comparisons, 109 architecture tests, typecheck and changed-file ESLint passed. The local changed-test run passed 191 tests in 50 files. [Frame windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/crossing-times.csv) include five matched scenes and four extra checks for the new build.

| Renderer | Tier | Load s | Lowest mean fps | Worst p95 ms | Slowest frame ms | Extra windows, fps |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | HIGH | 11.41 → 3.67 | 60.00 → 60.00 | 16.8 → 16.7 | 16.8 → 16.8 | 59.51 / 59.51 / 60 / 60 |
| WebGPU | HIGH | 7.64 → 3.55 | 60.00 → 60.00 | 16.8 → 16.8 | 16.8 → 16.8 | 60 / 60 / 60 / 60 |
| WebGL2 | LOW | 3.84 → 3.52 | 60.00 → 60.00 | 16.8 → 16.8 | 16.8 → 16.8 | 60 / 60 / 60 / 60 |
| WebGPU | LOW | 3.55 → 3.34 | 60.00 → 60.00 | 16.8 → 16.7 | 16.8 → 16.8 | 60 / 60 / 60 / 60 |

Arrows compare the five matched windows on the previous road and the rebuild. The last column lists ticks 3,880, 7,780, 8,850 and 9,180 in order. Seed 1, 1,440 × 900. One headless browser, 30 settling frames and 120 live frames per window. Setup includes loading the level and starting the mission. Caches were uncontrolled. The collapse intentionally slows simulation while the display keeps drawing. The WebGL2 HIGH draw and triangle peaks each contained a 33.4 ms frame. All other new windows peaked below 17 ms.

## L8 · The Zoo · 14 Dec

[Eight game-camera pairs on WebGL2 HIGH](sanctuary.jpg) · [Eight WebGPU LOW pairs at 1.5×](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/paddocks.jpg)

Pick **The Zoo** or open `?debug=true&inspect=1&level=L8&bot=complete` on a QA build. The left image of each pair shows the build before the zoo rebuild. The upper path through the paw mosaic leads to the lagoon. The board crossings lead through planted channels into the animal yards. The signboards, cub carvings and red awnings are landmarks for the return trip. The striped roof and copper lamps remain visible on LOW.

The physical route, generated layout and animal encounters are unchanged. The visual moats are shallow. They add no barriers or water physics. The enclosure lights use the existing light field and the kinetic doors follow the original gate signals. The moon's shadow map can hold for up to six ticks while the camera remains within 68 cm. Spot and contact shadows continue independently. The largest areas of open ground are the spare stockyard and the charge lane beside the truck.

The inspection covers 54 directed stops and 918 grid positions per quality on WebGPU. The two inventories and camera lists match their originals. See [the fitted cast](FIGURES.md) for per-LOD geometry counts. The flock and the herd use the regular foreground budget on both tiers. A hit can wash out the coat for several frames.

[Fallen zebra](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/herd.jpg) · [Lion, elephant, monkey and gorilla at 1.5×](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/resting.jpg) · [Window measurements](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/sanctuary-times.csv)

The zebra's markings used to disappear when it stopped moving. The zebra keeps its markings farther from the camera. The lion, lioness, elephant, gorilla and monkey retain their complete fitted surface at rest even at a distance. In the new sheet the first two columns show the original pose and the fragmented distant models. The last three show HIGH, LOW and distant LOW after the fix. All four bot runs reached progression at tick 23,485 with 100 HP. All 192 marks matched and all six strict simulation checks passed.

| Renderer | Tier | Load s | Lowest mean fps | Worst p95 ms | Slowest frame ms | Later peaks, fps |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | HIGH | 3.26 → 3.16 | 54.55 → 56.69 | 33.3 → 16.8 | 133.2 → 66.6 | 60 / 60 |
| WebGPU | HIGH | 7.81 → 3.06 | 54.97 → 57.15 | 33.3 → 16.8 | 66.6 → 66.6 | 60 / 60.01 |
| WebGL2 | LOW | 3.35 → 2.91 | 55.39 → 57.15 | 33.3 → 16.8 | 66.6 → 100.0 | 60 / 60 |
| WebGPU | LOW | 3.21 → 2.78 | 56.70 → 56.70 | 16.8 → 16.8 | 66.6 → 66.7 | 60 / 60 |

Retimed after the animal landing changes. The plaza includes a 66.6 ms frame on both HIGH runs. WebGL2 LOW recorded a 100 ms frame by the herd. Cache-dependent load times are single measurements.

One headless Chromium on Metal, 1440 × 900, seed 1. Each window measures 120 live frames following 30 settling frames. The first five comparisons use entry ticks 4,310, 6,780, 10,310, 16,500 and 21,610. The last column gives two extra measurements on the rebuild at 12,810 (the largest draw in the route) and 20,810 (the east gate). Loading includes level warm-up and depends on cache state.

To repeat on a QA preview on 4671, run the following from the repository root. Change the output tag between builds. Repeat the last two inspections with `high` in place of `low`.

```sh
node docs/reports/astra-cast/rescue-route.mjs 4671 check "" L8
node docs/reports/astra-cast/rescue-route.mjs 4671 check "" L8 --timings --extra=12810,20810
node docs/reports/astra-cast/district-sweep.mjs 4671 check webgpu low L8
node docs/reports/astra-cast/infected-route.mjs 4671 check low L8
# For each quality, repeat with webgl or with side and back in the last slot.
node docs/reports/astra-cast/fallen-animals.mjs 4671 check-crumple high webgpu crumple
```

## L7 · The Ruined City · 14 Dec

[Evacuation, eight WebGL2 HIGH pairs](ashes.jpg) · [Side streets, WebGPU LOW at 1.5×](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/quay.jpg) · [Paired frame timings](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/ashes-times.csv)

Pick The Ruined City, or use `?debug=true&inspect=1&level=L7&bot=complete` in the QA build. The comparison starts on the same road, with the old view on the left. The camera looks along the embankment as the convoy breaks up, then lifts at the turn so you can see over the fences. Mobile pools of light sweep the graded road, the ruined block and the stop. The lit coach passes the yard against the burning roofline.

The street and its drainage follow the original height samples. The craters, abandoned roadblock and buildings use the existing placement and collision data. The old stair entrance is sealed at deck height, where the simulation supports the player. Both evacuation routes and the yards were inspected separately from the bot route, at 496 positions per quality tier. The second sheet identifies stops in the district survey by number.

At peak load the nearest people, contact shadows and action poses continue at full rate. Distant background bodies can hold a pose briefly and the moon shadow can update as slowly as once per six ticks. The shared renderer now transfers just the occupied rows of finished crowd poses. Close explosions can still obscure the player briefly, especially near the first crater.

The bot reached the result at tick 9,433 with 100 HP in all four render configurations. Across 116 comparisons the tick, player transform, health, phase and visibility matched the original. All six strict L7 simulation fingerprints matched. The nine character sources seen on the route used the fitted models on both tiers, including 756 corpse draws.

| Renderer | Tier | Load s | Lowest mean fps | Worst p95 ms | Slowest frame ms | Second wave fps | Coach fps |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | HIGH | 11.68 → 3.06 | 48.65 → 58.54 | 33.4 → 16.8 | 33.4 → 33.3 | 60 | 59.51 |
| WebGPU | HIGH | 5.25 → 2.82 | 38.92 → 60.00 | 33.4 → 16.8 | 50.0 → 16.8 | 60 | 60.01 |
| WebGL2 | LOW | 3.55 → 2.99 | 54.14 → 60.00 | 33.3 → 16.8 | 33.4 → 16.8 | 60 | 59.51 |
| WebGPU | LOW | 2.75 → 2.64 | 57.14 → 60.00 | 16.8 → 16.8 | 33.4 → 16.8 | 60 | 60 |

Measured at 1440 × 900 in one headless Chromium on Metal, seed 1. Each mean covers 120 live animation frames, with loading measured separately. The four matched windows begin at ticks 510, 2170, 7040 and 8320. Two additional windows start at 7750 in the second wave and 8910 on the coach, the highest triangle count in the capture run. WebGL2 missed a refresh during departure on both tiers (33.3 and 33.4 ms). Load times include warm-up and vary with the browser cache. The first cold HIGH WebGL2 capture took 13.77 s, so the 3.06 s timing is not a cold-start guarantee.

To repeat the checks with a local QA preview on 4671, run the following from the repo root. Change the output tag when comparing builds. The second command measures the original four windows. Add `--entry-tick=7750` or `--entry-tick=8910` with a fresh tag for the extra passes. Repeat the last two commands with `high` in place of `low`.

```sh
node docs/reports/astra-cast/rescue-route.mjs 4671 check "" L7
node docs/reports/astra-cast/rescue-route.mjs 4671 check "" L7 --timings
node docs/reports/astra-cast/district-sweep.mjs 4671 streets webgpu low L7
node docs/reports/astra-cast/infected-route.mjs 4671 poses low L7
```

## L6 · The Subway · 14 Dec

[Eight paired moments, WebGL2 HIGH](tunnel.jpg) · [Keyboard, mouse and touch](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/thumbs.jpg) · [Flashlight detour](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/lantern.jpg) · [Station and street at 1.5×](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/northgate.jpg)

Open The Subway in the level picker. Watch the route in the QA build with `?debug=true&inspect=1&level=L6&bot=complete`. Move with WASD, turn with the mouse or arrows, use the existing action keys and click the canvas for pointer lock. On touch, move with the left thumb and look with the right. The four strips show keyboard, pointer, landscape touch and portrait touch. Each goes from rest to moving, turning and acting.

Lakeshore now opens at eye level. A stalled train sits opposite a tiled sunset mural. Orange lamps in the shelter give way to the red signals in the tunnel when the power fails. Pass the five pump rooms and climb between the railings to reach the shops and viaduct. The optional lamp near the shelter follows the camera. The bot takes the unlit route, so the lamp sheet follows a separate pickup run.

The view uses the active survivor's forearms and the original equipment sockets. Looking up and down moves the view, hands and beam. Hit resolution remains horizontal. The escort can briefly obscure the view on the stairs. The director and replay continue to use the original game coordinates.

The WebGPU survey covered 121 positions in four directions on HIGH and LOW, including each service room, both stair runs and the full street. The sheet shows HIGH above LOW. The 179 live placements matched on both settings. All 2,564 recorded infected poses used the rebuilt figures.

All four bot runs finished with 100 HP at tick 11,652. Each matched the previous route at all 32 comparison points. Six strict simulation checks matched. The platform at 4,650 drew 647,565 triangles in 240 calls on HIGH and 303,173 in 213 on LOW.

[Frame windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/tunnel-times.csv) compare setup and live play on the same Mac at 1440 × 900. Each window uses 30 settling frames and 120 measured frames. The first four comparisons cover the shelter, breach, retreat and exit. The final column adds the platform crowd around tick 4,650 in the rebuilt station.

| Renderer | Tier | Load s | Lowest mean fps | Worst p95 ms | Slowest frame ms | Platform fps |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | HIGH | 2.24 → 2.09 | 60.00 → 60.00 | 16.8 → 16.8 | 16.8 → 16.8 | 60 |
| WebGPU | HIGH | 2.08 → 2.05 | 60.00 → 60.00 | 16.8 → 16.8 | 16.8 → 16.8 | 60 |
| WebGL2 | LOW | 1.87 → 2.27 | 60.00 → 60.00 | 16.8 → 16.8 | 16.8 → 16.8 | 60 |
| WebGPU | LOW | 1.78 → 1.87 | 59.51 → 60.00 | 16.8 → 16.8 | 33.3 → 16.8 | 60 |

## L5 · Aftermath · 14 Dec

[Eight paired moments, WebGL2 HIGH](embers.jpg) follow the same route through the cellar, lane, arcade, chapel, coach, civic square, pharmacy and shutter. The left column of each pair shows the earlier campaign build. Open the fifth mission from the picker or watch the QA inspection bot with `?debug=true&inspect=1&level=L5&bot=complete`.

The shop floor has fallen into the cellar. Light reaches the workbench through gaps between the joists. Outside, the broken church, hollow apartments and burned coach frame the search. Only fragments of the fair survive above the barricades. A glaze of ash leaves the crossing visible as the group reaches the tiled stairwell.

- [Cellar and lane](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/transom.jpg) · [Hardware store and apartments](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/empty-bays.jpg) · [Chapel and coach](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/vaults.jpg)
- [Waterfront and crossing](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/barricades.jpg) · [Ash and descent](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/platform.jpg) · [Shelter queue](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/concourse.jpg) · [All 37 street casualties at both tiers](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/quiet.jpg)

The same 885 live placements across 62 models and 68 model and decay combinations were present before and after the rebuild. The authored layout also has four rubble piles absent from both live surveys. Both quality settings use the rebuilt models. The exterior sweep covers 340 positions per tier on WebGPU at 1.5×. The cutaway can leave a faint stipple at the edge of the hall. The broken station roof deliberately opens in the stair view.

The bot finished at progression with 100 HP at tick 12,789 in all four configurations. All 33 route samples per run match the baseline. Both quality settings passed the three strict simulation comparisons. The HIGH draw peak was 555,240 triangles in 200 calls near the pharmacy at tick 7,350. LOW peaked at 257,483 in 156 calls at 3,340.

[Paired frame windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/embers-times.csv) cover the lane, civic square and final descent at 1440 × 900. Each window uses 30 settling frames followed by 120 live frames. Times show before → after on the same Mac. Setup measures level load. The final column adds a separate live window around the HIGH peak.

| Renderer | Tier | Load s | Lowest mean fps | Worst p95 ms | Slowest frame ms | Pharmacy fps |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | HIGH | 6.52 → 2.27 | 60.00 → 60.00 | 16.7 → 16.8 | 16.8 → 16.8 | 60.01 |
| WebGPU | HIGH | 4.12 → 2.11 | 60.00 → 60.00 | 16.8 → 16.8 | 16.8 → 16.8 | 60 |
| WebGL2 | LOW | 3.03 → 2.29 | 60.00 → 60.00 | 16.8 → 16.8 | 16.8 → 16.8 | 60 |
| WebGPU | LOW | 2.69 → 2.06 | 60.00 → 60.00 | 16.8 → 16.8 | 16.8 → 16.8 | 60 |

Loads are single observations with different cache histories. The live samples cover the busiest measured view, not a continuous frame trace of the entire mission.

## L4 · The Safe City Falls · 14 Dec

[Eight paired moments, WebGL2 HIGH](fair.jpg) follow the same seed from the first bend to the cellar. The earlier build is on the left. The right side opens on the district from the coach, pulls back over the clock and cupola as the convoy arrives, then settles close behind the courier. The lighthouse on the paving ties the camp to the waterfront. As each line falls, the light shifts from clear sun to amber smoke and the parked vehicles catch fire on the way back to the shop.

- [Convoy and handover](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/approach.jpg) · [Civic centre](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/civic.jpg) · [Registration and tents](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/intake.jpg)
- [Parish and gardens](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/parish.jpg) · [Memorial court](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/garden.jpg) · [Roofs, trees and seawall](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/roofline.jpg)
- [Scripted vehicles](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/relief-fleet.jpg) · [Retreat and cellar](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/fallback.jpg)

All 832 placements across 53 kinds use rebuilt models. The street surfaces, railings, retaining walls and planted borders follow the generated layout. The coach keeps its seat anchors. The lookout beyond the fence and the rooftop views in the inspection sheets are camera probes outside the normal route.

To repeat the check, use a local QA preview with [rescue-route.mjs](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rescue-route.mjs). Pass the port, an output tag, an empty renderer filter and `L4`. Append `--timings` for the eight live windows. A separate run with `--timings --entry-tick=1640` covers the widest approach to the square. For the sweep, run [district-sweep.mjs](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/district-sweep.mjs) with the port, tag, `webgpu`, each quality, `L4` and `--structures`.

All four bot runs finished at tick 18,728 with 99.7 HP. Player transforms, phase, health and visibility match all 27 original route samples per run. Six of six simulation signatures match, with a separate 14,400 tick limit for the longer hash probes. The peak draw count came on arrival at tick 1,730 with 371 calls and 1.44 million triangles on HIGH.

[All 64 paired windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/fair-times.csv) compare before → after on the same Mac at 1440 × 900. Each value summarizes eight windows of 120 live frames each, after 30 settling frames. Load measures level setup. Arrival is one additional window on the new camera.

| Renderer | Tier | Load s | Lowest mean fps | Worst p95 ms | Slowest frame ms | Arrival fps |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | HIGH | 3.89 → 3.19 | 59.02 → 60.00 | 16.8 → 16.8 | 33.4 → 16.8 | 60 |
| WebGPU | HIGH | 3.67 → 3.03 | 60.00 → 55.82 | 16.8 → 33.3 | 16.8 → 33.4 | 60.01 |
| WebGL2 | LOW | 3.62 → 3.40 | 60.00 → 57.60 | 16.8 → 16.8 | 16.8 → 33.4 | 60 |
| WebGPU | LOW | 3.40 → 2.89 | 59.51 → 60.00 | 16.8 → 16.8 | 33.4 → 16.8 | 60 |

The bottleneck was the south breach at 7,812. WebGPU HIGH had nine frames over 25 ms and WebGL2 LOW had five. The arrival and the north breach stayed near the 60 Hz display limit. These measurements cover the sampled route, with no claim about every frame or other hardware.

## L3 · The Police Collapse · Reaccepted 14 Dec

[The reported corner at 1.5×](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/frontages.jpg) shows WebGPU HIGH in the first two rows and LOW in the last two. The left column is the reopened build. The right shows the rebuilt chemistry shop and café, brick walls, planted beds and cedar screens. The first pair is at x −50.8, z 10.5. The second looks back from x −40, z 9.

[Four houses before and after](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/porches.jpg) pairs the same WebGPU HIGH cameras at 1.5×. The new porches are on the right.

[The station and evacuation yard](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/yard.jpg) shows WebGPU HIGH followed by LOW at 1.5×. The front lamp at the boarding line shares its existing light with the new optical head.

[Patrols, parking and a rollover](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/traffic.jpg) compares four 1.5× WebGPU LOW stops. Ten car models and seven damage variants share the same placements.

[Coach, convoy and freight](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/transit.jpg) compares four 1.5× WebGPU HIGH stops. The boarding windows use the original seated cast and the light-blue locomotive now stands on a gravel siding.

[The lookout and boarding lane](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/checkpoint.jpg) pairs WebGPU HIGH then LOW at 1.5×. The open decks stay beneath the guards while the courier passes through the reveal area.

[The bridge, back garden and electrical yard](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/maintenance.jpg) compares three WebGPU LOW stops at 1.5×. The exterior garden stop is four metres east of the shed centre.

[Both ramp bends](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/switchback.jpg) shows WebGPU HIGH then LOW at 1.5×. The switchback replaces the production ramp in place. All 19 collision markers and all three lamp transforms match at every tier.

[Street fixtures](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/fixtures.jpg) pairs four 1.5× WebGPU LOW stops. Compare the lantern and flower boxes, the portable message board and the service cables at the edge of the depot.

[Abandoned carts and barricades](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/carts.jpg) shows five WebGPU LOW stops at 1.5×. The wire trolley, garden barrow, crumpled wayfinder, breach and overturned furniture are on the right.

[The perimeter and elevated road](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/perimeter.jpg) pairs 1.5× WebGPU LOW stops on the quay, outside the yard, at the east wall and on the span. The gates and ramps follow the existing survey.

[Gardens and verges](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/verges.jpg) pairs four 1.5× WebGPU HIGH stops. Look at the cherry, plane trees, the river walk and the lorry tyres in direct light. The six new models use the wind-driven foliage renderer.

[Eight side streets and yards](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/sweep.jpg) pairs WebGPU LOW views at 1.5× with the reopened build. These include the café beside the privacy fence where the old survey missed the red wall. The full survey uses 527 viewpoints per quality.

The rebuild covers the station, all six shop types, all four house types, street and checkpoint equipment, the parked fleet, gardens, rubble, 83 terrace walls, the river and the ramp. The route and timing table below use the rebuilt version. The companion inventory below covers the shared L2 street models.

[Infected detail at 1.5×](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/turned.jpg) pairs WebGPU HIGH and LOW before and after the detail-band change, from top to bottom at the Annex outbreak, the market, the precinct and Oak. The fitted crowd path was observed on 6,688 sampled infected poses per quality across L1–L3. A separate delivery check covers all 81 turned-resident bakes. The shots include only the variants encountered by the bot.

Choose **The Police Collapse** in the level picker. [Compare eight stops with the build before the L3 rebuild](corridor.jpg). The WebGL2 HIGH sheet pairs the same seed, zoom and tick. Commerce and Oak Avenue use the wider 1.5× view.

The station now has a muster yard, an incident tent and a second line of barricades. The cruiser lenses and their pools of light alternate together. A line of overturned cars leads into residential gardens and narrow brick paths. The view looks over the fences and clears the shop between the camera and the squad. Rising smoke catches light along its lower edge. The final ramp crosses a freight siding into a checkpoint with guard towers, waiting families and marked bus stands.

The campaign bot reached progression at tick 11,659 with 100 HP in WebGL2 and WebGPU at both quality settings. Player positions matched the pre-art WebGL2 HIGH run at all 24 stops. All six strict simulation comparisons matched. The busiest geometry sample was the last approach at 10,610. It submitted 1,049,605 triangles in 299 draws on HIGH and 621,052 in 236 draws on LOW.

The six seated people are background animation. The barricades are dressing, and the overturned cars keep their old collision footprints. The camera can fade an entire shop to show the courier and dog. The patterned floor remains visible during the fade. Neither the cutaway nor the deeper scenery below the elevated road opens a new path.

[All eight timing windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/corridor-times.csv) use the live bot in one headless Chromium on Metal at 1440 × 900. Each window settles for 30 animation frames and records the next 120. The table shows the lowest average and worst p95. The display caps cadence at 60 Hz. These windows sample the mission and cannot establish uncapped GPU capacity. Setup is one local loadLevel call per configuration. The after measurements ran in isolation. Treat setup differences from a single load as approximate.

| Backend · tier | Lowest mean fps, before → after | Worst p95 after | Longest frame after | Level setup, before → after |
|---|---:|---:|---:|---:|
| WebGL2 · HIGH | 59.50 → 56.69 | 16.80 ms | 49.90 ms | 2740 → 3287 ms |
| WebGL2 · LOW | 60.00 → 59.02 | 16.80 ms | 49.90 ms | 2791 → 3251 ms |
| WebGPU · HIGH | 60.00 → 58.54 | 16.70 ms | 33.40 ms | 3672 → 3266 ms |
| WebGPU · LOW | 60.00 → 60.00 | 16.80 ms | 16.80 ms | 2723 → 3275 ms |

The checkpoint surge was slowest. The worst WebGL2 frame took almost three refresh intervals, even with p95 below 17 ms. All four means at the surge cleared 55 fps. None of the 96 camera samples reported a renderer error. All 109 architecture tests, 174 selected local tests, typecheck and 2,198 asset validation rows passed. Changed-file ESLint found zero errors and five existing long-function warnings.

## L2 · The Failed Rescue

[Street and garden sweep](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/backyards.jpg) shows four 1.5× comparisons on WebGPU HIGH, repeated on LOW. The new survey checks 273 positions per tier. It covers the service yards as well as the rescue route. The timing table and eight paired stops use the final street kit.

Choose **The Failed Rescue** in the level picker. [Compare eight stops before and after the rebuild](rescue.jpg). The WebGL2 HIGH pairs use the same seed, tick and zoom, with a wider 1.5× view at the bridge. The baseline uses the post-migration cast, the earlier street and the original engine.

Station 3 has a working bay and a reserve engine. The wall reels and lockers sit behind the crew. The lamp reflections break up in the water around the apron drain. Follow the engine past the smoking wrecks to the produce stand at Grove Market. The escape turns past the coffee shop, through the gardens and onto a continuous bridge deck. Framing opens around the truck, then steepens along the escape lane to look past the blossom canopy. Fire and ash use the existing effects pools. The level supplies the fire locations and their time alight.

The seed 1 campaign bot reached progression at tick 11,188 with 99.068 HP on both tiers of both backends. All 19 player transforms matched the pre-art run. The highest sampled triangle counts were 1,084,001 HIGH at tick 1,495 and 446,197 LOW at tick 11,130. Peak draw counts were 308 and 250 at tick 3,264.

[Timing data for all eight windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/rescue-times.csv) · Headless Chromium on Metal, 1440 × 900, one browser at a time. Each measurement resumes the bot, settles for 30 animation frames and times the next 120. The table reports the lowest of the eight averages and the largest p95. Setup is one local loadLevel call per configuration after app startup. Frame cadence is capped at 60 Hz. These samples do not measure uncapped GPU capacity or the entire mission.

| Backend · tier | Lowest mean fps, before → after | Worst p95 after | Longest frame after | Level setup, before → after |
|---|---:|---:|---:|---:|
| WebGL2 · HIGH | 60.00 → 60.00 | 16.70 ms | 16.80 ms | 3102 → 3538 ms |
| WebGL2 · LOW | 60.00 → 60.00 | 16.80 ms | 16.80 ms | 3122 → 3241 ms |
| WebGPU · HIGH | 60.00 → 60.00 | 16.80 ms | 16.80 ms | 2950 → 3259 ms |
| WebGPU · LOW | 60.00 → 60.00 | 16.80 ms | 16.80 ms | 2811 → 2889 ms |

In the trial, the gate dropped to 54.96 fps on WebGL2 HIGH and 54.55 on WebGPU HIGH. A moving car tested every vertex against the road when its detailed model arrived. Reusing the road height bound removed the long frames without changing wheel placement. The closed engine door still hides the courier during the ride. Fire on the route is decorative. Other seeds and devices can change the view and performance.

For a local QA build served on port 4671, run the first command on the baseline and the second on the new version. Run the third once per tag, changing the tag to match the build. The baseline was the round 206 migration build (b735afb0) with the original engine model. The fourth command checks matching simulation states and writes the sheet. Use the same tags for the timing comparison in the final command. The archived CSV also includes the slower intermediate pass as `trial`.

```sh
node docs/reports/astra-cast/rescue-route.mjs 4671 after206 webgl-high L2
node docs/reports/astra-cast/rescue-route.mjs 4671 round220 '' L2
node docs/reports/astra-cast/rescue-route.mjs 4671 round220 '' L2 --timings
node docs/reports/astra-cast/rescue-sheets.mjs after206 round220 webgl-high L2 --pairs=49,1800,2328,3750,4032,5100,10380,11130w
node docs/reports/astra-cast/shift-times.mjs after206 round220 L2 --route-only
```

**Restructuring checks** · The bot finished L1 at tick 6,919 and L2 at 11,188 with matching health and positions at 27 stops. Both architecture projects passed 109 checks. Typecheck passed. ESLint found no errors or new warnings. Nine existing long-function warnings remain in tests and asset tools. This worktree predates the npm alias for `test:changed`. I used main’s local planner on this worktree, which ran 171 tests in 49 files. All passed after the prone arm correction. The planner left 39 files for the wider test phase. The six L9 simulation fingerprints matched on HIGH and LOW.

[Click comparison](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/picking.mjs) · Run `node --import tsx/esm docs/reports/astra-l1c/picking.mjs` from the repository root with the branch base available. Both selectors gave the same result at 745,200 sampled pixels on matching poses. The changed animations moved 0.70% of fixed-pixel selections.

**Ride checks** · [Cab, bike and coach checks at 1.5×](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/seats.jpg) on WebGL2 HIGH and LOW. The closed engine door occludes the courier during the ride. The APC in the sheet uses the external view so the driver and glass can be inspected.

**L9 driving** · [The driver’s seat](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/driver.jpg) · [Keyboard, mouse and touch](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/driver-controls.jpg). Switch cameras with V or tap the view name.

**Resident review** · [Face exposure in the street and on the apron](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/face-light.jpg) · [Faces and accessories](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/faces.jpg) · [Afternoon game camera](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/face-game.jpg) · [Original and restored assignments](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tones.csv)

**Campaign update** · [See the L1–L10 cast, motion reels and updated districts in L2–L10](../astra-cast/README.md) or [compare the shared effects in three live encounters](../astra-cast/index.html#figures/fx-live). This page records the original L1c study. The ordinary L1 button now uses the shared campaign cast. The older comparisons below retain the original L1 reference frames.


[![A first look at Maple and Pine, the courier and her corgi](sunset-grove.jpg)](sunset-grove.jpg)

The same cold-chain parcel, the same short walk to the depot, the same very bad morning. I wanted the neighborhood to look like a place people take care of. The chain baskets on the street lamps, flowers escaping over the fence rails and hand-lettered windows are still there when the neighbors start chasing you.

**[Compare the cast to the version the owner played](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cast-review.jpg)** · **[Loop the courier’s run](actions.html#courier/5)** · **[Loop the lunge](actions.html#pursuit/10)** · **[Browse all eight studies](#paired-animation-studies)**

## Play

From this worktree on `lane/astra-l1c`, run the local server with the project dependencies installed.

```sh
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4617 --strictPort --configLoader runner
```

[Open the title screen](http://127.0.0.1:4617/), choose **Start game**, pick a survivor if prompted and select the normal **L1**. The old 1c link and extra button have been retired.

## Archived comparison runs

**[Open the comparison viewer](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/compare.html)** in a local browser, or [use the dev server](http://127.0.0.1:4617/docs/reports/astra-l1c/compare.html). Choose a moment, switch quality or lens, and drag the divider in **Wipe** mode. In **Cast in motion** and **Bike transfer**, select a tick to compare all 42 matched close-ups from the live game. **Study movement** lets you select a rig and a clip, step frame by frame or loop eight samples. The 30 collections cover 289 rows and 2,312 poses. The viewer reads the JPEGs beside it. It also works offline with `studies.js` and the images present.

In **Parcel exchanges**, compare [the depot on desktop](compare.html#counter/1/1/low/pair) and the Annex in [portrait](compare.html#portrait/2/1/low/pair) or [landscape](compare.html#landscape/2/1/low/42). Switch layouts to see the same instant with a different screen shape.

Try [approaching from the west gate](compare.html#approaches/2/1/low/pair) or [standing in the doorway](compare.html#doorstep/5/1/low/42). Use the arrow keys to step through the exchange. The full sheets also show the second courier in the third column.

[![Four approaches to the Medical Annex with both couriers](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/approaches.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/approaches.jpg)

[All sixteen doorway frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/doorstep.jpg) follow the step back, the moment the technician takes the parcel and the return to play. These are controlled branches from the same delivery. The bot stops at tick 2440 and the QA controls place the player at the four starting points. All three columns share the same simulation positions, ticks and story records.

Watch [the corgi check back with the courier](compare.html#doorstep/11/1/low/pair). On the closest approach the camera looks down from the corner of the ramp so you can see both pairs of hands and the dog. He shifts back on the paving, follows the parcel with his nose, then turns one ear toward the courier. The handoff and the end of the dialogue drive the animation. Riding, warning and the later blast take priority.

[Skip the line and walk away](compare.html#skip/2/1/low/pair) or [compare all eight frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/skip.jpg). Input returns at tick 2751 in this run. The courier steps toward the gate as the technician turns back into the Annex. The camera, her stride and the dog’s glance ease out independently of the input lock. Watch his tail curl up past her heel. The top rail opens with the pickets so his face stays in view as he turns. Once the technician has the parcel, the tracker confirms the handoff and the yellow ring clears. The mission still waits for him to go inside.

The address remembers the current frame and divider. Try [the second courier at the depot](compare.html#seed7/2/1/low/pair), [the dismount](compare.html#ride/3/4/high/pair), [the street fight](compare.html#cast/5/2/high/pair) or [a wipe across the station](compare.html#1.5/10/1/low/42). For individual movements, jump to [the corgi at full stretch](compare.html#corgi/5/4), [the first bat contact](compare.html#swings/1/4), [a neighbor turning](compare.html#residents/13/4) or [the lunge](compare.html#pursuit/10/4).

**Original left, 1c right.** These are frames from the game camera with the HUD visible. Each pair uses the same seed, tick and mission state. The [cast comparison](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cast-motion.jpg) and [bike sequence](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/ride-motion.jpg) crop the live view around the actors. The [briefing](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/arrival.jpg) shows both couriers and seven viewport or quality settings. [Both parcel exchanges](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/exchanges.jpg) compare the depot and Annex on desktop, portrait and landscape touch layouts.

| WebGPU mission review | Default distance | Zoom 1.5 | 1.5× closer |
| --- | --- | --- | --- |
| HIGH | [Default](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/review-high-1.jpg) | [Wider](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/review-high-1.5.jpg) | [Closer](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/review-high-close.jpg) |
| LOW | [Default](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/review-low-1.jpg) | [Wider](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/review-low-1.5.jpg) | [Closer](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/review-low-close.jpg) |

The ten rows follow the briefing, first crossing, depot, bike, Annex, alarm, outbreak, fight, garage escape and fire station. In this game the zoom number multiplies the camera distance. I captured both 1.5 and ⅔ so you can also judge the figures at 1.5× magnification. The alarm takes over the lens at a fixed 19 m. For the bike I branched from the pickup, moved the player beside the bike with the test API and used the regular interact and movement inputs. The uninterrupted bot runs below follow the normal walking route.

[Compare the bike on a 390 × 844 touch viewport](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/ride-touch.jpg) and [watch the full mount and dismount](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/ride-motion.jpg). The rider gets off at tick 1400. The game locks the bike for 18 ticks. The keyboard prompt returns at 1418 and the touch prompt follows the ACTION button at 1419. The next ride needs a button press until the player steps away and approaches again. The rear luggage plate, cords, reflector and rolled rain cover share the cargo box mesh. This test approaches the fence head-on. A distant corgi can briefly pass behind the prompt.

| Production QA build | HIGH | LOW |
| --- | --- | --- |
| WebGL2 | [Compare HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/webgl-high.jpg) | [Compare LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/webgl-low.jpg) |
| WebGPU | [Compare HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/webgpu-high.jpg) | [Compare LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/webgpu-low.jpg) |

[![Six matched game-camera views on WebGPU HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/webgpu-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/webgpu-high.jpg)

The local worktree also contains a **46-second silent gameplay reel** at `docs/reports/astra-l1c/morning.mp4`. The edit cuts between eleven live WebGPU HIGH excerpts, including both bike transfers and the fight. It contains the brief flash at the Annex. The MP4 stays out of Git. [The capture and edit script](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/reel.mjs) and the image studies are tracked.

## What changed in the street

[The presentation switch](../../../src/levels/L1/presentation.ts) selects [the Grove renderer](../../../src/render/grove/). The original district, routes, collision, quest graph, input, health, weapons, audio and outbreak rules still run. The follow lens is a little lower. The camera that drives simulation and spawning keeps the original transform. Separate resource keys keep skins and materials apart when switching at the title screen. All new dressing is visual and has its own deterministic random stream.

- **Morning light.** Three.js node materials combine warm sunlight, cool sky fill, reflected pavement color and a glancing highlight. A [procedurally drawn canopy](../../../tools/grove/canopy.mjs) casts moving pools of sunlight. Opposite depth samples give soft contact shadows with twelve pairs on HIGH and six on LOW. The pavement joints, asphalt grit and mown lawn follow world coordinates.
- **Two deliveries.** The pickup and handover use [lower side views](../../../src/render/grove/frameArrival.ts) that keep faces, parcel and dialogue in the shot. The miniature blur uses depth to keep nearby lettering sharp even at the top of the frame. The depot pickup plaque hangs from the awning. The chalkboard, backing and lettering follow the same cutaway.
- **Maple to the depot.** The [café corner](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/maple.jpg), [shop and depot displays](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/details.jpg), [street lettering](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/streets.jpg), [twelve crossings](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/junctions.jpg) and [front gardens](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/houses.jpg) follow the old buildings and street polygons. The postal crest repeats on the welcome sign, HUD and briefing. The same marked parcel changes hands and fits the [bike](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/dispatch.jpg). At the [mailbox stop](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/ride-motion.jpg), the front wheel stays on the paving as the courier swings off. The rendered frame and rider can sit up to 59 cm back from the simulation when the nose would cross the picket fence. Nine vehicle finishes use the original body shapes and wheel contacts on [HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/driveways-high.jpg) and [LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/driveways-low.jpg).
- **Annex to the fire station.** The [Annex](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/annex.jpg) gate lamps and [bowing, breaking window](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/window.jpg) use the existing accident cues. The lower rows of the window study use reduced flashing. Foreground fixtures fade where they block the courier. Crowded health bars clear the companion and people in a hold. The garage and firehouse have distinct work areas, storage and hose racks.

[![The garage workbench and fire station apron](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/bays.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/bays.jpg)

The cover and architecture studies use a development camera with the HUD hidden. All art here comes from original code and modeling or the game's assets. No added runtime dependencies or external art downloads.

## The cast and their movement

[![The two companions, a neighbor at the café and residents in pursuit](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cast.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cast.jpg)

**[Figure sources and triangle counts for every LOD](FIGURES.md)** · **[Original and new wardrobe, front and back](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-wardrobe.jpg)**

The [paired close-ups](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cast-review.jpg) put the cast from QA build `2fd7e450` beside this revision. The camera, tick and lighting match. The approved scenery is unchanged. The courier has a curved visor, swept hair, a continuous smile, a fitted collar and webbing. The second courier retains his teal cap. The blue cap at the café has a smoothed crown. The café resident's fingers curl around a round ceramic handle.

A continuous tapered surface crosses each elbow and knee. Blender distributes the bend over several rings around the pivot. The courier also has blended fingers, shirt, spine and ponytail. The instanced crowd remaps the second joint into its existing skinning palette. Turned residents reveal torn sleeves, ragged collars and coat tails. Look for the low shoulder, the wrist that lags behind the lifted arm and the head that catches up in a short jerk.

Sixteen per-figure Blender scripts produce 48 skinned glTFs. The shared build reads the original joint locations, creates the new meshes from authored cross sections, adds fitted details in Blender, fits the armatures and exports the skins. The courier keeps her white cap, red polo, small teal bag and ponytail. The corgi keeps its cream blaze and medical panniers. The five residents, depot clerk, two lab technicians, guard and firefighter each have a living and a turned expression on one model. Hair, clothing and personal details survive the transition, so a player can recognize the neighbor who is now in pursuit.

[New motion curves](../../../src/render/characters/motion/) drive the shipped rigs at runtime. The game still selects each action and owns its duration, contact windows, damage and recovery. The courier shifts her weight on starts, stops and pivots. Moving attacks preserve her stride. Hands close around the existing grip points. The shoes, paws, bicycle and parcel use the rendered terrain and attachment targets. At the Annex the courier steps back if the door is crowded. The technician can step down to the walk or brace on the stone. The [handover](../../../src/render/characters/motion/delivery.ts) fits the back and shoulder angles to the parcel after the feet settle. In portrait, both characters use the same scale during the exchange. The collision bodies and the moment the sample changes hands stay on the original timeline. For crowds, a separate 54-row animation atlas includes distinct poses for the firefighter’s counter and the parcel carrier. The rescue pair brace together and turn their heads to opposite sides as the original timer runs out.

**[Live interaction sequence](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-game.jpg)** · **[The first greeting and interruption](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-greeting.jpg)** · **[The corgi at the alarm](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-startle.jpg)** · **[One second at the shutter](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-grip.jpg)**

These four sheets use projected crops of the real scene at zoom 1.5. The studies below sample the new tracks on a neutral stage at the same camera distance, with eight poses per row. The eye, muzzle and hand sheets isolate details. On marked attack rows the fourth frame is the contact key. The stage shows the motion directly, with simplified crowd tint. The route and live sheets show the game’s lighting, terrain, collision responses and story lens.

| Subject | Frame studies |
| --- | --- |
| Courier | [Idle, turns, walk, run, start, stop, bike](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-courier.jpg) · [Expressions](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-expressions.jpg) · [Fingers](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-hands.jpg) |
| Second courier | [Travel and bike](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-male.jpg) · [Action](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-second.jpg) |
| Corgi and neighborhood dogs | [Gaits and alerts](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-corgi.jpg) · [Muzzle and ears](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-muzzle.jpg) · [Three hounds](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-hounds.jpg) |
| Unarmed | [Seven strikes](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-fists.jpg) · [Opposite side](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-opposite.jpg) · [Rear](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-reverse.jpg) · [Combinations](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-flurry.jpg) |
| Melee | [Bat and other chains](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-swings.jpg) · [Axe and tools](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-tools.jpg) · [Attacks in motion](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-moving.jpg) |
| Ranged and impact | [Aim](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-aim.jpg) · [Shots by weapon](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-ranged.jpg) · [Advancing](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-advance.jpg) · [Hits, recovery, death and interactions](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-recoil.jpg) |
| Neighbors and staff | [Daily activities](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-shifts.jpg) · [Walk, flee, panic and turning](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-residents.jpg) · [Faces](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-neighbors.jpg) · [Rescue actions](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-aid.jpg) |
| Infected | [Shamble, run, lunge, grab and bite](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-pursuit.jpg) · [Reactions, knockdown, get-up and deaths](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-falls.jpg) · [Rescue timing](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-rescue.jpg) |
| Every resident rig | [Street clothes](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-street.jpg) · [Uniforms](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-uniforms.jpg) · [Turned residents](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-turned.jpg) · [Turned staff](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-outbreak.jpg) |

### Paired animation studies

[Open the action viewer](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/actions.html) in a browser from the checkout. Select a figure and move. Use **Space** to play or pause and **←** and **→** to advance one frame. Set ¼× speed to follow the [bat swing](actions.html#swings/1), [axe recovery](actions.html#swings/15), [corgi’s bow](actions.html#dogs/1) or [grab into bite](actions.html#pursuit/9). The address follows the selection. Use the up and down buttons to change actions. The viewer needs local MP4 playback. The strips below also work in an image viewer.

Each silent movie puts the **default distance on the left** of each pair and **zoom 1.5 on the right**. The frame strips stack default above 1.5. Both lenses sample the same pose. The 235 rows include repeat actions on different rigs. Each panel holds up to four pairs and takes just over two seconds. The movies spread each action across 33 samples to compare the motion at a common pace. The live game uses the engine's own durations. The carry study layers the hold over a walk with the carton between her hands. The neutral stage leaves out the second actor in handovers and small routine props such as the mug. See the [live close-ups](compare.html#cast/1/1/high/pair) and [café and pursuit](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cast.jpg) for the actual interactions.

| Action | Short clip | Frame strip |
| --- | --- | --- |
| Courier, bike, injuries and exchanges | [Watch](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-courier.mp4) | [Frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-courier.jpg) |
| Bat, axe, other swings and unarmed moves | [Watch](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-swings.mp4) | [Frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-swings.jpg) |
| Aiming and shots by equipment | [Watch](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-aim.mp4) | [Frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-aim.jpg) |
| Moving attacks and combinations | [Watch](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-running.mp4) | [Frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-running.jpg) |
| Corgi and three hounds | [Watch](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-dogs.mp4) | [Frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-dogs.jpg) |
| Pursuit, grab, bite, falls and recovery | [Watch](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-pursuit.mp4) | [Frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-pursuit.jpg) |
| Residents, panic, turning and rescue | [Watch](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-neighbors.mp4) | [Frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-neighbors.jpg) |
| Second courier and ten resident and crew rigs | [Watch](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-cast.mp4) | [Frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/clips-cast.jpg) |

The courier's gaze leads the turn. Her shoulders, forearms and wrists reverse at different times in a stride. A heavy swing settles through the knees after the contact key. Her free hand follows the torso, and the fingers loosen during recovery. The studio runs the same bag and hair simulation as the player. The corgi bows and tilts its head at rest. The ears flick separately in play and turn forward together on alert.

## Measurements

I used a production QA build of the game at `1ec88be1` on an Apple M4 with headless Chromium 153.0.8010.12, Metal, a 1440 × 900 viewport and device scale 1. Each row represents a fresh browser context with muted audio. The tests check the actual backend and quality tier. The eight load and chase samples used the same build, one presentation at a time.

### Loading and frame times

**Load** is the elapsed time awaiting `loadLevel('L1')` after game initialization. **View** is the view build portion of that load. Both are in milliseconds. **QA ready** measures seconds from navigation through the first settled and paused frame, including startup, streaming and the QA screenshot barrier. HIGH waits for the full streamed district. The public link can start with the nearby assets resident.

After the nine checkpoints, the harness reloads the level, advances the bot to tick 4420, resumes play, warms up for 30 frames and times 180 consecutive animation frames without screenshots. Frame intervals are in milliseconds. Draws and triangles are independent maxima over the nine sampled frames.

| Renderer | Tier | Level | Load | View | QA ready | Mean | p50 | p95 | Max | Draws | Triangles |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | HIGH | 1 | 7980 | 7746 | 26.46 | 16.76 | 16.7 | 16.8 | 33.3 | 168 | 492,328 |
| WebGL2 | HIGH | 1c | 2467 | 2224 | 21.13 | 16.67 | 16.7 | 16.8 | 16.8 | 218 | 1,103,510 |
| WebGL2 | LOW | 1 | 2348 | 2127 | 4.84 | 16.67 | 16.7 | 16.7 | 16.8 | 155 | 247,245 |
| WebGL2 | LOW | 1c | 2848 | 2614 | 5.35 | 16.67 | 16.7 | 16.7 | 16.8 | 180 | 430,907 |
| WebGPU | HIGH | 1 | 1889 | 1678 | 20.53 | 16.76 | 16.7 | 16.7 | 33.4 | 168 | 492,328 |
| WebGPU | HIGH | 1c | 2407 | 2183 | 20.96 | 16.67 | 16.7 | 16.7 | 16.8 | 218 | 1,103,510 |
| WebGPU | LOW | 1 | 1957 | 1746 | 4.42 | 16.67 | 16.7 | 16.7 | 16.8 | 155 | 247,245 |
| WebGPU | LOW | 1c | 2506 | 2269 | 4.99 | 16.67 | 16.7 | 16.8 | 16.8 | 180 | 430,907 |

Across the four 1c runs the 180-frame chase averaged **16.67 ms**. The longest interval was 16.8 ms. HIGH added up to 50 draws and 611,182 triangles at the sampled maxima compared with L1. On LOW, the 1c peak fell to 180 draws and 430,907 triangles. Draws and triangles are sampled independently.

The first WebGL2 HIGH control took 7.98 s to load L1, with 7.75 s spent building its view. A separate repeat of the same control took 2.05 s including 1.82 s in the view. All nine checkpoints agreed. The other three controls took 1.89–2.35 s. Their matched 1c runs added 500–549 ms. These are localhost samples, sensitive to cache and warm-up state.

### Uninterrupted play

The bot plays at normal speed to the result after the opening settles. All eight uninterrupted runs use the same QA build at `1ec88be1`, including new L1 controls. The harness records simulation ticks and animation frame timestamps, with no screenshots, manual stepping or second browser. [The full timing data](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/playthrough.csv) breaks each run down by mission segment.

| Renderer | Tier | Level | Frames | fps | Mean ms | p95 ms | p99 ms | Over 25 ms | Worst ms | Worst tick |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | HIGH | 1 | 6886 | 59.72 | 16.75 | 16.7 | 16.8 | 11 | 133.4 | 5543 |
| WebGL2 | HIGH | 1c | 6910 | 59.92 | 16.69 | 16.8 | 16.8 | 4 | 116.7 | 6518 |
| WebGL2 | LOW | 1 | 6919 | 60.00 | 16.67 | 16.8 | 16.8 | 0 | 16.8 | 802 |
| WebGL2 | LOW | 1c | 6919 | 60.00 | 16.67 | 16.8 | 16.8 | 0 | 16.8 | 818 |
| WebGPU | HIGH | 1 | 6895 | 59.79 | 16.72 | 16.7 | 16.8 | 8 | 133.3 | 5543 |
| WebGPU | HIGH | 1c | 6919 | 60.00 | 16.67 | 16.7 | 16.8 | 0 | 16.8 | 6648 |
| WebGPU | LOW | 1 | 6918 | 59.99 | 16.67 | 16.8 | 16.8 | 1 | 33.4 | 6872 |
| WebGPU | LOW | 1c | 6919 | 60.00 | 16.67 | 16.7 | 16.8 | 0 | 16.8 | 789 |

Across 27,667 measured intervals, 1c averaged **59.92–60.00 fps**. Four intervals exceeded 25 ms, all on WebGL2 HIGH near the fire station. They lasted 33.3, 116.7, 33.3 and 33.4 ms at ticks 6491, 6518, 6520 and 6849. The WebGPU HIGH pass and both LOW passes topped out at 16.8 ms. A separate uninterrupted WebGL2 HIGH repeat on 1c reached the same result with 6,919 measured intervals, 60.00 fps and a maximum interval of 16.8 ms. The cause of the earlier hitch is unresolved. The table retains the first pass. Original L1's longest HIGH frames fell at tick 5543 in the escape on both renderers.

**Longest frame in milliseconds on HIGH**

| HIGH segment | WebGL2 L1 | WebGL2 1c | WebGPU L1 | WebGPU 1c |
| --- | ---: | ---: | ---: | ---: |
| Opening and depot | 16.8 | 16.8 | 16.8 | 16.8 |
| Delivery and Annex | 50.0 | 16.8 | 50.0 | 16.8 |
| Alarm | 66.7 | 16.8 | 66.7 | 16.8 |
| Outbreak and fight | 83.4 | 16.8 | 83.3 | 16.8 |
| Garage | 16.8 | 16.8 | 16.8 | 16.8 |
| Escape | 133.4 | 16.8 | 133.3 | 16.8 |
| Fire station | 33.3 | 116.7 | 33.4 | 16.8 |

### What the player waits for

The public build skips the 3D title scene on the direct link. These are three fresh-context launches for each configuration using a local preview. The timer starts at navigation and stops when the opening card is gone and the mission button has layout.

| Public launch | Run 1 | Run 2 | Run 3 |
| --- | ---: | ---: | ---: |
| Desktop, default link | 2.99 s | 2.87 s | 2.90 s |
| Desktop, LOW, male courier | 2.83 s | 2.78 s | 2.88 s |
| 390 × 844 touch viewport, LOW | 2.78 s | 2.78 s | 2.80 s |

## Verification and limits

- The offline action viewer passed a headless checkout test for all 235 action rows. The test seeks into each pair, checks the selected URL, wraps between first and last frames, loops the run and opens the axe clip on a narrow screen. The movie build also decodes every frame and checks both panels for motion. A moving image alone cannot verify foot contact. The focused tests and live frame strips cover that separately.

- The completion bot ran seed 1 through the existing mission. [All 72 checkpoint records](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/checkpoints.csv) match exactly on tick, player position and yaw, health, phase and live infected count across renderers, tiers and presentations. The sampled ticks are 3, 1100, 1700, 3000, 4200, 4800, 5400, 6500 and 6919. The final state is the result with 62.625 health, rounded, and 59 infected live. No page, console or renderer errors occurred during the comparison.
- In the earlier route study, [the second courier on seed 7](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/second.jpg) completed the mission at tick 6897 with 95.4 health and 59 infected live. All nine checkpoints matched across four LOW runs in development, covering both presentations on WebGL2 and WebGPU at zoom 1.5.
- The public build passed its scan of 1,175 modules with no test modules or markers. Each public launch check exercised start, movement, restart and touch. Three fresh picker checks switched 1c → original L1 → 1c in the same page. They verified the active presentation, URL and HUD after each change.
- `npm run verify -- E19` passed. This runs typecheck, lint and the full default test suite. The final gate passed 447 tests in 106 files with zero lint errors and 118 existing warnings. All 61 focused tests passed separately. The focused tests cover [skins](../../../tests/levels/L1/grove-figures.test.ts), [motion and timing](../../../tests/levels/L1/grove-motion.test.ts), [foot contacts](../../../tests/levels/L1/grove-contacts.test.ts) and [street geometry and overlays](../../../tests/levels/L1/grove-street.test.ts).
- The timings measure browser frame delivery on one machine with a roughly 60 Hz cadence. GPU headroom, physical phones, Safari and manual WebGPU play remain unmeasured. The timed runs use one seed. Two seeds cannot cover every crowd configuration. Localhost excludes network latency. WebGPU logged zero-vertex draws on both levels and a zero-index draw on 1c. A diagnostic replay traced empty draw ranges to startup effects, including the 1c motion trail. Original L1 also logged a multiple-KTX2-loader warning. Vite reports a large bundle.
- In the earlier handover study, across 18 LOW WebGPU runs at zoom 1.5, the two wrist midpoints were 14–21 mm apart on either side of the transfer. The vertical difference was at most 3 mm. The rendered sole heights rounded to the surface within 1 mm during contact and the hold. These checks used nine approaches per courier on a desktop and a phone-sized viewport. The new close shot separates the corgi and the courier. The landing keeps its exterior wall as control returns, and the courier's staged step blends into her live movement over 32 ticks.
- The stage isolates the actions, so the seated study has no bench and the transfer has no second set of hands. The two actors and the mug appear in the live captures. Fingers can overlap the prop silhouettes, especially in the tight café angle. The full body and cupped fingers use more triangles than the earlier cast. See [the LOD table](FIGURES.md) and the sampled totals above.
- Flowers and trim follow walkable boundaries but add no colliders. Actors can overlap them. Some original sign textures soften up close. Contacts can briefly intersect after a large test-time jump. In a dense crowd an enemy bar may rise well above its owner to clear a face. In the last station checks none crossed the courier, another bar or a protected head in 2,340 sampled frames.

## Reproduce

Run from the worktree root. [The work log](PROGRESS.md) records iterations, failed attempts, asset details and the next checks. [The cast table](FIGURES.md) includes the headless Blender commands. The comparison scripts use Playwright, ImageMagick 7 and the macOS supplemental Arial Bold and Georgia Bold Italic fonts. All browser checks run headless. Keep the timing passes isolated.

To check the committed comparison without a server, run `node docs/reports/astra-l1c/check-viewer.mjs`. It opens the local page in headless Chromium and verifies 16 frame links, 164 pairs, the touch layouts and all the rows in the clip selector. It also checks opening a link while a pose update is pending.

### Game camera and clip studies

With the development server on port 4617, run the following in a second terminal. The review script checks the shared simulation state and the camera settings for each pair. The motion script regenerates the clip index for the viewer. Pass `--index` to update only the names.

```sh
node docs/reports/astra-l1c/review.mjs
node docs/reports/astra-l1c/portraits.mjs
node docs/reports/astra-l1c/portraits.mjs touch
node docs/reports/astra-l1c/exchanges.mjs
node docs/reports/astra-l1c/approaches.mjs
node docs/reports/astra-l1c/second.mjs
node docs/reports/astra-l1c/motion.mjs
node docs/reports/astra-l1c/animation.mjs
node docs/reports/astra-l1c/stills.mjs
node docs/reports/astra-l1c/compare-cast.mjs
node docs/reports/astra-l1c/check-actions.mjs
node docs/reports/astra-l1c/greeting.mjs
node docs/reports/astra-l1c/beats.mjs
node docs/reports/astra-l1c/beats.mjs startle
node docs/reports/astra-l1c/beats.mjs grip
```

[Stills](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/stills.mjs), [street signs](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/streets.mjs), [window](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/pane.mjs) and [vehicles](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cars.mjs) run the same way. Run the vehicle script once with no argument and again with `low`. For the local movie, run `node docs/reports/astra-l1c/reel.mjs` with the dev server running. The recorder samples CDP frame timestamps at 30 Hz and uses FFmpeg with macOS VideoToolbox.

### Production comparison

```sh
MI_BUILD_CACHE=off npm run build:qa
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4618 --strictPort --configLoader runner
```

In a second terminal, run the following sequentially. The raw images, times and console diagnostics go under `test-results/astra/comparison/` and `test-results/astra/realtime/`.

```sh
node docs/reports/astra-l1c/capture.mjs
node docs/reports/astra-l1c/make-sheets.mjs
node docs/reports/astra-l1c/playthrough.mjs
```

### Public launch

Stop the QA preview before rebuilding the same output directory.

```sh
MI_BUILD_CACHE=off npm run build
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4619 --strictPort --configLoader runner
```

Run `node docs/reports/astra-l1c/launch.mjs 4619` three times in succession in the second terminal to collect the nine launch times and three picker sequences. The script uses the visible UI without test hooks. The raw screenshots land in `test-results/astra/launch/`. The comparison sheets and studies are tracked in this report directory.

## Browser QA needed

- In L6 test pointer lock, release and reacquisition, strafing, arrow-key turns and right-thumb touch look in the first-person view.
- In L9 steer with the mouse above and below the horizon. Toggle between cab and chase at the same cursor position and check steering continuity and feel through the hidden overhead simulation camera.

- Check each timeOfDay grade in motion, including low-quality shadows, indoor transitions and threat contrast.
- Check the courier to survivor outfit change in L2–L10 at spawn, after restore and on entering a vehicle.
- Check the seat offsets in `src/data/vehicles.ts` around lines 139 and 208 from both sides of the cab. Inspect the backpack, feet and companion seats.
- Replay L2 and L3 on both tiers with the new generated colliders. Check the rescue apron, market, checkpoint, side alleys and evacuation route for blocked movement, projectile contact and stranded followers. The placement ledger in PROGRESS.md identifies every change.

## Runtime art ownership

CivilianBatch builds the pose atlas once per prepared clip through civilianPoseAtlas. The movement functions in characters/motion supply joint transforms for that bake. CivilianPose selects a clip row and the existing crowd palette drives playback and picking. Floor contact depends on the outfit vertices and inverse binds, so a single fixed library clip cannot settle every outfit. Keep playback and blending in the crowd animator.

Building names and frontage panels belong in facadeSigns and DistrictSigns. signCanvas supplies canvas drawing primitives for prop surfaces such as mailbox decals, movable boards and platform art. These surfaces follow their own meshes and UVs, outside the district facade atlas. Sculpt reports uploads over 30,000 triangles or 65,535 vertices while preserving the drawn object.
