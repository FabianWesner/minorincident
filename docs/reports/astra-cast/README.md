# Minor Incident · The campaign cast and districts

[![The two survivors, from delivery to full equipment](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/outfits-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/outfits-high.jpg)

**[Compare all ten chapters](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/campaign.jpg)** · **[Open the offline review viewer](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/index.html)** or use [the local server](http://127.0.0.1:4617/docs/reports/astra-cast/index.html). The viewer switches between costume boards, frame-steppable action clips and matched gameplay views. It works with the images and movies beside it in this directory. Choose **Game camera**, select L2 through L10 and switch **Chapter overview** to a route moment. The renderer and camera controls change both sides together. Copy the address bar to return to the same board, reel or camera setting. Try [the courier in close combat](index.html#motion/female-contact), [the L7 corridor at 1.5×](index.html#game/7/9/webgpu-high/1.5), [L8 at the lagoon](index.html#game/8/5/webgl-high/1) or [effects under load](index.html#figures/fx-live).

The [L2 rescue](#l2--the-failed-rescue), [L3 collapse](#l3--the-police-collapse), [L4 evacuation](#l4--the-safe-city-falls), [L5 aftermath](#l5--aftermath), [L6 subway](#l6--the-subway), [L7 ruined city](#l7--the-ruined-city), [L8 zoo](#l8--the-zoo), [L9 drive](#l9--the-crossing) and [L10 cure](#l10--the-cure) now have dedicated district art on `lane/astra-l1c`. Both playable characters, the corgi and the civilian crowd now use the new artwork in the ordinary campaign. L1 keeps the delivery outfits. In subsequent chapters the two leads wear different field outfits, with pads, belt, vest and mask added by the existing gear progression. The daypacks follow the torso with a short delay, and the ponytail swings on its own joints. [Level 1c](../astra-l1c/README.md) retains its own wardrobe and presentation.

The seed-one bot [completed all ten chapters](#chapter-checks). The opening median was 60 fps. The [live crowd study](#shared-effects) is the important exception. At 1440 × 900 on HIGH the L7 evacuation corridor measured 31–32 fps and the L8 plaza 44–45 fps. [See the measured frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-live.jpg) before judging the build’s performance.

## L9 driving views

[Overhead and cab comparison](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/driver.jpg) · [Keyboard, mouse and touch frame strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/driver-controls.jpg)

Choose **L9** from the level picker. The APC starts in the cab. Press **V** or tap the camera button to cycle through Overhead, Chase and Cab. The hold at the rails, dismounts, evacuation and bridge scene use the original camera. The last driving view resumes when the APC is free to move. The windscreen is a fitted canvas overlay. The road, headlights and danger ahead are live 3D. A moving compass, speedometer and hull warning use the current vehicle state.

WASD and the touch stick remain vehicle-relative. For mouse-only play, hold the primary button and steer toward the pointer. High pointers project onto a distant bearing so the sky still accepts steering. The cab has less visibility behind the vehicle. Use Chase or Overhead to inspect threats on the roof. The lower angle also reveals some hard edges between ground materials in the open fields.

## Resident review

[Compare the fitted faces](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/faces.jpg), [see the moving crowd under afternoon light](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/face-game.jpg) and [check the heavy infected and Alphas](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/pallor.jpg). The campaign now uses the original 17 dyeable faces and ten fixed portraits. The [assignment audit](../astra-l1c/PROGRESS.md#140--assignment-audit) and [raw counts](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tones.csv) cover 27 resident models at each LOD. Turned residents keep their clothes and hair while exposed skin drains towards the same grey-green across all six swatches.

The [mission-start census](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/population.csv) applies all three material assignments to the same 2,574 living actors across ten chapters and six seeds. The restored counts match the original in every chapter and seed. [See the totals and method](../astra-l1c/PROGRESS.md#157--opening-population). Run `node --import tsx docs/reports/astra-cast/population.mjs` after the atlas audit to repeat it.

The head study covers 267 permitted combinations at three distances, including explicit accessories for stress testing. It uses the instanced game poses in studio light with a second capture at the focus-plane pixel size of a 900 px game view at 1.5×. The clips on earlier boards show their original build. The second sheet uses the perspective game camera in Scene Lab, with both quality settings and both renderers.

To repeat the study, use the development server below. Run the same capture commands with a different tag on the comparison build using the same scripts. The JPEG generator uses ImageMagick and the macOS Arial font.

```sh
node --import tsx docs/reports/astra-cast/tones.mjs
node docs/reports/astra-cast/face-check.mjs current webgl
node docs/reports/astra-cast/face-check.mjs current webgpu
node docs/reports/astra-cast/face-game.mjs current
node docs/reports/astra-cast/face-sheets.mjs previous current
```

## Play

From this checkout with dependencies installed, start the local server.

```sh
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4617 --strictPort --configLoader runner
```

[Start game](http://127.0.0.1:4617/) and use the ordinary level buttons. The separate [L1c shortcut](http://127.0.0.1:4617/?level=1c) still works. For a seeded inspection in development, open [WebGL2](http://127.0.0.1:4617/?test=1&quality=high&renderer=webgl) or [WebGPU](http://127.0.0.1:4617/?test=1&quality=high&renderer=webgpu). With that page open, this console snippet enters a chapter without changing a save.

```js
await __SS__.ready
await __SS__.loadLevel('L2', { seed: 1 })
__SS__.missions.begin()
__SS__.resume()
```

## Artwork and action

- Both survivors have their own crown, hair or ponytail, jacket or heart shirt, and colours for the new rounded daypacks. The field outfits keep the original silhouette cues of red tops, high-tops and contrasting packs. Indexed draw ranges switch gear without spawning extra meshes. See [HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/outfits-high.jpg) and [LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/outfits-low.jpg).
- The corgi has smaller saddle bags, independent ears, tongue, paws and tail. The chapter's own fill light keeps him legible in dark interiors.
- Twenty-seven civilian crowd models include the morning residents, shelter occupants, emergency crews and named survivors. The same body can stagger, collapse, change complexion and rise with a torn silhouette, sunken eyes and a working jaw. The schoolchild and the brother stay protected. Their studies show ordinary movement and seated poses.
- [HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/neighbors-high.jpg) and [LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/neighbors-low.jpg) show the source body, two angles, walk, flight and a turned study or wave. The source column is an asset inspection and can show normally hidden overlays. In-game skin, wardrobe and lighting are shown in the chapter pairs.
- [Triangle counts and per-figure Blender scripts](../astra-l1c/FIGURES.md) cover all three LODs. [Progress and notes on all 38 concept sheets](../astra-l1c/PROGRESS.md) include failed experiments and open work. All new art was authored from project material.

[The lion enclosure](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/enclosure.jpg) shows the same scripted pounce and night scene before and after the cat work. Both lions and both lionesses have their own glTF exports. The new fur, cheeks, teeth and mane use the existing limb masks and jaw, neck, tail and paw chains. Head turns, breath, jaw closure and tail flicks sit on the production attack clock. The Scene Lab fixture uses its own default courier. See the chapter pairs for the campaign courier.

### The cure wave and the walk home

[![Seven views from the ending, before and after](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ending.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ending.jpg)

[Compare HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ending-high.jpg) and [LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ending-low.jpg) · [Watch five cuts](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-ending.mp4) · [Study the frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-ending.jpg)

The final montage had its own cast. It now shares the campaign residents and uniforms, plus seven new fittings including the paramedic, site crew, skaters and university student. A single release clock carries the raised arm, startled recoil, crouch, costume change at 0.9 seconds and push back to standing. A leg solver uses the ankle position and both segment lengths. The guards take slightly different strides. Rosa plants before her line, looks up and twists toward the courier. Three townspeople start outside the continuous fence on the pavement.

The paired shots compare the director at `be7c961e` with the new one on the same loaded L10 scene. The standalone preview samples a private release clock. It does not install a cure, change a save or run the rest of the ending. The film uses the optional named roster and checks the courier mark during Rosa’s line. The separate gameplay courier, voice track and HUD are outside this isolated render. The cut between infected and human still changes clothing and body proportions instantaneously. Knees, elbows and head share the same beat.

| Director preview at 1600 × 900 | Cast bodies | Prepare all sets, seconds | FPS before → after | New p95 |
|---|---:|---:|---:|---:|
| WebGL2 HIGH | 70 | 5.21 → 3.82 | 60 → 60 | 16.7 ms |
| WebGPU HIGH | 70 | 4.76 → 3.68 | 60 → 60 | 16.7 ms |
| WebGL2 LOW | 47 | 4.41 → 3.42 | 60 → 60 | 16.7 ms |
| WebGPU LOW | 47 | 4.08 → 3.30 | 60 → 60 | 16.8 ms |

One development run each, 30 settling frames and 120 timed frames on the farm shot. Setup includes all scenery and shader warm-up and is sensitive to browser cache state. The separate named run showed 76 bodies on HIGH and 53 on LOW. The chapter figures below measure the ordinary playable level.

### Zoo trail

[![Zebra kick and elephant swipe](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/savanna.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/savanna.jpg)

[Compare HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/trail-high.jpg) and [LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/trail-low.jpg). The two zebra coats use curved bands of vertex colour, tapered under the belly. Healthy and infected elephants have folded ears and an articulated trunk tip. The head turn carries the jaw, ears and trunk with it. An offset ear beat and the motion of the trunk tip follow the main movement. Their hooves, feet, attack timing and collision remain on the existing tracks.

The matched Scene Lab views above show the zebra at ticks 0, 35 and 43 and the elephant at ticks 0, 41 and 60. The kick at 43 shows the courier already moving away. The orange arcs are the game's existing warnings. The rehearsal movie below plays the underlying movement rows. Use the paired scenes to judge the live warning and reaction.

### Canopy and pond

[![Gorilla, diving flock and night monkey](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/habitat.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/habitat.jpg)

[Compare HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/habitat-high.jpg) and [LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/habitat-low.jpg). The gorilla and monkey have individually modelled knuckles, tusks on the sick faces, and distinct markings across the nape for a high camera. The monkey's curved tail rides a spare spine attachment. Flamingos have a curved throat, hooked bill, folded or open wings and a dark trailing fan. A small delayed motion on the neck and wings follows the beak. The full flock overlaps at the bottom of its dive.

The paired rows compare the build at `c8fc02d8` with the new figures. They show the gorilla gathering weight and slamming at ticks 0, 59 and 67, the flock climbing and diving at 25 and 120, and a monkey under night lighting at 0 and 34. The game controls the contact, flight and warning timing. The [studio reel](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-habitat.mp4) isolates each body and its base movements.

### Recovering from a hit

[![Recovery in the game camera at 1.5](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rise.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rise.jpg)

The same Scene Lab hit lands at tick 5 on each animal. The comparison uses the previous figure build (`1a645459`) above each revised sequence. From left to right, the lion is at tick 64, the zebra at 56, 64 and 76, the elephant at 64 and 76, and the flamingo at 64. Each stays down through the hold and then raises its head as the feet come under it. The game blends poses on top of these tracks.

In the [separate motion study](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-recovery.mp4) the first two panels compare the actual source get-up with the revised animation. The lower panels show the airborne hit and the ordinary flinch. Each revised rise begins with the entire previous pose and uses the visible skin to find the floor. The loader does that work once per body and detail level. No position or timing in the simulation changes.

### Shepherds

[![Dog coats, pounce and knockdown](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/pack.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/pack.jpg)

[Compare HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/pack-high.jpg) and [LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/pack-low.jpg). The three infected coats have padded feet, pointed ears, a high saddle, a raised red ruff and a moving jaw. The source coat on each row is the corresponding original asset. The paired game views compare against `adc84073` at the same tick and crop. The right pair includes an already fallen dog behind the one recovering. Healthy walker pets in the campaign keep the separate hound rigs. The Scene Lab fixture uses its own original pets.

The [reel](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-pack.mp4) isolates each coat. The loader solves the forelegs and hind legs with inverse kinematics using their existing lengths. The new gallop uses the live foot solver's phase offsets. The spring lowers the shoulders over planted forepaws and extends all four legs during flight. The game still supplies the 39-tick warning, 27-tick recovery, lift and travel. Get-up begins on the final knockdown pose.

### Street infected

[![Seven street infected at morning and night, with the jogger approaching the courier](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/street.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/street.jpg)

[Compare the seven fittings on HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/outbreak-high.jpg) or [LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/outbreak-low.jpg). The office worker, jogger, cashier, delivery driver, suburban mother, barbecue cook and neighbour in a robe each have an individual silhouette, skin, hair and clothes. The separated sleeves and ankles bend around the existing elbow and knee pivots. A different leading shoulder, head cant and wrist delay give each body its own cadence. At contact the renderer aims each arm along its own joint chain, folds the hand in and releases over the game's recovery window.

These are the native crowd models, including sprinters and the arriving L4 crowd. A resident who turns retains their own appearance. The daylight and night fixtures use the sprinter slot to select the seven native skins. Scene Lab otherwise assigns ordinary runners a civilian look. The game-camera lunge isolates the jogger and the fixture's original courier from the pileup. A visible gap can remain at the outside of the attack radius. Both builds use the same test cast, positions and camera. No game rules changed.

The daylight lineup went from 39,750 to 44,343 triangles on HIGH and 34,604 to 39,197 on LOW. The first fitting had reached 54,797 on HIGH. Fewer rings in the mid-distance limbs brought the cost back down. Draws stayed at 37 on HIGH and 31 on LOW in both APIs.

### Emergency crews, special infected and bosses

[![Special infected under the game camera](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/roles-webgl-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/roles-webgl-high.jpg)

Compare the previous campaign build on the left with the new cast on the right. Each pair uses the same scene, camera and tick. The second view of each lineup is sixteen ticks later at 1.5. The final rows show the existing pileup fight at ticks 141 and 175. The leading arm can obscure the player briefly in this encounter.

| Renderer | HIGH | LOW |
|---|---|---|
| WebGL2 | [Lineups and fight](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/roles-webgl-high.jpg) | [Lineups and fight](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/roles-webgl-low.jpg) |
| WebGPU | [Lineups and fight](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/roles-webgpu-high.jpg) | [Lineups and fight](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/roles-webgpu-low.jpg) |

The eighteen fittings use the original bind pivots. Each board starts with the source asset and shows the new figure from both sides, then in motion. The fine and distant models are LOD0 and LOD2.

- [Uniforms HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rescue-high.jpg) and [LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rescue-low.jpg) show the fire crew, twin-tank hazmat, shield officer, turquoise medic and screamer. The screamer draws up through the chest. The medic carries one shoulder lower and reaches with both hands.
- [Specials HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/specials-high.jpg) and [LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/specials-low.jpg) show the bloated worker, football pads, construction vest, butcher and crawler. The crawler has a separate pull, collapse and recovery on the palms. The two crawl samples show the same gait.
- [Bosses HIGH](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/bosses-high.jpg) and [LOW](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/bosses-low.jpg) cover five Alpha outfits and three skull masks. A head turn leads each named move and the wrists trail the release. The central contact poses stay on the original timeline. The `encounters` reel covers all eight named moves on each Alpha body. Other reels include generic strike studies. Gameplay chooses the actual move for each encounter.

### Motion

[Watch the jogger approach, reach and recover](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-pursuit.mp4) or [compare individual frames](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-pursuit.jpg). The top row is the original, the bottom row uses the new model and controller. Both use the same Scene Lab encounter on WebGL2 HIGH from ticks 192 through 312, sampled every three ticks for real-time playback at 20 fps. Default zoom is on the left, 1.5 on the right.

The 787 studio rows below pair the default camera with the 1.5 setting. The movies synchronise action phases for comparison. The runtime keeps the game's action durations, movement distance and hit windows. Rows deliberately repeat actions across bodies, outfits or locomotion states. The strips and moving-panel checks can catch stuck tracks, clipping and weak poses. They cannot establish perfect foot contact in every live blend.

| Study | Rows | Frames | Movie |
|---|---:|---|---|
| Female · travel, cycling, recoil and falls | 24 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-female-travel.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-female-travel.mp4) |
| Female · close contact | 35 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-female-contact.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-female-contact.mp4) |
| Female · aim and fire | 34 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-female-ranged.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-female-ranged.mp4) |
| Male · travel, cycling, recoil and falls | 24 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-male-travel.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-male-travel.mp4) |
| Male · close contact | 35 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-male-contact.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-male-contact.mp4) |
| Male · aim and fire | 34 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-male-ranged.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-male-ranged.mp4) |
| Corgi | 9 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-companion.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-companion.mp4) |
| Street | 32 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-street.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-street.mp4) |
| Returning residents | 36 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-returnees.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-returnees.mp4) |
| Responders, staff and shelter | 40 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-crew.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-crew.mp4) |
| Escorts | 16 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-escorts.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-escorts.mp4) |
| Seven street infected · approach, attack and fall | 42 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-outbreak.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-outbreak.mp4) |
| Infection · pursuit, reactions and recovery | 39 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-balance.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-balance.mp4) |
| Emergency crew and screamer | 45 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-rescue.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-rescue.mp4) |
| Special infected and crawler | 44 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-specials.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-specials.mp4) |
| Five Alpha looks | 45 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-alphas.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-alphas.mp4) |
| Eight Alpha moves per look | 40 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-encounters.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-encounters.mp4) |
| Three Mega looks | 27 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-giants.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-giants.mp4) |
| Zoo · zebra and elephant | 36 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-trail.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-trail.mp4) |
| Zoo · primates and flamingos | 48 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-habitat.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-habitat.mp4) |
| Animal reactions and old vs new get-up | 40 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-recovery.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-recovery.mp4) |
| Infected shepherds | 30 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-pack.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-pack.mp4) |
| Zoo · lions | 32 | [Strip](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-lions.jpg) | [Play](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-lions.mp4) |

## L2 · The Failed Rescue

[![From Station 3 to the police line](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rescue-webgl-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rescue-webgl-high.jpg)

| Route | HIGH | LOW |
|---|---|---|
| WebGL2 | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rescue-webgl-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rescue-webgl-low.jpg) |
| WebGPU | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rescue-webgpu-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rescue-webgpu-low.jpg) |

Open **The Failed Rescue** in the regular picker. The L2 shots above start at `ff4b4734`, with the same cast on both sides. Each row shows the old and new view at 1× and then at 1.5×. The [full sample table](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/rescue-route.csv) covers the other camera marks.

The afternoon shift returns to the fire station from L1c. The firehouse gets the painted transom, tiled apparatus bays, lockers, reflector studs, a crew door and low planters. New canvases add the unit board, tyre sweeps and the loading lane under the truck. Grove Market has scalloped green and cream canvas, two signboards, brickwork and fruit crates against the windows. The moving glass doors and the crowd behind them keep their original space. A local planting mask keeps clover off the new paving. Kerbs, hanging baskets, flowers under yard trees and small scraps carry through the streets. The last two striped panels now have rims, feet and amber lenses. They follow their original closing clock.

| Seed 1, station opening | Load before → after | FPS | p95 frame time | Draws | Triangles |
|---|---:|---:|---:|---:|---:|
| WebGL2 HIGH | 3.08 → 3.19 s | 60 → 60 | 16.8 → 16.8 ms | 152 → 182 | 567,029 → 696,479 |
| WebGPU HIGH | 2.68 → 3.15 s | 60 → 60 | 16.7 → 16.8 ms | 152 → 182 | 581,245 → 710,695 |
| WebGL2 LOW | 2.75 → 3.00 s | 60 → 60 | 16.7 → 16.8 ms | 130 → 155 | 276,385 → 323,315 |
| WebGPU LOW | 2.54 → 2.74 s | 60 → 60 | 16.7 → 16.7 ms | 130 → 155 | 276,385 → 323,315 |

One QA build sample per combination. The 120 frames time the opening only. The paused route samples step the normal bot between marks. All eight L2 browser runs reached progression at tick 11,188 with 99.07 health. Position, facing, visibility, health and mission phase matched at all 19 marks per configuration. Dense squads still overlap briefly while boarding, and the original camera can cut a deep opening through the roadside trees. The game still uses the original truck, district layout, objective markers and encounter logic.

## L3 · The Police Collapse

[![From the bridgehead to the last bus](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/corridor-webgl-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/corridor-webgl-high.jpg)

| Route | HIGH | LOW |
|---|---|---|
| WebGL2 | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/corridor-webgl-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/corridor-webgl-low.jpg) |
| WebGPU | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/corridor-webgpu-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/corridor-webgpu-low.jpg) |

Choose **The Police Collapse** in the regular picker. The left side of each pair uses `243c02c0`. Both sides have the same campaign cast. [All 22 route marks](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/corridor-route.csv) include the quieter stretches as well as the ten moments shown above.

The police station faces the bridge with a brick return, cream pilasters, louvred blue windows and the same sunrise as the town signs. A shallow blue awning stops short of the outdoor desk. The precinct yard has a weathered seal and three parking bays. The planters, hedges, lamp baskets and kerbs continue through the suburbs. Boulevard kerbs follow the extra metre on each side.

The two street plumes rise faster and soften over the officers. The emitter locations, particle budget, damage and warning effects stay the same. The highway has capped rails with amber markers. Two lamps flank the watchtower banner. At boarding, ash thins across a strip of well-used pavement between the buses. The worn area is painted into the scene. The engine still adds individual footprints.

| Seed 1, station opening | Load before → after | FPS | Draws | Triangles |
|---|---|---|---|---|
| WebGL2 HIGH | 3.22 → 2.80 s | 59.50 → 59.51 | 108 → 119 | 455,682 → 483,428 |
| WebGPU HIGH | 2.90 → 2.59 s | 59.51 → 59.51 | 108 → 119 | 455,682 → 483,428 |
| WebGL2 LOW | 2.82 → 2.92 s | 60 → 60 | 91 → 102 | 345,316 → 365,254 |
| WebGPU LOW | 2.68 → 2.81 s | 60 → 60 | 91 → 102 | 345,316 → 365,254 |

[Live timings for the opening, the defence and the boulevard](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/shift-times.csv) cover 24 samples of 120 presented frames each, following 30 warm-up frames. Both combat scenes started from matching bot positions. The station held 60 fps in all four tests before and after. On the boulevard both HIGH tests held 60 fps, as did WebGPU LOW. WebGL2 LOW went from 60.01 to 59.51 fps with one 33.3 ms gap. The p95 interval was 16.7–16.8 ms throughout. Startup caching and concurrent CPU tests varied. These short measurements cannot establish the rate for the entire mission.

The original and updated bot reached progression at tick 11,659 with 100 health on both renderers and tiers. All 176 pairs passed the same simulation checks as L2. The road paint, civic seal and light housings are original. The existing street mesh, chalk arrows, truck, gate timing, sound and encounter data are unchanged. Some smoke can still hide a trailing officer at the edge. Stacked muzzle flashes can overwhelm the first yard fight. The last highway pullback limits manual zoom and can make the two zoom settings identical.

## L4 · The Safe City Falls

[![From the convoy through the Fairhaven breach and down into the cellar](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fair-webgl-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fair-webgl-high.jpg)

| Route | HIGH | LOW |
|---|---|---|
| WebGL2 | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fair-webgl-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fair-webgl-low.jpg) |
| WebGPU | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fair-webgpu-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fair-webgpu-low.jpg) |

Choose **The Safe City Falls** in the regular picker. This comparison starts from `b05a5556`, with the same figures on both sides. [All 27 marks](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fair-route.csv) include both zoom settings on each renderer and quality tier. The viewer offers twelve stops along the route.

The new coach has twin roof fans with covers, side lockers, marker lamps and a blue and gold stripe above the windows. The moving evacuation coach shares this trim across chapters. Its camera cut now stops at ground level. Previously the coach's bounds extended a metre underground and the cut removed a circle of paving underneath it, even with no passengers aboard.

In the square, the escort parks on a marked loading strip beside a compass inlaid in stone. The compass points fade towards the middle to leave the courier and the pack readable. The quartermaster's desk has a front panel, a beacon and folded blankets. There are folders, small lamps and new signs along the registration line. The apartment shops display books and flowers. In the cellar, the lamp casts a warm pool over a woven rug between the shelves and the stairs. The low shelf stays free for the next chapter.

| Seed 1, convoy | Load before → after | FPS | Draws | Triangles |
|---|---|---|---|---|
| WebGL2 HIGH | 3.99 → 3.99 s | 60 → 60.01 | 184 → 209 | 668,301 → 752,965 |
| WebGPU HIGH | 3.52 → 3.75 s | 60 → 60.01 | 184 → 209 | 668,301 → 752,965 |
| WebGL2 LOW | 3.34 → 3.65 s | 60.01 → 60 | 166 → 185 | 521,114 → 546,694 |
| WebGPU LOW | 3.79 → 3.45 s | 60 → 60 | 166 → 185 | 521,114 → 546,694 |

[The frame log](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fair-times.csv) includes the convoy, registration, the square and the south breach. In the first sweep, the test suite was running during part of the new capture. WebGL2 HIGH reached 52.18 fps on the square and 48.98 in the breach. WebGPU HIGH reached 57.60 and 51.80. I repeated each renderer and tier in sequence with no other test jobs of mine in progress. Each pair marked `serial` uses the same fixed entry state and 120 live frames each after 30 settling frames.

| Serial replay | Registration before → after | Square before → after | Breach before → after |
|---|---|---|---|
| WebGL2 HIGH | 60 → 60 | 57.14 → 56.25 | 52.18 → 50.71 |
| WebGPU HIGH | 60 → 60 | 60 → 60.01 | 53.73 → 54.55 |
| WebGL2 LOW | 60 → 60 | 60 → 60 | 60.01 → 60 |
| WebGPU LOW | 60 → 60 | 60 → 60 | 60 → 60 |

The south breach fell short of 60 fps on HIGH in both of those builds. A separate 480-frame profile on WebGL2 HIGH measured a mean of 4.86 ms in the simulator, 7.01 ms in visual updates and 6.29 ms submitting the scene. The profile includes its own instrumentation overhead. I traced repeated mesh work during knockdowns and scene traversal of hidden passengers after they disembarked.

The new floor check computes each bone matrix once per pose. It preserves all vertex weights and the exact bounding box, including backpack thickness. [The comparison script](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/measure-floor.mjs) checked 21 poses per survivor at each of the three LODs, 126 in all. All bounds were identical. In a separate Node benchmark, the median cost of one LOD0 check over five sets of 80 repetitions went from 1.920 to 0.392 ms for the female lead and 1.839 to 0.373 ms for the male lead. The coach retains the passengers for reboarding but removes their hidden skeletons from the scene. Scripted actors also look up moving rotor nodes once when their model loads.

After those changes, the final square measured 60 fps across both backends and tiers. The final breach reached **59.51 fps on WebGL2 HIGH** and **60.01 on WebGPU HIGH**. LOW reached **60 fps** on both. All four p95 intervals in the breach were at most 16.8 ms. The longest interval was 33.3 ms. CPU load on this shared machine varied across replays, so only the isolated mesh check measures the effect of one change.

All twelve full L4 browser runs reached progression at tick 18,728 with 99.7 health after checkpoint retries. All 216 paired views matched for tick, phase, health, position, facing and visibility. Some flashes and animated poses vary at the same paused tick. At tick 1,180 another convoy vehicle still overlaps the coach in the turn. During the breach, flashes and a tightly packed crowd can hide the courier. The original turn paths, occlusion of passing traffic and encounter timings remain in force.

## L5 · Aftermath

[![From Kessler’s cellar to the Metro shutter, before and after the district pass](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/embers-webgl-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/embers-webgl-high.jpg)

| Route | HIGH | LOW |
|---|---|---|
| WebGL2 | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/embers-webgl-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/embers-webgl-low.jpg) |
| WebGPU | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/embers-webgpu-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/embers-webgpu-low.jpg) |

Choose **Aftermath** in the regular picker. The comparison starts at `92077072` with the campaign cast on both sides. The bot takes the courier past Harbor Books and through the damaged plaza before leading the survivors back north. The four sheets show 12 of the [33 matched marks](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/embers-route.csv) at both zoom settings.

The room where L4 ends now opens L5 with the same rug and pantry. Outside, a hardware emblem, fallen books and a damaged pharmacy shutter pick out the stops along the way. Fairhaven's old drainage channels, compass and coach bays survive under windblown ash, with charring under the fire and radial cracks around the impact sites. The warm light at the Metro falls on a mosaic roundel, a diagram of the lines and brass stair nosings. At the end the camera looks past the retaining wall and rises with the closing shot. The left slope of the roof is missing in the original wartime model. The sign hangs from the surviving shutter housing.

All twelve full before and after replays across the baseline and the last two passes reached progression at tick **12,789** with 100 health. The 264 final pairs match for health, facing, position, visibility, phase and tick. The paused capture driver advances the visual cellar fade explicitly so the exterior frames are visible. The simulation owns the arrival and shutter clocks. The group still bunches up at the foot of the stairs, and Sam's street lamp can obscure one of the followers.

| Seed 1, cellar | Load before → after | FPS | Draws | Triangles |
|---|---|---|---|---|
| WebGL2 HIGH | 2.30 → 2.62 s | 59.02 → 60 | 109 → 113 | 234,639 → 237,039 |
| WebGPU HIGH | 2.10 → 2.77 s | 60 → 59.51 | 109 → 113 | 234,639 → 237,039 |
| WebGL2 LOW | 2.36 → 2.65 s | 60 → 60 | 96 → 100 | 120,955 → 122,347 |
| WebGPU LOW | 2.13 → 2.39 s | 60.01 → 60 | 96 → 100 | 120,955 → 122,347 |

The [32 timing samples](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/embers-times.csv) include the lane at tick 580, the plaza fight at 6,200 and the Metro entrance at 12,410. All 24 outdoor samples averaged 60–60.01 fps before and after the district pass. The longest frame in the new opening took 33.4 ms on WebGPU HIGH. Setup took 0.26–0.67 seconds longer in these runs. Each window contains 120 live frames at 1440 × 900 after 30 warm-up frames. Load times are individual observations on a shared machine.

## L6 · The Subway

[![From the shelter and first breach to the Northgate crossing](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tunnel-webgl-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tunnel-webgl-high.jpg)

| Route | HIGH | LOW |
|---|---|---|
| WebGL2 | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tunnel-webgl-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tunnel-webgl-low.jpg) |
| WebGPU | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tunnel-webgpu-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tunnel-webgpu-low.jpg) |

Choose **The Subway** in the regular picker. The comparison uses the `1cd7d162` district appearance and the same campaign figures on both sides. The [route table](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tunnel-route.csv) records 32 marks for each renderer and quality. The viewer shows 12 moments at the two camera distances.

Lakeshore has a tiled ticket hall with Fairhaven Metro roundels, a tactile platform strip, quilted bedding, lantern guards, water bottles and thermoses. The existing power cut extinguishes the white pools and brings up the emergency reds. The battery lanterns stay on. Four numbered sections mark the tunnel, with distinct enamel panels, rail crowns and walkway plates. The Northgate stairs have slimmer edge caps, a patterned landing and continuous edging. The gate opens onto a worn crossing under the original violet night sky.

All 256 pairs agree for tick, phase, transform, visibility and health. All four final replays ended at the **Night. Still alive.** result at tick 11,652 with 100 health. The native runner has its own timings. The crowd can overlap on the rails and the existing hit flashes can hide individual faces. The camera cutaway occasionally removes the arch or part of the gate as the courier passes through it.

| Seed 1, shelter | Load before → after | FPS | Draws | Triangles |
|---|---|---|---|---|
| WebGL2 HIGH | 2.20 → 2.17 s | 60 → 60 | 77 → 82 | 236,101 → 250,493 |
| WebGPU HIGH | 1.97 → 2.36 s | 60 → 60 | 77 → 82 | 236,101 → 250,493 |
| WebGL2 LOW | 1.87 → 1.99 s | 60 → 60 | 60 → 65 | 114,243 → 119,803 |
| WebGPU LOW | 1.82 → 1.84 s | 60 → 60 | 60 → 65 | 114,243 → 119,803 |

[All 40 live samples](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tunnel-times.csv) averaged 60–60.01 fps at 1440 × 900. Each measures 120 frames following a 30-frame warm-up. Besides the opening, the driver measured the shelter at tick 580, the breach at 4,160, the retreat at 7,410 and the climb at 11,200. The largest observed load increase was 0.39 seconds on WebGPU HIGH.

## L7 · The Ruined City

[![From the Northgate landing to evacuation under the ash](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ashes-webgl-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ashes-webgl-high.jpg)

| Route | HIGH | LOW |
|---|---|---|
| WebGL2 | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ashes-webgl-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ashes-webgl-low.jpg) |
| WebGPU | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ashes-webgpu-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ashes-webgpu-low.jpg) |

Choose **The Ruined City** in the regular picker. The 12 scenes follow the group through both attempts. [All 29 marks](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ashes-route.csv) compare the district at `b66eb0cd` with the revised crossing, terraces and evacuation road. Both zooms, both tiers and both backends match the original tick, transform, health, phase and visibility. All eight replays reached the result screen at tick 9,433 with 100 health after a checkpoint restart.

Northgate now connects visually to the L6 stairs. Worn arrows, drains, tracks, burned crater lips and amber reflectors follow each of the 35 existing steps in the road. Ash lies lighter where tyres and feet have swept it away. The path turns south into the Lakeshore corridor. The coach lights the boarding box, then takes its light with it into the original haze. The stepped shoulder at the bend can look square. Dense ranks overlap under the existing flashes.

| Seed 1 | Opening load before → after | Opening FPS | First wave FPS | Corridor FPS |
|---|---|---|---|---|
| WebGL2 HIGH | 3.27 → 3.19 s | 60 → 60 | 54.96 → 60 | 27.07 → 36.37 |
| WebGPU HIGH | 3.27 → 3.13 s | 60 → 60 | 53.34 → 60 | 26.67 → 39.35 |
| WebGL2 LOW | 2.94 → 2.91 s | 60 → 60 | 60 → 60.01 | 36.37 → 54.14 |
| WebGPU LOW | 2.75 → 2.61 s | 60 → 60 | 60 → 60 | 37.50 → 57.15 |

The [40 live samples](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/ashes-times.csv) include two additional windows at the approach and boarding. The revised scenes all averaged 60–60.01 fps at 1440 × 900 except the **evacuation corridor**. It still falls well below 60 on HIGH. The worst frame there took 50 ms on HIGH and 33.4 on LOW. The new scenery adds seven draws in the opening, with 3,860 more triangles on HIGH and 2,660 on LOW.

A separate CPU profile showed that poses for overhead bars, visibility tests on newly streamed scenery and repainting footprints were taking time away from the crowd. The renderer now decodes weights once per geometry and cut, prepares large visibility trees in a worker and reuses translated four-sample footprint stamps where the whole stamp is in view. The camera, encounter, hit checks and AI still use their original rules. Live frame windows start from the same world tick and run for the same number of frames. A slower run covers more simulation ticks.

## L8 · The Zoo

[![The sanctuary walk, six enclosures and the vehicle bay](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/sanctuary-webgl-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/sanctuary-webgl-high.jpg)

| Route | HIGH | LOW |
|---|---|---|
| WebGL2 | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/sanctuary-webgl-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/sanctuary-webgl-low.jpg) |
| WebGPU | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/sanctuary-webgpu-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/sanctuary-webgpu-low.jpg) |

Choose **The Zoo** in the regular picker. The 12 scenes start inside the park at night and end at the rescue vehicle. [All 48 marks](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/sanctuary-route.csv) compare the district at `94a30116` with the revised presentation. Both zooms follow the original route through the six encounters.

The brass paw and leaf medallion identifies the visitor court. Turquoise tile borders pick up the visitor paths, and garden lanterns light the waxy leaves and flowers beside the fences. Each habitat has its own ground palette, wear and animal tracks. The lagoon keeps the red water in the dialogue, with reed beds, concentric ripples and a planted mud island. The darkest two pens retain softer fence shadows. The armoured rescue vehicle stands on a striped concrete loading apron. Gate panels now update their graphics only when their state changes, including every frame of the original perimeter collapse.

All 384 pairs match on tick, phase, transform, visibility and health. All four original and eight subsequent replays arrived at progression with 100 health at tick 23,485. The first light study made the red warning lanes hard to see over the western bank. The final pass dims the closest lights. The stacked white combat glints are most conspicuous when stepping many ticks without running the live effects clock. The group still overlaps at narrow gates, and large animals can overhang the perimeter during a charge.

[48 live windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/sanctuary-times.csv) compare the previous district and the finished route. The visitor plaza is the demanding stretch. A separate 120-frame CPU profile there averaged 12.06 ms in simulation, 5.56 ms updating the view and 4.81 ms in submission. Updating gates only when their pose changes helped, although WebGPU LOW lost 3.38 fps in this run.

| Backend | Load | Arrival | Plaza | Lions | Herd | Primates | Departure |
|---|---:|---:|---:|---:|---:|---:|---:|
| WebGL2 HIGH | 3.29 → 3.58 s | 60 → 60 | 44.44 → 45.28 | 60 → 60 | 60.01 → 60 | 60 → 60 | 60 → 60.01 |
| WebGPU HIGH | 3.45 → 3.78 s | 60 → 60 | 47.68 → 54.96 | 60 → 60 | 60.01 → 60 | 60 → 60 | 60 → 60 |
| WebGL2 LOW | 2.97 → 3.32 s | 60 → 60 | 49.32 → 50.35 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60 |
| WebGPU LOW | 3.03 → 3.43 s | 60 → 60 | 53.73 → 50.35 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60 |

## L9 · The Crossing

[![The moonlit drive from the convoy to the wreck](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/crossing-webgl-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/crossing-webgl-high.jpg)

| Route | HIGH | LOW |
|---|---|---|
| WebGL2 | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/crossing-webgl-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/crossing-webgl-low.jpg) |
| WebGPU | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/crossing-webgpu-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/crossing-webgpu-low.jpg) |

Choose **The Crossing** in the regular picker. [All 39 marks](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/crossing-route.csv) compare the district at `8c081377` with the revised presentation. The viewer follows the same drive on HIGH and LOW, from both camera distances.

The main road has seal repairs, edge wear, rumble strips and a faded double line. The gravel branches use separate tyre ruts. Ground paint follows the three original bends and stops at the rails. Timber sleepers and ballast extend into the verge. The bot spends much of the drive cutting across the pasture, where clumps of ochre grass give a better impression of speed. The evacuation apron has its own marked crossing, warm and cool floods, and two layers of canvas sacks. At Hollow Creek, the guardrails travel with each of the four original spans. The two road coatings stop at the edge of the gap so that the river appears through the failing deck. The quiet pool below has broken highlights and reeds near the banks.

The four final bot drives ended on the result screen at tick 10,571 with 65 health. All 312 paired camera views agree on phase, tick, visibility, health and transform. An extra check after the collapse caught a reset of the bridge and baggage rack when the story clock restarted. The new view holds both in their fallen positions, so the river remains visible through the rest of the scene. The six tyre prints follow the interpolated chassis and fade before a jump. The vehicle can still pass over the sacks during the hold. A straight edge separates the dark pan from the fields. Both are part of the original layout.

[48 live windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/crossing-times.csv) compare the district before and after the scenery work. The campaign opening comparison below uses the older cast reference.

| Backend | Load | Arrival | Pasture | Rails | Hatch | Transfer | Crash |
|---|---:|---:|---:|---:|---:|---:|---:|
| WebGL2 HIGH | 3.89 → 4.03 s | 58.54 → 58.54 | 60 → 60 | 60 → 60.01 | 60 → 60 | 60 → 60 | 60.01 → 60 |
| WebGPU HIGH | 3.70 → 3.98 s | 58.54 → 58.54 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60 |
| WebGL2 LOW | 3.75 → 3.72 s | 58.54 → 58.54 | 60 → 60 | 60 → 60 | 60 → 60 | 60.01 → 60 | 60 → 60 |
| WebGPU LOW | 3.61 → 3.53 s | 59.02 → 59.02 | 60 → 60 | 60 → 60 | 60 → 60.01 | 60 → 60.01 | 60 → 60 |

## L10 · The Cure

[Current 81-stop review and timings](../astra-l1c/README.md#l10--the-cure--14-dec) · [Road, lab and dispersal](../astra-l1c/cure.jpg) · [Final sequence](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/sunrise.jpg)

The 59-stop study below records the earlier design.

[![From the crash site to the last charge of the console](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/cure-webgl-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/cure-webgl-high.jpg)

| Route | HIGH | LOW |
|---|---|---|
| WebGL2 | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/cure-webgl-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/cure-webgl-low.jpg) |
| WebGPU | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/cure-webgpu-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/cure-webgpu-low.jpg) |

Select **The Cure** from the campaign picker. [All 59 marks](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/cure-route.csv) compare the district at `33a68630` with `85bbe9b8`. All 472 pairs agreed on mission phase, health, visibility, position, facing and tick. The twelve seed-one runs across three revisions reached progression at tick 87,019 with 100 health. The bot uses its own restart policy.

The road picks up the worn shoulders and patches from the far bank. Its coating follows each original lane below the old tyre marks, spills and repairs. Harvest stubble gives way to lawns and a burnt stretch as the fog gathers. Inside the hangar, light falls on the paired work areas, the white cross and the foot crossing beside the doors. In the yard, scuffed equipment bays and service hatches leave the circles to the charge and attack indicators. The existing wide cure panorama takes over at the ending. The aggregate is conspicuous in the headlights, and a paused capture can stack flashes from earlier ticks.

[56 live windows](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/cure-times.csv) cover the opening and six points along the route. Rates are frames per second.

| Backend | Load | Arrival | Farm | Checkpoint | Lab | Escape | Yard | Mega |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| WebGL2 HIGH | 5.30 → 5.63 s | 59.51 → 59.51 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60.01 |
| WebGPU HIGH | 5.10 → 5.80 s | 59.51 → 59.51 | 60.01 → 60 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60.01 | 60 → 60 |
| WebGL2 LOW | 5.32 → 5.85 s | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60.01 | 60 → 60 |
| WebGPU LOW | 5.18 → 5.48 s | 60 → 60 | 60.01 → 60 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60 | 60 → 60 |

## Shared effects

[![First shot, axe, blood, vehicle and blast comparisons](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-webgl-high.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-webgl-high.jpg)

| Scene Lab | HIGH | LOW |
|---|---|---|
| WebGL2 | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-webgl-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-webgl-low.jpg) |
| WebGPU | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-webgpu-high.jpg) | [Compare](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-webgpu-low.jpg) |

The [656 pairs](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-frames.csv) compare `99f44a65` with `08e90279` at 1440 × 900. Combat, the crash, the explosion, ground fire and the rising plume use the two game camera distances. Five weathers use 1.5×. The harness checks the active renderer, tier, frame, tick, draw and triangle counts and render errors. It also compares a paused image of the plume with the same image after hiding the smoke. One of the first checks had 46 live puffs and an identical image. The generated WebGL2 shader calculated the age only inside the street-smoke branch. The new shader computes the clock once before choosing a colour, including for mist.

The flash opens in seven uneven points and contracts into the centre. The little animal warning glint keeps its original four points. The existing flash-reduction control still governs both. Wet decals use three original layered paintings generated when the pools are created. The travelling dust front follows the old strike radius. A second red-orange layer of flame follows the bonnet and five puffs trade places as they rise. The large exploding vehicle still uses the engine's blast sequence. The lobe edges are angular in close crops and the lightest smoke can appear as separate beads.

[![Axe and bat at first contact in both outfits](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-contact.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-contact.jpg)

The general effects fixture uses the older studio courier. The angular trail in that fixture now uses the same interpolated tip path as the campaign. To check the actual campaign hands, [the contact study](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/active-frames.mjs) selects only the wardrobe in the test view. The female survivor’s first axe contact was at tick 16 and bat contact at tick 15, with the original first hit recorded at the same tick for each costume. The four rows above are at the default lens. The full motion library above also covers the other survivor and 1.5×.

[![Rain, thunderstorm, ash and snow](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-weather.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-weather.jpg)

Rain now leans in the direction of the existing wind and tapers along each drop. Broad flakes drift at different speeds, while ash spins into thinner flakes. The schedule, gusts, lightning and precipitation caps are unchanged. Fog was a control scene.

[![Matched campaign fights and frame rates on the two renderers](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-live.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-live.jpg)

[Campaign measurements](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/fx-times.csv) give load, mean frame interval, 95th percentile, worst frame, draw calls and triangles for each window. The bot advances to one mark per launch, the renderer advances its effects by 0.35 seconds, then the game resumes for 30 settling frames and 120 measured frames. Entry tick, health, player transform and mission state matched in every pair. The end ticks vary with throughput. These samples stress the game differently from the sequential runs in the district sections. Other CPU work was active on this shared Mac during parts of the pass, so the differences include run-to-run variation.

| Default camera · 1440 × 900 | WebGL2 HIGH | WebGPU HIGH | WebGL2 LOW | WebGPU LOW |
| --- | ---: | ---: | ---: | ---: |
| L4 breach · fps before → after | 54.96 → 51.43 | 59.50 → 54.97 | 57.60 → 58.06 | 60 → 60 |
| L7 corridor | 32.88 → 31.30 | 32.73 → 31.72 | 44.72 → 41.14 | 46.76 → 43.37 |
| L8 plaza | 46.76 → 44.72 | 48.65 → 44.44 | 51.43 → 49.32 | 54.14 → 51.43 |

The final L7 HIGH values use the `worker` rows. The new effects with synchronous footprints measured 29.88 and 29.39 fps. Once at least 192 tracks are present on HIGH, a worker draws the 1024² ash and snow mask. Only new stamps are sent. The old texture stays at its own coordinates until the next complete mask arrives. A slow reply can delay a print, and a missed frame never forces a backlog. LOW uses the original synchronous path. The most delayed WebGPU HIGH frame in this sample was 83.4 ms.

With the worker enabled, the L7 bot reached the result on both HIGH renderers at tick 9,433 with 100 health. Player position and health matched the earlier district run at all 29 marks on both APIs.

The crowded windows still miss 60 fps. The L8 control has little visible particle activity, yet also slows down. The L7 crowd covers most of the road, with around 2.24 million triangles on HIGH. The white rim around the courier and the dog’s orange coat remain visible through the new haze.

## Chapter checks

[![All ten chapters with matched reference and new game views](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/campaign.jpg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/campaign.jpg)

The [single-page overview](index.html#figures/campaign) shows the L1 cast at 1.5× and the district studies at default zoom in L2–L10. Those nine pairs use the campaign cast on both sides. Each pair comes from that district’s art pass, before the later shared effects changes. Rebuild the overview from the committed boards with `node docs/reports/astra-cast/overview.mjs`.

The reference build is `2ed16e34` from before the campaign work. The native bot ran the normal completion policy, separately for each chapter from seed 1. A death can cause a restart. Times are the runner's simulated seconds. The browser comparison uses a different, shorter test with the live renderer.

| Comparison | Bot | Seconds | Deaths |
|---|---|---:|---:|
| [L1](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/L1.jpg) | Complete | 120.05 | 0 |
| [L2](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/L2.jpg) | Complete | 148.03 | 0 |
| [L3](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/L3.jpg) | Complete | 192.27 | 1 |
| [L4](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/L4.jpg) | Complete | 312.10 | 10 |
| [L5](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/L5.jpg) | Complete | 228.50 | 0 |
| [L6](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/L6.jpg) | Complete | 199.42 | 0 |
| [L7](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/L7.jpg) | Complete | 149.92 | 1 |
| [L8](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/L8.jpg) | Complete | 381.05 | 0 |
| [L9](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/L9.jpg) | Complete | 177.10 | 0 |
| [L10](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/L10.jpg) | Complete | 1,141.48 | 1 |

Every strip uses the same fixed crop at tick 49 and compares default and 1.5 zoom. The top images for the vehicle starts show the character on foot in L4 at tick 1,867 and emerging from the roof hatch in L9 at tick 5,947. Both appear as additional rows in the CSV. [Opening measurements](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/openings.csv) list load milliseconds, fps, average and p95 frame interval, triangles and draw calls. Each cell starts a fresh page in headless Chromium at 1440 × 900 on Metal. Load measures the level request after application startup. Frame intervals come from 120 live animation frames after 30 warmup frames. The test checks the actual backend, quality, advancing ticks, character GLB sources and render errors. Other jobs shared the machine and some caches were warm. These are short opening samples and do not measure worst-case outbreak performance. L10 has a pre-existing reference-only downed power line which the comparison explicitly tolerates.

All ten chapters were recaptured after the special infected pass. The zoo trail scenes compare against that build (`e5fa960b`), and L8 through L10 were measured again after the shepherd pass. L8 and L9 include the latest animal recoveries. L2 through L10 were photographed again with their new scenery. Each pair was checked for matching player transform, health, tick, phase, visibility, variant and gear. A paused fast-forward can present different animation phases at the same tick.

| Opening sample | Median load before → after | Median fps before → after | L9 fps before → after |
|---|---:|---:|---:|
| WebGL2 HIGH | 8.17 → 3.19 s | 60 → 60 | 56.25 → 58.54 |
| WebGPU HIGH | 5.13 → 3.14 s | 60 → 60 | 55.39 → 58.54 |
| WebGL2 LOW | 3.12 → 2.96 s | 60 → 60 | 55.38 → 58.54 |
| WebGPU LOW | 3.33 → 2.78 s | 60 → 60 | 56.25 → 59.02 |

Nine chapters reached 59.51–60.01 fps on HIGH and 60 on LOW. The L8 opening held 60 fps in all four cases. L9 reached 58.54 fps on HIGH and 58.54–59.02 on LOW. Its p95 was below 17 ms but the longest frame was 50.1 ms. The longest original frame there was 133 ms. The two additional checkpoints on WebGL2 HIGH measured 56.69 → 59.51 fps in L4 and 54.55 → 59.02 in L9. The L4 street view grew from 455,548 to 728,092 triangles as draws fell from 185 to 177. The CPU was shared with tests and the native bot for part of the sweep. Cache state varied between builds, so the load numbers should be read as observations rather than a speedup claim.

A longer L9 drive on WebGL2 HIGH before the dedicated street infected pass, run alone for 600 measured frames per build, averaged 57.24 → 57.79 fps. Both drives stalled at tick 592 for 183 ms. Repeating the same route with the new street cast and reference build gave 58.54 → 58.83 fps, with the largest delays at ticks 161 and 158 respectively (167 → 133 ms). The stall at tick 592 did not recur. The latest 600-frame drive measured **59.70 fps** with a maximum interval of 50 ms.

[![Original and current L9 opening frame times across both quality settings and both renderers](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/vehicle-frames.svg)](file:///Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/vehicle-frames.svg)

Timing individual view methods isolated the second spike near sample 70. The renderer built the wheel contact lookup for every elevated road when a wreck entered the camera. It now builds that lookup when the first vehicle prop is linked during setup. In development the first contact took 120 ms before and 9 ms after, with identical support height. In the QA build the L9 opening loads were 3.59–3.95 seconds, 65–199 ms longer than immediately before this adjustment. The spike near sample 35 spent most of its time in simulation. Gameplay and the L1c contact path are unchanged.

## Verification

The final `npm run verify -- E28` passed both typechecks, lint with 118 warnings and zero errors, and 578 tests in 125 files. The default tests took 178 seconds of the 240-second budget. E32 and E15 also passed at their respective art checkpoints. Twenty-four focused files passed 237 tests, including motion checks on all 75 street and special infected exports and 42 zoo exports plus nine dog exports. The 86 figure scripts now generate 258 binary glTFs. A separate public launch check covered default, LOW, touch, restart and switching L1c → L1 → L1c through the picker. An L3 WebGPU warm-up error on empty instance buffers was fixed. The final reruns check browser errors as well as the game counter. The offline viewer check exercised all 75 boards, ten chapters, the L2–L10 route crops, links into each mode and 25 movies.

## Reproduce

Run the development server above for studio captures. The following commands also use ImageMagick, ffmpeg and the project Playwright browser. The studio reels use VideoToolbox. The montage uses ffmpeg's H.264 encoder.

```sh
mkdir -p test-results/astra
node --import tsx docs/reports/astra-cast/measure-floor.mjs
node docs/reports/astra-cast/fit.mjs
node docs/reports/astra-cast/fit.mjs neighbors
node docs/reports/astra-cast/fit.mjs ending
node docs/reports/astra-cast/finale.mjs 4617 before90 '' reference
node docs/reports/astra-cast/finale.mjs 4617 final90
node docs/reports/astra-cast/finale.mjs 4617 roster90 '' named
node docs/reports/astra-cast/finale-sheets.mjs
node docs/reports/astra-cast/fit.mjs outbreak
for tier in high low; do
  magick test-results/astra/outfits-$tier.jpg -resize 1900x -quality 88 docs/reports/astra-cast/outfits-$tier.jpg
  magick test-results/astra/neighbors-$tier.jpg -resize 1260x -quality 84 docs/reports/astra-cast/neighbors-$tier.jpg
done
node docs/reports/astra-l1c/animation.mjs --campaign
node --import tsx docs/reports/astra-cast/routes.mjs
```

For the chapter pairs, build each checkout with `npm run build:qa` and serve the builds on separate loopback ports. From this checkout run the following against the reference on 4621 and the new build on 4622. Use fresh output names for each run. The script reuses completed rows by default. Keep raw images and logs in the ignored test directory.

```sh
node docs/reports/astra-cast/campaign.mjs 4621 before
node docs/reports/astra-cast/campaign.mjs 4621 before --foot
node docs/reports/astra-cast/campaign.mjs 4622 after
node docs/reports/astra-cast/campaign.mjs 4622 after --foot
node docs/reports/astra-cast/sheets.mjs before after --foot
node docs/reports/astra-cast/pounce.mjs 4621 before
node docs/reports/astra-cast/pounce.mjs 4622 after
node docs/reports/astra-cast/enclosure.mjs before after
node docs/reports/astra-cast/pounce.mjs 4621 before --street
node docs/reports/astra-cast/pounce.mjs 4622 after --street
node docs/reports/astra-cast/street.mjs before after
node docs/reports/astra-cast/pounce.mjs 4621 before --duel
node docs/reports/astra-cast/pounce.mjs 4622 after --duel
node docs/reports/astra-cast/duel.mjs before after
node docs/reports/astra-cast/drive.mjs 4621 before
node docs/reports/astra-cast/drive.mjs 4622 after
node docs/reports/astra-cast/drive.mjs 4617 contacts
for set in rescue specials bosses trail habitat pack; do node docs/reports/astra-cast/fit.mjs "$set"; done
node docs/reports/astra-cast/roles.mjs 4621 before
node docs/reports/astra-cast/roles.mjs 4622 final
node docs/reports/astra-cast/role-sheets.mjs before final
node docs/reports/astra-l1c/animation.mjs --campaign rescue specials alphas encounters giants
node docs/reports/astra-cast/pounce.mjs 4621 before --trail
node docs/reports/astra-cast/pounce.mjs 4622 last --trail
node docs/reports/astra-cast/enclosure.mjs before last --trail
node docs/reports/astra-l1c/animation.mjs --campaign trail
node docs/reports/astra-cast/pounce.mjs 4621 before --habitat
node docs/reports/astra-cast/pounce.mjs 4622 last --habitat
node docs/reports/astra-cast/enclosure.mjs before last --habitat
node docs/reports/astra-l1c/animation.mjs --campaign habitat
node docs/reports/astra-cast/pounce.mjs 4621 beforePack --pack
node docs/reports/astra-cast/pounce.mjs 4622 pack84 --pack
node docs/reports/astra-cast/enclosure.mjs beforePack pack84 --pack
node docs/reports/astra-l1c/animation.mjs --campaign pack
node docs/reports/astra-cast/campaign.mjs 4622 pack84 L8 L9 L10
node docs/reports/astra-cast/campaign.mjs 4622 pack84 --foot
# For these two before92 captures serve ff4b4734 on the reference port
node docs/reports/astra-cast/rescue-route.mjs 4621 before92
node docs/reports/astra-cast/campaign.mjs 4621 before92 L2
node docs/reports/astra-cast/campaign.mjs 4622 after92 L2
node docs/reports/astra-cast/rescue-route.mjs 4622 after92
node docs/reports/astra-cast/rescue-sheets.mjs before92 after92
# For the before94 samples serve 243c02c0 on the reference port
node docs/reports/astra-cast/campaign.mjs 4621 before94 L3
node docs/reports/astra-cast/campaign.mjs 4622 after97 L3
node docs/reports/astra-cast/rescue-route.mjs 4621 before94 "" L3
node docs/reports/astra-cast/rescue-route.mjs 4622 after97 "" L3
node docs/reports/astra-cast/rescue-sheets.mjs before94 after97 "" L3
node docs/reports/astra-cast/rescue-route.mjs 4621 before94 "" L3 --timings
node docs/reports/astra-cast/rescue-route.mjs 4622 after97 "" L3 --timings
node docs/reports/astra-cast/shift-times.mjs before94 after97
# Effects. Use 99f44a65 on 4621 and 08e90279 on 4622
node docs/reports/astra-cast/effects.mjs 4621 before132
node docs/reports/astra-cast/effects.mjs 4622 after134 --check-plume
node docs/reports/astra-cast/effect-sheets.mjs before132 after134
node docs/reports/astra-cast/active-frames.mjs 4622
for version in before132 after134; do
  port=4621
  if [ "$version" = after134 ]; then port=4622; fi
  node docs/reports/astra-cast/rescue-route.mjs "$port" "$version" "" L7 --timings --moment=corridor
  node docs/reports/astra-cast/rescue-route.mjs "$port" "$version" "" L8 --timings --moment=plaza
  node docs/reports/astra-cast/rescue-route.mjs "$port" "$version" "" L4 --timings --moment=breach
done
# Switch the second preview to the current branch for the ash worker check
node docs/reports/astra-cast/rescue-route.mjs 4622 after137 high L7 --timings --moment=corridor --check-tracks
node docs/reports/astra-cast/effect-times.mjs before132 after134 after137
node docs/reports/astra-cast/rescue-route.mjs 4622 after137 high L7

# For L10 use 33a68630 on 4621 and this chapter’s finished art on 4622
node docs/reports/astra-cast/campaign.mjs 4621 before130 L10
node docs/reports/astra-cast/campaign.mjs 4622 after131 L10
node docs/reports/astra-cast/rescue-route.mjs 4621 before130 "" L10
node docs/reports/astra-cast/rescue-route.mjs 4622 after131 "" L10
node docs/reports/astra-cast/rescue-sheets.mjs before130 after131 "" L10
node docs/reports/astra-cast/rescue-route.mjs 4621 before130 "" L10 --timings
node docs/reports/astra-cast/rescue-route.mjs 4622 after131 "" L10 --timings
node docs/reports/astra-cast/shift-times.mjs before130 after131 L10
node docs/reports/astra-cast/sheets.mjs before after131 --only=L10

# For L9 use 8c081377 on 4621 and this chapter’s finished art on 4622
node docs/reports/astra-cast/campaign.mjs 4621 before126 L9
node docs/reports/astra-cast/campaign.mjs 4622 after129 L9
node docs/reports/astra-cast/rescue-route.mjs 4621 before126 "" L9
node docs/reports/astra-cast/rescue-route.mjs 4622 after129 "" L9
node docs/reports/astra-cast/rescue-sheets.mjs before126 after129 "" L9
node docs/reports/astra-cast/rescue-route.mjs 4621 before126 "" L9 --timings
node docs/reports/astra-cast/rescue-route.mjs 4622 after129 "" L9 --timings
node docs/reports/astra-cast/shift-times.mjs before126 after129 L9
node docs/reports/astra-cast/campaign.mjs 4622 after129 --foot L9
node docs/reports/astra-cast/sheets.mjs before after129 --foot --only=L9
# For L8 use 94a30116 on 4621 and this chapter’s finished art on 4622
node docs/reports/astra-cast/campaign.mjs 4621 before121 L8
node docs/reports/astra-cast/campaign.mjs 4622 after125 L8
node docs/reports/astra-cast/rescue-route.mjs 4621 before121 "" L8
node docs/reports/astra-cast/rescue-route.mjs 4622 after125 "" L8
node docs/reports/astra-cast/rescue-sheets.mjs before121 after125 "" L8
node docs/reports/astra-cast/rescue-route.mjs 4621 before121 "" L8 --timings
node docs/reports/astra-cast/rescue-route.mjs 4622 after125 "" L8 --timings
node docs/reports/astra-cast/shift-times.mjs before121 after125 L8
node docs/reports/astra-cast/sheets.mjs before after125 --only=L8
# For L7 use b66eb0cd on 4621 and this chapter’s finished art on 4622
node docs/reports/astra-cast/campaign.mjs 4621 before116 L7
node docs/reports/astra-cast/campaign.mjs 4622 after120 L7
node docs/reports/astra-cast/rescue-route.mjs 4621 before116 "" L7
node docs/reports/astra-cast/rescue-route.mjs 4622 after120 "" L7
node docs/reports/astra-cast/rescue-sheets.mjs before116 after120 "" L7
node docs/reports/astra-cast/rescue-route.mjs 4621 before116 "" L7 --timings
node docs/reports/astra-cast/rescue-route.mjs 4622 after120 "" L7 --timings
node docs/reports/astra-cast/shift-times.mjs before116 after120 L7
node docs/reports/astra-cast/sheets.mjs before after120 --only=L7
# For L6 use 1cd7d162 on 4621
node docs/reports/astra-cast/campaign.mjs 4621 before112 L6
node docs/reports/astra-cast/campaign.mjs 4622 after115 L6
node docs/reports/astra-cast/rescue-route.mjs 4621 before112 "" L6
node docs/reports/astra-cast/rescue-route.mjs 4622 after115 "" L6
node docs/reports/astra-cast/rescue-sheets.mjs before112 after115 "" L6
node docs/reports/astra-cast/rescue-route.mjs 4621 before112 "" L6 --timings
node docs/reports/astra-cast/rescue-route.mjs 4622 after115 "" L6 --timings
node docs/reports/astra-cast/shift-times.mjs before112 after115 L6
node docs/reports/astra-cast/campaign.mjs 4621 before107 L5
node docs/reports/astra-cast/campaign.mjs 4622 after110 L5
node docs/reports/astra-cast/rescue-route.mjs 4621 before107 "" L5
node docs/reports/astra-cast/rescue-route.mjs 4622 after110 "" L5
node docs/reports/astra-cast/rescue-sheets.mjs before107 after110 "" L5
node docs/reports/astra-cast/rescue-route.mjs 4621 before107 "" L5 --timings
node docs/reports/astra-cast/rescue-route.mjs 4622 after110 "" L5 --timings
node docs/reports/astra-cast/shift-times.mjs before107 after110 L5
# For before99 use b05a5556 on 4621 and for after102 use 1ef4c162 on 4622
node docs/reports/astra-cast/campaign.mjs 4621 before99 L4
node docs/reports/astra-cast/campaign.mjs 4621 before99 --foot L4
node docs/reports/astra-cast/campaign.mjs 4622 after102 L4
node docs/reports/astra-cast/campaign.mjs 4622 after102 --foot L4
node docs/reports/astra-cast/rescue-route.mjs 4621 before99 "" L4
node docs/reports/astra-cast/rescue-route.mjs 4622 after102 "" L4
node docs/reports/astra-cast/rescue-sheets.mjs before99 after102 "" L4
node docs/reports/astra-cast/rescue-route.mjs 4621 before99 "" L4 --timings
node docs/reports/astra-cast/rescue-route.mjs 4622 after102 "" L4 --timings
# Repeat in sequence with no other rendering or tests running
for tier in webgl-high webgpu-high webgl-low webgpu-low
do
  node docs/reports/astra-cast/rescue-route.mjs 4621 before103 "$tier" L4 --timings
  node docs/reports/astra-cast/rescue-route.mjs 4622 after103 "$tier" L4 --timings
done
# Change port 4622 to the optimized campaign build
node docs/reports/astra-cast/campaign.mjs 4622 after104 L4
node docs/reports/astra-cast/campaign.mjs 4622 after104 --foot L4
node docs/reports/astra-cast/rescue-route.mjs 4622 after104 "" L4
node docs/reports/astra-cast/rescue-route.mjs 4622 after104 "" L4 --timings
node docs/reports/astra-cast/rescue-sheets.mjs before99 after104 "" L4
node docs/reports/astra-cast/shift-times.mjs before99 after102 L4 before103 after103 both after104
node docs/reports/astra-cast/sheets.mjs before after --foot --pack=pack84 --rescue=after92 --corridor=after97 --fair=after104
# When updating one chapter, preserve the other measurements and boards
node docs/reports/astra-cast/sheets.mjs before after104 --foot --only=L4
node docs/reports/astra-cast/vehicle-frames.mjs before pack84
node docs/reports/astra-cast/pounce.mjs 4621 beforeRise --rise
node docs/reports/astra-cast/pounce.mjs 4622 rise85 --rise
node docs/reports/astra-cast/enclosure.mjs beforeRise rise85 --rise
node docs/reports/astra-l1c/animation.mjs --campaign recovery
node docs/reports/astra-cast/check.mjs
```

## Work remaining

The dog pack and all fourteen healthy and infected zoo forms now have dedicated campaign meshes. The three hound looks appear on walker pets. The K9 variant uses its existing separate vest. The placeholder pigeon and the QA-only patient zero have no ordinary gameplay spawns in the branch. The new rigs share a stylised face language, and some of the fine sleeve details still disappear on LOW. The first costume comparison uses the pre-campaign source assets. For the new lineups use the pre-specials campaign build (renderer at `41ace5b9`) on the reference port. Some story characters use unique actors outside the 27-model crowd roster. The fitted crowd still loads the original rig and texture alongside the replacement mesh. Further work is needed to check the seated palette, live transitions and extended horde performance. All nine district passes have matched campaign comparisons. The [shared effects](#shared-effects) now include a verified fix for missing smoke. The original district layouts, simulation and encounters are unchanged.
