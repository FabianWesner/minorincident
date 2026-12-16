# Level 1c work log

Archived links assume the standard checkout with `minorincident-evidence` beside the repository. Committed sheets use paths within this report.

## 12 December 2026 · 23:19 CET · Starting the second pass

The baseline is `b126de8a` on `lane/astra-l1c`. Read this log from the bottom on resumption. The working directory is the astra-l1c worktree. Run only headless browsers on dedicated local ports. Do not push or deploy.

**What is in place.** The opt-in URL loads the existing L1 mission. It uses new lighting, pavement, street planting, storefronts, work bays, HUD, map and figure geometry. The original picker still launches L1. The first comparison measured nine matching checkpoints in eight runs with WebGPU and WebGL2 on HIGH and LOW. The first pass used the game's animation clips and built its models in TypeScript. Both pipelines need a second pass.

**What failed and why.** LOW first exceeded the triangle budget in a chase. Sharing tips instead of building tiny cylindrical caps on every leaf saved enough triangles in the tested shots. The direct link built an unused title scene and warmed a second level, so it now skips that work. Large paused simulation jumps can leave a transitional pose from the previous shot. The earlier reference sheets also lacked a mounted bike, the briefing and a second zoom. A live camera check and short consecutive steps before snapshots help distinguish those problems from the normal gameplay pose.

**Next.** Capture paired reference frames at the eight requested beats on both tiers and both zooms. Record the three most visible weaknesses here before changing the presentation. Build the per-figure headless Blender exports, replace the animation streams, add the picker entry and review the full clip list in motion. Preserve engine ticks and check the complete route and both backends again. The current report is a baseline until those checks pass.

## 23:25 CET · Paired review 0

Captured the briefing, first crossing, depot, actual ride, Annex approach, outbreak, fight, garage exit and fire station on HIGH then LOW. Inspected both sides on six sheets. The first attempt froze the story pull after the blast. The zoom API correctly ignored wheel input then, so four pairs were duplicates. I moved the outbreak sample to the first infected exit, advanced the effects clock and asserted the actual zoom. The initial bike shot also caught the bike against a lamp. Steering onto the open road instead gives a moving shot at tick 1395. Player state now matches across the two presentations in every pair. In this game zoom 1.5 means a wider radius. The third pair uses 2/3 radius to see the figures 1.5 times closer.

**Three weakest things to address in the model pass**

1. At the crossing and in the bike shot, the courier reads almost entirely as a white disc over a block of teal. Give the cap and jacket a more distinctive top and back silhouette, with accents that carry through the ride.
2. The corgi's body reads as two square crates with four posts underneath when it runs. Break up the bag edges, shape the bib and articulate the legs and paws.
3. At the garage and station several turned neighbors merge into a dark, repeated mass. Put the different occupations and the infection change on their shoulders and backs where the camera can see them. Control the cost of the new silhouettes. LOW at the widest zoom already peaks at 637,742 triangles on the bike shot.

**Next.** Finish the Blender skin and accessory pass, use the exported meshes in the game and repeat the camera matrix. Then review joint motion and contact timing for the whole cast.

## 23:33 CET · Paired review 1 · Blender cast

All 16 individual Blender scripts now export 48 GLBs. The game loads those files. Applied the previous three notes with a striped cap, ribbon, jacket and backpack detailing, a narrower corgi pack with piping and articulated paws, and occupation-specific shoulder seams with a torn silhouette on turning. [Triangle counts and editable sources](FIGURES.md) cover all LODs. Four figure tests pass including the 48-file round trip. The WebGPU HIGH and LOW bot runs reached the same result at tick 6919. Inspected all six paired sheets and enlarged the crossing, bike, fight and station crops. The wider LOW bike view still costs 623,398 triangles. Its fence partly covers the basket. Preserve that shot to check visibility and add unobstructed pedal studies.

**What failed.** Blender's skin indices follow depth-first joint order. Feeding them directly to the crowd palette would attach some limbs to the wrong bones. The loader now maps by joint name, converts RGBA16 to RGB and verifies that the turned expression survives. The original upper-body animation also hides some of the new tailoring.

**Three weakest things to address in motion**

1. The crossing looks like an upright walk even when sprinting. Hands are low and the torso scarcely leads the legs. Add a loaded stance, opposed shoulders and a more distinct rhythm, including weight shifts during turns.
2. On the bike the back and hands look locked like a figurine bolted onto the seat. The rider needs to rock over each downstroke with the head supported, preserving the game's pedal and handlebar contacts.
3. The corgi skims along on small, nearly hidden feet and its pack hardly responds. Give the stride visible suspension, opposing paws and a lagging pack. Rework the warning poses and pet gaits with the same attention.

**Next.** Replace those actions, inspect frame strips from the game angle and repeat the nine paired views. Follow with the complete fighting set, crowd atlas, picker and performance pass. The original measurements remain labeled as a baseline until the final run.

## 23:38 CET · Paired review 2 · Travel and warning poses

The two couriers now breathe, scan, shift, transfer weight into a turn, walk, drive the elbows while running and rock with the crank on the bike. New mount and dismount curves use the game's contact solver. Four dog skins now have separate four-beat, diagonal and galloping motion, a seated pose and a warning set, with lag in the panniers and articulated paws. Inspected 34 rows of eight samples at zoom 1.5 in the studio and six paired route sheets. Both gameplay runs matched through the finish and the bike branch. Typecheck passed.

**What failed.** The previous seat code rotated the torso to a fixed angle after the mixer, masking the new pedal effort. The alternate rider now keeps the authored back and head motion, followed by handlebar and pedal constraints. The quadruped solver also needed to know the new skins have real ankle joints. The cropped studio solos show the mount and dismount with the bicycle removed so the leg swing can be seen. Only the seated cycle demonstrates pedal contact. The corgi's near leg still disappears briefly beneath the bag in the most compressed frames.

**Three weakest things to address in the fight pass**

1. The chaser pack at the alarm reads, but the heroine's arm motion is easy to miss. In motion, distinguish extension and recovery, especially while the lower body is running. Check each punch, kick, bat and axe at the actual contact phase.
2. The current ranged animation has one generic recoil shape, independent of the selected prop. Give each firing pose its own weight and recovery. Confirm actual prop placement in the strips.
3. The hero snaps back to an upright pose too easily when hurt. Give flinch, fall, ground recovery and death distinct curves and readable silhouettes. Check the floor and the body against each other on every strip.

**Next.** Author the courier actions on the game's existing deadlines. Follow with the civilian and infected sequence including grabs and bites. The 1.5 radius LOW maximum is still above target. Keep the picker, performance pass, both renderers and refreshed public checks on the list.

## 23:45 CET · Paired review 3 · Courier actions

Added glove arcs, forward extensions, follow-through and recovery to the bat, axe, other melee props, the seven-move unarmed chain, kicks and throws. The armed pose now follows each ranged selection from low ready through the shot and back. Added handoffs, flinch, fall, grounded get-up and a still, closed-eye final pose. All use presentation time. Upper-body overrides preserve the running gait. The unchanged attack clock drives contact to phase 0.20. Seven focused tests pass including the incoming GLBs, bat and axe socket directions on the engine contact frame and per-action shot events. Typecheck and focused lint passed.

**What failed.** The first inspection showed a reversed shovel, a jab obscured by the free hand, open eyes on death and high heels after landing on the back. Corrected those poses and checked the strips again. Lint treats bare weapon labels as level-local ids, so the new response table uses full catalog IDs. A reload interrupted the first WebGPU route when I edited the studio script. The review driver now isolates its page from Vite live reload. The repeat matched the original simulation in both tiers. Inspected all six sheets, an enlarged tick 4666 kick and seven action studies with eight images per row. The street shot catches the roundhouse from behind, with the cap hiding part of the leg. The separate contact sheets clarify that pose.

**Three weakest things to address in the crowd pass**

1. The residents at the depot and beyond the first crossing look too composed when a threat appears. Make the interrupted walk, alarm, flight, grab and visible turn an unbroken progression in character.
2. At the alarm and garage the infected all reach with nearly parallel arms. Differentiate the shambler, lurcher and runner by gait and body line. Tie actual lunge, grab and bite frames to the existing attack and rescue windows.
3. At the station the dead and downed bodies read as a similar heap. Give impacts direction, show the cost of pushing back up and create different grounded final poses.

**Next.** Replace the crowd palette tracks without changing the L1 cache. Check which infected skins are actually drawn on this route. Review both tiers and all crowd actions, then implement the picker and wider-view optimizations.

## 23:51 CET · Paired review 4 · Residents and infected

Traced appearances through the seed 1 route. The 92 distinct infected actors observed by the probe all used their own civilian identity. This included three lab staff and 89 from the five neighborhood skins. The existing presentation let the bite state fall through to an idle pose. The Grove version now plays capture, resistance and bite against the sim's grab deadline. The original rescue window and lunge hit moment are unchanged. A private copy of the crowd joint palette carries 32 new clips covering resident travel and reactions, turning, pursuit, struggle, impact and recovery. The moving lunge uses the same authored upper body over the active gait. The rest of the game's staged NPC activities still use their original tracks.

**Review.** Inspected the HIGH and LOW pairs at all three scales through the result, enlarged the fight, garage and station crops and checked eight additional motion sheets. Every civilian body is pictured walking, fleeing, attacking and falling. The stage shows the actual matrices for each atlas row and uses a simplified infection color mask. Typecheck passed. The two route runs matched.

**Three weakest things**

1. The flank fall is a clear failure. Its low hand holds the whole body off the street. The solver finds the minimum vertex as intended, but the arm is braced against the ground. Fold the lower arm ahead of the chest and test how high the trunk rests across costumes.
2. The resident rows reveal identical bob, free-hand swing and cadence across quite different builds. The elder has the same reaching run as the jogger. Give the lab personnel and neighbors recognizable carriage and a clearer panic change without changing their travel speed.
3. At wide zoom, riders and the garage chase on LOW still spend too many triangles on distant details. The repeated peak is 623,398. Compare against L1 at the same camera before deciding what can be removed.

**Next.** Correct the first two in the motion sampler, check the atlas cache and frozen poses, then reduce distant cost, add level selection and finish a fresh backend comparison.

## 23:59 CET · Paired review 5 · Weight and distance

The fallen guard's torso was 63 cm off the ground in the side pose. Folding the arm forward, relaxing the legs and fitting the rest angles to the clothing brought this down to 17 cm, with head, arm and feet within 8 cm. Checked the lowest skinned vertices of four resting poses across ten costumes, added regression coverage on LOW and reviewed all eight crowd strips again. Residents now differ in lean, hand swing, head checks and how they brace as they flee. The elder protects one side and takes a shorter step. The game supplies speed and phase.

On LOW, simpler kerbs and smaller clusters of petals, vines and grasses brought the wide ride down from 623,398 to 422,732 triangles. The peak across the nine moments is now 436,558 at the garage. All six sheets reviewed, with matching mission results and no obvious gaps on LOW. The eight figure and motion tests passed. Lint caught a redundant lab tech ID check. The costume table already identifies the hair shape.

**Three weakest things**

1. The picket fence cuts the bike in half, particularly when close. Preserve the controls and actual route and open up the view of the wheels.
2. The porch facing the bike has a perfectly flat blue roof and geometric balls in its border. The same geometry shows up around the Annex. Add detail at the actual silhouette scale.
3. The depot side panel looks like a blank picture frame, and the Annex frontage has an old blurry sign and dark voids behind the doors. Give both the graphic care of the welcome sign. Keep the outbreak window tied to the accident.

**Next.** Make the alternate look a choice in the campaign picker, check both directions of switching and address those three weaknesses. Recheck at both tiers.

## 00:08 CET · 13 December · Paired review 6 · Picking a route

The opening level package now declares a second label. The button next to Special Delivery calls the same campaign loader with the new scene flag. Reuse of a level prepared behind the title screen checks which art was prepared. In a single headless dev context I selected 1c, went home, chose 1 and returned to 1c. Each time I checked the address, HUD class and live map count. Reviewed the picker on desktop and a 390 px portrait viewport.

**The first attempt.** A roof-only replacement left the bike shot unchanged. Inspection of the actual streamed batches showed the porch roof is integral to the house. Sampling shingle courses on sloping faces fixed this across tiers. Added bursts of leaves and flowers around the original shrubs, panel artwork for the parcel shop, a brass window hood, new Annex lettering and axle-height reveal samples. Reviewed all six full comparisons against a freshly run original and checked the enlarged depot, bike and Annex. The view through the fence now shows the parcel rack.

**Three weakest things**

1. The first door treatment did nothing. Neither LOD uses the exported teal swatch after batching. The chamber glass is palette 71 on near, 38 on far. Use its hinge-space rebate and leave the actual swinging doors under the mechanism's control.
2. The clerk is almost buried behind her own doorway on the route sheet. The still is past the actual handoff. Check the exchange in motion with the parcel still in her hand. The same issue applies to the technician at the Annex.
3. At the firehouse the uniformed figure is less expressive than the pursuing crowd. His signal and counterattack share the old civilian presentation. The bite replacement also occupies the same atlas slot as an ally's swing. Separate the actions and verify the moment of contact.

**Next.** Reshoot with corrected glass and limit the extra reveal samples to rides. Finish the residents' work, signals and handoffs, including a separate firefighter attack. Check the story and rescue interactions at the live game camera.

**Follow-up.** The glass now reads as reflected sky with a frosted band. It travels with each hinged leaf on both tiers. The shingle shader uses the gabled-building asset trait. Rechecked the entire HIGH and LOW pairs at all three scales with the corrected doors and riding-only reveal. The HIGH and LOW runs matched the original simulation. The remaining weak points for the next pass are the two story contacts, the firefighter's reused attack and how hard it is to read a civilian struggling in a crowd.

## 00:17 CET · Paired review 7 · The cast at work

Replaced the rest of the civilian atlas, including bench transitions, cane, carrying, gestures, story actions, emergencies and the firefighter's beckon. His ally swing has its own row. Sampling a point on the in-game prop at 0.4 seconds puts the end 1.23 m in front of his root. The test also checks every costume and row for finite and moving matrices. Moved sit-height compensation after atlas selection. Added the courier's prone recovery and a low elbow-led crawl. The studio lacked the game's ground correction on those two tracks, making the roots sink. Fixed the stage and checked them again. Reviewed all six paired route sheets, four new or revised movement sheets and a new 36-frame game strip. Both L1c quality runs matched the original.

**Three weakest things**

1. The transfer jumps. The game resets the resident's story start tick when the prop changes hands. The atlas played the first half of each gesture twice. Both hands should stay on course when ownership changes.
2. On the higher Annex apron the recipient's hands are roughly 66 cm above the courier's at the exchange. The clerk and courier props also have different grips, tape and handles. The problem is easier to see moving between ticks 2883 and 2886 than looking at a single photo.
3. The first civilian caught at tick 4350 is off camera. Trying to use that pair for a live contact test failed. The firefighter does get grabbed in shot. The other infected passes in front of them and the signal preceding the struggle is hard to see. Frame and distinguish the events, then recheck the clip timing.

**Next.** Use hand matrices and contact tick checks for the two transfers, share one package mesh and give the signal and rescue more contrast. The first version of the atlas test called a typed-array-only method on a union. Switched to the compatible slice call.

## 00:27 CET · Paired review 8 · Exchanges and rescue

Both deliveries now keep the gesture running across the story reset. The courier faces her partner. Added a consistent taped carton with inventory label and first-aid seal, including its bike and two-handed walk versions. Measured wrist centers in the live animation at the four frames either side of the change of owner. The new distance was roughly 2–4 cm at the depot and 4 cm at the Annex. The second courier narrowly missed the first offline test. I had left out the game's standing-height fit. With the fit, both rigs pass on both steps. Typecheck, changed-file lint and the nine focused tests passed.

An overhead beckon disappeared into the helmet from above. Changed to a wide sweep, added a shove and brace to the struggle and kept the crop on the same grabber after another runner passed. Inspected the new motion strips, projected 36-frame sequence, all three camera distances on both tiers and fresh L1 controls. The paired runs matched to the result. The first attempt to enlarge the alarm crop missed the event entirely. A separate 30-tick sampling run found flicker at 3611 and impact at 3701.

**Three weakest things**

1. The white blocks at 3720 look like flying paper. Dark rectangles stand on end in the grass long after landing. The glass needs sharp irregular silhouettes and a settled orientation.
2. At 3840 the smoke becomes a flat grey smudge across the sign. Model overlapping lit billows with a warm rim, darker underside and an irregular edge.
3. The courier slides back at the accident, then waits in an ordinary idle. Her hands and shoulders should tell us when she hears the bang and when it is safe to look up.

**Next.** Add a paired impact frame, move the live alarm strip earlier and redo the response, fragments and smoke in the existing event window.

## 00:38 CET · Paired review 9 · The alarm

Cut six irregular slivers of glass and painted debris with different edge colors. They now lie flat. Built a lit smoke texture from a field of overlapping lobes, shaded it once and let the existing smoke pool supply the wind and age. The alarm plays a two-stage cover and look-back. Checked the motion study and zoom 1.5 replay. The shield is active at 3745 and 3784. The player can still move or strike.

Two versions cancelled the reaction entirely. First I treated any travel as player movement. Then the input trace showed that at 3702 even the bot briefly steps into the knockback. Switched to the story clock and layered the upper body over travel. The first hand position went inside the brim, so I measured the hand trajectory relative to the head and changed which arm comes up. The pose test now tracks the center of the skull instead of the neck pivot.

Added an Alarm row at 3750. Attempting to change zoom mid-alarm failed the camera assertion. The extra replays set it before the cut and confirm the stored zoom. All three positions use the same scripted 19 m radius there. Looked through the six ten-row comparisons, including both fresh L1 controls. Both tiers reached the same result at 6919. The E19 gate passed with 396 tests in 104 files and 118 warnings, zero errors.

**Three weakest things**

1. The garage exit frame exposes the unpainted backs of the workshop additions when the original garage walls cut away. The props seem to float, particularly on LOW.
2. Zooming in on the instant of pickup shows a bare platform underfoot, flat polygon shrubs behind the back wall and no clear workshop edge. The current garage furniture mostly faces away from the player.
3. At 5133 the bot wins the bat, then the live run alternates hurt and the inherited rack-grab animation. The hand reaches twice and the actor looks outward throughout. The test swing is missing. The unrelated car-entry action is the other remaining old courier interaction.

**Next.** Work from inside the cutaway, detail the floor and visible side, and animate the pickup to the original two-second beat across hit reactions. Keep the paired escape frame as well as a moving close-up of the pickup. Refresh both backend benchmarks after the next motion pass.

## 00:47 CET · Paired review 10 · Henderson garage

Moved the drawers and reels to the inside face of the short wall. Matched the measured slab heights and edges to a painted floor, drain, wheel marks, apron and low wall rails. The first workshop light and high blooms floated by themselves when the wall or high-detail hedge vanished. Added a pegboard, a soil box and a lower trellis. Replaced the pixel case with a rounded red pickup and retained both white crosses.

Animated the two-second pickup, quick practice swing and the duck into the car. A hit can still interrupt the pickup. The pose resumes according to the elapsed story time, using the original start tick. The live strip shows a second hit at 5208, then a later phase at 5224. The mission grants the item at the start, so the bat is present on the hand throughout. Added a two-take interrupted pickup regression. The first version made the animator update too long for lint. Extracted the gesture clock. Eleven focused tests, changed-file lint and typecheck passed.

Compared all six sheets using new L1 and L1c runs, two closer looks at the LOW garage, 42 live crops and the new reaction rows. Both tiers reached the same result at 6919. Refreshed the cover and workshop stills in WebGL2. Built the QA bundle and started eight new renderer passes. A second script will measure a continuous playthrough.

**Three weakest things**

1. The visual trail in the live station fight at 6627 is a thick yellow polygon. Several corners still look like isolated attack frames. The tip should leave a smooth, narrow fading trace.
2. The station floor is stark by comparison with the garage. The approach leaves little sense of a crew working in the space and the locker row needs a stronger base.
3. At wide zoom, the station frontage loses its identity to the plain sign. The bay entrances and outside pavement need an identifying detail that reads through the chase, even at the two smaller sizes.

**Next.** Finish the renderer and frame measurements, then bring the last 100 m up to the quality of the opening. The hard requirements on this work remain the same entrances and a visible clear floor ring.

### 00:54 CET · Renderer comparison after review 10

Captured the production QA build at `3254a451` across WebGL2 and WebGPU, each at HIGH and LOW. Inspected the four paired sheets. All eight bot runs finished at 6919. All 72 samples agreed on the game state. Both tiers held 16.7–16.8 ms p95 on the 180-frame chase sample. Compared to the first art pass, the largest LOW sample fell from 438,658 triangles to 334,178. The biggest regression was the first HIGH WebGL2 load (3902 vs 2000 ms). Three of the four paired loads were within 720 ms of L1, so assuming a fixed cost from that first pair alone would be misleading. Next, inspect the view build and measure continuous play through the level transitions.

### 01:01 CET · Review 11 — shutter and rescue

- Replaced the flat yellow swing polygon in 1c with a tapered, illuminated strip following the real tip samples. Tested every original sample point, widening and fading in both directions and the empty and maximum buffers. Added a number 3 enamel plate, spare helmets, cabinet plinths, tire tracks and parking guides. The shutter now carries its windows, slats, guide channels and bottom rail through the whole closing beat.
- Compared all six route sheets with fresh original captures. Inspected 42 live crops including 6617/6627/6635 and the grab after the door closes. The new arc follows the tip through its wrap and the mission ring is clear. Twelve focused tests, typecheck and changed-file lint passed.
- The first measured sign depth missed a raised part of the old shield. The first reflectors sat on the parking line centres, offset from the guards. Measured each raised piece and the actual four bollard centres. Reframed the workshop study and repeated the route and live strip with the corrected locations.
- A local CPU profile caught a different cause of startup cost than expected. On the profiled HIGH WebGL2 load the animation atlas took about 23 ms. Drawing the same 768 px leaf projection while creating a shader took about 401 ms. The first scratch profile parser assumed ordered node IDs and looped. Stopped it and used an ID map. Set aside the idea of a separate crowd cache, which would add complexity for a small saving.

**Three weakest things after the second comparison**

1. The rear-wall plants from the original asset stick through two locker banks, visible especially in the station study. They reach about 65 cm into the room. Make the lockers deep enough to enclose those original shapes.
2. The courier rides a muted tan cargo box that merges with the pavement behind the big blue mailbox. The fine lettering disappears completely in the wider and LOW frames. Give the insulated box a clear silhouette and a bold parcel mark.
3. The thin, dark wheels disappear against the frame, especially in the depot and bike views. Their motion is difficult to read. A bright sidewall and moving reflectors would strengthen the cycling action.

**Next.** Fix the three, recheck the mount and ride in motion, bake the static canopy, repeat the load profile, and time the full mission continuously.

### 01:07 CET · Review 12 — cargo and daylight

- Inspected the courier at the blue mailbox from four angles. Gave the bike an insulated teal box, a cream envelope emblem, two orange straps, rolling amber reflectors and pale sidewalls. The original lid anchor, steering, pedal, wheel motion and contact profiles all remain in use. The locker backs now enclose the rear-wall plant shapes. The new firehouse study shows the fronts are clear.
- The first wheel profile accidentally capped the rings. It read like two solid discs and hid the spokes. I added open profiles, reversed the radial order for outward normals and verified both rims from four angles. The new test checks the longest triangle edge, outer radii and parcel top. All 13 focused tests passed. Rechecked eight phases per action on both courier sheets and the full paired views.
- Moved the fixed part of the tree projection to an original offline bake. The day still shifts over the pavement and people with the wind, sun angle and clock. A follow-up local WebGL2 HIGH CPU profile no longer shows the 401 ms drawing stack. The profiled view build dropped from 2746 ms to 2259 ms. These are individual development samples under profiling. The production timings are separate.

**Three weakest things in the refreshed comparisons**

1. The café parasol looks like a thin, flat polygon and its chairs get lost among the plants. Its profile and underside need a softer, better-lit finish.
2. The terrace looks unused. The table, pavement and planter are blank behind the figures in the opening close view. A few personal details could identify a morning café immediately.
3. At the welcome sign the dogwood reads as stacked pink stones and a green shrub protrudes from the chair behind it. Replace the round clumps with sprays that read as flowers at the three camera distances.

**Next.** Capture the continuous timings from this QA build, improve the café study and inspect the new opening in-game. The second full comparison with the open rims reached 6919 on both tiers and the wider LOW bike view measured 446,558 triangles.

### 01:21 CET · In progress — continuous timing and gait review

Started continuous, single-browser measurements from the QA build of review 12. The two WebGL2 HIGH runs averaged 59.83 and 59.85 fps. Both WebGL2 LOW runs held 60.00 fps, with zero frame intervals above 25 ms. Both HIGH runs had a 116.6 ms hitch near tick 5542. The original WebGPU HIGH also hit 116.5 ms at tick 5542, so the fixed, 180-frame chase sample misses an important shared pause. Prepared a separate profiler run to identify the work behind it.

While the timing run has exclusive use of the GPU, measured skin vertices on the actual courier mixer at 60 Hz. In the first walking check the toe of the new, longer shoe penetrated the floor by 28 mm. At a stop out of a running flight phase both feet can start a second knee lift. In a separate scratch rig I changed only the sole support distances and brought the lower foot down first. Eleven different stop ticks at each speed gave no penetration and a worst run-stop gap of 56 mm, down from 113 mm. Shortening the lead step alone left the extra lift in place. The candidate still needs the in-game check. Also prepared a gallery capture of the live cast and ride on both presentations, and inspections of the full moving and stationary ranged sets.

### 01:27 CET · Uninterrupted missions

The eight unstepped QA missions finished with the same health and tick. I checked the browser's actual backend, tier, browser errors and render errors. The result on 1c was 59.85 fps on HIGH for WebGL2 and WebGPU, 60.00 fps on LOW for both. Every LOW interval was within 16.8 ms. The shared HIGH escape hitch occurs in both engines within five ticks of the same place in the mission. Added the segment table and reproduction script. Started a separate WebGPU profiling pass around that section.

### 01:34 CET · Review 13 · At the café

- Replaced both flat parasol skins with individual curved panels, a scalloped edge and seams over the original ribs. Kept the seats, tables and paths in place. Added patterned tile, upholstery, a morning paper and a coffee and pastry. The front planter now has a flowering top. Modeled new branches, curved bracts and a few drifting petals at the welcome sign. LOW uses fewer flowers per branch.
- Compared the six HIGH and LOW sheets through the station and checked the opening close up on WebGL2. Both tiers reached the same result at 6919. Inspected the separate aim, stationary and moving rows for all eleven ranged actions and the generic shot.
- Measured the recurring HIGH hitch under a WebGPU CPU profile, then inspected the slow placements in a second run. The white pickup acquired a 677,126-vertex prototype. Checking the road height under each vertex cost 140 ms in the instrumented run. Reusing the last distance would be wrong on first appearance of a new detail mesh. At this spot virtually all points were above the highest possible road contact, so a conservative height bound should remove most queries while preserving the original result.
- Captured, matched and inspected the 24 live cast and 18 live ride frames per presentation, including motion on either side of the actual mount and dismount input. A stationary studio sample hides the abrupt position change on dismount.

**Three weakest things in the refreshed comparisons**

1. On the first crossing the longer sneakers vanish into the paving for part of the roll. On stopping at the depot or garage the feet can float just as the upper body becomes still. Author the push and braking weight transfers and use the measured sole lengths.
2. On the ride branch the rider skips to the far side of the parcel rack at the start of dismount. Join the saddle and standing positions in the view while preserving the player's actual interaction ticks.
3. At the fight and escape the courier's continuous movement is broken by three long frames when parked cars gain detail. Bound the exact visual contact search by the height of the road meshes. Compare with full vertex scans and profile again.

For the next environment review, the hedge behind the café still reads as green blocks. At the shutter the heroine and neighbors could tell more of the story through their expressions.

### 01:42 CET · Review 14 · Keeping feet, tyres and load connected

- Authored the starting push and the braking step for both couriers and mixed them over the continuing step cycle. The view uses the Grove sneakers' own support distances. If both feet are in the air as the player stops, the lower one comes down first. Sampled the hero skin at 60 Hz and saw no negative ground heights in eleven walking and eleven running stops. The largest initial air gap on a run stop fell from 113 to 46 mm. The focused test checks the actual soles through six ticks past contact and beyond.
- The ride study first looked like a rider teleport. Checking the transforms showed the rider stayed in the same position while the bike moved and turned. The bike now moves aside across the existing 24-tick visual transition, with its saddle offset and cargo following. The hands and the rack share one visible carton in transit. A new test covers the shortest heading, input reversal, falls and replay seeks. I checked the ride alone, then captured the two live strips and the courier, second courier, moving attacks and moving shots again.
- Replaced a full road check per vertex of a stationary car with a footprint ceiling on the height field. Low vertices still use the same two matrices, triangle tests and contact rules as L1. The original scan remains for the audit, moving objects, terrain chunks and the original presentation. The first verification script tried to step back to tick 0 after loading started at tick 1. Fixed the starting point and replayed the mission at three-tick intervals. All 27 comparisons matched exactly, over 2,631,087 vertices. The slowest pickup contact took 11.6 ms vs 138.9 ms, in a development browser with both paths instrumented. The initial creation of the support field still costs time. These checks are independent of the frame timing runs.
- Captured both versions again at all ten route moments and three distances, HIGH then LOW. Inspected both montages and larger crossing and street fight frames. Both tiers reached tick 6919, the 17 focused tests passed, and the complete E19 gate passed with 403 tests in 105 files and 118 existing warnings.

**Three weakest things in the refreshed comparisons**

1. The courier has a fixed smile, even under the blast, in pain or braced for a swing. Her brows and eyelids need to work together in both variants. Check from the normal cameras as well as a head study.
2. The corgi's body anticipates danger but the mouth does not form the bark. The motion file already has a jaw track for the other dogs. Give the corgi an articulated muzzle of its own.
3. The eyes change as the neighbors turn, but the mouth jumps into a fixed pose. The person in a doorway, the same person in panic and the bite need distinct movements. Use the existing clip phase and keep the instanced crowd.

**Profile check.** Repeated the WebGPU HIGH profile with the original 4090–5750 request. The first sampled frame after resume was tick 4108. All 1,642 following intervals through 5750 were at or below 16.8 ms. In the previous profile the three interruptions were 83, 133 and 83 ms. Production QA needs a separate refresh.

### 01:52 CET · Review 15 · Faces during the outbreak

- Rebuilt both courier armatures with two brow joints, two smile corners and a mouth. Their expressions use the active body phase or the moving gesture phase. The eye opening combines with the existing blinks, and still responds to hits. The first handoff study looked frightened because the mouth opened during the nod. Replaced that open mouth with a slightly broader smile and raised brows. The close camera initially saw grid lines and the back of the stage in the prone poses. I disabled those two objects just for the three head studies.
- Gave the corgi an articulated chin, teeth, brows and a tongue that moves with the jaw. Changed the gait discriminator to the hounds' hip joint now that both types of dog have jaws. Ran the hounds and all nine corgi movements again. The inspection stage now also uses the production pant layer.
- Extended each resident's Blender armature and the local instanced motion palette together. The lids, smile, inner mouth and lower teeth follow the same 24 samples per movement as the body. The pose solver sees the four extra children on its private skeleton. The original L1 cache and asset order stay intact. Added tests of the live courier expression, two peaks of the bark and the resident's eyelids, panic and jaw timing. All 20 focused tests, changed-file lint and typecheck passed. Rebuilt 39 glTF files, recalculated the count table and looked through all 26 new motion sheets. At tick 6715 the firefighter is visibly distressed as the grab begins.
- Reviewed all three distances on HIGH and LOW with freshly captured originals. The wide LOW ride reached 449,108 triangles. The full route matched through 6919. Inspected the live ride, handoffs, fight and station frames and the WebGL2 stills. The QA build passed.

**Three weakest things in the refreshed comparisons**

1. The dark green clumps behind the parasol appear suspended over the lawn. Provide a visible garden structure, stems and layered leaves to carry the foliage already there. Do this at both ends of the café.
2. Drifting fragments in the first crossing and street fight still read as tiny triangles. Give them a leaf or blossom outline, a fold and independent movement. Keep the street behind them easy to read.
3. The cast close-up against the housing and the wide crossing show plain red hydrants and unbroken lamp poles. Give the same pieces of street furniture the finish and scale cues of the café, including their bases.

**Next.** Benchmark this build on both backends in isolation. Prepare the street details and check them in the same views.

### 01:59 CET · Review 15 · Renderer comparison

- Generated the four production QA sheets and matched all 72 recorded states through tick 6919. On this run the extra level-load time for the alternate ranged from 287 to 570 ms. The chase sample measured 16.7 ms at p95 in every 1c run. Both HIGH controls had one interval near 33 ms. The full QA barrier took 31–37 s on HIGH during preparation of off-camera assets.
- Viewed the four refreshed pairs. Shadows split the street into warm light and cool violet in both HIGH versions, and the lighter paving works at the Annex on LOW. The lamp, air and café issues from the last inspection remain visible. My first survey put the far terrace foliage below 1.14 m. I had left a front-plane filter on the scan and missed the back row. Checking the original café script showed three taller plants behind each table. I discarded the low-only planter idea.
- The chase sample finishes before the old garage stall. Eight real-time passes are under way to measure that part independently.

### 02:13 CET · Review 15 · Testing the escape

- Compared the full real-time HIGH runs on one production QA build, `f0d22aba`. WebGL2 and WebGPU controls paused for 116.6 ms and 133.3 ms at ticks 5542 and 5543, respectively. Both 1c runs delivered 6,919 animation frames with a 16.8 ms maximum interval. Both took the original route through the garage. This confirms the parked-vehicle change in the follow camera on this machine.
- While the runs continued I drafted the new terrace and fixtures outside the build. Reading the original café model revealed a second, smaller lantern pattern and a built-in hydrant. The ordinary district hydrant trim would miss its outlets by several centimetres. The two versions now have their own fittings to inspect.
- I also went back to the original outfit notes. Five cuts in particular lost important accessories in the first character pass. The guard has unusually wide pivots for the shared shirt. A new wardrobe check will show the original design with the new standing, walking and infected shapes.
- Both LOW controls and both LOW 1c runs finished at 60.00 fps. All eight real-time passes reached exactly 6919 with matching health. Replaced the earlier interval table and segment records. The QA preview is stopped.

### 02:21 CET · Review 16 · Roses and street fixtures

- Fitted both sets of three plants to a cedar lattice and connected the sprays of ivory and coral flowers to woody stems. The old foliage is still in place. The stepped height follows the lower outer bushes. Each new screen is 8,376 triangles near the tables and 1,820 on LOW. The first test incorrectly treated the tips of the sloped roots as the feet of the frame. The root edges sit inside the paving. Now the test checks each of the four post feet on each side.
- Replaced the airborne triangles with separate, folded ten-sided petal and leaf outlines. A tumbling motion follows the original wind, particle seeds and field. Added tests for those seeds and complete outlines on LOW. Compared the crossing and the pavement at the fight. The individual shapes turn and narrow but still leave the road readable.
- Added both sizes of lamps and hydrants. The cast bases, collars, panes, flutes and fittings inherit the street models' detail and see-through behavior. Two catalog ID comparisons failed the full lint check. I put the fixture functions in a lookup table and the changed file passed lint. Typecheck and the 408-test suite passed, including all 22 focused tests. The next verification run will include that lint correction.
- Captured both original and alternate through all beats on HIGH and LOW. Inspected the three pairs of distances per tier and both sets of detail stills. The LOW bike view at 38.78 m rose from 449,108 to 455,320 triangles. The opening now has flowers above the low bushes. The little brass cap reflections are clearer at the café than on the street. The first montage command failed on the default font so the script now uses the same installed face as the route comparisons. Built a front and back lineup alongside the original figures to judge the next changes.

**Three weakest things in the refreshed comparisons**

1. The raised paving almost swallows the foot bolts on the large hydrant in the chase. The north garden inspection looks through a sign. Lift the trim locally and get a clear view of the leaves.
2. The clerk looks like another courier. The two technicians have the same glasses, and three residents share the same ponytail in the fight and station views. Restore the different silhouettes, hair, headwear and bags in the source wardrobe. Preserve each identity through the turn.
3. In the lineup the guard's sleeves are detached and the coat cuts into the upper legs of both technicians. Fit each shoulder, waist, uniform and coat to its own skeleton. Check the moving figures and ground contact after export.

**Next.** Inspect the folds, uniforms and closures on all ten Blender figures, then compare their poses and their live handoffs and run the complete verification again.

### 02:27 CET · Review 17 · Wardrobe and silhouettes

- The Blender constructor now makes shaped sections and ellipsoids on each joint. I used the original art and notes on all ten people, with a different set of modeled details in every script. Removed the shared high ponytail and the post-office uniform that looked too much like the courier. Added a botanical tote, cardigan, flat cap, beard, cargo pockets, buckled satchel, spectacles, lanyards, gloves, striped sleeves and a crossed apron. The technicians now have very different crowns. The firefighter wears the tan uniform, bottle and number from the source.
- The first lineup showed the fabric broken by both technicians' trouser legs and cut the top of a bun off the comparison itself. Broadened the coat hem and fitted the top of each thigh, refitted the trouser waist and added headroom to the inspection. The stripes on one sleeve alternated with the white base until I moved the rings outside its facets. Re-exported the 30 affected glTF files. Shoulder gaps are measured against the actual triangle surface on both sides of each garment. The maximum in the test setup is 61 mm, within the shoulder volume. Checked all four resting poses of all ten people against the road. The largest torso clearance in the LOD0 check was 18 cm on the curled firefighter.
- The north inspection now looks past the sign. Raised the top of the hydrant foot into the visible street and placed its bolts on the casting. Checked both of those at close range. Reviewed the six full route pairs at all three distances on HIGH and LOW through the result, the twelve wardrobe and movement sheets, live exchanges and rescue, the paired riding sequence and both sets of close stills. The LOW bike view rose by 426 triangles at the widest setting. The 22 focused tests passed.
- The full E19 gate passed again, including typecheck, lint with 118 existing warnings and all 408 tests in 106 files.

**Three weakest things in the refreshed comparisons**

1. The blue cap on the neighbor at the opening bench floats just above a very round head. A few of the pursuing residents lose nearly all their hair under the game's optional headwear. Check the covered silhouette in addition to the model's own headwear.
2. The street fight puts a hard rectangular health bar across the corgi and the bright edges draw the eye away from the swing at the station. Make the bars fit the rest of the interface. Preserve the information about who is hurt and keep the dog's face readable.
3. In the yard behind the fight, evenly spaced green solids under the porch look like a necklace. Dress those original planting rows with irregular, low sprays that hold together on LOW.

**Next.** Work through the bench and the later fight together and compare them at both gameplay distances and close up.

### 02:40 CET · Review 18 · Headwear, porch planting and combat bars

- Rebuilt all three LODs for the five residents with variable headwear. Kept their dyed temples and fitted a smaller crown under optional hats. The cap follows the skull through a hunch. The first curl crossed an eyebrow, so I raised it and rebuilt. The close bench view now shows hair meeting the brim. The studio applies a sample chestnut dye to the cropped locks.
- Projected the animated corgi's face for bar clearance. Used the pooled bar meshes for rounded ends, dark recesses and a warm edge. Compared the street fight and station rescue through motion. At tick 4666 all three enemy bars are readable and the dog's eyes are clear. I fitted two sides and two short front runs of planting to the actual porch model, with the steps left clear.
- Checked all six pairs from fresh L1 and L1c runs at three distances, HIGH then LOW. Both versions reached the same result at 6919. Inspected both sets of stills, all twelve resident sheets, live exchanges and rescue, and the paired cast and bike shots. The new tests measure the cap band, hedge height and HUD clearance. All 24 focused tests passed. The full gate caught a test material without a look object after 409 passes. I corrected the optional access and started the full rerun.

**Three weakest things in the refreshed comparisons**

1. The depot's swinging door has a diagonal slice missing on both tiers. A direct jump to 1150 hid the defect. Replaying all three zooms from the briefing and crossing reproduced it. Switching off foreground reveal brought the door back even though no building was flagged. Check that the new glass and tile materials honor the placement's visibility state.
2. The van behind the clerk reads “MEDIC L” with holes in the second line too. The depot fascia is fuzzy against the new window. Give both the van and shop legible paint at gameplay scale and keep the original wording.
3. The new leaves help the porch silhouette. The bottom halves of the green solids still peek out in a row on both tiers. Fit an edged planter to the base and vary the flowers.

**Next.** Compare the depot after the full approach and on a direct jump. Then return to character highlights and the garage.

### 02:48 CET · Review 19 · The depot door

- The full E19 rerun after the headwear fix passed, including typecheck and all 410 tests in 106 files. Lint reported 118 existing warnings and zero errors.
- Switching off the interior cull had no useful effect on the diagonal cut. The door's new material was bypassing the per-placement visibility flag. I tested a local override on the full approach, then applied the fix to glass, roof tiles and the metal fittings on street fixtures. The result matches the intact door on both WebGL2 and WebGPU with the cutaway enabled. A new test uses paired instances of the actual Annex, house and lamp models to check these flags independently.
- The depot sign preserves the original winged parcel, navy ground, postal stripes and name. The van doors now read “MEDICAL COURIER” and “SUNSET GROVE” through the handover. The painted panels share their geometry and maps across levels of detail. I added terracotta edging, a stone lip and a deeper flower color at House C. The close checks in the new details sheet and the wide LOW view both show the hedge base tucked into its planter.
- Reviewed all six fresh comparisons across both tiers through the result, as well as counter, porch, door and cast details. The first lint pass caught a long constructor. I extracted the porch layout. Typecheck caught the material array case in the new test and passed after I narrowed it. Lint on the changed files passed. All 25 focused tests and a separate 50-test run of street and shared render contracts passed.

**Three weakest things in the refreshed comparisons**

1. The corgi's lower legs disappear into the road at the first crossing and look suspended at the opening. A live vertex check found 54–66 mm of penetration while trotting. On flat ground the front and back paws of the seated pose missed by +13 and −27 mm respectively. Using explicit paw soles fixed the seated pose in a local test.
2. The corgi's muzzle, chest and paws merge into one bright shape in the sun. The courier's cap and white collar lose their seams. Check the lit material before altering the overall color of the scene.
3. The hero and dog cast a long directional shadow but the contact under their feet is hard to find at the curb. Check where the contact pass actually sits relative to the displayed ground. The infected coming out of shade also lose their sleeve and knee detail.

**Next.** Work on the corgi and figure shading together. Verify the paw contacts across real steps, catches and transitions. Keep the existing warning and companion behavior.

## 03:01 CET · Paired review 20 · The corgi at the curb

- Measured the lowest rendered vertices on all four paws for 130 consecutive ticks after the briefing and at 42 points around the level. The original contact solver had the bounds of a whole leg, with no explicit soles in the new GLB. The simulation also places the dog's feet below the displayed road. The importer now extracts the soles in ankle coordinates. Contact samples use the street mesh already used for the bike and car tyres.
- The first flat-floor fix left a stretch where all four feet stayed exactly 35 mm up. The new walk, trot and gallop have separate support times and lift arcs. The dog bends its legs independently on the two levels of the step, shortens a reach on a turn and changes heading over several frames. The first pivot still passed through the curb once at 12 mm. Sampling under the toes as well as the centre fixed that case. An independent drop from 133 mm to 52 mm caught the rear edge clipping as the dog stepped down. The solve now checks the full underside and lifts from the reached joint, including at the extension limit. The new GLB test covers four sustained speeds and sitting.
- The shared soft shadow sat under the road layer in the crossing. It now rests on the visible surface in 1c, with additional smaller instances following each paw and shoe in the same draw. I reduced the extra illumination on pale swatches and added a little bounce on dark resident clothes. The seams of the cap and collar and the separate muzzle, cheeks and toes survive in direct light. The figures keep the same morning key and moving canopy as the street.
- Viewed all six paired route sheets, the cast and ride comparisons, the 42-frame live interaction strip, dog gait and muzzle sheets, all three pet colors and the inspection stills. Both tiers reached the same result at 6919. Frames with a paw more than 5 mm below the street fell from 95 to zero at the crossing and 25 to zero in the 42 route samples. The largest all-paw flight was 37 mm. The focused run passed 26 tests. The E19 gate passed typecheck, lint (118 existing warnings, zero errors) and all 412 tests in 106 files.

**Three weakest things in the refreshed comparisons**

1. The courier's shoe band disappears at the crossing and on the kick. At 71 planted-foot samples the drawn sole sat a median 41 mm below the street. Several abrupt time jumps produced much larger errors and a visible heel lift. Measure continuous travel and use the street heights at the shoes. Keep the rider and the scripted seat in their original coordinate frames.
2. The nearest infected at the kick has one foot buried in the curb. Residents and turned people use different paths from the courier, with separate roots and local footwork. Preserve the scripted raised step and seated café customers while bringing their feet to the paving.
3. At the station, tufts grow right through the edge tiles. The apron and the garage sit above the terrain field. Use their actual footprint to guide planting and shadow placement.

**Next.** Profile sole heights across a continuous bot playthrough. Revisit the kick, handoffs, mount and exit after adjusting the contact layers.

## 03:13 CET · Paired review 21 · Shoes, steps and the blast

- Recorded every displayed courier pose through the result on a live seed 1 run. The crossing miss was real, and the parcel reach, kick and garage pickup drove the feet further through the floor. An extreme metre-scale jump only happened in the skipped-time test. The mesh checks also showed that the garage, station apron and engine bays sit on raised building floors, about 25, 40 and 53 cm above the lawn. The street height query now considers both surfaces. Plant roots keep a margin around raised paving.
- The first six shoe probes missed the curve of the heel at the curb. Switched to the distinct lower vertices of the real GLB shoes, stored once in ankle space. The leg solver bends below the hips, leaving the reach to the other person's hands intact. A regression test compares both grips, both elbows and the head at four samples of each handoff on both variants. In 130 consecutive crossing frames, the worst point on either shoe went from 96 mm below the paving to zero. At a curb, the lowest vertex and the one taking weight can be different.
- A separate sample of 96 nearby people at 39 route moments found an infected foot 193 mm below the garage lip and the firefighter's shoes 71 mm through the apron when grabbed. The near and distant crowd solves now check the sole against the stepped floor and raise the stepping leg. The struggle uses the same outfit-specific floor fitting as a fall. The repeat found zero at that garage lip and 6 mm of clearance on the firefighter. A seated shoe still missed the patio by 12 mm and a fallen shoe intersected a strip of road paint by 6 mm.
- The first continuous check after the fit exposed two issues. The one-tick blast in the original game moved the body several metres but left its support points behind. For a few frames the legs folded up by 45 cm. A step at the station was also just outside the original vertical search. The revised solve releases old anchors after a discontinuity, keeps the shield pose during the shove and includes the 30 cm first step.
- On the second live WebGPU replay the bot finished at 6919. Both exchanges, the cover during the blast, the rack pickup and all three kicks stayed on or above the floor throughout the sampled frames. On a run, a sudden step still intersected the edge of one heel by 18 mm. At 5898 of 6130 planted samples the lowest point on the lower shoe was within 5 mm of the surface.
- Looked through the updated six route comparisons in order, both cast and ride comparisons, all 42 live interaction frames, updated studio strips and the station, cast, street and depot studies. The soles are clearer, including the step onto the apron. The seated and standing couriers still reach the pedals and package. All 27 focused checks passed. The first verification flagged a 101-line update method. Split off the final floor adjustment. The E19 repeat passed typecheck, lint (118 warnings, zero errors) and all 413 tests.

**Three weakest details**

1. The plants poking up between the firehouse slabs survived the placement filter. They are six tufts in the original building asset. Fit planting pockets to the existing clumps and tie the two edges of the apron together.
2. On the way off the bike there is a gap between the last ground solve and the first pedal solve. The live replay found a 24 mm dip on mounting and 10 mm on leaving the bike. The adjacent blue mailbox has two large bare faces. Give it the local postal insignia, keeping the hinges, slot and lock.
3. The chase and garage shots lose the infected contact shadow on road paint and concrete. It still follows the district height under the paving. Fit the soft shadow at the road and revisit the café sitter's ankle.

**Next.** Revisit both ends of the ride and the station edge, compare shadows in the fight and check more consecutive frames.

## 03:31 CET · Paired review 22 · From pavement to pedals

- Moved the final partial-transfer shoe check to the point where both the saddle and pedals have moved. At full weight on the pedals the bike retains complete control. Replayed the bot from the opening through 1470. The first repeat cleared the mount and dismount, then still clipped a step by 20 mm. The rounded rubber is wider halfway up its side than at the tread. Sampling the full band brought the minimum gap to zero over the next 1434 sampled poses, including 24 on and 24 off.
- Redrew the rear and side enamel on the blue collection boxes with the same winged parcel as the depot. Left space for the slot, keyhole and hinges. The bicycle comparison shows it at road scale in both tiers.
- The infected pool now places its shadow on the same road, lawn and paving as the courier. A small change in the left knee of the seated pose brought the café guest's toe from 12 to 4 mm below the paving, leaving both hands and the hip in place. The other small overlap in the crowd sample was unchanged at 6 mm on a fallen shoe.
- The first planting pass looked like a string of green balls. Replaced the regular dots with overlapping leaves, flower heads and trailing stems. The first distance check caught a leaf 63 mm from the doorstep. The ends now leave at least 100 mm in both tiers. The angled shot from the road showed an exposed tuft at the far end of the north planter that was hidden by the flowers in the close-up. Inspecting the glTF vertices revealed that the source clumps were mirrored along the curb axis during export.
- Typecheck and changed-file lint passed, as did all 28 focused tests. Rebuilt every studio study. Only the sit, sit down and stand up rows in the shift study changed. Reviewed the cast and ride strips again with live poses.
- Captured both L1 and 1c again, first HIGH and then LOW. All four runs reached the result at 6919, the script's exact state checks passed and all six paired sheets and 42 live crops were inspected. The emblem is legible on the bike approach, the turned neighbors are more grounded in the kick and garage shots and the north clump survives in the station shot.

**Three weakest details**

1. The outer tuft on the station's north lip still cuts through the concrete in HIGH. The old test trusted the source signs. Use the actual positions measured from the exported model and cover both ends with adequate clearance.
2. On the ride, the sage house has six brown-black panes in a flat blank wall. In the fight the house across the street can lose its light altogether at a LOD switch. Some exported houses group five or more windows in the same primitive. Give the glass an interior, hang curtains and reflect the street across individual panes.
3. During the kick and garage escape the privacy fences form uninterrupted rows of identical orange boards. Model the color and texture of cedar and age the wood at the bottom of each panel, keeping the narrow vertical gaps.

**Next.** Work from the connected parts of the real glTFs. Recheck foreground cutaways, lighting at a distance and the camera moving past the mailbox.

## 03:40 CET · Paired review 23 · Homes along the bike route

- Read the actual window geometry for five homes in three tiers. The E house combined the side, back and front glass in a single primitive. The C house even lost its per-window attribute on the middle and far tiers. The first attempt to label parts missed an intermediate link between triangle islands on house B. Compressing each vertex to its final component before computing bounds fixed it.
- Recovered individual room coordinates from the index buffer at model load. One shared TSL material places hanging lamps and pleated curtains at different depths and reflects a broad morning highlight across the upper glass. Lamps read the original local anchor and circuit. The permanently unlit C porch window is part of the siding, so a separate reflection on the dark enamel left that room unpowered. The color and knots on the cedar boards vary, while their rails and the gaps between planks keep their original silhouettes.
- A camera inside the house's cutaway radius removed the side wall from the first close-up. Stepped across the fence and inspected eight angles in WebGPU, then photographed the houses in WebGL2. The repeat shows the glass at three angles, the porch in shadow and the shared cedar panels. The dev WebGL2 load sample was 2461 ms, without a cold browser boot.
- Replaced the guessed station tuft positions in the test with vertices from the shipped firehouse above the curbs. The north bed now extends to local x 5.777. Checked the near edge in WebGPU and WebGL2. The planter encloses the end clump in the game view too.
- Checked the foreground masks on the new glass and cedar and verified at least three complete, separate pane coordinates on every housing LOD. All 29 focused checks passed.
- E19 passed typecheck, lint (118 existing warnings, no errors) and all 415 tests in 106 files. A fourth page in the development comparison timed out waiting for the QA API before startup. Repeated just the LOW alternate run in a fresh process. API arrived at 490 ms. Two WebGPU zero-sized draw warnings appeared on this retry. Both tiers and presentations finished at 6919 with exact checkpoint matches. Reviewed all six paired sheets, the new house views and close crops of the ride, station and fight.

**Three weakest details**

1. The corner sign over the garage says Maple and Pine even as the firefighter sends the player down Elm Street. All twelve junctions use the same prop. Put the correct street names on them, preserving the original corner and sign locations.
2. The white crosswalk bars and lane markings are nearly featureless against the mottled road. Wear the surface slightly at vehicle tracks and restore the dark flecks of aggregate. Keep the crossings easy to see in LOW.
3. The pointed tree beside the sage house is still made of smooth cones with alternating neon stripes. This is most obvious against the lit glass on the wide ride. Give the tiny pines irregular whorls of leaves and a better silhouette without covering the window box.

**Next.** Bring the small-scale features of the crossing and ride up to the level of the shopfronts. Revisit the parked cars after that.

## 03:52 CET · Paired review 24 · Finding Elm Street

- The layout has three east-west roads and four north-south roads. Kept the original Maple Ave and Pine St text on the opening corner. Used the layout's Main Row and Elm names for the other blocks, and the two Juniper approaches and Larch on the remaining columns. All twelve junctions share one painted texture, the original placements, a pair of solid blades with rolled rims and a turned brass finial.
- The first survey of both sides had the courier exactly behind several posts. The camera correctly cut them away to show her. Moved the observer and recovered all 24 sides, with the correct pair of names on each post. The repeatable LOW WebGPU survey is in streets.mjs. A separate WebGL2 shot looks back from Elm toward the garage.
- The curb lips and white paint are in one mesh. Sampled the heights of the stripes at 72 and 73 mm and chipped just those, with extra wear in the tracks crossing the road. The curb retains its clean edge. Gave the two narrow pines beside each bungalow eight irregular whorls of folded foliage. The first silhouette left gaps along a bright stripe. Broadened the outer boughs and checked the result from under the eaves.
- Typecheck, changed-file lint and all 30 focused tests passed. Replayed all four comparisons through tick 6919 with exact checkpoint matches. Reviewed the six sheets in tier order, plus the paired sign faces and street close-ups. The sign by the garage now reads Juniper E and Elm St.

**Three weakest details**

1. On the way past the first infected the red sedan has flat blue windows at one angle, white at another. Give the glazing a reflected skyline and a darker cabin, without losing the windshield wipers.
2. In the wider ride the nearby parked cars, especially their wheels, look flat against the garden walls. Several body colors take the full white highlight and the wheel covers read as pink disks. Improve the reflected sky, tire contact and rim finish.
3. In the first close survey of six parked vehicles the SUV, one pickup and the depot van were missing. The camera left behind a loose tire, patchy grass and stains on the empty driveway. Check how the actual game places and moves these cars before adding details.

**Next.** Trace parked and moving vehicle views, verify actual locations, and photograph the same assemblies on both paths.

## 04:08 CET · Paired review 25 · The nine driveways

- Surveyed the loaded placements. The depot van moves during layout assembly. In the first close-ups the courier was behind the other parked cars. The camera had correctly dissolved the metal between the player and the lens. Repositioning the courier for the inspection restored the missing bodies. Both new surveys use the live depot location and leave the in-game cutaway intact.
- Measured the glass, wheel positions and clearances at all 27 model tiers. The new shader picks out the broad panes while keeping the gaskets, wipers, mirrors, existing vehicle damage states and lights. Headrests stay still under a moving reflected skyline. Narrow slots, rings and a central badge give the wheels a proper center. Underbody and tire shadows track the placed model, disappear on cutaway and retire with it on damage.
- The first radial coordinates crossed the center of the car on a long triangle. A fragment of a third wheel appeared in the middle of several doors. The next version stored both axle locations in their own buffer. That worked on WebGL2 and exceeded WebGPU's eight-buffer limit. Packed the two centers, radius and 192 levels of glass height into a single four-byte attribute. The WebGPU repeat passed. A first survey of the green cars looked through house roofs, so the final cameras look up the driveways from the street.
- All 32 focused tests passed. Checked WebGPU HIGH and WebGL2 LOW close-ups of all nine vehicles, including the depot van's two-tone lettering and the scaled red sedan.
- The full E19 gate passed with 418 tests across 106 files. Lint reported 118 warnings, zero errors. Re-ran the complete comparison including the controls, checked HIGH and then LOW at all three lenses, plus the eight stills. The bot reached tick 6919 with exact checkpoint matches.

**Three weakest details**

1. At the Annex the same four mismatched plates and a keypad repeat three times, even beside the bike rack. The lettering cannot be read at the ordinary camera distance. The delivery arrows point away from the actual handover.
2. The security rails almost vanish over the grass. There is nothing to mark the edge of the opening when approaching from an angle. At the blast there is no visual alarm at the gate itself.
3. At the wide zoom the bike rack is a bare slab and three pale hoops. It needs enough visual identity to explain where the courier should leave the bike, without looking more important than the handover.

**Next.** Keep the original three sign footprints, three-metre opening and rack. Give each a distinct purpose and check the new gate both before and after the alarm.

## 04:17 CET · Paired review 26 · A readable entrance

- Gave the blocks of five signs three distinct functions at their existing locations. The parking sign and wheel symbol face the bike stands, the teal parcel sign points toward the approach, and the red staff-only plate sits beyond the entrance. Fitted the rack feet and reflective bands to the original silver hoops at the depot and Annex. The inspection picked up a 2 mm overhang on the steel cap of a keypad. Moved it inside the same outline.
- Fitted dark uprights, a low rail, reflective strips and a pair of ribbed lamps to the steel fence. Both beacons turn from sea green to orange at the existing accident cue. Reduced flashing holds the glow steady. The linter caught a read of level state from the renderer, so the level view now passes only its event time.
- The initial reveal disc covered the courier, dog and both posts. Using her own smaller silhouette still left a floating lens at tick 2620. Gave each upright and beacon a common parent and checked whether its vertical segment crosses the sightline. Both stand whole beside her on approach and when she folds over during the blast. Added gate-opening, sign-fit and occlusion tests. Typecheck, changed-file lint and 34 focused tests passed.
- Reviewed all six updated pair sheets in tier order against the controls, the new Annex sheet, and both paths at the gate. Tick 6919 and the checkpoint states matched. The permanent approach signs and lights are much easier to see in the wider framing.
- A paused diagnostic that advanced the simulation one tick at a time kept showing the same hurt pose. It neglected to advance the hit-stop clock. Repeated on uninterrupted real-time WebGPU from 4420 through 4715 and measured the actual hands, feet and head at each display frame. The regular comparison and live action sheets already advance both clocks.

**Three weakest details**

1. On the main street at the roundhouse hit, the right shoe almost disappears behind her cap. At tick 4662 on the 1280 × 800 replay, the projected ankle and head centers were only 15 pixels apart horizontally. The side view shows barely 8 cm of lateral difference from the front kick at contact.
2. The uppercut looks like a cross in the front-quarter sheet. They differ by only 3 cm at the wrist on the contact key. The lifted knee and the leg extended in a kick also share the same upper body.
3. Two spinning clips do most of their turning after impact. On the moving backfist the upper-body layer drops the turning hips entirely. Need to check this from both sides with the forward step and actual short attack windows.

**Next.** Revisit the unarmed poses with different weight shifts, take another view from behind, and compare the projected joints at the same game ticks.

## 04:29 CET · Paired review 27 · Reading the attack in silhouette

- Reworked all seven unarmed moves. The jab catches on a high front guard, the cross leads with a shoulder and the uppercut drops the hips first. A knee keeps both gloves forward. The front kick leans back, the roundhouse reaches out sideways and the backfist pivots over the ball of the foot. The advancing backfist had been losing its pelvic rotation in the upper body layer. Both rigs now carry the turn through the whole body at the existing attack times.
- The first uppercut put the striking hand at her cap. Extended the point of the elbow and checked 41 samples on the model. The first pivot circled the stance foot around the hip. Moved the ankle under the supporting hip and lifted the heel. At 4662 in a live 1280 × 800 replay, the horizontal ankle to head separation went from 15 to 43 pixels. Her glove still met the shoe, so lowered the off hand. The vertical gap is now 25 pixels.
- Added tests for all seven attacks on both rigs, still and advancing. Typecheck, changed source lint and 35 focused tests passed. Checked motion at 1.5 from three directions, running punches and the moving layer, plus all 54 live crops. Replayed HIGH then LOW against the original at all three scales and inspected the six pairs. Both finishes and all checkpoint comparisons passed.
- Tried nine framings in the actual briefing, then resized the viewport. The tightest one cut off the dog and part of the sign. Starting at the same azimuth as gameplay leaves the courier mostly in profile.

**Three weakest details**

1. A player sees more of an empty traffic lane than the courier in the first seconds. The corgi is small and the brim hides her eyes.
2. The briefing covers the courier on a 904 × 618 tablet and nearly all of both figures in portrait. The centered card collides with the welcome sign in landscape.
3. The card looks like a settings panel. The parcel is the reason for this morning's trip. A hand-printed piece of mail would say much more about the courier and the town.

**Next.** Frame all three people and the dogwood from the real street. Ease into the play camera, adapt the composition on small screens and try a postmarked dispatch.

## 04:37 CET · Paired review 28 · The letter on Maple & Pine

- Tested nine lenses. A closer, lower shot with a slight turn into the light keeps the neighborhood and makes all three faces readable. Framed the dispatch alongside them in landscape and below them in portrait. The courier faces the reader on the card. The display lens returns to the play camera over 48 ticks, with controls active throughout. The test compares the exact tick-camera world and projection matrices for every tick on six screens, then checks reset.
- Replaced the cream dialog at the briefing with an airmail letter and drew a perforated miniature of the town seal with the 1C denomination and a morning postmark. Scoped it to the actual briefing phase. The old selector caught the retry panel as well. Text, action, focus, scaling and scrolling remain the game's.
- An early module collided with the name of the loading screen. Restored that file immediately and separated the frame helper. At 568 × 320 the stamp then cleared the button but the card clipped the sign. At 800 × 1012 the sign ran off the top. Pulled back a little on smaller landscape screens, allowed extra headroom on tablets and inspected the resulting desktop and touch screens. A test assumed the card consumed half of every tablet. Used the measured card heights plus margin and added the 320 × 568 case.
- Both public launch paths worked on the dev server across desktop, two character choices, touch and restart. The picker switched 1c → 1 → 1c without a reload. The [arrival sheet](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/arrival.jpg) includes the narrowest two sizes. No scrolling at the default text size. Typecheck, changed-file lint and 36 focused tests passed. The full E19 gate passed all 422 tests, with 118 existing lint warnings. Replayed both L1 and L1c on HIGH then LOW, checked all three scales in each pair and matched the route checks through 6919.

**Three weakest details**

1. The closer lens makes the frozen actors noticeable. The courier holds her breath as a leaf drifts past her. She could acknowledge the reader and then look down toward her dog.
2. The corgi's face and tail are fixed while the briefing waits. A sniff, ear flick and response to the courier would make the pair feel like companions before the first step.
3. The seated neighbor's head, shoulders and mug hold one pose through 6.3 seconds of sampled time. The opening lacks ordinary activity.

**Next.** Animate the trio on presentation time while the briefing waits. Check the switch to play in the middle of the gesture, including the first moving ticks.

## 04:48 CET · Paired review 29 · A shared glance

- Both couriers now settle into a stance, turn to the reader and wave. The free hand draws in to the hip. The courier glances down, an ear twitches and the dog lifts its muzzle to meet her gaze. The tail, sniff and blink run while the briefing waits. The seated neighbor looks around and takes a sip. No gameplay timer advances.
- The first wave crossed her eye. Raised the elbow and turned the forearm outward, then sampled the wrist against the skull on both rigs. Tested holding still on a repeated frame. Decaying the wave in presentation time could leave an arm up through a large replay step, so the first 13 play ticks now dissolve the gesture. A strike or aim releases control immediately. At +4, +9 and +13 steps after an interrupted wave the live strip shows walking, acceleration and running.
- The old coffee hold lifted the rim into the head. Measured from the moving lip at 2.0 seconds, it reached 174 mm too far back. Gave the cup a striped glaze, rotated it around the grip and solved the wrist from the rim and lip. The inside edge now lands 10 mm forward and 10 mm below the lip, centered laterally. The test samples the whole bench row at all three LODs. A helper for the upper body kept the mixer within its lint budget, and a typed copy resolved a mixed array type in the new test.
- Inspected the two sets of eight wave frames, both shared glances, the bench, dog and interruption in the [greeting study](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-greeting.jpg). Typecheck, changed-file lint and 38 focused tests passed.
- Captured both original and alternate routes again on HIGH then LOW. Inspected both sets of three paired sheets. All comparison checks passed including both results at tick 6919.

**Three weakest details**

1. At the high point of the wave the right hand is a little ball. The knuckles stay together even on the close sheet.
2. The exact same silhouette appears on the bike grips, holding the parcel and bracing for the blast.
3. On the punch and recovery studies the palms never tense or release. The wrists also look identical. A small watch could help distinguish the hands as they cross.

**Next.** Try a jointed hand for each courier, preserve the sockets, measure the curl and look at the loaded figures through their full motion set.

## 04:54 CET · Paired review 30 · The courier's hands

- Replaced both couriers' fixed mitten shapes. Each hand has a rotating thumb and three fingers with knuckle and tip bends. Rebuilt all six exports. Fitted a little brass wristwatch to the left cuff and added a gold clasp on the right. The female and male LOD0 figures now have 10,808 and 10,106 triangles respectively. The [full geometry table](FIGURES.md) lists all LODs.
- Made a grasp layer for walking, running, bracing, the wave, throws, contact, falling, holding the parcel and cycling. The first version relaxed between swings with the prop still in the hand. It now reads the visible attachment and preserves the existing sockets. The regression test measures finger spread, closure around a prop, reopening when hidden and both socket coordinates on both characters at all three LODs.
- The first wrist recording looked straight into the courier's cap. Isolated the forearm in that study. The full body then showed the palm almost edge-on. Measured the direction from the wrist to the game camera at seven points, turned the wrist during the lift and changed the direction of the wave. At the second beat the viewing direction aligns with the palm normal to better than 0.99.
- Inspected all sixteen updated figure sheets at zoom 1.5, the fresh 56-frame opening, 54 live crops and the street details. Both alternate playthroughs matched the controls, including the result at 6919. Reviewed all six updated game comparisons in HIGH then LOW order. Extracted the face and hand layers from the mixer after lint flagged one extra line in the update method. Typecheck, changed-file lint and 39 focused tests passed.
- Reviewed the paired cast and bike sheets after reloading the exports. The raised hand is open, the bike grip closes and the fingers uncurl during a fall.

**Three weakest details**

1. Two health bars run together during the kick. At 1280 × 800 on live WebGPU, 25 of the 2,877 sampled ticks between outbreak and finish have intersecting bar rectangles. The worst pair are the two on the right at tick 4639.
2. At the station a bar can drift onto the corgi as it moves behind someone. Measured 13 samples entering the inner 87% of the head radius, around ticks 6665 and 6841.
3. In the wider game view the bars become visually heavy alongside the shrinking actors. Need to check which collisions a phone player sees while retaining the specified minimum size, outline, color and health fractions.

**Next.** Replay the projected positions from the actual fight, adjust clearance and check the same intervals with the game running.

## 13 December · 05:06 CET · Review 31 · Reading a crowd

- Sampled the bars after projection on headless WebGPU from the outbreak to the result, seed 1. Counted the two-pixel outlines in the rectangles. On the untouched review 30 build, overlapping pairs appeared in 25 sampled frames at 1280 × 800, 225 at camera zoom 1.5, and 404 in 844 × 390 landscape at default zoom.
- Sorting by projected height alone removed the intersections on the recording. It also swapped two nearly level bars on every other step. At zoom 1.5 there were 32 jumps over seven pixels. Reusing the previous lift and releasing it by 2.5 CSS pixels per tick brought those down to ten. The current algorithm separates pairs just before their outlines would touch. It leaves the horizontal anchors, minimum sizes, fill, visibility tests and hero mask in place.
- First live pass had zero intersecting pairs and zero overlaps with the courier in all three runs. Increasing how long the bar stayed raised over a crossing dog still left 8, 7 and 5 instances inside 87% of the projected head radius. Logged their corners. Every one was on the upper side. Testing a final corner-to-circle constraint after the other bars have been placed.
- Repeated all three live runs with the corner check. Measured 2,869, 2,859 and 2,853 distinct frames through tick 6919. Counted 3,922, 3,762 and 4,021 individual bar instances. No pair intersections, courier bounds overlaps or marks in the inner 87% of the dog's projected head. These are geometric measurements on a single route. A different crowd can still fill all the space above an actor at the top edge of the screen.
- The second HIGH and LOW comparisons passed against fresh L1 controls. Inspected all three distances in each tier. Typecheck, changed-file lint and the 40 focused tests passed. A separate set of paused phone and desktop crops held the story lens at 1.0 on a long skip. Retook those crops by advancing the transition and checking the returned zoom explicitly.
- Reviewed the 54 live crops through pickup, alarm, flurry, kick, garage and rescue. The two right bars have a strip of road or fence between them during the kick.

**Three weakest details**

1. Above the first crossing the HIGH lawn reads as a fuzzy patch of straw with rows of black specks. From the hydrant angle each blade is a pointed spike.
2. On LOW, the sparse triangles against the turf at the bus stop make a dark dotted line. The grass on the ground is a different color from the blades.
3. At the Annex and the fire station the open green areas have long stretches of bare texture. They could use smaller marks between the large flower beds, in particular on the grass where the corgi and the horde run.

**Next.** Soften the noisy edge by matching blade colour and height to the ground. Break up the open grass with small clover and flowers. Keep the path free and preserve lawn fire, wind and quality switching.

## 13 December · 05:15 CET · Review 32 · At grass height

- Tinted the moving blades in small connected patches. Lowered the tips unevenly and gave them a lean. Kept the original blades, their fire grid, wind data and LOW prefix. Painted small fan-shaped marks on the flatter ground that fade below pixel size. Both changes use the same node graph across renderers.
- Made a patch of trefoils and two buttercups. Both LODs preserve the flower positions and root contact. One draw scatters them across the grass beside the Annex path and station apron. The placement check rejects paving and raised ground at the center and four extremities. A private random stream keeps the other border plants in their previous places.
- A first test assumed an upright stem at the origin. Measured the actual angled lower rim at −2.59 mm and made the test check that it enters the ground by under 4 mm. Moved the ground check out of the street constructor after the length lint. Typecheck, changed-file lint and 41 focused tests passed.
- Compared the same 121 × 44 crop above the crossing, x 790 y 13. Standard deviation after a four-neighbor Laplacian fell from 0.193 to 0.148 on HIGH and 0.158 to 0.126 on LOW. The dark dots have softened and the grass still reads as individual shoots up close. Inspected the WebGL2 stills and both sets of WebGPU comparisons at all three distances. The four fresh routes matched and finished at tick 6919.

**Three weakest details**

1. The lantern in the foreground passes directly over an infected face and shoulders during the kick at 4639. The bars stay clear but the figure is hard to read.
2. On the preceding exchange the pole briefly separates the courier's arm from the target. A cut limited to the courier still loses the other actor.
3. At wide zoom the basket sits across the same group as the lantern. Hiding only the original fixture would leave the hanging plant and trim suspended on their own.

**Next.** Check actual sightlines in motion. Preserve the lamp base and shadow while making room for the exchange when it crosses behind the post. Verify the untouched lamps on the approach and the return to full height.

## 13 December · 05:21 CET · Review 33 · Looking past the lanterns

- In a close encounter, project the bodies of the courier, corgi and nearby living attackers against three parts of each lamp. The narrow shaft, wider head and offset hanging basket have different widths and heights. The two strongest overlaps drive the same ordered fade on every material of that fixture, down to its brass foot. Other props keep their own materials. The live collision shape never changes.
- Captured 38 frames between 4480 and 4776 at zoom 1.5 and logged the fade each tick. The lamp at 53, 22 cleared at 4560 and was back by 4668. A green pin still appeared over the courier during contact. Checked the code and frames. That cue comes from the existing close-body warning and should stay. The rear post remained visible.
- Compared 4639 and four station crops with review 31 at both desktop distances and on landscape phone. In the first pair the lamp housing covered most of the mustard-shirted attacker. Now the face, extended arm, stance and telegraph are all visible. Rechecked all 54 gameplay frames, refreshed both L1 controls and reviewed the six paired sheets. All four runs matched through 6919. Typecheck, changed-file lint and 43 focused tests passed, including mask identity across LODs and the unrelated hydrant.

**Three weakest details**

1. During the alarm the little pharmacy display is replaced by one flat yellow quad. The effect loses all of the bottles and the medical cross in an instant.
2. The glass outside the Annex flies past a pane that appears to be intact. The game already sends a pressure cue over 0.12 s. The current material responds with a brighter color.
3. After the sparks die, the black rectangle says the lights are off but gives no indication of the accident itself. Need the damage to persist as the courier runs away.

**Next.** Animate the front pane against the existing bow, shatter and fire signals. Preserve the contained pressure event, the timing, the reduced-flashing behavior and the rest of the window group.

## 13 December · 05:26 CET · Review 34 · The broken dispensary

- Measured the cabinet against the three Annex bakes. The front pane is 974 × 1,830 mm. Divided it into 44 irregular sections and fixed the outer edge to the original jambs. Two facets of each section remain after the center gives way. The fresh glass carries the medical cross and reflects the sky. A second surface behind it shows fallen blinds, a shelf ripped out at one end and a few boxes still hanging on.
- Connected it to the existing window callbacks. The original L1 and the other 1c windows still get their original signal. Traced every tick from 3551–3890 in the seeded run. The bow grows from 3702 to 3709, the rim opens at 3711 and the heat is out at 3835. The shader is resident from load. There is no new event, spark timing, full-screen flash or gameplay effect.
- The first promotional shot showed the intact cross while shards were leaving the window. Found that the stills script only advanced simulation time between inspection stops. Updated it to advance the FX clock over the accident. Recaptured the posters, [24-frame study](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/window.jpg) on WebGPU HIGH and WebGL2 LOW with reduced flashing, the live action strip and the six comparison sheets. Reviewed both renderers, including the broken state after the light goes out. All four route runs matched to the finish.
- Verified positive area for all 132 facets and that their aggregate area equals the unbroken panel. Tested the fixed rim and forwarded event values. Typecheck, changed-file lint and 45 focused tests passed. The full E19 gate passed all 431 tests in 106 files with 118 existing lint warnings.

**Three weakest details**

1. The depot's window mullion cuts the word PICK UP in half, particularly visible on the frontal inspection at 1030.
2. The A-frame outside has awkward narrow lettering and a stray word on its own line. At the game camera it reads as a plain black slab below the blue awning.
3. The depot's red box and two parcels on the trolley look generic beside the new livery on the bike and delivery van. Make them feel as though they belong to the same business.

**Next.** Fit a hanging enamel sign in front of the mullion, letter the board to match the town, and tie the postal details together. Check the original door swing and live handoff.

## 13 December · 05:34 CET · Review 35 · Depot window and parcel trolley

- Measured the window, frame, notice board, door, letter box and parcels in the three depot models. Hung a brass-edged pickup plaque over the wooden divider. Gave the two parcels individually sized postal tape and signed labels. Added a metal rain lip and a lock to the red letter box. Drew a cargo bicycle in chalk with a box in the depot colors.
- The first board followed the wooden slope. Raised text from the underlying model came straight through the chalk artwork. Measured the front of the letters at 2.514 m, fitted a solid rebate beyond that and moved the painted face to 2.542 m. The depot crop in the [game comparison](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/review-high-1.jpg) shows the whole bicycle. The clerk and courier can still meet in front of it with the door wide open.
- Replayed HIGH then LOW twice at both requested zooms and the tighter lens. Checked the handoff and confirmed the frame and hooks clear the swinging door. Typecheck, changed-file lint and all 46 focused tests passed.

**Three weakest details**

1. At tick 3750 the courier has covered her face, but the corgi is still standing at full height right under the falling glass.
2. The ears hold their everyday listening pose through the loudest event of the entire run. The dog needs to blink and flatten its ears.
3. There is no follow-through after the initial shock. The dog should check where the noise came from before resuming the ordinary wait, without stealing the warning for an approaching infected.

**Next.** Add a short flinch, fold and look back on the same clock as the shield animation. Test the actual paws on the ground during the crouch and inspect the whole exchange at camera zoom 1.5.

## 13 December · 05:39 CET · Review 36 · Four paws by the gate

- Shot the companion at 24 points through the pressure wave. The earlier dog turned toward the courier in response to its path, then held a neutral stance throughout her shield animation. Added a fast blink, ear fold, shoulder compression and tail tuck. One ear comes up before the other, followed by a turn toward the existing smoke vent and a tilt. The bags respond a few frames after the head.
- Sampled the same 146 ticks as the courier, restoring any offsets before the next mixer evaluation. Gaits and sit keep their support heights. Riding, staging and threat warnings have priority. There are no new events or changes to the AI. A test on the exported skin caught a 22 mm settling step at +11. The first 36 mm backward movement, combined with the rotation of the body, crossed the planted-foot solver's threshold. A 12 mm shift and the original 102 mm drop keep all four soles within 5 mm of the street in the static test.
- Checked all [24 frames](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-startle.jpg) at actual 1.5 zoom, the [live sequence](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-game.jpg), the [Annex](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/annex.jpg) and the paired game views. Both the original and the alternate replayed the same route. Typecheck, changed-file lint and 47 focused tests passed.

**Three weakest details**

1. The fire station's long yellow guides stick out into space 28 cm past the last slab.
2. The approach has deep black seams between the concrete tiles. In the oblique gameplay shot they appear to hover above the foundation and stop abruptly at the spotless bay floor.
3. The lower 56 cm of the crew door, including half the handle, disappear behind an original capping stone. This is easiest to see from the front.

**Next.** Resurface the original approach, carry the existing lanes to inset drains, align the truck tracks with the bay floor and rehang the side door over its own step.

## 13 December · 05:45 CET · Review 37 · Engine tracks

- Matched the guide ends at 5.555 m across all three station models. Poured the apron over the old slab courses with a 4 mm finish, stopping inside the existing foundation. Inset three grates under the tips, weathered the joints and carried the pairs of tyre marks out of the bay. The yellow guides and reflectors are the original geometry.
- Built out the staff entry past the 1.96 m masonry and hung an enamelled crew pane, matching lever and kick plate over its existing step. The first head-on view looked right. In the actual chase the large camera cutaway sliced the panel in half and revealed the old door underneath it. Changed the trim and pane to the smaller depth-aware silhouette mask. Checked ticks 6485–6751 again. The trim now stays together as the courier crosses the apron and the shutter closes.
- Replayed both tiers twice against L1, refreshed the [station study](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/bays.jpg) and [live sequence](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-game.jpg), and tested the guide ends and doorway bounds. All 48 focused tests passed along with typecheck and changed-file lint.

**Three weakest details**

1. The firefighter flails convincingly but in the first half of the rescue window the infected's hands grasp air. The nearest hand is 31 cm from the closest torso, wrist or shoulder pivot at +25.
2. Measured joint matrices in the live skinning palette, sampling the actual camera at zoom 1.5 each tick. The old gaze correction writes exactly −0.12 radians of pitch throughout the grab. That wipes out the head snap in the authored clip.
3. On the final rescue tick the mouth is still 37 cm from the nearest head or shoulder pivot. Both figures should give ground through the hips and draw together at the end of the rescue timer.

**Next.** Tune the two halves of the grab as a pair. Keep the existing timing, foot contacts and root transforms. Recheck all 60 frames from the live palette and the corresponding studio sheets.

## 13 December · 05:54 CET · Review 38 · The last second at the shutter

- Captured both actors' joint matrices from the live crowd palette for every tick of the rescue window. The gameplay clock was right. A legacy correction reset the head alone to keep the painted eyes visible. This separated it from the new lid and mouth parts. Retained the original correction in L1. In 1c the head and its children now use the same pose. The attacker's idle sway stops when the grab starts.
- The first closer hold improved the wrists but the firefighter's helmet went through the other person's hair. Used both sets of pivots from the Blender inputs to evaluate the pair together, then rolled them to opposite sides, leading with a shoulder and rotating the elbows back. Verified the new positions on the rendered models. At +25 the closer wrist was 15 cm from the partner's nearest upper-body pivot, down from 31 cm. The final mouth-to-shoulder distance is 14.5 cm, down from 37 cm. The estimated skull centres stay at least 49.9 cm apart. These are bone-space measurements in a specific one-metre grab. Other distances, heights and interruptions can produce different clearances.
- Captured the [24-frame close sequence](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-grip.jpg) and checked the transition from grabbed to bitten at 6762. Looked through the updated resident, infected and rescue strips, the live mission, the two full L1 controls and the paired HIGH and LOW sheets for both revisions. Typecheck, changed-file lint and 49 focused tests passed.

**Three weakest details**

1. On the final lean the infected bar lies over the firefighter's helmet and hides the number.
2. The current head clearance accounts for the courier and dog but a human caught in the same kind of hold has no protection.
3. Two nearby victims might lift a bar over one face onto another. The spacing pass must preserve the bar anchor and the clearances for both people when the camera rotates.

**Next.** Reserve the moving heads of active allies and people caught in a hold. Check the same shutter sequence on desktop at two zooms and at phone size.

## 13 December · 06:05 CET · Review 39 · Keep the rescue readable

- The camera already knows the position of each head from the pick geometry. Used those positions for allies and civilians being held, including during the transition to bitten. There is no model traversal, additional render pass or change to the original Level 1 layout.
- Moving bars up over people first cleared every helmet but put two bar edges through the corgi’s head on the two desktop views. A late dog-only correction missed bars coming up from below. Sorted the protected circles together by screen height. A bar moves past the lowest head first and keeps its horizontal anchor.
- Replayed the station approach through the result on WebGPU at 1280 × 800 at both zooms and 844 × 390 at default. No overlap in 10,533 bar-to-head checks across 2,367 rendered frames, no bars touching each other and none across the courier. A separate motion check still shows a 14 px step when an extra bar joins an existing group at zoom 1.5. Capturing the unadjusted positions for a follow-up. Checked the updated [rescue](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-grip.jpg), [full interaction sequence](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/motion-game.jpg) and both HIGH and LOW routes against freshly rendered originals. The 50 focused tests, typecheck and changed-file lint passed.

**Three weakest details**

1. Across the first road, widely spaced flower discs on thin stems stand alone in pale troughs. They catch the eye on the way out of the briefing.
2. At the café the cylindrical bin reads as a capped pipe, especially next to the detailed hydrant.
3. At the crest of the parasol the direct sunlight washes out the individual cream folds. The darker face below the piping is more convincing.

**Next.** Plant the existing troughs, fit an open hood to the basket and adjust the cloth values under the actual morning light.

## 13 December · 06:10 CET · Review 40 · The sunny side of Maple

- Brought the cream and ochre panels of the parasol down below highlight clipping, retaining the brighter seams. Added a domed bronze hood with an opening, brass studs and a small sun badge to the café basket. The new [Maple study](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/maple.jpg) shows both edges of the crossing.
- Found seven groups of three flowers by matching the original district markers. They share a planted cedar trough with brass corner straps. The first version exposed large yellow cubes on the old stems. One of the smaller flower heads came up through them. Matched all five petal angles on the existing flowers, covered each square centre with a pollen dome and dropped the second tier by up to 75 mm. The final troughs add 2,172 triangles each on HIGH and 1,164 on LOW in a shared instance batch. The lawn’s separate small daisies still use the original model.
- Rechecked the paired HIGH and LOW routes after both revisions, the briefing wave, handoffs, bike transfer and all eight sets of street and cast stills. Typecheck, changed-file lint and 51 focused tests passed. New assertions cover the seven positions, dimensions and cheaper LOW geometry.

**Three weakest details**

1. During the rescue the enemy bar above the firefighter moves by 14 px in a tick as a third person comes in from below.
2. On the same wide view another bar jumps 59.6 px instead of rising progressively when it approaches the edge of a protected face.
3. When the third person leaves, the remaining bars lose most of their accumulated height correction instantly. The previous easing allowed just 11 px to carry over.

**Next.** Replay the recorded unadjusted positions with both the old and new ordering. Check the handoff between adjacent bars and the return to their resting height in live runs.

## 13 December · 06:17 CET · Review 41 · Motion through a crowded frame

- Recorded bar positions before the layout pass and replayed the same inputs offline. Sorting after resolving heads kept the attacker above the helmet as a third person arrived. One trial skipped the second clearance check after a correction. That let eight overlaps back in. Kept the second check when another bar lifts the current one. The first live revision with a fixed pixel lead improved the wide view but made the worst step on desktop larger, from 71 to 88 px.
- The second revision anticipates the head by its projected radius and releases from the last displayed position, four pixels per tick. The measurements below use continuous visible pairs after tick 6150, counting the absolute change in screen Y divided by the tick difference. The worst step on desktop fell from 70.9 to 32.0 px at default and 59.5 to 24.0 px at 1.5. At 844 × 390 it fell from 45.5 to 20.0 px. The attacker’s largest step within the hold at 1.5 fell from 14.0 to 6.6 px. On the other two views that particular measurement was 4.6 and 11.8 px, respectively. Timing differs slightly between live runs. The move can still be abrupt when a crowd closes and some bars can ride well above their owner.
- No bar collisions or courier intersections in 2,340 rendered frames. No overlaps in 10,519 bar-to-head checks. Inspected both revisions against L1 in the paired HIGH and LOW sheets and reviewed the grip and story crops. The full E19 gate passed 438 tests in 106 files, with 118 existing lint warnings. Repeated typecheck, lint on the changed files and all 52 focused tests after the last adjustment.

**Three weakest details**

1. The large WebGL2 and WebGPU comparison sheets and timing table still show review 15. The subsequent cast, turf and glass changes need measuring together in production.
2. The report buries the live footage and clip studies in a long changelog. Give the player a short visual index and put the animation and timing evidence next to its explanation.
3. The first preview reel predates the new movement and misses both the bike and the start of the fight. The title picker and the latest public launch times also need fresh evidence.

**Next.** Rebuild the QA bundle and profile it alone, including uninterrupted play. Refresh the public launch checks, picker, reel and report. Keep the final controls and new captures in the same build.

## 13 December · 06:24 CET · Review 42 · Production control and alternate

- Built the review 41 game with QA enabled and the build cache disabled. Ran one browser at a time on port 4618, collecting 72 samples from L1 and 1c on both renderers and tiers. Each run ended at tick 6919 with 62.625 health rounded and 59 infected live. Every simulation sample matched across all eight configurations. Inspected the new four paired sheets alongside the HIGH and LOW camera set from the same revision.
- Level loading cost an extra 406–583 ms. The short 1c chase held 16.67 ms on average, with 16.7–16.8 ms p95. The game reported no render errors. There were browser warnings for an empty vertex draw on both variants and an empty index draw on 1c. The original logged multiple texture loaders. The [report](README.md) now puts the life-size comparisons, motion studies and validation next to their explanations.
- The previous long-run and public-launch tables are explicitly marked as earlier measurements until their replacements finish. The single-browser uninterrupted runs began at 06:23:48. They must run without a second GPU session or concurrent build.

**Three weakest details**

1. The short sample cannot see the earlier escape hitch. Record every frame separately through the closing shutter.
2. With 61 images, the report needs a faster way to inspect the same tick across zooms, especially on a small screen.
3. Static strips make it hard to see how quickly the parcel and bike change hands. Put those in the local reel, retain the original cadence and show the whole opening gesture.

**Next.** Check all eight full-length runs, test the offline comparison page, and rebuild the public launch and gameplay reel.

## 13 December · 06:42 CET · Review 43 · Sixteen complete mission runs

- All eight full-length passes reached tick 6919 with 62.625 health rounded and no renderer errors. Together with the eight stepped passes these give sixteen complete production QA runs. The [measured intervals](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/playthrough.csv) cover the opening to the result, separated by mission segment. The [report](README.md) includes the slowest frame in each HIGH segment.
- Both L1c renderers held 60.00 fps on both tiers with 6,919 measured intervals each. Across those 27,676 intervals none exceeded 16.8 ms. Both HIGH controls had prominent stalls after the garage, 116.6 ms on WebGL2 and 133.4 ms on WebGPU. Original LOW also held 60.00 fps on WebGPU and 59.99 on WebGL2. These are frame timestamps on this Mac with the game in a fresh headless context. The more expensive render still has to load the skins and build the view.
- Stopped the QA preview. Built the public bundle from scratch. Its automated scan passed with 1,173 modules and no QA markers. Opened the offline comparison page and exercised 30 collections with 289 rows. The paired game camera and HUD are unchanged since the reviewed and measured game revision.

**Three weakest details**

1. On a portrait screen one of the study navigation arrows breaks onto a line of its own.
2. The large draggable divider in the middle of the bike comparison covers part of the rider at rest. Move the handle off the subject.
3. At phone size the strip label is too small to read at the bottom of a pose, especially for the longer names.

**Next.** Correct those details and repeat the desktop and phone inspection. Measure public launch, use the actual picker and record the live reel.

## 13 December · 06:45 CET · Review 44 · The public build and a local comparison page

- Measured nine public launches, three per configuration. Navigation to the briefing took 2.72–2.77 s on the default desktop link, 2.63–2.70 s on the second courier’s LOW link and 2.61–2.66 s with touch emulation. The same browser page entered 1c, original L1 and 1c again in all three repetitions. Inspected both menu widths and the [seven opening views](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/arrival.jpg). The new [picker proof](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/picker.jpg) includes both choices and their HUDs.
- Added [a local viewer](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/compare.html) that reads the existing paired sheets. Checked both local file and dev server access. The first design split the controls at 390 px and squeezed each sheet’s printed label. Put arrows together, moved the wipe handle off the middle of the frame and generated the exact clip and model names from the studio definitions. The clip selector and live text now work at 320 px too.
- Tested the controls on all six review sheets and all four production sheets. A second headless check decoded all 30 motion collections, selected every row and stepped through 2,312 poses across 289 rows. Checked the loop controls, keyboard, named selection and five viewport sizes from 320 to 1,280 px, plus desktop at 1,440. No horizontal page overflow or browser errors.
- Traced WebGPU’s zero-count warnings in a diagnostic LOW pass to empty draw ranges at tick 1 in the effects layer and the lamp insects. The 1c trail has an index buffer, which accounts for the separate warning. There were no renderer errors. The timings are from the uninstrumented build.

**Three weakest details**

1. The 320 px footer leaves the last link on a line by itself.
2. The mission comparisons are good for the environment. The actors are small in a full scene. The matched close crops deserve the same controls.
3. Three stills from the saddle transfer miss the movement between gestures. The live edit needs both mounting and dismounting at real speed.

**Next.** Add paired cast and bike crops at zoom 1.5 to the viewer. Inspect the new video edit, especially the first step, change of owner, saddle transfer and escape.

## 13 December · 06:54 CET · Review 45 · Another courier, another morning

- Replayed the complete ten views in HIGH and LOW at the three camera settings and inspected all six paired sheets. The canopy shade at the crossing, depot stripes and lit firehouse make the route readable even on the smallest sheet. At full width I can follow the corgi and the silhouettes in the gate crowd more easily than in the overview.
- Added all 42 live cast and transfer pairs to the local viewer. They use the actual sample ticks from the capture definitions. Checked the tighter footer at 320 px, the two types of crop and all 2,312 poses from local files and the server. Regenerated the 30 clip studies and wardrobe sheet, which matched the previous files byte for byte.
- Cut eleven live excerpts into a 46-second silent [reproducible reel](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/reel.mjs) including the ride branch. A single completion run would skip that transfer. Inspected frames across the edit. The local MP4 stays out of Git.
- [The second courier](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/second.jpg) finished on seed 7 at tick 6897 with 95.4 health. Nine checks agreed across L1 and 1c on both renderers on LOW. The final E19 gate passed all 438 tests with zero lint errors and 118 existing warnings.

**Three weakest details**

1. The second courier is difficult to study at the scale of the four-row print, especially the expression at the depot.
2. The report can point to an entire study but landing on a particular impact still requires hunting through the rows.
3. Opening the full sheet and coming back can lose the exact frame being compared. This makes the subtle change in the corgi’s posture on dismount hard to check twice.

**Next.** Put the second courier into the full-width comparison and keep the selected frame in the address. Check the report links and tracked files from a clean reader’s perspective.

## 13 December · 06:58 CET · Review 46 · Return to the same frame

- Put all four second-courier views into the viewer with the correct renderer, seed, tier and tick. Added eight direct links from the report. The address retains the lens, quality, selected row, sample and divider position. Playback leaves the address alone until the viewer pauses.
- Corrected my earlier reading of the dismount crop. The camera follows the courier and the bike, and the dog is mostly out of frame. The report now links to the dismount and the corgi study separately. The bike sequence shows the courier loading her weight onto the pavement as the parcel leaves the rack.
- Tested the depot, first swing contact, dismount, street fight and a 42% wipe at the station locally and over HTTP. Reload, back from a full sheet and an invalid address all worked. A second check used an isolated copy of the 91 tracked report files. [The offline test](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/check-viewer.mjs) checked 130 image pairs, 2,312 poses and eight frame links at 320 and 1,280 px.
- Checked all 48 compressed glTFs from the Git index for skins and embedded buffers. Recreated the per-figure counts without a diff. The production CSV files independently total 27,676 1c frame intervals with a maximum of 16.8 ms and 72 matching checkpoint records. The game code and shipping assets have not changed since the timed build.

**Three weakest details and the fixes checked in the last pass**

1. The second courier’s depot handoff gets lost on the small print. The new full-width view shows his face, both hands and the rack, and keeps the original camera beside it.
2. At the fight the characters overlap enough to hide a wrist at contact. Kept the gameplay frame intact and added separate entry points to the live fight and the exact fourth pose on the first swing.
3. The 1.5 setting makes the already small riders smaller. The viewer now restores the tight transfer sample after viewing a full sheet. The wider route and 1.5× closer comparison are both retained.

Inspected the final ten pairs on HIGH followed by LOW at default distance, zoom 1.5 and 1.5× closer. The alarm correctly takes control of all three views. The welcoming café corner and bright station apron carry the same morning light through to the escape. Both presentations finished at tick 6919 on both tiers. The matched state checks passed.

**Next review if resumed.** Study original sign legibility at close range and trim intersections around paths. Test touch on physical hardware when available. The bot, benchmarks and screenshot automation all ran headless on this Mac.

## 13 December · 07:04 CET · Review 47 · Where the parcel changes hands

Resumed from review 46. Inspected the last ten pairs at the three distances on HIGH and LOW. Ran a LOW WebGPU control with the same lens and the miniature blur switched on and off at 16 points through the level. It reached the result at 6919. Tried six lower views at each exchange using the inspection camera.

**Three weakest details**

1. The depot, Annex and firehouse names lose their edges as they move up the screen. The exact same sign, on the same tick, is sharp with the blur switched off. Repainting it would miss the cause. The distant garden still benefits from the softer focus.
2. At 1030 an oblique cut through the chalkboard exposes the old black panel and type. At the Annex the foreground staff sign hides the dog's back on some lower angles. The decorative layers need to follow the objects they belong to.
3. The depot subtitle cuts across the corgi and the technician's exchange cuts through the word MEDICAL. The steep view also puts the courier's cap in front of her face. The shallowest angle put too much of the Annex fence across the action. The side view gives the hands room and shows the actor holding the parcel.

**Next.** Try a depth-aware miniature lens, match the depot reveal to its source building and frame both exchanges with the script's original focus and timing. Check those details in real story playback, including narrow windows.

**07:16 · Result.** The lens now measures distance along the optical axis using scene depth. Lettering and faces retain contrast, with softer streets behind. The hanging brass pickup plaque clears the door. Applying a cutaway directly to the lit fittings first turned them black. Four control renders isolated the material mask. Reusing the existing hull cutaway for both layers of the board kept the lettering and background together. At each delivery the new shot looks across the parcel. The first portrait framing pushed a partner too far toward the edge. Reducing the sideways shift from 43 to 31 cm kept both in frame.

The first version also moved the camera used for spawning, despite the identical end tick. A new test caught that during the blend. The display pose now stays separate for the whole transition. All 53 focused tests passed, including frame-by-frame comparison of the original simulation camera through both transitions at five aspect ratios. The 12 LOW WebGPU exchange frames match player and partner transforms at 1030 and 2883. I inspected the six route sheets on HIGH then LOW. The capture started before the camera separation landed. Next, repeat both tiers on the final code and check the objects around the newly visible feet and doorway.

## 07:19 CET · Review 48 · Under the close lens

**Three weakest details**

1. The technician appears to balance on air. The no-penetration check said 0 mm for both feet. Looking at the soles against the actual step instead revealed that one shoe starts 2 cm beyond the visible edge of the stone. The support query has an extra 3 cm tolerance and the story supplies the resting height. Check how much of each sole is supported.
2. The white rim of the Annex has no readable top or front in direct sunlight. Give the delivery entrance a non-slip strip so the step reads as a change of height, within the original threshold.
3. The depot planter turns into one green ball on LOW. The plant loses its leaves and yellow flowers at the first LOD change. Reuse the garden planting and restore the rim without adding another draw.

**Next.** Solve the technician's stance at the lip, preserving the parcel and route. Check both rig detail levels and all three delivery layouts. Re-run the complete comparison and performance passes.

**07:29 · Result.** Two corrections at the ankle came too late. One left the shoes 70 and 50 mm above the step at maximum reach. The second shortened the stance but still left 43 and 24 mm of daylight. Switched to the landing target before the contact solver calculates the height of the hips. Both heels now stay on the raised stone through the transfer and hold. Added rubber grip strips and a brass lip over the existing curb, inside its contact tolerance. No change to the path, support queries, story position or physics.

The new stance also lowered the recipient's hands. One revision missed the neutral rig test by 21 mm. A second passed the isolated test but left the live palms 17 cm too low. Balanced the hips further back and rotated the shoulders to keep hold of the handle. At 2883 and 2886 the live centers are within about 3 cm. The clerk has a different stance, so I kept the original width of her grip. The new test samples actual shoe vertices on the stone for 46 ticks on each of LOD0 and LOD1. All 54 focused checks passed. The first full lint pass flagged the size of the contact solver and a model ID check. Moved the gait options to their own file and scoped the stance to story actors on this section of the step. Changed-file lint passed.

Inspected the three HIGH and three LOW sheets against fresh L1 controls plus both close exchanges at desktop, phone and landscape sizes. One inherited shrub still left the front of the pot bare in two rotations. Used individual sprays facing the street instead. The pot, rim and plant use the same draw as the fascia. The last flower and clerk changes happened during capture, so the final comparison will repeat both tiers against these controls.

## 07:29 CET · Review 49 · Last look at the deliveries

**Three weakest details**

1. The clerk's hands briefly splayed on release when the receiver's elbow angle also drove her arms. Keep independent reaches and compare frames 1037 and 1039.
2. The warm top of the shrub blended into the brass trim. Check the cream and red clusters at both distances, including on LOW.
3. The approach sheet shows the technician still behind the door. It misses the contact, and the original movie uses the previous camera. Refresh both close sequences and show the actual turn, approach and release in the reel.

**Next.** Repeat the fixed route with the final framing, check the sign and give clips, update the measured builds and inspect the public entries.

**07:33 · Result.** Repeated all three distances on HIGH then LOW against the fresh controls. The final screenshots match at all ten moments and both runs end at tick 6919. Inspected the cast, riding and live mission sheets and the revised neutral-stage signing and release clips at zoom 1.5. The clerk's hands close around the box and separate on release. The technician's wrist midpoint now falls within 3 cm of the courier's at both 2883 and 2886 in the LOW sample. Bright flowers hold their shape against the side of the depot and the planter rim.

I checked the new cut of the silent movie, 1,378 frames in 45.93 s. Both exchanges, the turn to the bike, the alarm flash and the struggle at the shutter are visible. Repeated the four seed 7 runs with the second courier. All nine checkpoints agreed, with a finish at tick 6897. Added desktop, portrait and landscape exchange pairs to the offline viewer using the sheet already in the report. The viewer test passed 136 pairs, 2,312 poses and 11 restored addresses. I checked the layout visually from 320 to 1,280 px. The 143 relative report links resolved to tracked paths.

**07:40 · Production QA.** The current E19 gate passed typecheck, lint (0 errors, 118 warnings) and 440 tests in 106 files. Repeated the focused tests after the gate. All 54 passed. Built QA without the build cache. With the dev server and the other browsers stopped, ran both presentations on both tiers and both backends. All 72 state samples match exactly. The 1c chase measured 16.67 ms mean and 16.7 ms p95 on each run. Inspected all four new production sheets. The lower side view at the Annex has the highest triangle count, 1,084,278 on HIGH and 420,105 on LOW. Next check real-time delivery through these transitions without manual stepping and repeat the public launches.

**07:50 · Uninterrupted play.** Four more full-speed runs on the final 1c build. Every run reached tick 6919 with 62.625 health rounded and no renderer errors. Measured 27,675 frame intervals. The longest interval in the opening, depot and delivery segments was 16.8 ms on every run. On WebGPU HIGH the escape had one 33.3 ms interval at tick 5841. The other three entire runs stayed within 16.8 ms. The same-machine L1 controls in the full-speed table are from the earlier round at `9581f9f5`. The shorter production comparisons used both presentations from the current build. Stopped the QA preview before building public. The 1,173-module public scan passed.

**07:51 · Public entry and handoff.** All nine fresh-context direct launches passed. On desktop the default link reached the mission button in 2.73–2.75 s. The three touch runs took 2.61–2.66 s. Three fresh picker sessions each selected 1c, original L1, then 1c again. Inspected the last briefing and picker sheets, including 320 px portrait and landscape. Re-ran the offline viewer test against the updated production sheets. All checks passed. Stopped the last preview and confirmed ports 4617 through 4619 were clear.

**If resumed.** Start by checking the Annex step with off-axis player approaches and the second courier. The new automated sole test covers the bot's approach. Use the same hand and shoe measurements for edge cases. Check the heavier Annex view on physical phone hardware when available. The only interval over 25 ms in the latest four 1c runs occurred once during the escape. Collect repeat traces before attributing it to a particular system.

### 07:57 · Review 50 · Either side of the step

Reviewed the route pairs again across all ten moments at normal, 1.5× and close framing on HIGH and LOW. Then interrupted the bot before delivery and measured twelve approaches at 1.5× on LOW. The scripted approach misses three faults.

1. The technician's shoes can float 270 mm over the flat paving just beyond the step. The stored elevation wins even after the visible feet have cleared the lip.
2. On the flat the technician reaches 206 mm below the courier. At the doorstep the actors pass their hands through each other by up to 709 mm. The existing grip was timed for a single separation and height.
3. At the west edge the courier is nearly hidden behind the technician. On the doorstep the building opens up mid-shot. The fixed camera angle and roof treatment work best when approaching straight ahead.

Next fit the visible shoes, stances and framing to the actual approach. Keep the route, collisions and transfer tick intact. Recheck both survivors, portrait and both sides of the transfer.

**08:04 · First fitting.** Added a short backward step when the path ends too close, moved the lens with the approach angle, kept the Annex roof up in the exterior shot and used the same scale for both actors in portrait. The technician now adjusts his spine and shoulders for the difference between the step and the paving. On the first twelve approaches the two wrist midpoints are 16–51 mm apart at contact and the shoe gap rounds to 0 mm. The second courier measured 18–53 mm in eight portrait runs.

The first version still failed on a second set of twelve more extreme approaches. Standing up against the door sometimes overlaps the technician's requested collision space. The simulation marks him hidden while waiting for clearance. In four captures he disappeared before signing. A probe continued reporting his last walking frame, which is not a valid contact measurement. At the sides, stepping straight back can put the courier onto the step or into the flowers. On the edge the technician's bent knees can lower the grip another 12 cm. Next use explicit staging during the locked exterior shot, put the courier's heels on the walk and factor the knee bend into the reach. Exclude stale samples.

### 08:06 · Review 51 · Hands and sight lines

Inspected the fresh route comparisons in HIGH then LOW at all three distances. The 60 paired views and the two result screens preserve the regular route. The new angle sweep shows the missing technician back in the four doorway cases. The scripted pose map can draw this one waiting actor without enabling his collider or altering his story state. Three weaker details remain.

1. With the courier nearly touching the door, using the tiny difference between their positions as a heading sends her diagonally into the dog's silhouette. Use the door normal for the closest steps.
2. The shoulder lift still depends on the rig's size. The new LOD0 test missed the hand target by 51 mm at landing height. Solve the hinge angles from the sampled pose.
3. At the back of the narrow rim a diagonal shoe can sit 55 mm too high. Move that last plant closer to the middle of the tread. Check both shoes and both rigs across the sweep again.

**08:12 · Fit and motion review.** Replaced the approximate torso lift with a two-segment solve in the plane of the actor's chest. It measures the sampled back and arms after the knees settle and only enters the pose around contact. The two LODs now land within 10 mm of the horizontal and vertical handle targets in the focused test. The arm spans and foot matrices remain unchanged by the solve.

Advancing four simulation ticks per draw missed one problem. Replaying the walk one tick per draw showed a shoe still planted at its old height. The stance solver ignored vertical drift and could leave both shoes in the air as the last walking step reached the paving. Moving the target farther along the tread only reduced the error. Narrow landings now include the height change when deciding which foot must step again. Added a regression that changes only the height. All 55 focused tests pass.

Repeated nine approaches per courier on LOW WebGPU, female desktop and male 390 × 844 touch, with every frame rendered through the walk and exchange. Both sole gaps rounded to 0 mm for all 18 runs through the transfer and hold. The wrist midpoints were 14–21 mm apart across the change of owner with 0–3 mm vertical difference. In the first new doorway sheet the dog walks into the foreground and sniffs near the parcel while the technician backs away. The dog can briefly cover the shoes. Keep the companion's path intact. Next check the return to player control and rebuild the comparison sheets and performance tables.

### 08:14 · Review 52 · Back to the route

Reran the 1c route against the fresh L1 controls. Inspected all ten pairs on HIGH then LOW at default, 1.5 and ⅔. Both runs ended at tick 6919. Inspected the new four-way approach study and ten doorway frames from turn to release. The three earlier problems now have direct visual checks. The gaze and hat clear the technician from the west, the parcel stays between their hands when the height changes and both actors can be seen with the doors and roof intact. All 42 capture records in the two new studies match across the original and both 1c survivors by tick, transforms and story data.

The review also showed three holes in the evidence. The regular Annex row precedes the signature, the close branch stopped before the return, and the viewer could only show a single transfer angle. Added the four approach rows, extended the door study through ticks 2925, 2940 and 2952, and made both studies navigable in the offline viewer. The viewer test now checks the two new wipes, 150 pairs, 2,312 poses and 13 links at desktop and 320 px widths. It passed. Next finish the live studies and rerun production QA on game commit `4b064ab8`.

**08:18 · Test and movement review.** On the final code the E19 gate passed typecheck, lint (0 errors, 118 warnings) and 441 tests in 106 files. A separate run passed all 55 Grove tests. Regenerated the 30 stage sheets, wardrobe and study index with no differences. Inspected the new in-game cast, bike, action, exchange and second courier sheets. The dog stands in the foreground on the closest approach but clears the exchange. On seed 7 all four LOW control and alternate runs with the second courier matched through nine checkpoints on WebGL2 and WebGPU, ending at tick 6897 with health 95.4. Closed the dev server before timing the QA preview.

**08:24 · Production QA.** Inspected all four new production sheets. The updated Annex view peaks at 1,083,482 triangles on HIGH and 419,625 on LOW. The eight runs match exactly across all 72 checkpoint records, ending at tick 6919. On this Mac both WebGL2 and WebGPU delivered the 1c chase in 16.67 ms mean and 16.7–16.8 ms p95 on both tiers. The 1c level load took 403–454 ms longer than L1 after initialization. Next check the uninterrupted traces, with particular attention to the delivery and escape.

**08:33 · Full-speed runs.** Four uninterrupted 1c runs on the same QA build, one at a time. Both renderers and tiers reached tick 6919 with 62.625 health rounded and no renderer errors. Measured 27,676 frame intervals with a 16.8 ms maximum. The earlier isolated 33.3 ms WebGPU HIGH interval at tick 5841 did not recur. For the long runs the L1 reference still comes from `9581f9f5` on this Mac. The shorter production comparisons used both levels from `4b064ab8`. Stopped QA preview before the public build. The scan passed for 1,174 source modules with no test modules or markers.

**08:35 · Public build and close.** Nine direct launches passed across the default desktop, second courier LOW and touch LOW configurations. The default link reached the briefing in 2.73–2.75 s. All three picker sessions switched from 1c to original L1 and back with the expected HUD, presentation and URL. Inspected both final launch sheets, including 320 px portrait and landscape. The offline viewer passed again after the full production refresh. All 149 local report links resolve in the checkout. Stopped the last preview and confirmed no listeners on 4617 through 4619.

**If resumed.** Start with the foreground dog as the technician finishes speaking at the door. Compare the close approach with the ordinary one where the dog remains by the gate. Preserve the dog's path and the readable silhouette of the parcel. The new `approaches.mjs` and `doorstep.jpg` give a reproducible baseline. The largest remaining hardware uncertainty is the HIGH scene at the Annex on a physical phone. The current timing evidence is from the M4 Mac and touch viewports in headless Chromium.

### 08:37 · Review 53 · The dog at the door

Resumed on b78c47bf. Looked through the HIGH and LOW pairs at normal distance, 1.5 and ⅔ again, then compared the four delivery approaches and the ten doorstep frames. Three places to improve the close shot.

1. At the nearest starting point the pack crosses the courier's calves, then the dog and the technician's shoes merge. The ordinary route has a much cleaner silhouette. Test the lens with the dog's actual path and leave all three trajectories intact.
2. In profile the corgi is staring past the parcel. The ears and head could follow it from the courier to the technician. Let the existing warning and riding actions take precedence.
3. The wait after transfer lasts several seconds. The turn away looks abrupt against the near-static dog. Check the duration in motion, give the dog a readable response to the departing technician and blend back to follow.

Next capture the five approaches at the same story phases, including portrait. Check the result at full speed and after a skip. Keep the route sheets, viewer, timing results and README in step with the build.

**08:48 · Fitting the dog to the step.** Measured the underside of all four skinned paws in the live scene. Both hind paws were 27 cm above the paving while the dog waited at the door. The navigation surface extends in front of the visible stone tread. Sampled the actual height transition at five points across the approach. At each one the height rose at z −13.034. Used the paving beneath the dog and the same apron boundary that the technician uses. Shortening the reach of the front legs alone failed twice. A paw still penetrated during a shoulder turn at frame 167 of the wait. Moved the weight back over the hind legs as the dog approaches the riser. With both the weight shift and the shorter stride, the full sequence passes at LOD0 and LOD2. The regression test now checks the vertices at every tick, including a repeated render while paused and a warning interruption.

**Camera and acting.** Tested both sides of the entrance and six variations from the southeast. The west view hid the parcel. Too far south put the fence rail through the backpack. The final close angle separates both actors from the dog and shows the Annex lettering. A narrower viewport needs a little more height to clear the fence. Ordinary approaches still use their original profile. The camera used for spawns and the three simulation paths stay intact. The corgi now follows the change of owner with a double sniff, cocks its head, swivels its ears and looks back at the courier. Head movement alone pinned its muzzle at the turn limit. The shoulders now follow and the feet replant in diagonal pairs. The end of the dialogue releases the look.

Next check both ways out of the conversation at normal playback speed. Inspect the extended sixteen-frame sequence alongside L1 and both couriers, plus the full HIGH and LOW route. Then verify the final build and refresh the performance tables.

**08:51 · Review 53 results.** Inspected the new comparisons at all ten route moments, HIGH then LOW at default, 1.5 and ⅔. Both presentations finish at tick 6919. Reviewed all sixteen frames at the door with both couriers, the four approaches and the portrait view. The camera clears the foreground rail. The added look reads especially well on the regular approach where the dog sits by the gate. The offline viewer passed 156 pairs, 2,312 poses and 14 linked frames. Typecheck, lint, all 442 default and 56 focused tests passed. No penetration under the soles in either normal-speed wait. No attention state persisted after release. Checked the next two frames too and found three problems with the exit.

### 08:51 · Review 54 · Returning control

1. On the doorstep the courier moves 1.28 m in a tick as the dialogue ends. Her return step begins after the story lock has already gone. Carry the last visible offset across the unlock and ease it away, with player input live.
2. The technician vanishes for about 25 ticks before his admission to the scene. The Annex wall cuts away to reveal an empty room and floating flowers around tick 2940. A test override kept the roof and wall intact over the outdoor approach. Preserve his return to the building in that space.
3. At normal speed the largest head turn while the dog waits is 4.46 degrees per frame. Interrupting the line at tick 2750 drops him from full attention into an idle sniff in one frame. Ease that interruption too, with no delay to the player's controls.

Next verify the handback at the same poses with and without a skip, including immediate movement and portrait. Check position continuity, refusal of stale animation after a restart, collision clearance and the district cutaway outside the approach. Then repeat the HIGH and LOW pairs and final production checks.

**08:58 · Continuous return.** The simulation actually releases the camera at tick 2926, then starts the technician's walk on tick 2927. The old return was waiting for a walking pose while still under the lock. Kept the last displayed step for a short blend back to the live player. Pose data expires after 32 ticks or immediately on a reset or actor change. The temporary technician stays visible until his own position clears the player. The exterior cutaway now checks the outdoor landing too. The player's portrait scale follows the step weight.

The first version still had a 14 cm vertical and horizontal jump on the stone lip. The body now takes the weight over a stride between the three heights while shoes contact the individual surfaces. On the same uninterrupted close approach the largest combined movement was 8.32 cm per frame, down from a single step of more than 1.28 m. Measured normal release, interrupted dialogue and a skip with immediate movement. The stationary skip now peaks at 5.04 degrees of head turn per frame. The first free input takes effect on tick 2752. Added an eight-frame skip comparison with matching controls. No action delays or changes to the mission clock.

**08:59 · Review 54.** Looked at the HIGH route comparisons, the door and landing approaches in the pullback, both viewport orientations and the new eight-frame skip sequence on three actors. The clinic stays intact and the technician enters the door without a gap. All three simulation branches agreed on player and partner transforms, story and input ticks. The waiting dog now steps around toward the gate when the player starts moving.

### 08:59 · Review 55 · Leaving the entrance

1. The parked dog now releases smoothly. With immediate movement the head turn still briefly accelerates to 24.24 degrees per frame as the dog turns its whole body. Releasing in the dog's own frame instead of chasing a point behind it reduced the peak to 13.70 degrees in a temporary test. Check both cases on the same input.
2. After transfer, a large yellow arrow still points at the delivering courier's head. Its ring crosses the departing dog. Take the marker down once the technician holds the box.
3. The HUD still tells the player to deliver the box and counts metres back to the door. Show who has the parcel until the technician goes inside and the existing mission registers completion. Leave the objective, minimap geography, interaction and mission timeline alone.

Next finish checking the LOW pairs, validate both HUD layouts, repeat the frame sets and start production measurements.

**08:59 · Review 54 checks.** LOW also matched through the station on all three sheets. The gate passed 444 default and 58 focused tests. The viewer passed all 164 comparison pairs, 2,312 poses and 15 frame links, including the first free frame and the street after a skip.

**09:01 · Following the player.** A skipped line now releases the last local head direction. The dog can turn to follow without trying to keep the parcel in sight behind its back. Measured the same four exits at normal speed on WebGPU LOW. The largest frame turns were 4.36° while returning naturally, 5.04° when stationary after the skip, 9.4° when starting to walk a third of a second later and 13.69° with immediate input. The immediate case was 24.24° before the change. The new test pivots the root by a half turn and checks that the head blends out in its own frame. All 59 focused tests passed.

The 1c tracker now reads “The technician has the parcel” until he walks inside. Removed the arrow, world ring and distance in this interval. Compared desktop and portrait screenshots before and after the change. The tracker no longer points back to the doorstep or overlaps the actors. Added live checks for the exact label on both 1c survivors and the original instruction on L1. The underlying delivery objective still completes on entry.

Next review the new HIGH and LOW captures, motion poses and second seed, then build QA for both backends and repeat the public launches.

**09:05 · Review 55 checks.** Inspected the HIGH and LOW pairs at all three distances across the ten moments, the eight skipped frames with both couriers, the second seed, the paw studies and the live 1.5 interaction sheet. No change in the morning color, street layout, outbreak or garage route. Both survivor branches passed the exact tracker comparison, including the original L1 text. The 30 collections were regenerated from the shipped meshes. Their contact sheets were byte-identical to the reviewed poses. The live game sheet and the two new delivery studies show the change in context. The gate passed typecheck, lint (0 errors, 118 warnings), all 445 default and 59 focused tests. Rebuilt QA from 6c7f9d7f without the build cache.

Next measure all eight combinations of renderer, tier and presentation from this single build. Recheck the public picker and URL after production bundling. Keep performance runs isolated from other browsers.

**09:12 · Production QA.** All eight runs on 6c7f9d7f reached the result at tick 6919. Verified every one of the nine simulation checkpoints against original L1, including health, phase, infected count, position and heading. Inspected both backend pairs on HIGH and LOW. The returning technician and waiting dog are present at tick 3000 in both. All four 1c chase samples averaged 16.67 ms with a 16.7 ms p95. The cost is mostly at load, an additional 382–537 ms on the four fresh comparisons. The checkpoint CSV is unchanged. Started eight new uninterrupted measurements in a single headless browser, including fresh original L1 controls.

**09:31 · Timing and public launches.** All eight normal-speed bot runs finished on tick 6919 with 62.6247 health and zero renderer errors. All samples came from one build, including the four L1 controls. In 27,675 measured 1c intervals there was one frame over 25 ms, a 33.3 ms WebGPU HIGH interval on tick 6136 in the escape. HIGH averaged 60.00 fps on WebGL2 and 59.99 on WebGPU. The two original HIGH runs averaged 59.82 and 59.81 fps and each had seven long frames. Both LOW configurations held 60.00 fps on both presentations. Updated the report and per-segment CSV. No concurrent browsers or manual stepping during the timing runs.

The public bundle passed its scan of 1,174 modules. Nine direct launches and three picker sequences passed, including returning to L1 and reopening 1c. The default link reached briefing in 2.71–2.75 seconds. Reviewed the launch sheets, including 320 px portrait, landscape and both survivors. The offline viewer passed 164 pairs, 2,312 poses and 15 frame links. All 152 local report links resolve. Stopped the last preview and verified no listeners remain on 4617 through 4619.

**If resumed.** Start from the skip sequence and the HIGH escape segment. The dog can still cross a shoe for an instant while the player turns at the gate. The source of the isolated WebGPU frame at 6136 is unconfirmed. Compare repeat runs before changing the draw path. A physical phone remains unmeasured. Keep the current paired data as the control.

## Round 56 · 09:36 CET · The end of the ride and the Annex exit

Reviewed the previous HIGH and LOW pairs at all three distances, then checked the dismount and early departure sequences at 1.5×. The three weakest reads are the white picket cutting the front tyre beside the postbox at 1399, the dog's pack and tail crowding the courier's shoes in the turn after 2751, and the long dark rail across the dog's face at 2783. Check what actually intersects the camera rays before changing poses or cutaways. Keep the rider, dog, fence and mission positions in the simulation. Also repeating the last WebGPU HIGH escape twice in isolation to check the single 33 ms sample.

**09:38 · Escape control.** Two uninterrupted WebGPU HIGH reruns of 6c7f9d7f reached 6919 with 62.6247 health and zero render errors. Both peaked at 16.8 ms and had zero intervals above 25 ms, including the escape. The 6136 spike did not repeat, so I kept the original measurement and left the chase renderer alone. Next check the foreground meshes and dog in close-up with the live follow camera.

**09:45 · Round 56 review.** Rays through the axle hit the picket, grass and garden. The front hub was down at 0.196 m and the tyre extended through the fence. Opening a bigger hole in the fence could not fix that. The presentation now holds the whole frame back from the pickets, using their paving edge, the front overhang and the seat blend. The axle stays at 0.335 m, with the tyre on the tiles at 1395, 1399 and 1406. The pose saved for a mount reversal stays unadjusted. No collider, player input, vehicle or map changes.

The Annex top rail used the courier-only cut while the underlying pickets followed both actors. Matched their opening, keeping the two gate lights independent. The corgi uses the first six ticks of its exit to curl its tail over the rump, then blends back into the moving wag. Checked the near foot at 2756 and both eyes at 2783. Compared the ten route pairs at three distances, HIGH then LOW, plus the 1.5× ride, doorstep and interrupted walk with both survivors. Inspected full-size crops for the fence and moving actors. Regenerated the clip sheets. All 60 focused tests passed, including repeated samples, a reversal, tail lift and return. The first lint pass rejected branching on an asset ID. Moved the paving lip into shared garden data with the rail height and planting distance. Targeted lint passed. Repeat the full gate on the next change.

## Round 57 · 09:45 CET · Bike silhouette and cues

Three remaining weaknesses in these pairs. The dark rack and rear wheel run together against the depot tiles. The parked diamond overlaps the action prompt and the prompt returns on the very first dismount frame although the engine locks remounting for 18 ticks. The black “Get off” label sits over the garden and looks unrelated to the cream and teal controls. Use the actual interaction condition and check both keyboard and touch at the cutoff. Keep the two original ways to mount.

**09:52 · Rack and prompts.** Added a teal luggage plate, cream cords, a rolled orange cover, retaining clips and a red reflector to the rigid cargo mesh. No new draw call. Kept the tub lid height, rear rack envelope, wheel openings and rolling centres. The ride prompt now uses the engine's eligibility test and yields to the mission. The diamond clears while text is up. Auto-mount is disarmed after dismount, so the prompt then gives only the manual action. Restyled the exit control in the same colors as the HUD. My first selector missed the HUD node, which has a test ID and no matching class. The second version showed the expected 24 px corners and return arrow.

The keyboard becomes eligible at 1418. Touch reads that state at the beginning of its next tick. Checked the button and actual prompt visibility at 1417, 1418 and 1419. Hiding the prompt while the touch button is disabled makes both appear at 1419. Added keyboard assertions to portraits.mjs and a touch comparison mode.

**Portrait experiment.** On a narrow viewport the pickets came back across the rack during the dismount. Extending the camera subject to include the parked bike did not fix it. Extra tyre-height probes alone also failed. Inspected ray hits across the transfer. Excluding the last 2% of a long camera ray ignored a real foreground panel. Limited the exclusion to 12 cm on the dominant ground axis for 1c pickets. Removed the parked-bike expansion and kept the existing mounted sampling. At 390 × 844 the relevant panel stayed eligible throughout 1400–1419. The shared scene subject and all other levels keep their previous behavior. Moved construction of the bike glint into dispatch.ts after the file size check caught the growth of BicycleView.

**09:57 · Round 57 evidence.** Looked through HIGH then LOW at default, 1.5 and ⅔, ten pairs per distance, on 92436b80. Checked both couriers' motion sheets and the moving mount, ride, dismount, doorway and escape. The crossed cords and orange roll separate the rack from the rear wheel at the depot and mailbox. The prompts come and go without covering the rider. The parking diamond stays out of the text. Rechecked four LOW routes with the second courier on seed 7 through the result on both backends. Verified the new 390 × 844 touch comparison at 1244, 1399, 1406, 1418 and 1419 against original L1, including the disabled and enabled ACTION frames. Replaced the bike study with new WebGL2 stills from the same stop.

E19 passed typecheck, lint (0 errors, 118 warnings) and 446 tests across 106 files. The focused set passed all 60. Stopped the dev server and built a fresh QA bundle. Next verify all nine checkpoints, chase intervals and full uninterrupted bot times across backends and tiers, then recheck the public build.

**10:03 · Production comparison on 92436b80.** The nine snapshots match across all eight fresh runs on simulation position, heading, health, phase, infected count and tick. All reached the result with 62.6247 health and 59 infected live. Inspected both pairs on HIGH and LOW. The returning technician and waiting dog are visible at 3000. No glint through the pickup label. Each of the four 1c chase samples averaged 16.67 ms, with a 16.7–16.8 ms p95. Load increased 386–517 ms vs L1. The updated rack shares its geometry batch with the cargo box and the parked-bike prompt now replaces the glint. The observed 1c peaks are 218 draws on HIGH and 180 on LOW. The normal-speed bot is running all eight cases sequentially.

**10:21 · Normal speed on 92436b80.** The eight uninterrupted runs stopped on the result screen at tick 6919 with 62.624666666667 health and zero renderer errors. Each 1c case delivered 6,919 measured intervals, averaging 60.00 fps, with a 16.7 ms p95 and a 16.8 ms maximum. The earlier escape interval at 6136 did not recur. L1 WebGL2 and WebGPU HIGH averaged 59.82 and 59.79 fps with seven and nine intervals above 25 ms respectively. Both LOW controls averaged 60.00 fps. Updated playthrough.csv and the report with all eight current measurements. Stopped the QA preview. The public bundle passed its scan of 1,174 modules. Next finish the launch and offline viewer checks.

**10:24 · Public launch and viewer.** Nine direct launches and three picker sequences passed. The desktop default opened in 2.864–3.003 s. Inspected both survivors, portrait, landscape, the narrow picker and the return to L1. The launch warnings about empty draws on WebGPU remain documented. The first offline link check failed when a pending pose callback overwrote a newly opened depot URL before hashchange. Forced both writes into one animation frame to reproduce it. The viewer now checks that the fragment still belongs to the pending callback. The regression and all 164 pairs, 2,312 poses and 15 frame links passed five consecutive headless runs. No game code changed after 92436b80. Stopped the last preview.

**If resumed.** Keep the same paired measurements as a baseline. The three limits worth testing beyond this pass are the bike prompt briefly sharing the line of sight to the distant corgi, the visual setback at the very ends of picket panels when approaching diagonally, and the difference between a touch viewport on Metal and an actual phone. The current bike test covers a straight approach, reversal and immediate remount. The render-only setback is bounded at 59 cm. No physical phone was available in this headless run.

### 58 · Cast review after the owner's playtest · 10:28 CET

Scenery locked. Saved the current cast, frame sheets and exported figures for before/after checks. Compared the cast against the silhouette, arcs and overlap I expect from a stylised action game such as Splatoon. Three problems stand out.

1. The courier has a hard sleeve-to-tube transition, an abrupt wrist step and pebbles for fingers. Bent knees on the bench have an especially obvious flat polygon cap. Start with continuous surfaces and actual deformation at bends.
2. The bright centre line on both shirts is a free-standing rod. The collar points, strap ends and cap stitching project off the body. The resident's cup has a square wire handle. Fit fabric to the body, give the bill curvature, soften hair and rebuild the handle.
3. At a distance the rush reads as matching upright figures pointing straight ahead. Check for the same locked arm rhythm in the courier's movement. Aim for distinct poses, a visible shift onto the supporting foot and delayed recovery in loose parts. Check both zooms in motion before judging.

Next up are the courier's forms and movement, then the dog, infected and neighbourhood cast. Preserve all timing and the original level.

**10:39 · Form, weight and first motion review.** Replaced the overlapping rigid limb pieces with continuous tapered cross sections. Added blended skinning at the elbows, knees, spine, fingers and ponytail. The instanced crowd now reads the exported second joint and weight. The first export failed because a backpack socket alone did not identify a courier. The resident skeleton has a socket too. Switched to the actual spine and chest joints and excluded the separate four-paw hierarchy. Rebuilt all 48 exports. The new regression checks the blend pairs through Blender and the live palette mapping. All 61 focused tests passed.

The first cast check caught shorts poking through and the blue hat still showing its old facets. Recut the hem and weighted it to the hip. Added one smoothing pass to L1c's head accessories, kept the free rim edges and replaced the square coffee loop. The second check shows a clean waist and a rounded blue crown. Added torn cuffs, collar and back panels, cooler skin and recessed eyes for turned residents. The stagger now favours a dropped arm and a late, high shoulder.

Added lead and lag through the spine, collarbones, elbows and wrists, plus a longer recovery after heavy swings and a delayed wrist bounce after landing. The dog bows, then cocks its head. Added the actual living layer to the studio for hair and bag physics. Rendered 235 action rows with paired camera distances and 33 frames per panel. Inspected both zooms across travel, fighting, riding, falls, dogs, infection, residents and the uniform variants. The clock and contacts are unchanged. The reel normalises each gesture for inspection. Live timing remains visible in the game.

**Next three visible weaknesses.** In the run frames the brim still shades too much of the eyes. In the front expression sheet the angular smile and the straight ends of the temple locks read as cuts. At distance the corgi's listening and playful poses are too similar through the ears. Address these without moving sockets or changing the street. The L1 vs 1c route capture and full E19 gate are in progress.

### 59 · Face and ears · 10:42 CET

The full first pass passed E19 with 447 tests and 118 lint warnings, zero errors. Reviewed all ten matched L1 / 1c WebGPU pairs on HIGH and LOW at default and 1.5. Mission state and completion agreed. The courier's cap remains her strongest identifier, especially on the bike. The arm drop in the chase is distinct from the runners near the Annex.

Shortened the courier bill by 36 mm and lifted its leading edge, eased her head up over the stride, changed the side locks into swept tapers and added a short fringe. Replaced angled brow and smile rods with curved sections. Gave the corgi rounded ear tips, a delayed flick during play and a paired forward turn on alert. The new walk and run strips show the eyes beneath the bill. Rebuilt 48 skins and the paired reels. The original L1 controls from this morning are reused in the second route review. All 61 focused tests passed again.

**Three defects in the full-size crops.** The two halves of the smile have a hairline seam. The bench resident's thumb sinks into the mug wall and the curled fingers read as one smooth mitten. The far shoulder tab still sticks up like a small peg. Weld the smile into one curve, move the thumb pad away from the cup, articulate the pad silhouette and replace the shoulder pegs with flush oval patches.

### 60 · Close inspection and export · 10:45 CET

One continuous profile now carries both smile corners. The middle ring blends their two joints in the courier export. Curled pads break up the resident hand and the thumb sits beside the cup rim. An oval shoulder patch follows the sleeve slope. Checked the full-resolution face and cup crops. The lip seam has gone and the peg no longer stands above the shoulder. The inner edge of the thumb still overlaps the rim in projection.

Formatting the longer section drawings exceeded the 100-line lint limit in three functions in round 59. Separated portrait and costume work, factored out the smile, fringe, ponytail, legs and shoes, and shared the palette. The affected files now pass lint. The first SHA comparison caught a build crossing this extraction. Changing the arm/leg drawing order changes vertex order even at the same triangle count. Rebuilt on the final sources twice. All 48 compressed glTFs now reproduce byte for byte. The live camera pairs, action strips, performance measurements and full gate will be refreshed on this revision.

**10:50 · Review and validation.** Reviewed the final ten HIGH and LOW pairs at default and 1.5. The tick, position, health, phase, infected and bike checks agree on every row. The street is unchanged. Decoded the eight simultaneous two-distance movies and compared pixels over time in every action panel. All except the isolated carry pose moved. The game uses those six arm rotations over the walk. The studio now does the same and places the carton at the wrist midpoint. All 235 panels have motion on both sides in the new 2,079-frame edit. The neutral stage still simplifies contacts with other actors. Use the live sheets for those. The E19 tests passed 447/447, the focused suite 61/61, and lint passed with 118 warnings, but typecheck caught an omitted Point type import in the split portrait file. Restored that import and started a clean gate.

**10:51 · Evidence.** The previous cast at 2fd7e450 and the pre-review control have identical hashes. Added a comparison using that exact sheet and today's four matching live close-ups. Refreshed all 35 motion sheets, both live casts, six route comparisons, the local 45.77-second gameplay edit and the eight paired studies. Added a decoder check to catch blank or motionless panels while excluding the progress bars. All 470 views passed. This checks presence of movement, not quality of the acting. For that I compared the poses, gesture arcs and silhouettes directly. Stopped the development server before production timings.

**10:56 · Gate and playback.** E19 passed typecheck, lint (0 errors, 118 warnings) and all 447 tests in 106 files. The focused run passed 61. The eight-case production QA checks are running one browser at a time on 1ec88be1. WebGL2's first L1 load took 7.98 s, unusually high even compared with the WebGPU L1 load. Preserve the observation and repeat that load under the same conditions. Added an offline action selector that crops each movie to one pair at a time. It can pause, step and loop without the game. Validate all 235 choices and narrow-screen operation once timing finishes.

**10:59 · Renderer comparison.** Checked the four new production contact sheets and the live close-ups. The 72 samples agree on simulation state, including health 62.624666666667 and 59 infected alive at the result. No renderer errors. Each 1c chase averaged 16.67 ms with 16.7–16.8 ms p95. The peak HIGH triangle count rose to 1,103,510 and LOW to 430,907. Check the longer normal-speed tests for spikes. The first L1 load includes 7,746 ms in view construction. Keep that row in the table for transparency.

**11:16 · Normal speed.** All eight runs finished at tick 6919, 62.624666666667 health and zero renderer errors. WebGL2 HIGH averaged 59.72 fps on L1 and 59.92 on 1c. WebGPU HIGH averaged 59.79 fps on L1 and 60.00 on 1c. Both 1c LOW runs averaged 60.00 fps. There were four long frames near the station on 1c WebGL2 HIGH, the worst 116.7 ms at tick 6518. Repeating that run and the unusually long original L1 load separately, retaining the original eight rows. Next run the public picker/URL checks and offline playback tests.

**11:22 CET · Repeats and public launch.** The repeat L1 control loaded in 2.05 seconds. The 1c WebGL2 HIGH repeat finished at tick 6919 with 60.00 fps and a 16.8 ms maximum. I kept the original load and the 116.7 ms interval in the report. The hitch did not recur and its cause is unknown. Nine direct launches and three picker sequences passed. The desktop default took 2.865–2.987 s. Reviewed the briefing, both survivor choices and desktop and narrow pickers. The comparison viewer passed 164 pairs, 2,312 poses and 16 deep links. Verified all 235 action choices, frame stepping, wrapping, looping and narrow layout. The capture stage loaded that same list and rendered a 33-frame strip from it. Shut down the local previews.

**Three things to inspect next, figures only.** At the tight café angle the thumb still merges with the edge of the mug. Test a rotated grip against both sides of the cup. The far pursuers repeat a similar dropped-arm silhouette. Compare individual leading shoulders and head angles in a packed street before adding more detail. At default distance the courier's little wrist and finger movements get lost against her shirt. Check the negative space between forearm and waist through the whole turn, particularly on the transition into a run. Keep the approved setting and the simulation fixed.

### 61 · Game-wide brief and picture review · 11:24 CET

The owner approved the setting. Freeze the L1c presentation as a control. Replace the shared figures and their motion in place on the regular levels. Then work in level order from L2 to L10, then shared effects. Leave simulation, maps, rules and the other team's L8 work alone. These observations come from looking at all 38 PNGs in the main checkout's read-only initial-drafts directory. This sparse worktree omits the directory. Each row uses the source filename without the extension. No concept pixels go into the game.

| Picture | What to take into the game |
| --- | --- |
| action-and-minimap-icons | A very small figure still has a readable line of action. The heel, fist or dog nose leads. Use short arcs in warm light and leave the centre of each pose clear. |
| animals-pets-and-zoo | A corgi has open daylight under its belly at full stretch. The gorilla carries weight on its knuckles. Panicked zebras bunch while flamingos make a pink zigzag over blue water. Use that contrast at the fence. |
| bridges-roads-and-terrain-kits | The bridge throws a cool shadow across glints and foam. Separate the elevated deck from the bank with chunky supports. Reserve pools of amber for crossings and camp. |
| civic-buildings-and-park | Brick, cream coping and a single identifying roof shape let the bell tower, gazebo and hospital read from above. Trees frame lit entrances. |
| decay-and-destruction | Keep an identifiable awning or lintel through the damage stages. Scattered family belongings tell the first story. The later broken skyline and descending brick sizes tell the rest. |
| emergency-responders-and-survivor-allies | About four heads high. Real cuffed gloves, rolled trousers, broad soles. Distinguish the navy officer's belt, the paramedic's red pack, the reflective knees and the mechanic's crossed bib from behind too. |
| emergency-services-buildings-vehicles-and-props | Repeated cones and fence breaks direct the eye to open bays. Warm canvas under work lamps makes the blue and red vehicle reflections particularly legible. |
| event-props-ammo-and-gear | Dark scoreboards have amber dot faces. Saturated enamel sits over heavy feet, paper bends at corners and smoke grows soft as it rises. Separate these materials by highlight width. |
| explosions-fire-smoke-and-lighting-fx | A brief white peak, lumpy orange expansion, low dust rim, sparks, delayed heavy plume and quiet scorch form a sequence. Wet roads carry soft vertical reflections below lights. |
| gore-gibs-and-blood | The still pool has a deep centre and round satellites. A dragged stain streaks and a hit fans out from one point. Keep the shapes graphic, with sparse highlights and clear ground around them. |
| heavy-and-special-vehicles | Large clean panels, narrow high lights, cloth folds over a curved roof and dark gaps at the wheels sell mass. Rail cars differ most at the roof and ends. |
| heavy-weapons-throwables-and-abilities | At play scale use a strong outside shape and one colour break for carried props. The cool dome and low amber ring have distinct height and timing. |
| highway-helipad-and-safe-zone | The clock and paired blue banners draw the eye to a safe doorway. Thin rails, corner beacons and a moving windsock make otherwise bare platforms readable. |
| home-screen | The heroine looks back at her dog, weight on one leg. Matching teal bags, a tall tied ponytail and white shoe soles stand out against golden leaves and cool roof shadows. Keep the relationship evident from behind. |
| infected-animals | Arched cats, stretched hounds, fingered wing tips and the gorilla's low brow sell species before the red eyes. Use broken fur edges and a few missing clumps along the backlight. |
| infected-workers-and-specials | Helmet and shoulder span identify the heavy, the nurse wears loose turquoise scrubs and the small skater coils low. Push the chest forward and let a forearm hang. Fallen bodies finish with unequal leg bends. |
| interiors | Checker tile, polished court lines and warm counters divide spaces without hiding play. Use light islands over booths and a quieter floor down the fighting lane. |
| l1v2-key-locations | The white visor and high contrast sleeves identify the delivery uniform. The cyan Annex entrance, warm garage and orange bike give three different distance beacons. Keep this identity in the delivery chapter. |
| l1v2-neighborhood-kit-2 | Blue gloves, a hairnet, a heavy moustache and an apron bow read on opposite sides of the characters. Keep lab coat hems away from bent legs. Garden clutter belongs in small groups. |
| l1v2-neighborhood-kit | A strong parapet, stripes under it and warm window depth below it give the depot scale. Alternate closed boards and open mesh with visible gate posts. |
| living-civilians-and-story-npcs | Compare the courier's upright, sick and fully turned poses. Shoulder height, hanging hands and neck thrust change first. Tote, cardigan, cane and glasses make a face recognisable at a distance. |
| melee-extras | Soft reflected edges separate dark objects from their shadows. Use scuffs concentrated at the ends and broad material changes that survive minification. |
| more-vehicles | Broad arches, warm headlamps and a cool band of glass unify a varied fleet. The locomotive's two long stripes should continue to read in motion. |
| parks-baseball-field-and-campsite | Three distinct rhythms of tree crown, bleachers and string lights. Keep the open diamond quiet and use the rose canopy, field lamps and campfire as landmarks. |
| roadside-diner-gas-station-and-street-props | A local pink reflection near the diner, cream pump globes and an ochre hardware fascia set the blocks apart. The intersection stays wide, with marks confined to curb edges. |
| school-playground-and-gym | Big rounded yellow bus, cool blue uprights, small backpacks, pawprints and varnish. Child-scale details on the ground keep the school legible under running feet. |
| shops-interiors-and-retail-props | A cold pharmacy and freezer glow against the warm food court. Shelves group tiny products in broad stripes and palms break up the mall grid. |
| street-and-camp-props | Weight shows in sagging cushions and compressed sandbags. Chips follow outer metal edges. Slender tubular parts need a solid shadow and a large attached mass. |
| suburban-homes-backyards-and-street-props | Street curves frame a planted island and isolated runners. Lit porches and uneven crowns rise behind white pickets. Concentrate improvised materials at the occupied house. |
| sunset-grove-combat-gameplay-mockup | A planted lead shoe, straight reach and trailing heel carry the eye to the brightest point. The struck figure recoils on the opposite diagonal and the dog is airborne behind. Stagger the pursuing heads and leave air between the arms. |
| survivor-gear-tiers-and-action-poses | Preserve the red and cream varsity top, heart tee, shorts and hair through four tiers. Add knee and forearm protection, a compact vest, then a mask and coloured belt blocks. Compress the hips before the wide, braced action poses. |
| survivors-corgi-and-equipment | The boy has swept points and a pale raised hood. The girl has curved cheek locks and a high ponytail with flyaways. Catchlights, visible thumbs, chunky red high tops and a matching dog patch on the bags matter at game distance. |
| town-edge-bridge-rail-and-power | Cool steel triangles repeat above the river. Recess the amber tunnel interior. Use diagonal caution paint only at important transitions between surfaces. |
| weapons-consumables-and-survival-props | The pickups are enlarged and rounded relative to hand scale. Red, violet and green containers have one big contrasting face each. Preserve the bright edge on the side toward the sun. |
| weather-and-time-of-day-moods | The same fight stays readable in all six studies. Keep the middle values on faces. Move long shadows, break highlights across rain, soften distance in fog and cool the shade on snow. |
| wrecked-and-burned-vehicles | A wreck keeps much of its painted roof and crooked panels. Burnout leaves open dark glass and mottled rust while retaining enough local colour to identify a bus or ambulance. |
| zombies-civilian-characters | Open dark mouths, broken hems and tilted heads work even when eyes are tiny. Vary the hanging arm, the reach and the back angle across the group. A crawler pulls with the shoulders. |
| zombies-emergency-workers-and-mutants | The screamer arches up, the sprinter pitches down, the bloated torso hangs forward and the brute spans nearly twice a worker's shoulders. Keep helmet, visor and collar silhouettes distinct as they turn. |

Next capture the existing regular cast and trace what the renderer can see about survivor, outfit, gear and action phase. Use the same moments again after each pass. Keep the interaction clocks and contacts under the engine's control.

**11:28 · Baseline.** Built the 2ed16e34 renderer in a separate QA preview and started the same fresh-page opening, two zooms and 120-frame live sample in each chapter on each backend and tier. The regular L1 and L2 HIGH WebGL2 crops show three gaps against the hero and combat sheets.

1. The old courier's ponytail closes up against the back of her head. In shade the face and hair become one mass and the exposed legs look like narrow wires beside the shoes.
2. The sleeve, torso and grip overlap into one shape in the L2 group. Open the arm arc, preserve a clear red accent and give the backpack a legible patch.
3. The old companion's pack reads as a hard teal block and his proportions overpower the courier. Keep the low stance and make the faces and movement feel like a pair. The responders in that group need separate treatment after the leads.

The render path selects the courier for all campaign levels and independently loads a seated copy. Plan a consistent delivery suit in L1 and everyday clothes in the following chapters, including in the car. GearTier has five values (0 through 4). Preserve that extra intermediate step when translating the four illustrated looks. Use the existing draw range and animation clock.

### 62 · Both survivors and the five gear states · 11:33 CET

The first Blender exports use the courier bind points with new crown, heart tee, jacket, high tops and cumulative tiers on one skin. The same index ranges work for the seated and standing actors. Checked front and back at HIGH and LOW against the two production skins. The dog patch and bright hem survive LOW well. Three weaker details remain.

1. The two thin strands at the back of her ponytail jut out like hooks. His crown spikes vertically instead of sweeping back. Broaden the roots and blend the tips into an uneven fan.
2. The cream panel on his jacket narrows into a necktie and clips in and out where the torso bends. Fit the opening along the section curve, add a proper hood roll and carry the pale cloth up the sleeve.
3. At rest both wrists nearly disappear into the hips when the belt is on. The feet sit parallel and the shoulders are square. Separate the elbows, open the stance and offset hands and fingers in time, retaining the unmodified delivery performance on 1c.

The first run also caught an existing reference-only downed power line on L10. Keep reporting that scenery placeholder separately from failures to load a character. This pass does not edit district assets.

### 63 · Reading figures at night · 11:37 CET

The second fitting put the loose locks back into the ponytail, swept his crown back and fitted the jacket panel to the bend rings. The new idle separates the forearms around the utility belt. Added direct tests for cumulative gear ranges, stride timing, contacts and the two rigs. The first run exposed an over-broad edit in the Annex-only brace helper. Restored that helper and kept the district guard at the terrain sampler.

Five production comparisons at L1, L2, L3, L6 and L8 exposed three more important gaps. The dog went almost black in the subway after the change to vertex colour bypassed that chapter's companion fill. The large square panniers and top bar dominate the dog's back on LOW. The night key also flattens the heroine's hands, hair and socks into solid swatches against the evacuees. Use a raking warm light on the two leads, keep local colour in shade, and give the dog a smaller, fitted fabric bag. The daylight fire crew already have a stronger helmet and boot silhouette. Revisit their stiff standing arms separately.

#### 11:44 CET · The travelling pair

The smaller curved panniers and restored companion light keep the back, muzzle and socks distinct in the L6 and L8 pilots. Applied soft directional modelling to the two leads with a separate floor for their shaded colours. Kept L1c on its existing meshes and palette. Regular L1 uses the delivery uniforms, L2–10 load both survivor variants with four cumulative gear upgrades. The existing ten fitted resident bodies and their motion atlas now travel with them.

64 focused tests and typecheck passed. Lint caught a level-specific branch in the renderer. The delivery flag now comes from presentation metadata. The baseline has all 40 renderer/quality openings. Remeasure the final code after the next fittings. The native bot has finished L1–7 so far, including ten retries in L4. L4 and L9 begin inside vehicles, so the opening pairs there need supplementary on-foot checks.

### 64 · Rear silhouette · 11:45 CET

Reviewed the two fittings and seven paired movement boards. Against the gear-tier drawing, three things pull the field outfits back towards a courier uniform. The box on the back has no fabric silhouette and is the largest shape facing the game camera. The two identical bags make the survivors hard to distinguish from behind. His tallest locks still converge into a spike on LOW, particularly against pale concrete. Shape a gusseted daypack around the existing animated socket, colour the canvas and pockets separately for each survivor and break the point of his quiff. Retain the little dog patch. The paired strips sample the moves in isolation, so they cannot prove the live blend into the next action.

#### 11:47 CET · First campaign replay

Changed the two field bags to rounded gusseted canvas, with blue and green bindings, a raised zip pocket and the small corgi patch. The quiff now sweeps over the crown. Refit the gear at HIGH and LOW and re-rendered 195 paired action studies, decoding 1,683 movie frames to check that both panels move. The opening comparison from the first build matched seed, health, phase, transform and gear at tick 49 in all 40 rows. L9 ran at 54–55 fps during the first vehicle ride compared with 55–56 before. The native bot finished all ten chapters with deaths in L3, L4, L7 and L10. No rule or simulation changes.

### 65 · Returnees, uniforms and emergency shelter · 11:49 CET

Fitted 17 more three-LOD residents to the existing crowd skeletons. The first six-view board made three issues clear against the responder and civilian concepts.

1. Pale green sneakers survive under the protective boots of both uniformed responders. Recolour the whole shoe, sole and all. Their helmets have bare lumps of camouflage and Sam's fringe penetrates the peak. Sink the patches, fit the crown under the brim and retain the nape.
2. The schoolchild reads as a small adult and the shelter residents look like triplets. Change the child's trouser line and shoes, and vary their hair, recovery clothes and dressing placement.
3. The cast stands with nearly the same vertical upper arms, and the same raised wrist when fleeing. Give the healthy guard a lifted guard arm, the injured a protective curl on the dressed side and the younger resident a quicker backward glance. Keep the original sole and impact tracks.

The original column is a source-mesh fitting. It shows the old optional infected overlays together before masking. Use the actual opening pairs to judge in-game colour and lighting.

### 66 · Fitting the field cast · 11:53 CET

Revised the field packs, boots, helmet and hat fits, child's shorts and recovery clothes. Opened up the elbows for all regular campaign residents. Guards scan with one forearm up. A person with a dressing favours that side and the child looks up twice a cycle. Kept L1c on a separate pose cache to prevent visits to other chapters changing its staging.

Rechecked HIGH and LOW fittings, 108 additional paired walk, flight, lunge and fall panels and all 81 crowd exports against the engine's original binds. 66 focused tests passed. The first E19 lint caught a branch on a model key. Moved carriage selection into wardrobe data and corrected the look-around clip spelling. The on-foot bot comparisons reached the same stops in L4 and L9. Full render rerun in progress.

The first hostile character survey failed because the ambient pigeon is a reference entry without an on-disk GLB. The revised survey fits the 50 supplied models, including the dedicated infected and live and turned zoo pairs. These use a separate retained crowd batch and require a second pass. Escorts and seated passengers also have separate render paths.

### 67 · The bus windows · 11:55 CET

The boarding comparison and source survey show three continuity problems. People seated behind the coach windows still have their old models, escorts can switch back to the old face on leaving the crowd, and our generic studio loop incorrectly asks the child rig to play the same infection tests as adults. The game keeps children out of the infection loop (E08). Strip those overlays from the child export and show seated and waving tests instead. Use the same fitted wardrobe for all three render paths. The brother needs his own red and blue outfit.

### 68 · School cap and blue satchel · 11:59 CET

The first brother fitting read as a red recolour of the schoolchild. Restored the old red cap, zip jacket and striped socks, and added a yellow stud on the blue pack. Rechecked both children's strides, the seated and wave studies and the other 26 residents. The production standalone loader now keeps the living triangles, fits the seat frame and disposes its own skeleton. The escort animator keeps its distance clock, ground contacts and fades. A new test walks a five-person sample into a stop, samples the seat pose and checks the joints. 67 focused tests passed. Typecheck and lint passed on the repeat, with 118 warnings.

The pilot on-foot camera reached tick 1867 in L4 and 5947 in L9 with exactly matching player transforms. L4 measured 56.69 to 60 fps, L9 54.55 to 59.02. The full opening matrix is being refreshed with the passenger build. Next check the separate animal and heavy rigs, including the dark coat values, facial silhouette and foot contact in the first zoo fight.

### 69 · Lion enclosure · 12:00 CET

In the hostile fittings, the zoo cats have three weaknesses against the animal drawings. The face is narrow and eyes almost disappear, the mane looks like a cut sheet around the neck and the infected lioness loses her entire silhouette into one dark value. Build separate healthy and sick coats with padded muzzles and large rounded paws, a layered ruff for the male and a contrasting sick mask plus a break in the shoulder outline. Keep the actual jaw, tail and four live contact chains, as well as the existing species signals.

### 70 · The jump from the game camera · 12:04 CET

The paired pounce shows the new curled paws and muzzle at contact. Frame 54 exposes a mane that sticks straight up during the jump. At zoo night the lioness's cheek goes dark right up to the eye. The studio run is too close to the walk because the source atlas aliases both to the same trot. Lower the top locks and curl them towards the back, put a pale plane under the eye, and give the sprint a low driving head and a swept tail while the walk scans side to side. Do not disturb the planted paw rows or the live pounce, pin and roar controller.

#### 12:08 CET · Pounce, masks and playback

The second mane has a curved edge on the leap. The new cheek plane catches the cool rim in the night close-up. The head scans on the walk and drives forward on the sprint. Replayed both existing Scene Lab fixtures against the same prior build on WebGL2 and WebGPU at both tiers. The four cats share the original production attack and grounding controllers. Motion tests compare every matrix against the source, restrict changes to jaw, tail and head, and check all five limb tags at every LOD. 71 focused tests passed. The first lint run flagged an extra line in loadBatch. Removed its redundant cache alias and reran verification.

Added an offline review page and exercised every sheet selector and all 12 movies in headless Chromium, including a narrow 390 px viewport. The full opening comparison is still running. The dark rooms retain good contrast on the leads. The red cast in the original L8 lion had obscured the forelegs. The contact frames now separate the paws from the chest.

### 71 · Campaign comparison · 12:15 CET

Checked the revised ten chapter pairs at both zooms, including HIGH WebGL2 and LOW WebGPU side by side. The two vehicle checkpoints in rounds 66–68 were labelled “on foot” by the capture switch. It actually finds the first visible player. L4 is on foot, L9 is in the roof hatch. Corrected the captions. All 40 opening pairs match the gameplay fields. The [viewer](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/index.html) passed another offline playback check across five boards, ten chapter sheets and twelve paired reels. The launch check passed with the default and LOW presets, touch, restart and L1c → L1 → L1c. E19 passed with 457 tests and the seven focused files passed 71 tests.

Three weaknesses against the concept boards remain particularly visible.

1. In L8 the feet and shins of the dedicated infected crowd still read as straight parallel blocks. Their attack silhouettes need the same attention as the two survivors. Prioritise the humanoid enemy batch and check the wind-up, contact and recovery in the same frame as the player.
2. The seated crowd has similar resting wrists. Passenger outfits can also lose the instance tint on boarding. The L4 street checkpoint increased from 455,548 to 710,504 triangles. Revisit silhouette variation and occupied-seat cost.
3. L9 is below the 60 fps target. Its 120-frame samples ran at 53.73–54.96 fps, previously 55.38–56.25. Tried a longer solo WebGL2 HIGH drive. Over 600 frames the old build ran at 57.24 and the new one at 57.79. Both stalled at tick 592 for about 183 ms. The sampled CPU stacks include terrain, vehicles and simulation updates. They do not establish a single cause. No gameplay changes.

Next work stays on the cast, including the other zoo species and unique actors. The action panels are synchronised studies. They cannot rule out drift or abrupt live transitions. No new gameplay hook required.

### 72 · The seven street infected · 12:19 CET

The source survey revealed very short wrist spans on the runner and driver and wide asymmetric stances on the rest. Built seven three-LOD sculpts on their original pivots. Looked at the source, standing, back, walk, run and wind-up poses. Against the civilian zombie sheet the three weaknesses are the driver's long straight neck, seven near-identical eye and mouth shapes with clean hair, and repeated triangular tail pieces below the aprons. Lower the head into the jacket, vary the cheek, hair, eye shapes and torso drive, and root the tears in the actual garments. The first fitting uses the source animation.

### 73 · Who actually drew · 12:24 CET

The source daylight fixture returned exactly the same images despite loading all seven models. Scene Lab gives regular runners an NPC appearance, and the renderer correctly keeps that resident. The game uses these native variants for sprinters and the arriving L4 crowd. Replayed the same fixture in memory with its seven models assigned to the sprinter slot on both builds. A clear difference now appears. No game or scene data edits. In the pileup an Alpha covered the jogger, so isolated just the jogger and courier. Contact happens later in this version. Record the full exchange.

Reviewed 81 new action strips and the daylight and night pairs. The driver now sits down in the jacket, eyes narrow under the brim, and the aprons no longer shed the white triangles. Next three problems are the rubber boot shapes (the same toe everywhere), the muddy loss of the jaw and sleeve edges at night, and the extra triangle load in the mid-distance crowd. Sharpen the read of the collars, cuffs and shoes, trim the middle tier, and recheck in combat.

### 74 · Contact at 1× · 12:27 CET

The reduced mid-distance tier brought the HIGH daylight sample down from 54,797 to 44,343 triangles. The baseline was 39,750. Replayed all four light and backend combinations. Shoe tops and a small patch of reflected light on the jaw hold up in the night pair. The new sprint has a clear silhouette at the red ring. The contact frames still expose three weaknesses. The jogger raises both hands upwards instead of forward, the body arches away from the player, and the isolated swing study omits the attack layer applied after the atlas pose. Drive arm direction from the live contact phase and use the same controller for the review reel.

### 75 · Reach and release · 12:30 CET

The seven street infected now have their own directional reach on the phase the engine already supplies. At the hit the arm aims forward along the actor's heading. The elbows fold in during the 27-tick recovery. A per-rig test projects shoulder-to-wrist reach along that heading and checks both sides against the actual chain length. It passes for all 21 bodies. Rechecked the pair at frames 206, 222, 250 and 275. The jogger leans into the reach and releases her arms. The screen-space gap at range remains visible. The test measures extension, not collision with the victim.

Added the actual reach layer to the two-distance studies. Rebuilt 81 rows and decoded their 693 movie frames. Rechecked afternoon contact and morning and night lineups on both APIs and both tiers. The 78 focused tests passed. Typecheck caught an optional rig in the new test. Added a missing-armature assertion and restarted E19. The scene uses 37 HIGH and 31 LOW draw calls, matching the original. The fitted bodies add 4,593 triangles in this seven-actor fixture at either setting. Repeating the opening measurements for chapters using arriving variants or sprinters.

### 76 · Matched live encounter · 12:35 CET

Recorded ticks 192–312 of the jogger encounter from the game camera at 1× and 1.5 on both builds. [Watch the four views together](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-pursuit.mp4) or [inspect the frames](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/clips-pursuit.jpg). The shoulder now rolls over the front foot instead of rearing backwards. The red silhouette and the heel are distinct even at 1.5. The comparison uses the same original Scene Lab courier in all views. The [campaign review](../astra-cast/README.md) includes the regular game courier, 432 paired studio rows and the seven new costumes. The offline viewer passed all eight boards, ten chapters and fifteen films. All 48 Blender scripts link to their sources and all 144 compressed GLBs are tracked.

E19 passed typecheck and lint with 118 warnings and zero errors, plus 464 tests in 110 files. Repeated the four affected chapter openings at both tiers and on both APIs, plus the two vehicle checkpoints. All 42 gameplay comparisons still match. L4 street now measured 60 fps. L9 is the outlier at 53.34–54.97 HIGH and 55.39–56.25 LOW. Its hatch view had a 200 ms hitch. The separate repeat 600-frame drive measured 58.54 before and 58.83 after. This time the longest stalls were near tick 160. Timings vary with the run.

Next review priorities from these comparisons

1. The Alpha's shoulders hide the courier in the original pileup. Start the remaining dedicated cast with the workers and specials, then check Alpha and Mega silhouettes in that exact group and from behind. Keep body radii and the action clock unchanged.
2. The jogger's hands still stop short at the outside of the attack radius. Inspect front and side views with a moving target, check the held grab and bite separately, and check elbow clearance on the driver and worker. The reach test checks extension, not a moving victim.
3. At night, hair and shadow still merge on some turned figures. The crew at the L4 street stop also show very similar wrist positions. Check the seated tint transition and per-actor pose variety in actual boarding footage.

The remaining zoo pairs, pets and individual story actors follow the infected. L2–10 scenery and shared FX are untouched. No new gameplay hook required in these rounds. Raw captures remain in the ignored test directory.

### 77 · Emergency workers and heavy silhouettes · 12:39 CET

Revisited the complete 38-sheet concept board and the individual notes from round 61. The combat mockup pairs a bright leading foot and a hard turn in the shoulders with space between the attackers. The worker and mutant boards give each role one recognisable feature high on the body. The source rig survey and first native daylight lineup show three immediate problems.

1. The hazmat pack looks like a foam block and the riot helmet hides the expression. Preserve the broad pack and visor, shape the hood around lit eye sockets, and give the fire crew a ridged crown and luminous cuffs.
2. The nurse and screamer share a bun, stance and resting hands. Pull one shoulder down on the medic, give the screamer a longer open jaw, lift the chest and swing the hair away from the face.
3. At game distance the brutes have huge trapezoid shoulders and stiff hands. Round the deltoid into the sleeve and bend the grip around each prop. Separate the football pads, butcher apron and high-visibility vest from the silhouette of the bosses.

Housekeeping reduced the checkout from 7.7 to 3.1 GB. Kept the last QA build for this comparison. The earlier capture stacks, old QA builds, intermediate glTFs and raw movie frames are gone. Checked-in comparisons and scripts stay available.

### 77 · First fitting and game review · 12:50 CET

Authored 18 more Blender figures (54 exports), including the ten uniformed and special infected, five Alphas and three Megas. Mapped all three LODs to the old joints and cut groups. The first fitting hid the hazmat eyes behind the liner, left the medic with a red hem inherited from the earlier bun hairstyle and made the fire coat a solid tan shell. Recessed the lining, separated trim colour from hair, added a rolled red collar, harness, buckles and reflective bands. The football stripe broke up on the dome. Raised the ridge and adopted the concept's red and cream. Also wrapped the apron around the butcher and raised the Mega's buried back plates.

The WebGL2 game-camera pass now separates the five uniforms in one glance. The combat mockup has stronger contact poses. Comparing the five new strips (201 action rows, both lenses) against it and the baseline identified three movement issues.

1. The fire crew, nurse and big brutes still sweep up through empty space on the shared strike layer. Drive a leading wrist toward the target at the existing impact phase, with the other arm bracing.
2. The inherited biped recovery stands the crawler upright. Supply a separate palm-supported drop and push-up for the three affected tracks. Use the same crawl base as the live renderer for its attack.
3. The studio shows the original uncorrected death and a linear lunge, although the game repairs the prone poses and eases the body throw. Reproduce those steps in the viewer so the evidence reflects the renderer.

The first focused run passed 96 tests in nine files. Every fitted rig has three decreasing triangle counts, six mask values, weighted hinges, emissive eyes and finite poses. The native Alpha move set keeps its impact keys.

### 78 · Palm contacts and paired attacks · 12:58 CET

The source crawl had a hand as far as 35 cm under the ground in the atlas. The first replacement pull still lifted both hands for a fraction of a cycle. Switched to the engine's two-joint solver at load time and a 52% support phase over the 0.9 m reference stride. The drop, flung and recovery rows now use the same fixed palm targets. A test checks at least one planted hand in every sampled frame for these four clips at every LOD. In the revised close strip the crawler drops the chest to the palms and looks up again without standing.

Directed the arm chains in actor space for the standing strikes. The shield leads on the left. Wide bodies brace with both arms, tall ones come down through contact and the screamer spreads its hands. Preserved the original Alpha move clocks and the full contact section. The 96 focused checks passed after the contact fix. The studio now eases the throw and runs the same death repair on the 18 specials as the game.

Captured 40 paired cases per build (two APIs, two qualities, both lenses, five scenes), including the fight at five ticks. All reported the requested backend and quality with zero render errors. Draw counts matched in every opening lineup. HIGH triangles at default zoom went from 51,889 to 54,017 for the emergency group, 49,168 to 50,593 for the specials, 58,582 to 58,775 for the Alphas and 70,087 to 49,719 for the Megas. The bottom of the charge still hides part of the courier. An initial crop shaved the tips of the Mega plates, so raised and widened the vertical crop on both builds. Viewer passed 18 boards, ten chapter sheets and twenty clips.

The first full check found that the rig indexing and test arrays needed stricter types. Lint also correctly rejected the per-asset strike branches. Moved the motion choices into the render-side carriage table and used the selected posture throughout. The repeat typecheck and lint have cleared, with 118 existing warnings. Waiting for the engine suite, chapter matrix and bot before recording final results.

The first full suite loaded the old strike export while the tests were switching to the data-driven name. All 18 new tests reported the same missing function. A clean one-worker focused pass on the final files reproduced 96/96 passing. The second full process started with the new files in place.

### 79 · Zoo trail · 13:00 CET

Reviewed the earlier wildlife board beside the animal and infected animal concepts. Three priorities for the next pair of species.

1. The zebra's eye vanishes in the vertical noise of its face. Open up a warm eye patch, carry a broken arch of stripes across the shoulder and keep a dark hoof distinct from the white sock.
2. The elephant's face merges with its flat ear. Shape a double rim, a broad forehead and a visible change of plane where the trunk curves, with separate control of the tip.
3. Both pairs have little separation in attitude between sick and healthy. Give the healthy forms an alert glance and raised tail while the infected carry a heavier brow and a lower head. Preserve paw tracks, kick, stampede and trunk-swipe signals.

### 79 · First zoo comparison · 13:07 CET

Round 78 passed the full gate on the clean rerun with 482 tests. All ten seed-1 bot routes completed with the same retries as the previous table. The double-backend chapter matrix and both vehicle checkpoints matched all 42 pairs. The L9 opening remains below target (53.73–55.38 fps) despite a 59.02 fps hatch sample.

The first zebra loft left target rings at the two ends of the barrel. Tapered the bands, added a cream chest, reduced redundant leg bands on LOW and reshaped the tusks as single tapered curves. Rebuilt 12 files, inspected both fittings and all 36 rows of the two-lens film, including the back kick, stampede and falls. Verified the paw and hoof tracks on all LODs. The first matched capture passed across both APIs and quality tiers.

Three weaknesses under the game camera remain. The circular insert on the sick elephant ear looks like a target, especially at distance. The red lump sits on its centre like a button. The zebra's alert stance is clear but the kick is already folding back at the 60-tick sample, and the low crop cuts off the courier's reaction. Next reshape the fans to a broad upper rim and tapered lobe, move the colour damage to the upper edge and include the actual extension with a higher, wider crop.

### 80 · Folded ears and kick extension · 13:10 CET

The first asymmetric fan left a floating red spot beyond the far ear. Replaced that geometry with colour on the existing fan vertices and checked it on both ears in the revised two-angle fitting and swipe. The revised frame at tick 43 shows the kick fully extended and the courier being thrown back. Repeated the comparison across both tiers and renderers. The live kick and swipe use the production scheduler. The studio strips show base motions with secondary animation.

All 486 tests in 111 files passed on the zoo round, along with typecheck and lint (118 warnings, zero errors). Repeated the 100 focused tests on the final mesh. The viewer loaded 21 boards, 21 movies and all ten chapters. The final zebra and elephant build held 60 fps on L8 at HIGH and LOW on both APIs. The 42-row CSV now uses that version of L8 and the fully recaptured special-infected version for the other chapters. Median opening frame time remains 16.67 ms. The slowest L9 samples are real and recorded in the campaign README.

Next inspect the knuckle-walking primates and flamingo flight in the zoo, then the dogs, smaller animals and remaining unique actors. No new gameplay hook needed for this pass.

### 81 · Zoo canopy and pond · 13:11 CET

The reference game camera gives the gorilla only a handful of pixels between the eyes and knuckles. The monkey almost disappears against the teal night. The flight fixture exposes a skinny wing line and short beak. Three priorities against the animal sheets are a broad muzzle and clearly separated weight-bearing fingers, a lit cheek and thick hooked tail for the monkey, and a continuous S neck and fan of dark flight feathers for the bird. Checked the rest hierarchies. The gorilla and monkey use the same proportions at different scales. The bird has an open and a folded wing skeleton plus a higher right hock, so a mirrored leg or wing would not land on the correct joint. Removed the previous rounds’ obsolete raw portraits, movie frames and scene captures after committing the boards.

### 82 · Fitting review · 13:17 CET

At the first fitting the hooked tail reads as a chain of pipes, the upper back of the sick gorilla looks just like the healthy coat from above and the eyebrows scowl even on the healthy family. The night fixture and the healthy and infected concept boards put most of the contrast on the top planes. Fit a single curved tail with a warm tip, break the shoulder mantle with a coloured ridge and open the living eyes. Keep the knuckle tracks and foot plants on the original contact clock.

Replaced the beads with a single swept Catmull–Rom surface and a soft colour transition at the tip. Added a silver or red mantle, raised the healthy brows, enlarged the eye catchlights and pulled the comparison camera back slightly to include fingertips. Checked both fittings, all 48 paired studio rows and the in-game slam, dive and night approach on WebGL2 and WebGPU at HIGH and LOW. The monkey keeps its tail through the fall. The crowd on the landing still hides parts of the birds. Updated the studio to use the same prone gorilla death correction as the game.

The four fresh L8 samples at 1440 × 900 ran at 60 fps with 16.67 ms mean spacing and 16.70 ms p95. Load ranged from 3.18 to 3.55 seconds. The 106 focused tests passed, including finite joint matrices and all 42 zoo masks. The viewer opened 24 boards, 22 movies and ten chapters. Deleted the superseded L8 captures and the raw animation and fixture frames once reviewed. Worktree is about 2.7 GB including dist. Next compare the campaign pack against the upright ears, thick ruffs, open jaws and padded paws on both animal sheets.

The full E19 gate passed typecheck, lint (0 errors, 118 warnings) and 492 tests across 111 files.

### 83 · Dog pack · 13:22 CET

Reviewed both animal boards again and the current three coats, chase and knockdown in all four render modes. Three weaknesses are the thin legs ending in tiny feet, little separation between healthy and infected at a distance, and the unreadable muzzle through the spring. Target the shepherd profile with a padded toe spread, raised rust ruff and dark high saddle, and opening jaws with the existing 39-tick load and 27-tick recovery. Preserve the texture choices and matching coat on the frozen body. The walking pets in campaign already use the hound models. They are separate from the common skinned dog rig.

### 84 · Chase review · 13:25 CET

The first contact sheets exposed three motion problems. All four paws recycle a trot during the airborne bite, the fast stride has no distinct gallop, and the get-up starts standing a half metre above the previous head position. Measured the actual delivery matrices. Walk, run, dog-gallop and dog-lunge-bite share the same sampled positions, including a flat jaw angle. At the end of knockdown the head is at y=0.23. The first get-up sample is y=0.74. Secondary head animation cannot repair those body tracks. Switch to new whole-pose rows built from the existing bone lengths on load. Use the same paw phases as the live foot solver, the existing .4 release and airborne span, and begin the rise at the actual terminal knockdown pose.

Built a four-leg solver that runs at batch preparation only. Kept front paws over the ground through the warning, added a split lead on the gallop and weight on the landing. The dog stands up by unrolling the knockdown from its exact last sample. The live controller supplies the arc, movement, paw hold and damage timing. Corrected the original coat thumbnails to use the black and cream source models instead of showing the brown body three times. Moved the paired crop at tick 84 to include the hind feet on both sides.

All three coats passed the nine-GLB tests for crouch depth, paw positions, reach and exact knockdown handover. Compared 30 studio rows and three live fixtures at both tiers on both APIs. The 109 focused checks passed. E19 passed typecheck, lint (118 warnings, 0 errors) and all 495 tests. Checked 27 boards and 23 movies in the offline viewer. Removed the raw movie frames and scene captures. First attempt at merging the performance sheets failed because the L9 hatch checkpoint was missing in the new directory. Reran the native on-foot checkpoints.

Recaptured all three chapters listing a dog in their cast roles. L8 was 60 fps in all four cases, L10 was 59.51 on HIGH and 60 on LOW. L9 still missed 60 at the vehicle start (53.73–55.39 fps, worst frame 167 ms). The L9 hatch checkpoint was 59.02. Compared all three boards with the original and checked the 42 paired CSV rows. The fresh L4 on-foot sample was a cross-check. Its earlier sample remains paired with the other L4 captures.

### 85 · Zoo reaction audit · 13:33 CET

Compared head, forefoot and hip translations over all 24 delivery samples. Three problems emerged. First, the recovery starts 0.33–0.49 m too high on the lions, 1.58 m on the zebra, 1.05–1.27 m on the elephant and 0.50–0.94 m on the flamingo. The two primates match correctly. Second, the hurt body on the four-legged species trots while recoiling. Third, flung and knockdown share the entire motion on those same bodies. The engine already chooses between those two and holds the last knockdown pose before standing up. Keep those timings and the landing. Compare a standard heavy hit on each species at a fixed 1.5 camera and compare the underlying motion at both lenses. No changes to the game encounters.

The first idea of simply reversing the fall would replay the upward bounce. Checked the zebra at frames 20 and 23. Its head drops 59 cm in the last three frames alone. Instead the loader finds the lowest point on the fitted skin at each intermediate frame, leads the push with the neck and follows with the trunk and ear fan. All ten bodies match the terminal knockdown pose exactly and pass the floor check at all three LODs. For a smaller hit the four-legged species brace on their idle paws. The airborne fall takes a separate arc that converges before the hold.

Matched the original 1a645459 and current builds on a heavy hit at tick 5 for four species, 14 samples, two APIs and two tiers. The live blend partially hid the bad input pose. The zebra was previously vertical by tick 60. Now it rolls to the front and is back on its feet by 76. Reviewed 40 paired rows and refreshed the affected films. Repeating the WebGL2 HIGH shots after reorganising the capture script also passed. All 28 boards, 24 movies and ten chapters opened. Deleted obsolete shots and Blender and animation staging frames.

Full E19 gate passed again, 495 tests, typecheck, lint (0 errors, 118 warnings). All 109 focused checks passed. Refreshed L8 and L9 in the CSV. The former stays at 60 fps. Two stalls around samples 35 and 70 in L9 still limit that particular 120-frame opening. Next isolate timing with the existing engine counters.

### 86 · L9 opening cost · 13:41 CET

The three weak points are repeated stalls near ticks 114 and 152, and the inability of the earlier broad CPU samples to isolate either. Switched to the engine's frame counters and timed individual view methods in an isolated development tab. A QA run put 56.3 ms of the first frame in simWorld and 125.6 ms of the second in updating the view. Rendering itself measured 3.0 and 2.8 ms respectively. Do not edit the simulation. Check where the view time goes before changing any figure code.

The first live wreck built a district-wide ground lookup in the middle of the frame. Moved the same lookup to the first linked vehicle during scene setup, keeping the Grove path untouched. The first probe lost the module when hot reload intervened. Repeated on a fresh dev server. The first contact now costs 9 ms versus 120 ms with equal x, z and support height (−0.016 m). Setup is 65–199 ms longer across the four samples. The sim spike remains.

The paired 120-frame L9 drive now averages 58.54 fps HIGH on both renderers, 58.54/59.02 LOW, against 53.73/54.55 HIGH for the old campaign. Checked the full 600-frame drive on WebGL2 HIGH at 59.70 fps and the roof hatch at 59.02 fps. Updated the chart, CSV and report. Viewer sweep passed 28 boards, ten chapter sheets and 24 movies. E19 gate passed typecheck, lint and all 495 tests. Focused checks 109/109. Worktree 2.7 GB with 15 GiB free. Next inspect the separate L10 montage and outstanding living roles.

### 87 · Who returns in the cure wave · 13:51 CET

Captured 18 moments of the original L10 ending per renderer and tier using the director with a private release clock. Three weaknesses against the civilian and responder boards. All 70/47 figures still take the old registry route and are very dark at dawn. The infected's mixer advances both in its own update and in the paired human's. Finally the actors switch from prone to an upright crouch at the instant of cure and the later walk continues after the translation stops. Fit the seven missing montage roles and use one coordinated pose through the handover. Preserve the release, camera and dialogue clocks.

The first fit showed a dress inherited by the medic, protruding hair at the beanies and a floaty overly bright silhouette in the night shots. Changed the trouser cut, reshaped knitted crowns, matched the club cream and patched overshirts to the source models, reduced fill and instanced one contact patch per visible actor. The two guards no longer march in sync. Rechecked 72 views across the four renderer/tier pairs. The ankle test still found up to 17 cm drift on six short-shin infected at the deepest crouch. The old crowd pivots can place a knee only 4 cm from an ankle, below the reachable range of a full crouch. Give the six non-instanced extras proper shins in Blender and constrain folding to measured joint reach for the crowd guests.

### 88–90 · Fold, answer and walk home · 14:04 CET

Re-centred the six montage knees in Blender. On existing shared bodies, a two-link solve now limits pelvic compression by the shorter available reach. Three weak points in the next review were simultaneous footfalls on the guard pair, Rosa turning in a single frame and the last residents clipping the continuous fence. Vary stride length by mark. Plant Rosa at 1.84 s into the shot and lead her look with her head, followed by her shoulders before the two-second line. Moved just the three affected cinematic walkers to the pavement. Neither the fence nor any game object moved. A first assertion demanded exact zero for the final lift and measured 9.3 × 10⁻³² m. Kept the contact threshold at 1 mm for moving steps and used a ten-place comparison for the numerical residue. Fresh tests passed all 19 new cases including every before-body in the wave. Full E19 gate passed 514 tests, typecheck, lint (0 errors, 118 warnings). All 128 focused checks passed. The fence adjustment came after the typecheck and will be included in the next full gate.

The old and new staging classes were each tested in the same loaded L10 scene using a private release clock. Both reached 60 fps across both APIs and both tiers over 120 steady frames. The new director loaded all eight sets in 3.30–3.82 s versus 4.08–5.21 s for the isolated original. Actual level play and the director-only test are separate. Audited remaining manifest names. The K9 vest is attached to the live dog separately. The test-only infected courier, placeholder pigeon and unused escort registry ids have no ordinary chapter spawns in this checkout. No gameplay data added to expose them. Next review the L2 fire station and market against the matching district studies.

Verified both roster branches in all four render configurations, including the final pavement marks. Inspected the five-cut reel. The first strip missed the jogger and framed the mailbox instead of the walker. Moved those two crops with the moving camera and widened the before/after windows. Checked all 31 boards, ten chapter pages and 25 films through the offline controls. The 25-second montage preview has 500 frames. Removed the superseded captures and staging files.

### 91 · L2 in the afternoon · 14:08 CET

Revisited the emergency services, retail, suburban and street kits. Stepped the unmodified browser route for 14 marks × two zooms × HIGH and LOW × both renderers. Three weak points are the empty black station bays and blank concrete, a truck staged on featureless grass, and a peach shop shell with no sign or produce to identify it at the centre of the rescue. The streets between them lose the flower baskets, pavement details and verge planting present earlier that day. Carry the station’s artwork and planting language forward without adding any of L1c's mission fixtures. Preserve clear space around the two moving doorways and their crowds. The browser bot is still on the road at 8,884 ticks so the 148.03 s native route is not a browser completion time.

### 92 · Pavement and approach · 14:13 CET

Reviewed the first L2 pass through progression on WebGL2 HIGH. The windows still show the people, both glass doors open and the fire crew reach the truck. Three weak spots stand out. The clover sampler still sees grass under the drive, the 03 stencil reads upside down from the truck camera, and the pavement meets a square of bare grey asphalt without an edge course. The rack is still a large pale rectangle against the richer interior. Rerunning the baseline from the previous view with the bridge, gate and end screen included. The initial local import spelling failed typecheck on case-sensitive module names. Corrected to Street.ts.

### 93 · Station to checkpoint · 14:23 CET

The raised edging, corrected stencil, verge exclusion and produce stall hold up under the closer lens. At the final crossing, added amber lenses, rounded caps and nested reflective bars within the original gates. Inspected WebGL2 and WebGPU at both quality settings and both zooms. Across 152 pairs the story state, visibility, position, yaw and health matched. The reference and new bot reached progression at tick 11,188 with 99.07 health in all eight runs. Opening samples held 60 fps in all four cases. The new station adds 129,450 triangles on HIGH and 46,930 on LOW. The additional load time measured 0.10–0.47 s. These are short fixed samples. The original overhead trees can still obscure the truck, the boarding squad overlaps and the older coffee shop has a much plainer base than the new market.

The first E20 gate caught a spare colour constant and an overlong constructor. Split off the L1c planting and dropped the unused colour. A fresh station frame after extraction was pixel-identical. The viewer tried to play four new JPGs as movies because two option lists shared the same insertion point. Removed them from the reel list, retested 35 boards, ten chapters and 25 films. E20 passed typecheck, lint (0 errors, 118 warnings) and 518 tests. All 132 focused tests passed. Removed older raw sets. Next study the approach to L3 through its final gate.

### 94 · L3 colour and silhouettes · 14:26 CET

Played the seed 1 QA route from the return side of the bridge through to boarding, looking at 22 default and 22 wide frames alongside the emergency services, street props, fire and highway mood boards. The baseline reaches progression at 11,659. Three weakest things are (1) a smooth empty wall on arrival and a supply table outside a featureless tile square, (2) repeated grey fans hiding almost all four officers in the alleys, with a circular cutout around the courier, (3) the last bus stop looks empty except for a ladder. Give the precinct a street face, mark the two working yards, bring a blue-and-gold canopy over the duty desk and fit an evacuation banner and lighting to the watchtower. Test thinner, lofted street smoke at L3's authored visual points. Keep the two columns, time of day and number of puffs.

### 95 · First L3 review · 14:30 CET

All four baseline routes ended at 11,659. The new WebGL2 HIGH route matched, with the squad readable again in the alley and the two plumes clearly visible on the sides. Studied the entrance at both zooms, the yard, side streets, elevated span and bus stop. Three weaknesses in this pass. The word POLICE appears three times in a single frame and the road patch is heavy. The station window sills look bare beside the civic crest, and the ramp edge is flat beside the detailed precinct. Late ash settles so thickly over the new bus lanes that all that work disappears. Remove the repeated words and add wear to the patch, soften the frontage with flower boxes, cap the rails with reflectors, and test a swept area on the busy apron with ash retained at its edges. The general weather settings must stay untouched.

### 96–97 · Keep the squad visible, then audit the first draw · 14:36 CET

Removed double POLICE lettering and reduced the clipped white paper clutter. Daisies and nasturtiums sit in troughs on the street face. New reflectors follow the full deck width on the outside of its concrete rails. Two bus lane stencils now show through the storm. The depot uses a static ash wear mask, strongest between the two buses, and keeps the normal footprint mask. The first 136 focused tests passed after changing an equality at the 20 cm plinth to allow the 0.00000006 m float conversion. The full gate passed 522 tests. All 176 pairs passed mission and position checks at both camera distances.

A separate live timing run failed both WebGPU openings. The paused views had displayed correctly and the in-game counter stayed at zero. Chromium's console logged a validation error during warm-up. Warm-up draws one instance even for invisible batches, but the corridor has no layout vehicles and some of the planting families have zero matrices. Removed those batches from the scene and made the browser route listener fail on console errors too. Added an empty-district regression with a seven metre road to check both instance capacity and the actual kerb transforms. All 137 focused tests passed. WebGPU now starts without those errors on HIGH and LOW. Rerunning the campaign checks and timing the busiest L3 windows.

### 98 · L3 final captures · 14:42 CET

Retested the empty-batch fix from a clean QA build. WebGPU and WebGL2 now match the opening triangle counts tier for tier. Four whole routes reached progression at tick 11,659 on 100 health, with zero browser or renderer errors. All 176 pairs passed. Confirmed the L2 arrival still matched pixel for pixel after sharing the scene helpers. Repeated the E21 gate. Typecheck passed, lint had zero errors and 118 warnings, and 523 tests passed. Twelve focused files passed 137 tests.

Timed separate bot runs from the opening, the defence and the Boulevard. Seed 1, 1440 × 900. On HIGH the live station fight and smoky avenue held 60 fps on both renderers, equal to the old scene. WebGL2 LOW saw one 33.3 ms frame in the street sample, 60.01 → 59.51 fps. The other LOW samples held 60 fps. Report generation initially selected the retired after96 folder. Pointed it to after97 and validated all 24 frame windows with their paired entry states. Updated the Game camera tab to offer eight L2 and ten L3 route moments. The first CSS pass left a stale image underneath the comparison. Corrected the hidden grid selector, added a visibility assertion and exercised all 39 boards, ten ordinary chapters, both sets of extra crops and 25 films. Inspected WebGPU LOW boarding at 1.5. Removed obsolete full size captures. Remaining visual limits include overlapping flashes in the station fight, smoke over the most distant officer and the scripted highway pullback overriding user zoom. Next inspect the L4 reception plaza and convoy.

### 99 · Fairhaven reception · 14:44 CET

Ran the unmodified L4 route from convoy to basement at both zooms. The WebGL2 HIGH pilot reached progression at 18,728. Viewed the evacuation camp, transport and civic references again. Three weak points. A screen-sized, stippled green circle follows the bus, cutting through perfectly level paving. The coach fills half the view with blank roof and two flat hatches. Almost the entire three-minute fight happens on the same plain tile, surrounded by an unmarked supply desk, brown boxes and a long table. The shelter is very dark for a last refuge. First check whether the occupied coach reveal has an incorrect lower bound. Keep the existing wheels, glass, door and seats and dress the moving coach. Ground the camp with warm pavement, painted waiting areas, a check-in point and a clear aisle through the press of bodies.

### 100 · Empty coach, full coach · 14:51 CET

Three issues in the first coach study were an oval hole tracking the camera, empty vent covers and a rear panel that read as a white block in the turn. Replacing the passenger bounds with the cached shell failed. Measured the rendered empty vehicle and the loaded one. Both boxes reach a metre underneath the tyres. Limited the lower edge of the player reveal to the coach's world datum. Rechecked the six travel frames. Paving now stays solid under the moving wheels. Fitted twin fan wells and slatted hatches, a cream gutter with marker lamps, luggage doors, a painted belt and two banks of rear louvers. Kept door travel and the live lamps. The unchanged comparison completed on both APIs and tiers with 99.7 health at 18,728. Next review the square and rescue chamber in the actual sun and smoke.

### 101 · On the compass · 14:54 CET

Replayed the campaign driver to the end at 1× and 1.5×. The desk, corner lights, painted coach lanes, inlaid compass, stone field and registration banner read in the arrival shot. The brass ticks are useful for reading movement across the square. Three weaknesses after comparison with the fight and storefront boards. The dark compass points cut into the moving legs at 5,610. The escape past 15,120 is a line of blown-out window panes. In the cellar the runner appears, but my added light did very little. I supplied the fallback for the actor highlight and missed the field upload, and the preserves on the top board conflict with existing crates. Reduce contrast in the centre only, break up the luminous storefronts with small displays, then separate the preserves from the crates and push light to the actual ground. The first 141 focused checks and typecheck passed.

### 102 · Pressure on the square · 15:00 CET

Reduced contrast in the centre of the compass. Shelves of second-hand books and flower buckets now break up the glare at Metro Road and the turn onto Harbor Street. Kept the central portico empty in the actual mesh on both tiers. Moved the jars to a new shelf lip and added the bulb to the light field. The amber pool reads at both zooms. Checked 216 paired shots, including LOW at 1.5×. The coach reveal stays clean. A separate convoy truck can still cross the coach in the turn at tick 1,180. I left both authored paths intact. The close pack still hides the courier at the cellar door. Both runs on each renderer and quality setting finished at tick 18,728 with 99.7 health. The first verification caught a test material typed as a union and an unused colour swatch. Used a single explicit fixture material and removed the swatch. Thirteen focused files passed 143 tests.

New pressure points from the audit. The turn overlaps, flashes fill much of the breach and a WebGL2 HIGH timing pass during the test suite measured only 52.18 and 48.98 fps in combat. Check the latter against a serial reference run. Don't retime the convoy or change crowd rules. The level opening held 60 fps. Added single-chapter regeneration of the opening comparison. Removed previous raw street sweeps and the retired figure and district openings.

### 103 · Compare the hard frames · 15:10 CET

The repeated E22 gate passed, typecheck clean, lint zero errors and 118 warnings, 529 tests across 115 files. The viewer stepped through 43 boards, 25 films and ten chapters including the new twelve L4 crop pairs per configuration. Combined camera marks, labels and timing entry ticks in one file, validated against all three published chapter tables.

The first live timing sweep overlapped CPU tests and missed the HIGH target in both fights. Repeated all three live windows on their own with the reference first and the new build immediately afterwards, then changed backend. Both LOW renderers held 60. On HIGH the square measured 57.14 → 56.25 fps on WebGL2 and 60 → 60.01 on WebGPU. The dense south breach missed 60 on both builds, 52.18 → 50.71 on WebGL2 and 53.73 → 54.55 on WebGPU. Kept all 56 samples. A separate 480-frame profile from tick 7,812 on WebGL2 HIGH averaged 4.86 ms in the simulator, 7.01 ms in visual updates and 6.29 ms in render submission. Joints and health bar bounds are worth isolating, as are the many scene nodes. Next trace before changing the visual path. Leave the simulation alone.

### 104 · Weight on the ground · 15:19 CET

Three costs stood out in the frame profiles. On knockdown, the three.js skin box multiplied each bone by its inverse bind again for every outfit vertex. The moving actor loop searched entire seated rigs twice a frame for two helicopter joints. The scene graph still walked invisible passengers after they got off. Reused each double-precision joint transform for the duration of one bounds check, cached rotor references per loaded model and kept disembarked passengers off the scene graph until their next ride. The new tests cover stepping out, mounting a different LOD and four pose changes across six outfit exports. The first run of typecheck caught a null reset in my test. Changed that to empty the box in place. The independent measurement reproduced exact bounds across 126 posed meshes. The female and male LOD0 checks went from 1.920 and 1.839 ms to 0.392 and 0.373 ms respectively. All 145 focused checks passed.

Repeated the same twelve live route windows. Registration and the square reached 60 fps. The breach reached 59.51 on WebGL2 HIGH, 60.01 on WebGPU HIGH and 60 on both LOW samples. This is a shared machine and the gains exceed the isolated mesh cost. Keep all 72 frame samples with their entry states. Looked at matching shots of the convoy, disembarkation, the desk and the crush. No visible change in the coach windows. The crowd on the paused breach tick is not pixel-identical. Flash phase and blended poses vary slightly. The player and objective remain on their marks.

### 105 · Final L4 check · 15:21 CET

Replayed the entire level again on WebGL2 and WebGPU, first HIGH and then LOW. All four ended at 18,728 with 99.7 health. The 27 simulation marks on each renderer and quality are identical to the previous pass. Regenerated the four route sheets, opening board, 108-row route log and 72 live timing samples. Reviewed the four strips, close looks at the coach, the initial queue and the breach, and the LOW cellar at 1.5×. The viewer passed all 43 boards, ten chapters and 25 films. Repeated the E22 gate after the test fix. Typecheck passed, lint had zero errors and 118 warnings, and 531 tests passed in 115 files. Removed superseded captures. The tree measures 2.7 GB.

The next visual pass is L5, Aftermath. Reuse the runner and shelf from the cellar, the compass under the damaged plaza and traces of the apartment shops. Check the original crater silhouettes and glass before drawing scorch marks. Preserve the radio, blinking bus and pharmacy cues. Separate the five survivors against the Metro shutter. No gameplay hook needed for this work.

### 106–107 · Aftermath · 15:24 CET

The first four baseline routes reached progression but every outdoor frame was black. The paused QA method advances the simulation without advancing the renderer's cellar fade. The corrected L5 driver steps the existing render-only clock after each batch, and uses the browser finish tick of 12,789 instead of the native bot's later arrival. Removed the black captures. Reviewed all 33 marks from the cellar to the Metro, plus the weather, interiors and destruction references. Three weak points. The silent exit holds on a plain wall and an empty pavement for most of the opening. The ash swallows the geography of the old registration square and the rescuers pass long blank facades. At the end the camera looks through a red wall and railings into a group packed behind the kiosk. Give the player back yesterday's landmarks, strip the trees and flower baskets from the street treatment, and frame the actual descent and rolling door.

### 108 · First street pass · 15:31 CET

The full WebGL2 HIGH replay reached tick 12,789 with 100 health. The compass appears under the tracks in the truck fight, the original foot trails and rescue rings still show, and both posts and the rolling leaf are now framed. Compared both distances to the previous route, especially the cellar, fire, pharmacy and shutter. Three weaknesses. The camera cut takes a bite out of the lettering on the reinstated kiosk, exposing an unpainted red block on either side. The entrance light overexposes the stone and dominates the people. Repeated luggage at the bookstore, pharmacy and five other spots feels like a new class of loot. Match the sign visibility to the kiosk, give the station retaining walls glazed tiles and a route diagram, lower the spill and trade repeated bags for paper, fallen books and weathered paint.

### 109–110 · Metro roof and clearances · 15:34 CET

All four 109 runs reached 12,789. The dimmer station light gives the stair nosings back their colour. The interrupted route diagram and roundel on the two masonry returns now identify the Metro before the objective appears. In the 1.5× WebGPU view the lettering survived but a strip of brass still appeared suspended on the left. The W5 commerce exporter deliberately cuts away that half of the gable. Retain the damage and shorten the trim and west light to the surviving post. Back the route name on the shutter housing. Two other issues came from the geometry tests. The wall coping overhung the stair line by 5.5 mm and stone chips sank as far as a centimetre into the walk. Moved the returns 6 mm, seated the chips and corrected the binding on the cases. All 150 focused tests now pass, including the missing gable, two pavement detail levels, shutter clearance and Rosa's doorway. The new camera is limited to the scripted arrival. No gameplay hook needed.

### 111–112 · Below Lakeshore · 15:39 CET

Compared the 32 L6 marks with the interiors, station props, tunnel mouth and rail kit. Three issues stand out. The opening is a plain grey void beside four unmade beds. The breach and most of the retreat have very little value separation between people, ballast and concrete, with the brightest marks coming from hit effects. The night street is a featureless violet slab after the climb. Give Lakeshore patterned glazed floors and hand-stitched bedding. Tie the underground practicals to the existing power circuits, give the gates distinct coloured sectors and run warm lanterns against blue-grey iron. Carry the Fairhaven station roundel out to Northgate and wear a crossing into the exit pavement.

The first route driver expected the L5 progression screen. The normal L6 completion goes straight to the result card ("Night. Still alive.") at 11,652 and the last two marks repeated it. Replaced them with the final playable shot at 11,580. Both qualities on both backends finish with 100 health. Closed the two baseline browsers. The reported chapter run through the native runner remains a separate test.

### 110 · Aftermath acceptance · 15:43 CET

All four final L5 routes reached progression at 12,789 with 100 health. The 264 final pairs matched on tick, phase, health, pose transform and visibility. Read all four comparison sheets and checked the western cut in the kiosk on WebGPU. The missing roof still reads as missing. The supported sign, amber spill, map and roundel lead down to the sliding shutter. Thirty-two live windows show 60–60.01 fps before and after outside. The new cellar starts at 60/59.51 on WebGL2/WebGPU HIGH and 60 on both LOW, adding 0.26–0.67 seconds of setup. The original L5 gate caught the chapter's fire coordinates leaking into a shared painter. Moved the painter into the Aftermath view package. Reran E23, all three statuses zero, 118 warnings, 536/536 tests across 116 files. The viewer passed 47 boards, ten chapters and 25 films. Pruned superseded captures. L6 is next.

### 113 · First subway comparison · 15:45 CET

The bot arrived at the result at 11,652. Comparing 49, 1,000, 2,290, 3,640, 3,890 and 4,170 with the previous build, the shelter now has a recognisable tiled hall, coloured bedding and a red power cut. At 5,590, 7,310 and 9,160 you can pick out each tunnel section from the rail kit. Three problems remain. A broad yellow reflection spills into the black void under the camp. The entrance aisle competes with the lead and the whole lantern group is far brighter than the rest of the blankets. At 11,110 four near-white zigzags drown the stair and escalator treads. These are the shared luminous retaining caps on all height changes. Try lowering their radiance only in underground lighting, preserve the retaining geometry, give Northgate its own lit header and fit a landing pattern around the first step.

### 114–115 · Northgate landing · 15:49 CET

Reducing the brightness alone still left broad square teeth on both stair flights. The indoor cap now turns six centimetres onto each tread. The outdoor geometry and all retaining wall vertices stay identical. Fitted continuous enamel edging to each flight and an amber collar above each support. New tests cover the opening between them and both clear gate posts. Clipped lantern spill to the camp wall and eased the platform pattern where the courier first appears. Reviewed all four printed sheets and the full-size WebGPU views of the landing, a camp and the crossing. All four final replays finished with 100 health on the result card at 11,652 and all 256 pairs agree. The group still overlaps in the tight passages and the stock hit sparks can obscure it. The cutaway can temporarily hide the actual moving gate or the underside of an arch. 157 focused tests passed across 15 files. No changes to the height field, hatch timing or followers.

### 115 · Subway acceptance · 15:52 CET

E24 passed with 543 tests in 117 files, clean typechecks, 118 lint warnings and zero errors. All 40 live samples averaged 60–60.01 fps before and after the district work. The starting view submits five more draws, plus 14,392 triangles on HIGH and 5,560 on LOW. The viewer passed 51 boards, ten chapters and 25 films. Removed old subway raw captures. Next is Fairhaven in its most heavily damaged state, after the underground escape.

### 116 · The Ruined City · 15:52 CET

Examined both lenses on the full route and the wrecked vehicles, hazardous road, rail and fire-at-night references. The card reads “Level complete” with 18 aboard at 9,433 on this browser route. All four baseline traces arrived with 100 health after a checkpoint restart. Three weaknesses. The Northgate plaza loses its marks at handover. The approaching terrace has no clear direction or sense of distance until a crater suddenly appears. The corridor, the boarding queue and the moving bus wash into the mauve ash. Reuse the Metro paint and door trim, break up the road with charred impact lips and warm reflective studs, then light the actual boarding stop and departing vehicle. Inspected the compressed road model and support rectangles. The rise is a 15 cm step every five metres, so a sloping plane would cut through the surface.

### 117 · Route and crowd review · 16:00 CET

The stepping road, cooked asphalt and final bus light hold together through the moving camera. Compared both halves of the run with the unmodified city and the dusk, combat and vehicle sheets. Three weaknesses. Pale paint catches a hot flare on the opening crossing, the turn between the two painted streets still looks empty, and the wide fight is far too slow. The baseline at 7,040 averages 27.07 / 26.67 fps HIGH and 36.37 / 37.50 LOW on Metal GL / GPU. A separate 180-frame CPU profile measured 13.71 ms simulation, 11.20 ms view and 5.18 ms submission per frame. Skinning to place health bars and building the triangle tree on newly streamed buildings stand out. Try caching the immutable support vertex data and reducing tree construction time while keeping exact queries. Leave simulation and targeting alone.

### 118–120 · Silhouettes, streaming and the bend · 16:06 CET

* Cached the exact hull and seam samples with unpacked weights per geometry and cut, and stored posed positions contiguously. Kept all four influences, float rounding, hidden gear exclusions, the clipping plane exception and the projected top. In the 180-frame profiler the mean view update fell from 11.20 to 8.09 ms. The bar computation dropped out of the largest inclusive stacks.
* Enlarging the triangle tree leaves did little (partition time was still 5.8% of samples) so reverted that experiment. Stream large detailed replacements through a dedicated worker with copies of positions and indices. The old model stays until the new one can answer visibility checks. A failed worker falls back to the original synchronous path. The partition work disappeared from the main-thread profile. Its first interval was still 150 ms. Checking rows individually showed that this was the frame on which the CPU profiler began. The worst interval after the two initial samples dropped from 83.4 to 50.1 ms. Use ordinary unprofiled RAF for the report.
* Three remaining weak points were the blinding patch below the wreck, the bare corner at 5,240 and ash tracks being redrawn from scratch on each camera stride. Added a radial soot stain only on the L7 side of Northgate, connected the routes with worn crossings and studs, and kept exact coverage when the ash map pans by whole texels. Compared with 117 at 49, 5,240 and 8,400. The figures now separate from the lamp glow and the turn reads. The outer shoulder is still quite square. The two road levels at the junction limit where the paint can sit.
* Focused tests passed 208/208 in 19 files, including repeated cuts and translations on a four-influence pose, render contracts and byte comparisons with fresh track masks on both tiers over eight camera positions. Checking the matched route and E29. Next run the unprofiled windows alone.

### 120 · Matched route · 16:08 CET

Confirmed 232 pairs with identical camera marks, transforms, health, phase and visibility. Four additional L7 browser runs finished on the result screen at 9,433 with 100 health. Inspected both zooms in all four boards. Preserved the glow behind the bus, with a much darker crossing under the original wreck light and a connecting road now visible at the bend. The first E29 gate reported two lint errors. Moved existing distance policies from DistrictView into lodPolicy and used an explicit JSON attribute in the new test. Targeted lint passed. Retired the previous QA build and interim captures. Live frame tables will follow in the next report commit.

### 121 · The Zoo · 16:09 CET

Inspected the original night arrival, public lanes, six encounters and exit. The two HIGH baseline runs reached progression at 23,485. The live branch has a much shorter arrival wait than the early concept and the flamingo pond is deliberately red in the dialogue. Preserve those decisions. The references for parks, the corgi and zoo animals, infected animals and the dusk fight suggest three priorities. Bare dark paving gives no sense of being inside a visitor attraction. There is little separation between the six exhibition floors, especially the two primate areas. Some fights rely on a very bright strip or a few tiny white glints for contrast while the animals and nearby plants disappear into the ground. Try a brass and peacock blue tile walk with an inset animal emblem, six different habitat substrates with tracks and vegetation, then warm garden lights away from the centre of each fight. Preserve every telegraph, barrier, waypoint and existing pool boundary. Use only L8 view modules. No edit to the zoo rules or placement data.

### 120 · L7 frame and loading report · 16:14 CET

The ordinary, unprofiled, 120-frame corridor windows improved from 27.07 to 36.37 fps on WebGL2 HIGH, 26.67 to 39.35 on WebGPU HIGH. LOW rose from 36.37 to 54.14 and 37.50 to 57.15 respectively. HIGH still misses target here. The other four windows on all four configurations averaged 60–60.01 after the change, including the first wave that had dropped to 53–55. The 549 tests passed in 120 files on E29. The separate targeted lint rerun passed. Plan another full gate with L8. Cleared L7 captures after publishing all comparisons and frame windows. All four initial zoo runs reached progression at 23,485. Four new tests check every half metre of path support, non-overlap, all six inset footprints and plant heights at both tiers.

### 122 · Lantern walk study · 16:16 CET

Used a temporary game-camera survey to check materials at 13 actual bot locations before another full fight run. Compared against the original route and the park sheet with the illuminated marquee and creek. The tiled walk reads well in long corridors but three details hurt it. The repeated paw discs make the court look like a row of pickups, then repeat at the military bay. At the pond the isolated oval of sand reads like a shape in a diagram. In the primate house and zebra yard the fence shadows cut across the animals like straight black bars. Reduce to one entrance medallion and give the service pad its own apron paint, scatter wet stones and tufts across the mud island, and reduce the depth of the shadows on those two patches of earth only. The first shot also has too much yellow on the bordering lawn. Keep the warm pools smaller. These interim shots only check the environment. The full route will check actors, warnings and matching gameplay.

### 123–124 · The pond and gate panels · 16:21 CET

Compared the two 13-location material studies at the same camera positions. The visitor court now carries one medallion. Faded wheel treads, a hazard edge and concrete slabs distinguish the loading apron. Low rushes, pebbles and two flowering plants break the outline of the mud island. The zebra and gorilla enclosures receive 52% of the deep shadow so the dark bars still run across the ground without dividing each pen into stripes of black. Added a typed surface option shared with the existing L5/L7 ash control. The original L8 timings show one poor window. At the plaza HIGH averaged 44.44 and 47.68 fps, LOW 49.32 and 53.73. Other windows averaged at least 60.

The renderer was asking the same question about each gate for every rod in it on every frame. It now prepares matrices only for changed panels. Confirmed the precise 12-tick half scale, 24-tick disappearance, unchanged frame and full reset on the perimeter. All five focused tests passed. Next profile this part of the escort, verify both renderers, replay all encounters including the red lanes over the new water, and publish the comparisons.

### 125 · Flight paths and contrast · 16:24 CET

High-tier replays on both APIs arrived at 23,485. Compared the moving cast against the still survey and old district. The red dive lanes at 4,810 were less distinct on the brightest part of the bank, the lions had pale glare directly behind their heads at 6,810, and the amber light on the concrete apron made it hard to separate the fallen crew from the ground at 21,810. Dim the overhead work lights in those areas and cool the loading pad. The longer profiles confirm the steeper plaza cost is mostly actor routing. With CPU sampling enabled the 120-frame means were 12.06 ms simulation, 5.56 ms view and 4.81 ms submission. Kept all AI and movement untouched. The first typecheck flagged an additional caller of the L3 ash sweep. Moved its existing node into the same named option as L5/7. Typecheck passed again and 213 focused tests passed.

### 125 · Comparison in motion · 16:27 CET

Both HIGH replays reached progression at 23,485. Compared the two lighting passes at 4,810, 5,310, 6,810, 21,810 and 22,640, including both camera distances. The red lanes survive the highlighted west bank, both lion silhouettes separate from the stone behind them and the lit, cool concrete now distinguishes the loading pad from the amber edge lights. The stacked white combat glints and crowd overlap remain visible during paused fast-forward. Retain the comparison method for now and revisit the glints in the shared effects pass. L8 changes are view code only. Shared paving callers in L3, L5 and L7 retain their existing values. LOW replays, route pairing, live windows and the viewer check are next.

### 125 · L8 verification · 16:30 CET

All 384 before/after pairs matched tick, health, transform, visibility and phase. All four final replays reached progression at 23,485. Checked the full boards, both LOW lenses and the ending with the original 27 survivors. The comparison viewer passed 59 boards, ten chapters and 25 films including the new enclosure selector. All four opening samples held 60. Setup increased by 0.29–0.41 seconds. Removed the two material surveys and the brighter study. The first E30 test command hit its 240 s time limit during the replays. Lint passed with 118 warnings, and the L3 typecheck correction passed separately. A complete isolated rerun is queued after live timings. The next district is The Crossing.

### 126 · The Crossing · 16:32 CET

Looked at the original game openings on both cameras, the hatch stop at 5,947, the night drive requirements and the reference sheets for crossings, country roads, wrecks and lighting. Three problems stand out. The road reads as a pale unbroken ribbon around the headlights. There is little scale or sense of speed beside the vehicle. At the hatch stop, the railway seems to end immediately beside the asphalt. Start with the actual three authored polylines, retaining the asphalt's night lift and the gravel forks. Keep the lamp studs at 5.55 m, and leave the metal railheads and moving deck uncovered. Try a broken seal coat and rolled repairs, two distinct kinds of wheel ruts, gravel banks, extended track beds and roadside markers. Hold the full camera comparison until the L8 timing run and isolated validation finish. The immutable L8 QA build is available for that comparison.

### 125 · L8 timings and gate · 16:40 CET

The isolated E30 gate passed both TypeScript projects, ESLint (118 warnings, zero errors) and 554 tests in 121 files. Test time fell to 123 seconds when the replay browsers were closed. The 48 live windows show 60 at the opening and all four later encounters on both tiers and renderers. The visitor plaza averaged 45.28 and 54.96 fps HIGH (previously 44.44 and 47.68), 50.35 on both LOW (previously 49.32 and 53.73). WebGPU LOW lost 3.38 fps in this sample. Published all data and deleted superseded L8 captures. Worktree 2.6 GB.

### 126 · Follow the actual shortcut · 16:41 CET

The first pair of full HIGH routes ended at 10,571 with 65 health. The provisional harness incorrectly expected progression. The game reports result here, as at the night exit in L7. Corrected the expected phase and included three extra moments on the falling span. All five geometry tests passed, including the safety gap at the three railheads and finite verge geometry. Both TypeScript projects passed.

Three issues stood out in the original frames. The bot cuts across the green interior from 1,675 to 5,380, missing all the road detailing for a full minute. The hold area has a line of brown cubes for sandbags, and the passenger landing is on a plain stretch of asphalt beyond the far lip. Next try broad and fine pasture detail under the existing field markings, a shaped double stack on the bag anchors, and the same repaired tarmac on the far side. Keep the actual hole open and add variation to the water and silt of Hollow Creek.

### 127 · Light under the wheels · 16:47 CET

Checked the first pass against the original HIGH renditions. Three weaknesses to fix. Bright gravel competes with the roof hatch and the bloody footprints in the rail fight. The pool on the transfer point makes the closest white bands look almost emissive. On the final approach the camera picks up a noisy, nearly white rectangle. The apron and bridge brushes laid the same number of scratches over very different areas. Cut down the pale aggregate and amount of shoulder dust, cooled the grey slabs and reduced the light power by 18%. Scale wear by square metres. Replaced the stack placeholders with rounded double stacks, adding the raised canvas seam only on HIGH. The creek has clusters of stone and reeds, the asphalt resumes from 524 and the pasture uses five patches sharing a texture and one draw. All 221 focused tests in 21 files passed, including the new bank and grass checks. Recompare at 49, 2,790, 6,800, 8,850, 9,750, 9,830 and 10,220.

### 128 · Land the wheels and keep the deck down · 16:50 CET

The second pass matched all 312 pairs. All four replays finished at 10,571 with 65 health. The new verge and resurfacing make the vehicle feel much faster, but the lack of tyre contact becomes obvious at 2,790, the two even layers of round sacks read as barrels at 8,850, and the deck comes back at 10,220. Checked the mission clock. It resets startedAt at each change of scene after impact, leaving the renderer to rebuild the bridge and reattach the baggage rack in the middle of the survivors' exit. The old view even checked for a phase called crawl that no longer exists.

The third pass uses the interpolated chassis rotation and centre to move one soft undercarriage print with six contact patches. It fades with height and before reaching the deck. Altered the canvas sacks to three flatter staggered courses. The deck now follows the mission's approach and fall times until impact and stays down on all later stages. Added a phase-by-phase test with changing start times. No mission state was written. Recheck the end, full frames and frame times on this pass.

### 129 · The far bank · 16:56 CET

E31 passed both TypeScript projects, ESLint (zero errors, 118 warnings) and all 563 tests in 122 files. Saw all four replays finish at 10,571. Checked the additional shadow at 49, 732, 1,675 and 2,790, the altered sacks at 8,140 and 8,850 and the whole runout from 9,750 to 10,570. The deck stays down, the rack stays off the roof and the end framing now exposes the far bank for several more seconds.

The three weakest elements of that newly exposed view were the hard edge of the 60 m water print, the unbroken flat brown slope above it and the absence of a grass lip above the rocks. Extend the water to the original 180 m length, add stratified scree over the existing tapered banks, and break the rim with scrub outside the road. Tests cover the flat ends and clear central channel. Both tier replays are running. Review the end shot on both lenses before committing.

### 129 · Final drive · 16:57 CET

Both HIGH and LOW replays reached result with 65 health at 10,571. Compared 9,830, 10,220 and 10,570 against the last pass and the old district. The river now reaches the distant edge in both lenses and on both backends. The near lip retains the original broken structure. The original chase can clip the end of the sandbags. The unpainted centre pan is intentionally darker than the grass, with a straight border where the original terrain changes at z = −170. The effect clock stays paused between camera marks, so a streak or an impact flash can hang around in these stills. Both typechecks, targeted lint and 224 focused tests in 21 files passed after the bank work.

### 130 · The Cure · 16:58 CET

The Crossing's 39 fixed marks passed at two distances on four tier/backend combinations. The offline viewer passed 63 boards, ten chapters and 25 films. The L9 art is in 8439b8ee, and live measurements on that exact build are running alone. Discarded the three superseded route passes and their scratch builds.

For L10, reviewed E32, the actual route, the later farm and hangar changes, crossing traces, and the road, campsite, field, civic safe-zone and utility boards. The opening road loses the surface and lane language of the far bank at the chapter change. The archive's light khaki fields and green lawns have very little scale close to the camera. The finale needs a centre visible between the crowds. Try three world-space ground treatments, a base course under the existing street decals, an amber service lane for the evacuation crossings, paired lab workstations with task light and a marshalling yard painted around the actual platform and console. Keep both the sinkhole and the scripted panorama clear. Drive the capture survey from the existing 1,141 s seed-one bot timeline.

### 129 · L9 numbers · 17:02 CET

The four final 1440 × 900 runs gave the same opening fps as the district before the art pass. Both HIGH runs measured 58.54. LOW gave 58.54 on WebGL2 and 59.02 on WebGPU. The two HIGH loads moved from 3.89/3.70 to 4.03/3.98 seconds. Across 20 later windows, including the rail fight and collapse, every rate was 60–60.01. The old opening's largest interval of 133 ms is now 50.1 ms. The two-backend offline comparison passed 63 boards and all 25 films. Pruned all scratch L9 captures after extracting the final book and CSVs.

### 130 · L10 survey · 17:03 CET

The browser bot is now in the dispersal yard on both HIGH runs. Compared the first 59 marks against the safe-zone, power, campsite and combat studies. Three weak points in the existing chapter. The player runs past unbroken stretches of dark ground at 11,730, 13,080, 22,400 and 37,700. The lab floor has no visual relationship between the canister and the terminal at 32,610 or the entrance at 34,300. The charge and combat yard goes from a grey plane to almost uniform fog apart from the console at 56,980 and 66,420. Try the three treatments drafted above. The original encounter lighting still needs to show through each one. The base prints sit underneath the original geometry from crosswalks to oil spills. New tests cover all 49 road segments and the uninterrupted region seams, 226 focused tests and both typechecks passed.

### 131 · The alarm colour belongs to the fight · 17:06 CET

Reviewed the first L10 HIGH replay against the original. The road surface vanishes near the courier at 49, 6,890 and 42,000, the farm looks like decking at 10,600 and 13,080, and pale yard rings compete with the attack and objective indicators at 56,980 and 62,000. Measured the material ranks in the shipped GLBs. Asphalt is on depth layer 4, with dark skids starting on 6. Put the new coating on 5 so every camera distance sees it. Break up the long field rows, add clusters of dry grasses in the stubble, and trade the concentric rings for square maintenance bays in the corners. The lab floor reads well but the chips are oversized, so reduce those too.

### 131 · The Cure · 17:16 CET

All twelve L10 playthroughs across the original, first revision and final paintings ended in progression at tick 87,019 with 100 health. Inspected ground wear at 49, 6,890 and 42,000, the field against the previous study at 10,600–13,080, the canister and the hangar posts at 32,610 and 34,300, the yard at 56,980 and 62,000 and the final button at 66,420 and 67,720. The new surface is consistent through fog, the stubble interrupts the furrows and the red attack circle and yellow objective stand alone on the square panels. The dense street aggregate is still quite bright. The cut to the original cure panorama is deliberate.

Next measure live L10, then the shared effects. Three candidates after comparing the fight, gore and fire studies with the campaign shots. The thin four-point combat flash looks like a pickup sparkle. Tracing the calls shows the animal eye warning actually shares it. Pickup bursts use shape zero. Pools on the apron at 66,420 are separated from the smaller drops by a hard rim without much change in tone. The car bonnet has a solid orange oval under the existing plume, with five smoke meshes jumping half a metre in unison every 60 ticks. Check these against the fixed Scene Lab sequence including the other weathers before choosing changes.

### 131 · Final measurements · 17:21 CET

All 472 paired L10 views agreed on the recorded gameplay fields and the viewer opened all 67 boards, ten chapters and 25 films. The HIGH opening stayed at 59.51 fps and LOW at 60 on both renderers. All 48 later samples across both versions ran at 60–60.01. Loads rose 0.30–0.70 s. E32 passed both typechecks, lint with 118 warnings and zero errors, and 569 tests in 123 files. A separate 22 files passed 228 focused tests. Replaced the L10 opening and measurements, added the four route books, and pruned intermediate builds and captures. The tree is below 3 GB.

### 132 · The flash, the arc and the smoke · 17:25 CET

Reviewed two lenses at native size through the rifle, axe, car and barrel tests and one through each weather. Replaced the combat sparkle with a short, warm, seven-point burst and kept the old shape for the eye glint. Painted layered pool, spatter and drag shapes in the existing decal slots, with an amber alternative on the wounded trail and small clots. Built an eight-tongue fire and five separately rising puffs over the old bonnet. The crash confirms the 59 → 60 reset in the old column. The shape and edge tests pass.

The three weakest results were the square angle in the axe trail, the glaring yellow centre on every tongue and the absence of the tall smoke column. The ordinary campaign was still drawing flat quads across tip samples. Switched it to the interpolated L1c tip ribbon. Lowered the brightness and varied the flame heights. In the review build at frame 175, 46 puffs existed but hiding them gave a pixel-identical image. Forcing opaque colour revealed the geometry. The generated WebGL2 fragment shader assigned age and progress inside the street branch, leaving all ordinary puffs with an unset clock. Moved both values above the colour selection. The same 46 puffs now form a full column in WebGL2 and WebGPU. Ended the first revision capture after the complete HIGH WebGL2 study to make room for the shader diagnosis. The baseline continues through all four settings.

### 133 · Read the weather · 17:25 CET

The restored plume still has a hard round base and the pressure wave is a solid gold band. Break up both using coherent shading and retain the authored maximum radius. On the weather board rain falls as parallel vertical streaks and snow and ash look like the same round confetti. Try tapered drops aligned with the current wind and eased lateral drift with a separate silhouette for tumbling cinders. Preserve lightning, weather strength, particle count, footprint masks and the original time of day.

### 134 · Contact, recovery and air · 17:34 CET

All 656 before/after pairs reported equal scene, lens, frame, tick, tier, backend and no render errors. Checked LOW against HIGH. The broken dust front now separates from the hotter lobes at 23. The dark plume rises past the top of the frame at 180 and still draws at 440. At 36 and 112 the moving bonnet fire reads against the red body. Rain has mixed lengths and leans with the wind, snow floats at different speeds, and ash turns on edge. The cold face of a soot lobe can still look faceted. Around the wagon, the smaller grey bursts show as a dotted line for a few frames. The gate with smoke hidden at frame 180 passes both cameras, both renderers and both quality settings.

The tabletop effects fixture uses the older isolated courier. At the event frame she was holding the axe over her head. Checked that setup and both campaign costumes at every frame from input to recovery. The legacy fixture's tip was at (−1.31, 1.63, 0.37) at tick 16. The campaign axe swung down onto the target at (−0.13, 0.47, 0.02), and the bat reached (−0.23, 0.81, −0.14) at tick 15. Both first hit events match the active tick. The two campaign outfits already used the feathered swing, now also enabled for the reference rig. No change to the authored swing clock.

E15 passed both typechecks, lint with 118 warnings and zero errors, and 574 tests in 124 files. The viewer passed 72 boards, ten chapters and 25 films before adding the separate contact study. Next compare the L4 breach, L7 corridor and L8 plaza in the unpaused game. The stressed original L7 runs remain well below 60. Investigate the expensive refreshes of ash prints without changing where the simulation puts them.

### 135 · The cost of the corridor · 17:40 CET

The first campaign windows are running separately from other browsers. A synthetic test with 1,024 shoe and paw prints took 3.13 ms median and 7.06 ms at the slow end at 1024², versus 0.46 and 0.97 ms at 256². An early rejection of off-sole taps and a branch at zero alpha increased the HIGH median to 4.65 ms twice. Restored the original calculation. A separate prototype runs the original calculation on a worker once a HIGH view reaches 192 tracks. The old mask stays at its own coordinates until the next complete one is ready. Low tiers and small workloads keep the original synchronous path. Byte-for-byte checks through panning, fading, rapid changes, disposal and worker failure passed. Compare in the actual L7 route before adopting. Added the four contact rows and pruned the prior effects captures.

### 135 · Readability in the crowd · 17:46 CET

Looked at matched 1440 × 900 views in the running campaign. L4 has the readable red splash on a light plaza from the combat concept. At the L7 barricade, orange light and moving haze surround the fight. The courier’s white rim, turquoise pack and the corgi still separate from the horde. L8 is a control with a line of evacuees and little direct effect work. The queue stays on the bright side of the footpath and the heroine is clear of it. Three weaknesses in this review were missing visual context for the timing data, an unrelated civilian caption on the effects sheets, and a flat list of more than seventy boards that put L7 below L10. Added a comparison with the actual frame samples, subject groups and individual captions. The address can open a specific scene, lens and quality or a particular action reel. Recheck all boards and films after both renderers finish. Cleared old opening captures and ignored thumbnails.

### 136 · Repeat the comparison · 17:52 CET

Finished all 24 pre-worker samples. At HIGH the revised effects ran at 51.43/54.97 fps in L4, 29.88/29.39 fps in L7 and 44.72/44.44 fps in L8 (WebGL2/WebGPU). LOW ranged from 41.14 to 60. These launches start at the selected mark after bot steps and include a 0.35 second particle advance. The older district studies step through several marks in one launch. Other jobs are using the CPU. Verified the complete offline viewer on desktop and at 390 px, including all 74 sheets, ten chapters, 25 reels and the three address formats. All films have the expected frame rate.

The first HIGH worker raised L7 to 32.58/30.64 from 29.88/29.39. Ran it again before the synchronous path and got 32.29/32.73 versus 30.90/30.64. The three remaining costs are copying the full list even for a few new tracks, rebuilding the lookup map and uploading the texture on the render thread. Try sending only new prints, retaining the shared section on the worker. Keep the upload on the render thread so the mask and centre move together.

### 137 · Send only the new tracks · 17:55 CET

HIGH now sends only the new records after the last common print. It keeps stable identities for the retained stamps and falls back to the full window when a record changes. This removes the lookup map and the dependence on unique entity and tick keys. All 237 focused tests passed in 24 files. The mask and its row list match the synchronous output byte for byte as the camera pans and records expire.

At tick 7,040 WebGL2 HIGH measured 31.30 fps (31.95 ms per frame) and WebGPU HIGH 31.72 (31.53 ms). The change reduces copies. The timings overlap those of the first worker, so there is no clear extra speedup from the smaller messages. The biggest pause on WebGPU was 83.4 ms. This misses the target in the densest fight. Same as in the earlier profiles, simulation time in the crowded L7 and L8 windows leaves little time for drawing the scene. The gameplay and simulation boundary is intact.

Both new L7 HIGH runs reached the result at 9,433 with 100 health. Matched position and health against the earlier district study at 29 marks per API. Checked the game camera at both distances, from Northgate across the craters and through the bus exit. The three persistent weaknesses are the dense overlap at the courier, brief strings of flash stars during boarding and the long frame in the corridor. The white edge still keeps the courier visible, the flash stays inside the original duration, and the worker gains a little time under load. Repeated the viewer walk through 74 boards, ten chapters and 25 films after replacing the performance sheet. Both typechecks and lint passed, with 118 warnings and zero errors. Waiting on the full default suite.

### 138 · One page for the owner · 17:57 CET

Assembled a small ten-chapter before/after sheet from the committed game views. Found three weak comparisons in the first export. The L1 crop inherited the caption’s central gravity and cut out a different renderer label. The original L5 street sample showed little of the cutaway set. The flare and smoke in the L7 crater made the structural changes hard to see. Explicitly cropped from the top left, selected the lit cellar and Northgate, and compared the revised sheet against the route boards. L1 shows the two courier and dog models at 1.5×. The other nine pairs are the respective district studies with matching cast and default camera. The latest viewer check passed 75 boards, ten chapters and 25 films with deep links and the narrow viewport. Rebuilt the figure index from the 258 glTFs without changes. The report link audit found no missing local files. Removed temporary builds, raw campaign images and viewer screenshots.

### 138 · Verification · 17:58 CET

The E28 receipt records successful typecheck (26.5 s), lint (69.7 s, 118 warnings, zero errors) and 578 default tests in 125 files (178.3 s). The worktree is 2.6 GB. No preview servers or browsers remain. Next review the long L7 frame in isolation, the L8 plaza and overlapping silhouettes in the densest crowd. Keep the approved district layouts and gameplay intact.

#### Needs gameplay hook

No new hook was required for these changes. Camera work, pose sampling, lights, effects and footprint scheduling remain in the renderer. The sim-side cost in the busiest frames requires separate profiling by the gameplay owner if the target must hold through those encounters.

### 139 · Crowd review · 13 Dec, 18:13 CET

Reviewed all 38 original boards again against the notes in §61. For this pass the resident board matters most for cheek and hat fit, the two infected boards for legible cool skin against warm clothing, and the combat mockup for how few pixels convey a turn. Left the approved scenery alone. Three failures in the old portraits were yellow side flaps through a blue cap, a lens rim hanging off the nose under what looked like a bowl, and a turned face that still read as living in shadow. The apparent helmet on the pink-shirt variant was replacement hair. The original model excludes hats.

### 140 · Assignment audit

The six-choice hash and original atlas files are unchanged since 2ed16e34. I inspected the skin masks for all 27 campaign residents and compared them to the replacement GLB colour roles. Seventeen original bodies permit a dye and ten have fixed paint. The first remake exposed 26 to dye and only kept Okafor fixed (#895134). Restored the ten fixed colours from the original LOD0 skin-mask means across all three meshes. The six other palette slots and the assignment function stay exactly as authored. [All 81 model rows](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tones.csv) include the mask counts, paint means and fitted vertex counts.

I enumerated every 24-bit look key. These are counts of assignments across equally weighted bodies, independent of how often the game actually spawns a role. Fixed paint is grouped with its nearest sRGB swatch for this table only. Each row for the full cast totals 452,984,832. The three LODs give identical counts per LOD.

| Sample | #edb18d | #d69a78 | #bd815f | #9c684f | #78513f | #593e34 |
|---|---:|---:|---:|---:|---:|---:|
| One dyeable body | 2795023 | 2796100 | 2798329 | 2794998 | 2795706 | 2797060 |
| Original LOD0, 1, 2 each | 114624255 | 81088132 | 81126025 | 47514966 | 81081434 | 47550020 |
| bf5d629c LOD0, 1, 2 each | 72670598 | 72698600 | 72756554 | 72669948 | 89465572 | 72723560 |
| Restored LOD0, 1, 2 each | 114624255 | 81088132 | 81126025 | 47514966 | 81081434 | 47550020 |

Exact paint for Dale #e5ae81, Rosa #f69978, Mr Okafor #744a36, Mia #f7a789, Sam #f0b185, Marcus #f7b392, firefighter #6d5850, lab tech A #b5937e, lab tech B #ad8979 and lab guard #9d8072. Both player models retain their authored appearances.

### 141 · Fit and pallor

Replaced the shared accessories on campaign heads with six fitted crowns and six hairstyles. Tucked covered hair inside the skull and marked the six pairs of spectacles in the Blender source so the temples can follow the cheek. The first inspection showed three further weaknesses. Short hair silhouettes were too similar, locks resembled beads and cap trim disappeared in shadow. Swept the locks towards the temples, varied crown volume and lightened the fabric edge.

Native street infected now map the old six #afb89a #a4ad8e #919c7f #889276 #7a886d #6c7b63 to #aaceb6 #a9cdb5 #a7cbb4 #a6cbb3 #a4cab3 #a3c9b2 before local sculpt shading. Their assignment counts per dyeable model and LOD are the same six counts as one living body above. People who turn use a narrow grey-green luminance range on both fixed and dyeable skin, retaining wounds and lit eyes. The timing still comes from the existing decay value.

### 142 · Two renderer inspection

The first WebGPU studio run exceeded the vertex-buffer limit. Interleaved the instance columns like the game batch and recaptured. Checking the full catalogue, including seated and turned profiles and six living and turned swatches, against the old version at 1.5× scale. Next verify actual game lighting, add regression coverage and investigate the driving camera.

### 143–144 · Campaign heads in motion · 18:19 CET

Three weaknesses in the first contact sheet were ten-sided distant hat rims, the dye check hidden by the baseball cap and overlapping rows cropped at the wrong gravity. Increased the hat contours to 22 sides near and 14 far, allowed the distant batch to use its own hat, and moved the dye check to an uncovered face. Set an explicit crop origin on every image. Re-exported the paramedic’s glasses as well. [Portrait comparison](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/faces.jpg) and [game camera in action](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/face-game.jpg).

Reviewed the 267 allowed head combinations across 27 bodies by LOD, including the bare option and explicitly supplied accessories. The 801 fittings per API used the seated pose, the turn except on the child, profile, six dyes and 1.5× pixel scale. The full game material was checked in a twelve-person Scene Lab lineup at ticks 0, 14 and 30 with both zooms, both qualities and both backends. All 24 game frames on the new build were free of renderer errors. The 135 focused checks passed. Updated the glTF inventory. Triangle counts for the bodies are unchanged. The inspection studio uses a diffuse proxy for lighting, so judge the colour from the second board.

Three additional concerns for the next pass are warm skin on two heavy infected, rusty paint on two Alphas, and insufficient sight distance at the first road fork. The twelve ordinary native infected take the six palette swatches. The eighteen other human infected have fixed authored paint. Check that group separately, then test a lower driver’s camera on the actual campaign route.

### 145 · Fixed infected paint · 18:23 CET

The brute and butcher had warm hands, two Alphas still had brown arms, and the exposed skin of the three giant forms merged into their coloured shoulder plates. Repainted the exposed skin on these seven Blender figures and kept the red, gold and violet identity in the masks, growths and costumes. Rebuilt 21 glTFs. [Tick 16 at both camera distances](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/pallor.jpg). Checked steps 0 and 16 of the three groups on WebGL2 HIGH and WebGPU LOW in the production QA build. These checks cover 13 heavy or elite designs.

All three LODs have the same fixed assignment for each human infected. The other twelve native street variants use the six infected slots reported in §141. Glove colours are independent.

| Fixed infected | Before | Now |
|---|---|---|
| firefighter, hazmat, riot-cop, armored-football | #9cae80 | #9cae80 |
| construction-worker | #a2ac81 | #a2ac81 |
| nurse | #a2b896 | #a2b896 |
| bloated | #99a76e | #99a76e |
| crawler | #a4a976 | #a4a976 |
| screamer | #bcc48d | #bcc48d |
| butcher | #b1a280 | #acc69a |
| brute | #9c897a | #96b79e |
| alpha | #9b877c | #91b89e |
| alpha-fire | #927867 | #98b899 |
| alpha-worker | #97a170 | #97a170 |
| alpha-hoodie | #82a385 | #82a385 |
| alpha-suit | #8d9996 | #8d9996 |
| mega-alpha | #933d4c | #83a59c |
| mega-alpha-ember | #a74030 | #acbc90 |
| mega-alpha-ashen | #706484 | #89a6a6 |

### 146 · Driver camera, first test

The road test at the old 1,600 m survey range drew 6,087,917 triangles at tick 49. The APC hid the opening subtitle, the pavement ended in hard cuts and the lens returned to the overhead shot on a guiding pull. Testing a separate display range, a deeper chase position and atmospheric perspective. The spawn camera keeps the original projection. The comparison bot reached the result at tick 10,571 with 65 health. The first UI test used compact QA mode, which omits the vehicle HUD, so the control test now requests the full UI.

### 147–149 · Looking down the road · 18:32 CET

The second chase pass cut six million opening triangles to about 300,000 using a separate 100 m draw range with blue distance fog. The next three issues were an empty sky, no sense of the vehicle around the driver and a view button directly under the objective arrow. Painted a seamless night cylinder with stars, moon and ridges. Added the armoured windshield, catches, wipers, instruments, live compass and warning lights. Moved the button aside and checked V, click and tap. The fog blends out before the road reaches the cylinder.

### 150–152 · Cab, chase and overhead

The first production run reached 10,571 with 65 health, but the cab persisted during the bridge crash in compact QA. The HUD stops updating there. Moved the instrument layer to the camera’s level view and checked the collapse again. The portrait HUD lost the camera switch behind the dog panel and the touch subtitles covered the instruments. The compact driving layout now separates those controls. The wheel/pinch projection now resamples on instant zoom as well as running ticks. Fixed the headwear lint failure by separating hair, cap and wide brim construction.

The first touch check stepped the simulation before Chrome delivered the second drag. Waited for the visible stick's actual displacement and repeated on both phone orientations. The WebGL2 keyboard route turned −0.317 radians in the first 31 steering ticks, mouse-only WebGPU −0.266 and touch −0.187 on each API. All four drove forward, turned right and cycled through the three views. These are real input events in a paused, stepped browser, separate from the completion bot. [Control strip](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/driver-controls.jpg) and [paired road frames](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/driver.jpg).

Both HIGH bot runs matched the earlier position and health at every one of 39 marks including the automatic return to overhead during the hold and crash. 156 focused tests passed. LOW replays and performance windows running. Next check a tracking camera along the L6 evacuation, where the threats enter from both ahead and behind the moving group.

#### Needs gameplay hook

None. InputSystem already emits vehicle-relative controls. Only pointer rays pointing at sky or beyond 65 m get a distant steering point while either low driving camera is active. The director camera keeps the original FOV, position and zoom.

### 152 · Crossing results

The two LOW replays also matched all 39 poses and health readings. Across five live windows per mode the previous and current cameras both delivered about 60 fps, with current p95 at 16.7–16.8 ms. [Window measurements](../astra-cast/driver-timings.csv). These are warm level starts. The 60 Hz cap hides any render headroom above 60.

### 153–154 · Lakeshore as a lateral tracking shot

A first-person field of view would hide the escort and the pursuers when facing the exit. Tried a low rail-side view that shows both approaches and frames the running poses in profile. The three weakest reads in the first comparison were the dog floating above heads, route signs suspended in a black void and no clear footway between bed and wall. At tick 7,821 the dog and courier were 1.48 m apart in depth on two different ground heights. Increased the elevation of the shot, raised the framing target to torso level and brought the camera in 11%. Backed each wayfinding panel with ventilated enamel, a visor, fasteners and amber emergency light.

The next comparison still lost the difference in height across the rails. Dark borders ran together and the paving repeated without showing where the group could stand. Gave the two sides distinct tactile edges and slotted grating. The ride into the tunnel and back out blends with distance in both directions. The shelter and station exit keep their original angles.

### 155–156 · Subway controls and second pass

The stepped route passed in all four modes. Typecheck caught a clash between the lens method and the optional frame callback on a level view. Renamed it to composeLens on both cameras, rebuilt and repeated all four L6 runs. Every one reached the result at tick 11,652 with 100 health and matched the original position and health at 32 marks. [Side by side](../astra-cast/subway.jpg) · [Live windows](../astra-cast/subway-timings.csv). At 1.5× some bodies overlap in the crush and a line of flash stars can compete with the action. Next check real input events separately, the two image sets across APIs and the complete validation receipt.

#### Needs gameplay hook

None. The screen-space stick and keyboard direction use the current display azimuth during the camera swing. Mouse picking still uses the ground ray. The gameplay camera and level data retain their prior values.

### 157 · Opening population

Three weaknesses in the first census were equal weighting of every body, nearly identical samples for adjacent seeds and no distinction between a distant chapter with no bystanders and a crowded town. [The opening counts](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/population.csv) use the actual living resident identities just after level assembly, before play. The comparison applies the original mask policy, the earlier remake and the restored paint to each identical appearance key. All three LODs agree for every model. No spawn rules were changed.

| 2,574 living assignments per LOD | #edb18d | #d69a78 | #bd815f | #9c684f | #78513f | #593e34 |
|---|---:|---:|---:|---:|---:|---:|
| Original | 447 | 468 | 374 | 350 | 425 | 510 |
| bf5d629c | 396 | 458 | 392 | 364 | 417 | 547 |
| Restored | 447 | 468 | 374 | 350 | 425 | 510 |

The sample covers seeds 1, 2, 3, 256, 65,536 and 16,777,216 across the ten chapter starts. The first three seeds alone yielded 203 / 229 / 208 / 139 / 167 / 341 original assignments. Adjacent seeds can permute the same set of look keys because the seed and ordinal are combined with XOR. The second trio changes a different byte each time. This is a count of instantiated living models from the audited cast, including people outside the viewport. L10 has zero such models at start. The counts do not estimate the number of people the player notices on screen. Seed 1 in L1 still has 17 of 58 in the sixth bucket, as the original did.

### 158 · Playable camera checks · 18:47 CET

Replayed the earlier build to fill in baseline images for every API and quality. The first report only had timing records in three modes, its viewer exposed the old district comparisons first and its route check compared every mode against a single baseline. Added paired views at 1× and 1.5× to the last entry in the L6 and L9 moment menus and require matching positions, health, result and zero renderer errors against each individual baseline. The four L6 comparisons passed. Both L9 HIGH runs matched again. The two LOW runs, the picker, viewer and full test receipt are next.

The keyboard, both touch orientations and mouse tests passed again on the rebuilt game. In 63 ticks, D advanced 4.60 m along the rails, landscape touch 4.67 m and portrait touch 4.52 m. Each stayed at z = 15. Mouse aim changed yaw to 0.461 radians while moving down the same line. The four L9 runs all accelerated and turned before cycling through the three views. 261 focused checks passed across 29 files.

### 159–160 · Change of brief

The earlier two L9 LOW runs finished. The second touch check initially used body yaw to infer touch aim. The recorded input showed an independent diagonal aim while the body ran along the rails. The product owner has since specified a first-person subway. Parked the unfinished rail camera experiment and its review tools locally. Those frames describe the experiment, not the current branch. No chapter completion claimed.

### 161 · Station 3, baseline · 18:52 CET

First verified the cast work. Sections 140–145 cover the original masks, all 81 LOD assignments, grey-green conversion, seven repainted infected and 801 head fittings per API. Section 157 adds the actual chapter starts. The full game still uses the fitted cast. No new population rule is needed.

Now working on L2 alone. Reviewed the four district boards again. The station image gets its depth from warm bays behind a red cornice, deep wet reflections under the truck and uneven clusters of equipment. The helmet, paired reflective bands and breathing pack carry the crew at small size. The fire image has a hot lower edge under a dark plume. The shop reads from a rhythm of stalls, refrigerated cases, tiny labels and open wire carts.

Three weaknesses in the first route sheet. The sign and engine are cropped and the lockers disappear in deep blue bays. The market rescue takes place on a mostly empty beige square. The ride, escape and crossing have interchangeable blue-grey roads with no sign of the fire. Redo the shot and station first, build a market around the existing moving doors and add a fire front visible along the escape.

### 162 · Apron review

Added the reserve pumper, hose rounds, brick returns, lamp bars, lockers and jointed wet concrete. The first shot was stronger at 1.5× but cropped the moving engine at 1×. The lamps looked dead, and the foreground blossom occupied more space than the entire running crew. Shifted the aim across the forecourt, raised the camera slightly and started a warm light pass. Kept the compass fixed and the director on the previous pose. Seed 1 reached progression at tick 11,188 with 99.068 health in the first WebGL2 HIGH replay.

#### Needs gameplay hook

None. All new art is attached to L2 views. The composition uses the display lens. The paving, reserve vehicle, shop dressing and distant fire effects are visual and do not add obstacles or damage.

### 163–165 · Market, fire and camera alignment

The second apron frame holds both vehicles, the lettering and the start positions. The market still had too much empty paving, the rear of the shop looked vacant and the long roads barely showed the fire. Built peaked striped canvas stalls, open produce bins, spilled fruit, loaded cooling shelves and wire trolleys. The new stall sits between the cycle stands and the shop across the way. The WebGPU replay kept the door and crossing schedule.

The first burning street test showed a patch of orange pavement with nothing burning above it. A scene probe at 2,328 found smoke below the pavement. The source tuples are east, south, height, width. The view had read south as height. Corrected the order and added warm work light reflected from the station equipment. Next check fire and smoke silhouettes at the road corners and at the narrow lanes.

### 166–167 · Engine 3 and the river approach

Correct placement alone left three weaknesses. The smoke resembled identical rings and covered the truck at 2,988. The engine's broad red tail and grey shutter looked vacant. The final crossing looked like another neighborhood barricade. Baked a new cloud from lit depth and density, varied the tilt and reduced foreground plumes along the sightline. Added folded hose, a pump panel, rails, mirrors and a striped back step on the same transform as the existing engine. The first stripes faced into the tailboard. Reversed the faces and added an overhead evacuation gantry with lit chevrons, rescue beacons, spill from the police light bars and banks of canvas bags. Next inspect the narrow cut-throughs and find a better way to ground the truck.

## 168–172 · 13 Dec, restructuring checkpoint

Stopped the scenery work at the new brief. The unfinished L2 prototype is shelved as local source and a patch outside Git. The comparison build is the unchanged QA art from before that prototype. Headless Metal HIGH at 1440 × 900, seed 1, delivered the L1 result at 6,919 (62.6247 HP) and L2 progression at 11,188 (99.068 HP). The first runner expected progression on both and failed its assertion after saving the L1 result. The revised comparison runner expects the actual end states.

Reviewed the binding guidelines and independent review. The three largest risks are carrying two different render paths, putting story coordinates in foot placement, and letting a camera change targeting. Removed the alternate URL, picker, title and presentation paths. The regular L1 package now owns the arrival composition, gesture staging, wardrobe data and its planted beds. The morning grade is in timeOfDay. The regular HUD owns the moving surface under its pins. L1 supplies the entrance cross-section as district presentation data to the ground sampler. No district layout, collision or sim edits.

The first guard run found stale single-caller declarations and undeclared typed fields. Mapped the actual owners and removed obsolete declarations. The two affected suites then passed (9 tests). A simultaneous typecheck raced the architecture suite's temporary fixtures and failed on vanished files. Serial typecheck passed. Replacing the obsolete alternate-camera tests with the shared display vs tick matrix contract. Next work covers the driving input, asset pipeline, remaining placement of level modules and paired captures. No approval marker.

## 173–174 · Driver input

Removed both self-id checks in the crossing view and restored the original shared ray projection. Sky points now miss the road. Projection of the same three road points through the cab, overhead and chase lenses recovers their coordinates to six places. The input system handles the rebindable cycleCamera action before it can change the pointer scheme. The touch button dispatches the same camera callback. An old map with V assigned elsewhere keeps that assignment. Typecheck and changed-file ESLint passed. Twelve focused tests passed, including matrix isolation, camera release and binding migration. The local strict campaign fingerprint gate is still running. Next comes figure registration and offline crowd preparation.

## 175–183 · Figure sources and delivery limits

Strict local simulation fingerprints matched on all 60 comparisons. Both L9 tiers reached completion at the same sampled tick (10,560). L8 has a tick-budget baseline, so matching it is not evidence that the zoo finishes.

Moved the 86 Blender entry points into asset folders and registered sources, dimensions, joints, sockets and all delivery paths. Moved construction code to the Blender and asset tools. Reused the crowd Meshopt packer and added reduction by connected piece for jointed, painted meshes. Three failures worth keeping in mind were missing paws with whole-mesh simplification, shortened extremities with area sorting alone and excessive bytes on small meshes with a fixed triangle floor. Kept witnesses for each axis and joint, applied the stricter character limits and made staged builds and packing share the byte retry logic.

All 258 selected assets validated. Maximum LOD1 triangles 14.50%, LOD2 4.40%, LOD1 bytes 24.93%. Counts in ../astra-cast/packed.csv. Typecheck passed. ESLint had no errors and four existing long-function warnings in the asset tools. This is the source and delivery step. Next switch the runtime, rebuild the crowd deliveries, remove every private file and inspect the resulting figures at game scale.

## 184–189 · One registry, one crowd bake

The registry owns the Meshopt prototypes, and each animated actor gets independent paint, skeleton and outfit draw ranges. The shared infected bake now processes the painted costume on the original clip palette including cut caps. Rebuilt 291 hashed deliveries, including all three infected dog coats, and removed the separate geometry converter and 258 private downloads. Restored source fallback via the same preparation functions. The old pose rigs still report dimension fallback on six base models during baking. No new painted model fell back. Full assets validation passed (1,842 rows).

The original seated-actor test double had no skin loader. Replaced it with a real registry backed by local bytes and kept the scale and seat assertions. Removed the private-loader tests along with the retired code and retained shared contact, animation, gear and skinned bounds contracts. All 52 focused render checks passed. Typecheck passed. ESLint reported no errors and six file-size warnings.

Compared the [paired camera frames](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/restructure.jpg) to d734c320. L1 reached result at 6,919 (62.6247 HP) and L2 reached progression twice at 11,188 (99.068 HP) on WebGL2 HIGH. Three things to watch are accessory detail at reduced LOD, the newly shared road and lawn shading in L2, and the still very sparse market. The original L1 lens, staging and atmosphere are intact. The global look decision brings the same surface treatment to both chapters, visible in the L2 pairs. This is not a scenery acceptance pass. Next move shared modules to their owners, localise staging and reduce duplicate paths.

## 190 · Module ownership

Dedicated move of the former district folder. Moved all figure construction that only the Blender blueprints use to tools/assets/figures. The cast shares character animation and the existing rig. Local frontage, accident, clinic, postal, shop and garden staging live with L1. Return-home choreography is in the finale package. Split shared sign canvas operations from local artwork. Fixed a HUD regression discovered in the QA build logs. The portrait and stamp files needed to follow the stylesheet. The first path rewrite stopped after moving the source files because an unrelated string denoted the working directory. Checked the remaining imports explicitly. The level lint rule also treats a standalone left-side bone suffix as a constructed level. Changed the returning actors to select complete joint keys. Typecheck passed, and ESLint on the move found no further errors. Blueprint smoke test passed for courier, corgi and a civilian. Next remove the remaining district assumptions from shared helpers and fold contact, foliage and sign paths into their owners.

## 191–192 · Station 3 skin exposure P1

The earlier assignment census agreed with itself but used the wrong input. I treated every texel in the fixed atlas mask as a face sample. That gave the firefighter #6d5850 and three lab workers similarly muted colours. Their original Blender face sculpts all specify skinWarm (#f2a77f). Reinstated that palette token across all twelve bakes and the matching seated meshes. The six named residents retain their existing paint. The other seventeen bodies use the original dye selection. Added the courier's soft directional fill to exposed living skin through the existing palette graph. It fades with infection and underground blackout. The mask excludes hair, gloves, clothing and eyes. Converted the long list of shader arguments to named masks.

[Matched frames](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/face-light.jpg) at 1600 × 1000, seed 1, zoom 1.5. A local QA shader marked visible head skin in a second render (crowd head joint and either skin tag, courier upper skin swatches). Read the matching normal frame pixels, linearized sRGB and averaged Rec.709 Y per person, then equally across people. The courier swatch and proximity grouping are approximate. Counted at least eight pixels and skipped hidden faces. Recorded comparable observations, not a census of every face on screen.

| Frame | Crowd faces | Crowd Y before → after, HIGH WebGL2 | Heroine Y before → after | LOW WebGPU after, crowd / heroine |
|---|---:|---|---|---|
| L1 3 | 7 | .1233 → .1255 | .3110 → .3110 | .1436 / .2994 |
| L1 3000 | 1 | .1070 → .1981 | .4396 → .4396 | .1230 / .3698 |
| L2 49 | 9 | .0373 → .1217 | .1948 → .1948 | .1284 / .1411 |
| L2 480 | 9 | .0461 → .1347 | .1589 → .1589 | .1423 / .1223 |
| L2 1344 | 10 | .0468 → .1218 | .1771 → .1771 | .1292 / .1340 |

At tick 49 the six firefighters went from .0306 to .1531 and the three visible bench faces from .0508 to .0588. Relative to base swatch Y the crew now averages .319 and the heroine .335. The seated actors actually draw from the last three swatches for this seed. Global grade changes would have affected the heroine and pavement too.

Corrected census in [tones.csv](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/tones.csv) and [population.csv](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/population.csv). In order #edb18d / #d69a78 / #bd815f / #9c684f / #78513f / #593e34, the 59 starting L2 people in seed 1 had been counted as 5/11/10/7/12/14 using atlas means. Original face materials and the corrected remake both give 11/11/10/7/6/14. For L2 across six seeds both give 85/62/47/49/46/65. All chapters together give 489/462/374/350/389/510 on the original and corrected versions versus 396/458/392/364/417/547 in the initial remake. Every LOD independently gives 181733119/64310916/47571593/47514966/64304218/47550020 over all 27 × 2²⁴ assignments. These replace the old fixed-mask figures. No change to spawn selection or weighting.

Three weak spots found in the review were the uniform face paint, crushed shadow under headwear and the apparent rider outside the door. The first two are addressed. The third is next. Both capture runs reported zero render errors. Typecheck and changed-file ESLint passed.

## 193–195 · Seated silhouettes P1

Reproduced the reported fire-engine defect. Moving the centre seat would not fix it. The assembled cab puts the courier's hip at (2.529, 1.573, 0) in the vehicle view. Her seven-person ride copy occupied x 2.258–2.860, y 1.323–2.228, z −0.206–0.206 before and after the fix. SceneReveal deliberately forced the on-foot foreground depth slice when seated, and VehicleOccupant opted into it. Removed both connections. Seated skin and gear now use the same depth and living stencil as fellow passengers. Checked the turn, straight and disembarkation at 1.5× HIGH and LOW. The centre rider is naturally obscured behind the nearer crew and closed door.

Three remaining problems found in fleet review were hair at the sedan roof, arms at the coach glass, and a load failure in the isolated vehicle scene. Refit the two sedan driver scales in the vehicle view data. Crown heights fell from 1.656 to 1.499 m and 1.673 to 1.608 m. The normal sedan roof starts at 1.522 m. Driver hand gaps measured 7.6 mm and under 1 mm respectively on HIGH. Shared the coach seat offsets between the moving and checkpoint buses and drew the window seats 8 cm inward. The failing lab preloads the entire cast. Both primate rigs have a biped skeleton but need their own animation. Select procedural reach with the same species check as the baked poses. All eight driver models now loaded at HIGH and LOW. Focused seat and foreground checks passed (3), as did changed-file ESLint and typecheck.

The first capture helper lost a scratch vector during editing. Corrected it before sampling posed bounds. The isolated L7 departure fixture stopped at encounter setup outside its district crop. Switching to the live L7 route for the departure. Next add the fleet sheet and finish consolidating the figure, foliage and sign paths.

## 196 · Fleet verification

[WebGL2 fleet sheet](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/seats.jpg), 1.5× HIGH and LOW. Paused bot frames for the engine, APC, checkpoint and departure, the convoy fixture at 510, the player-controlled bike fork after tick 1140 and the finale motorbike at 36,800–45,100. Used the driven-vehicle Scene Lab fixture for each of the eight driver positions. The L3 bot passes the parked coaches late in the level, so I recaptured at 11,240 after the first frames only showed the defence. The L7 live route got to 8,910 on both tiers. In local space the largest absolute lateral extent among measured skinned passengers was 1.139 m in the checkpoint buses (12 copies), 1.139 / 1.126 m in the convoy (24) and 1.095 / 1.082 m on departure (16). Inner glass starts at 1.165 m. The APC's carried companion is inside the closed troop bay by design. L10 reported a pre-existing placeholder for decay.downed-power-line. All sampled frames reported zero render errors.

## 197–199 · Figure ownership

Removed the old second gear GLB, redundant seated texture handling and the empty group list. Seated and standing survivors use the same five index ranges in their registered skin. CharacterView gets head accessories, the story prop and the rigid QA character through the registry's manifest and node checks. Attachments need independent resources because the rig remaps and disposes them. Updated the fitting viewer and shared skin test. The first render run exposed a mock expecting two fixed argument positions after the mask cleanup, and a second run caught the same assumption repeated later. The mock now checks both named channels and that the headwear path runs. All 52 shared render checks passed, as did typecheck and ESLint on these changes. Next consolidate ground cover, parked contacts and district signs.

## 200 · District ownership and paired renders

Merged parked wheel contacts into ContactShadows. Foliage owns the solid planting instances and their culling. DistrictSigns now packs enamel street lettering with building signs in one mesh and atlas, with the placement scale, yaw and visibility of the signpost. Local street names and ground-cover areas come from L1 district art. Cellar, stair and paving parts use level-supplied origins, names and decoration seeds. Removed the obsolete single-user hideAsset declaration. Binding the whole foliage helper through a pass-through method exceeded the size cap. Used the existing district-owned instance directly. The changed sources passed ESLint and both architecture projects passed 109/109.

Rebuilt [paired HIGH views](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/restructure.jpg) against d734c320. Matched tick, phase, HP, position and render error count on all 8 L1 and 19 L2 stops. Ended at 6,919 and 11,188 as before. Checked the first intersection, counter and Annex close up. Weakest areas remain the empty secondary market frontage, a fire engine that looks flat across its side and the lack of a burning skyline. Preserved these for the dedicated art round. The shared surfaces, corrected faces and seated depth are intentional visible changes. Next remove catalogue branches, move look checks out of unit tests, then compare actual click selection.

## 201–202 · Asset traits

Confirmed that the world catalogue's vehicle category matches the old prefix set exactly. Moved vehicle contact and glazing measurements, parcel panels, metalwork, fence clearances, planting and first-aid case selection to asset view data. The old substring rule also planted under “street” signs, street lamps and a shop. Preserved these as explicit choices to avoid shifting the whole street's deterministic planting sequence. Typecheck caught two more users of the old maps (bike transfer and lamp materials). Corrected both and reran typecheck and ESLint successfully. Next reduce level art tests and exercise targeting.

## 203 · Separate visual inspection from engine tests

Converted nine per-level art suites into review directions on twelve existing Scene Lab cameras. Moved pose support, mask recycling and worker recovery to shared render tests. Kept shared vehicle bounds and LOD handover. The original ground-cover test walked an empty parent after Foliage took ownership. It now observes the actual submitted batches and requires at least one submission. Dropped the puff count, mesh and decal trivia. The twelve specs resolve through the catalogue, changed test lint is clean and 67 focused tests passed. Next compare selection across builds and poses.

## 204–205 · Target selection against 10e4abde

[Repeatable probe](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/picking.mjs) loads both historical modules from Git in isolation and the current modules normally. It compares both selectors with the same registered poses on each of the two sets of shipped bakes. Shamble, swing, knockdown, wind-up blends, overlapping figures, hidden actors, an unregistered target and a corpse, both zooms, three LODs. Requested bounds and projected tops first. Raw decoded bakes lacked the packed part channel on the first attempt. Applied the same crowd packing step as the renderer.

745,200/745,200 selections agreed, including 634,710 misses and 18,038 multi-candidate clicks. No change in what the input code picks for identical poses. Separately, changing *poses* at fixed pixels changes 2,610 of 372,600 answers (0.70%), including 630 switches between overlapping live targets. This comparison uses the original and new animation bakes, so a moving silhouette can leave a pointer. ClickPick follows the displayed hip, feet and head in both versions. No sim or input edits. Next split the two large animation coordinators and rerun the gates and matched bot captures.

## 206–207 · Locomotion, pose sampling and framing

Split KeyframeAnimator into action coordination and a courier stride clock. CivilianRoutine now selects an activity and clip. CivilianPose handles sampling, contact and instance output. Used the shared easing function. Named the level-owned entrance measurements, camera far plane, ride height and damping with units. The L1c startup branches and old steering horizon are gone. Moved the closed-roof check out of a long seated scale helper. Typecheck and the 67 focused cases passed. Removed two unused values caught by branch-wide lint in the older capture scripts. ESLint then reported zero errors and nine length warnings on tests and asset tools, all present at 10e4abde (ten warnings on the same four files there).

[HIGH comparison](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/restructure.jpg) was pixel-identical to round 200 before reformatting the clipped labels. Compared the route against d734c320 again. All 27 stops and both finishes matched the recorded gameplay fields. L2 still needs architectural depth in the bays, activity at the market and a visibly burning district. Next finish the architecture and changed-test checks before touching its art.

## 208 · Restructuring checks

Both architecture projects passed 109 tests. All six L9 comparisons matched again, including 88 completion samples through tick 10,560 on both tiers. The local changed-test planner first found one real failure. The knuckle-walker’s left hand in the medium side fall reached 0.764 m laterally where the existing test requires more than 0.8 m. Decimation concentrated vertices near the elbow. Changed the existing pose solver to take the midpoint of the shoulder and wrist bind positions for these arms. The same side fall now measures 0.910 / 0.908 / 0.927 m on the three infected LODs. Both the living and infected meshes keep the floor fit. No test threshold changed.

Reran typecheck and the local test:changed entry point from main (the alias isn't on this branch). 49 files and 171 cases passed after the fix, 39 deferred by the planner. Rechecking guards after the solver change. Removed superseded raw captures and scratch builds. test-results/astra fell to 97 MB. Next L2 only. The concept sheets show a glowing, occupied pair of bays, crowded open-air retail and amber-lit smoke. In the 15-frame review the station looked shuttered, the market plaza was empty and there was no sign of a fire on the escape route.

## 209–211 · Station and route composition

Repeated the architecture checks after the pose change, 109/109. Measured the pre-art L2 build on WebGL2 HIGH and LOW at the apron, Elm, arrival, release, escape and checkpoint, ticks 490 / 2240 / 3210 / 3970 / 5080 / 10830. Each of the twelve 120-frame samples after 30 settling frames averaged 60.0 fps, p95 16.7–16.8 ms.

Started the L2 rebuild. Added optional presentation-only fixture and ambient fire data for separate visits to the same district. DistrictBuild uses the normal registry and instances. The existing blast pool replaces the independent two-colour puff meshes. Added station, plaza and final crossing compositions through composeFollow. The import guard correctly rejected putting the static data in views. Kept the data beside presentation and only the camera and rendering inside views. Fixed a leftover geometry parameter when removing the old puffs.

WebGL2 HIGH reached progression at 11,188. Reviewed 19 stops. Three weaknesses against the four reference sheets were the tree obscuring the foreground responder and weak bay lighting, clipped white flames appearing on unburnt roads and sparse market produce. The engine is also expensive at 270 opening draws. Next address the foreground and equipment, anchor and backdate the fires and build out the stalls.

## 212–215 · Engine, apparatus bay and Grove Market

Compared the 19 stops with the midday baseline and the emergency, responder, retail and fire paintings. In 212 the framing cleared the tree over the crew, the parked vehicle used the district's static batch (270 → 222 draws at tick 49), lamp reflections broke up on the wet apron and the first smoke rose from a wreck. The three weakest spots were a blank truck tail, no visual cause for the shopping carts and empty walls behind the trapped customers. Smoke at a few mid-route corners was still too faint.

Rebuilt the engine in Blender with a ribbed shutter, reflective V and upper lamps. The first export caught an extra 10 cm² of coplanar lamp and ladder. Moved the lens outboard and kept the existing overlap threshold. The source and runtime meshes retain the original seat transforms. Added a canvas fruit stand with three authored meshes, fallen fruit and drinks machines along the market back wall. The static bake CLI in this checkout needs the registry installed first. Ran `node --import tsx/esm --import ./src/levels/install.ts tools/assets/bake-statics.ts prop.orchard-stall`. Triangles by LOD are 68,894 / 4,962 / 1,824 for the engine and 9,382 / 622 / 238 for the counter. All 1,845 asset validation rows passed.

212 and 215 both played through on WebGL2 HIGH, tick 11,188 with 99.068 HP. Typecheck passed. [Eight matching moments](rescue.jpg) compare the clean pre-art build with 215. The next three priorities are the otherwise untouched Elm Street ride, a coffee shop and escape lane with little sense of imminent danger, and the checkpoint where the green map edge competes with the police line. The bright fruit scatter also needs more contact with the ground. L2 remains in review.

## 216–218 · The approach to the river

The first wider shot cut a circular hole through the pink canopy. Raised the camera just along the south lane without rotating north. A second issue was the disconnected bridge. The asphalt tops measured 3.18503 m above the pier bases at all three LODs. A district model offset now puts the deck at street height, with a matching kerb, expansion joint and continuation of the centre line beyond the boundary. The last problem was the flat daylight across the rescue. Added a warm figure rim, cooler ambient fill, rising ash, illumination in both bays and stencilled junctions using DistrictDecals.

216 was too orange. The wide station shot put the crew inside the near haze band. Moved the haze beyond the actors and cooled the grade. Shifted a burned car that overlapped the escape sidewalk. Removed the duplicate storefront walls from L2Props and put the four panes in one batch. Added crushed fruit and contact marks. Pulled back a little less at the checkpoint to bring 1.55M / 513k down to 1,493,041 / 472,583 submitted triangles at 11,130. At 3,264 the peak draw counts were 321 / 257.

218 ran to progression on both tiers and both backends. All 19 poses matched the pre-art run and every ending was tick 11,188 with 99.068 HP. Rechecked the seven engine sockets plus steering pivot on each packed mesh against ecafc827. Zero translation delta. Typecheck and changed-file ESLint passed. The owner check flagged new fire and fixture fields in 216, then six newly authored decal fields in 218. Declared them in levelViewSeams and queued another full run. No guard was changed.

Review of [the eight pairs](rescue.jpg) and a bounds audit turned up three problems. The stand nearly covers a pallet. Wrecks and a few small props sit against garden fences, including the curb by the light tower. The coffee-shop fire still reads too bright on the umbrella. Next check the corrected positions against the full layout, recheck both tiers, then time the final scene against a baseline with its own archived engine.

## 219 · Clearances, equipment and the checkpoint stall

Reused the department seal in the motor court and put two hose reels on a slatted turnout rack. Corrected the market pallet, moved the wrecks and light tower clear of fences and a lamp, and reduced the light on the umbrella. Removed two sandbag pallets that pinched the approach. No further intersections in the manual placement audit. It checked the new outdoor fixtures against approximate layout footprints in seed 1. Tree bounds covered trunks, and I reviewed the equipment inside the bay separately.

The comparison tool now has a compact eight-pair option. Reviewed [the matched frames](rescue.jpg) against the services, shops, responders and fire studies. The bay held its warm colour on LOW, the fallen fruit and carts read separately from the rescuers and the rail and road finally met at the crossing. WebGL2 and WebGPU, HIGH and LOW all completed at 11,188 with 99.068 HP and matching transforms across 19 stops. Typecheck, branch lint with no new warnings, both architecture projects (109) and the local changed-test plan (171) passed.

The first live timing run failed at the gate. HIGH gave 54.96 fps on WebGL2 and 54.55 on WebGPU. The other seven windows and all LOW windows gave 60. A separate profile reproduced the stall at 11,076 on the SUV detail change. Shader count stayed 297. Scene updates took 55–66 ms on the slow frames, submission about 4 ms. Chromium CPU samples pointed to DistrictView.propGap and vehicleSupportAt. The scene was testing every vertex whenever a pushable car woke, even though the road height bound is recomputed from the current transform. Next use the exact bound while awake and compare that result against the exhaustive probe on a rolling vehicle.

## 220 · Vehicle contact under motion

Extended the existing bounded tyre search to moving cars on the same road fields. The bound is computed from the current transform and the current detail mesh each time. Scenes with terrain outside the index keep their original probe. The test compares the result to every transformed vertex over 14 steering angles and another 14 poses rolling from upright to inverted against the sloping kerb. All three contact tests, typecheck and changed-file ESLint passed. The source size guard caught a long comment in DistrictView and I shortened it.

The profile replay now measured 60 fps, no long tasks and about 3 ms of scene updates at the promotion. All four bot runs reached the same end again. Draws and geometry matched the previous study. Rechecked the crew, fruit stand and checkpoint in the paired sheet. Next confirm that the improvement holds in live frame windows with profiling disabled.

## 220 · Final L2 review

Three checks against the previous study. The turnout rack and bay read independently of the van on LOW. The stall and wrecks now sit clear of the rescue path. At the gate the SUV promotion no longer interrupts the officers or the courier. All 32 live windows held 60.00–60.01 fps with a longest frame of 16.8 ms. [The 96 windows](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/rescue-times.csv) include the original baseline and the failed trial. The local level setup cost rose by 86–286 ms. These are 60 Hz headless samples, with no inference about uncapped speed. [Eight matching moments](rescue.jpg) cover Station 3 through the checkpoint.

The final build passed 109 architecture tests and 171 local changed tests. The registered assets passed validation in the asset pass. The last changes were to render contact, tests and report generation. The bot reached progression in WebGL2 and WebGPU on HIGH and LOW with zero render errors. No gameplay hook was needed.

LEVEL DONE: L2

## 221–222 · The Police Collapse, first review

Revisited emergency services for alternating pools on the road and the checkpoint canopy, wrecked vehicles for the exposed undersides, decay for abandoned belongings and street props for the layered barricades. The baseline hid the precinct, placed grey smoke across the squad in narrow passages and sent evacuees into an empty loading strip. The paused capture also accumulated a burst of flashes. Retook both versions with the effects clock advancing during the stills and the final quarter second in single ticks. That removed most of the apparent excessive gunfire. No change to combat.

Adjusted the existing level camera, steeper in alleys, wider at the entrance and bus terminal. Left the encounter pull and zoom controls in place. Moved the smoke sources to the verges and shaded the lobes along the sun-facing side and at the hot base. Reduced the foreground veil. Tied the existing red and blue lenses to footprints in the practical light field. Kept practical weight below the night threshold and left the grade colours read by the finale unchanged.

WebGL2 HIGH reached progression at tick 11,659 with 100 HP in both runs. All 24 stops matched. Typecheck and changed-file ESLint passed. The baseline over eight live windows on each configuration was 59.50–60.00 fps minimum. [Eight pairs](corridor.jpg).

Remaining weaknesses are the plain upper storey and bare muster yard, cabin-like roofs cutting into the avenue near the second bus, and a final checkpoint without people and kit around the benches. The bridge also needs depth below the deck. Next dress the incident command area and queue, turn the crashed cars, then review each approach again.

## 223–225 · The police line and bus queue

Compared the same stops on both tiers with the emergency buildings, wrecks, street camp and collapse boards. The first three weaknesses were the flat police frontage, a line of identical, upright roadblocks and the empty checkpoint. Built deep window surrounds, a muster canopy and a lane of crowd barriers, moved the barricade stacks clear of the scripted exits, then added eight side-resting vehicles with the original contact owner. The first roll showed only the floor pan, so turned the high side towards the overhead camera and tested the support point again. Added a gantry, maintenance lane and freight siding below the dual ramp and a six-person animated waiting line using the existing passengers.

The first cushion cut into 148 sampled vertices. Adjusting the seat left one intersection. Another 24 mm forward cleared all six skins in the seated pose on HIGH and LOW. The contact suite passed all four cases. The guard caught the third owner of the camera composition callback, now recorded in the existing declaration. The four headless campaign runs finished at 11,659 with matching health and poses, zero render errors and all 24 paired moments. The most submitted geometry is at 10,610 with 1.034 M triangles and 298 calls on HIGH.

On the revised sheet, the freight trucks still sit in a blank wash of ash, the mid-block paths turn nearly black in shade, and the foreground shop at 8,420 competes with the running silhouettes. Two attempts to elevate the camera over shops have diminishing returns. Keep the second pitch for now and tackle visibility at the obstruction. The far side of the bus station also needs a proper platform.

## 226 · A path through the alleys

All 109 architecture tests passed after declaring the camera owner. The 225 trial held 60 fps at the busiest stop on both backends and tiers, with setup 0.5–1.0 s above the baseline. The next terrain probe found a gap on the raised roadway. Part of the service lane sat at 32 mm under a road surface at 50 mm. The ground behind the fence was at −5 mm. Raised the paint at the service lane, added a marked depot with a box bay, trailer bay and timber line, and gave the waiting line an apron. Six paths on the 50 mm surface now run over weathered brick with edge drains. Switched to the existing whole-building fade for the Boulevard instead of tilting the camera further.

All four 226 runs reached progression at 11,659 with matching poses and zero render errors. Typecheck and changed-file ESLint pass. At 6,250 the officers now read against the darker passage and at 8,420 the corgi is visible without a circular cut through the shop. Three weaknesses remain. The street blades and some shopfronts are blank, the street opposite the porches is sparse and the washed-out highway has a few crude stick trees. Revisit the foliage, business details and ash colours, then measure the final build.

## 227 · Oak Avenue and ashfall

The stripped trees were a real assembly defect. The trunks of view fixtures were added after the placement crown pass. Routed those through the existing foliage batches, retaining placement identities for simulated fire damage. Removed the marker and frontage crown copies that were always discarded before drawing. Matched the two rows of street blades to their intersections, planted the residential detour and added a grocer's awning and a pair of roof fans to the appropriate shops. Moved seven intersecting garden props away from fences, a house and scattered belongings. The placement check is now clear. Cooler ash and a shorter warm veil leave the crash silhouettes and the two traffic lanes readable.

Compared both zooms with the emergency, wreck, destruction and street kits and the first pass. All 24 stops aligned again on HIGH and LOW with both APIs. The busiest stop submitted 1.078 M triangles on HIGH and 495 k on LOW. The weak points now are grass under the revealed Boulevard shops, the hard corner between the ash-coated road and the cleared ramp, and the empty apron opposite the departure bus. Give the shop cutaways an interior floor, feather the end of the service lane and finish the bus staging.

## 228 · Cutaway review and final route

The whole-shop fade made a lawn visible through the clinic and café. Kept the shared fade and put a tiled ground layer inside the existing shop bounds. Matched both platform edges, then feathered the swept ash approaching the gate. Compared the final pairs at the precinct, muster tent, fallback, Commerce, Oak, the passage, last defence and boarding. Kept Commerce and Oak at 1.5× for the awnings and overturned vehicle. The roof cut still removes the building but now leaves its floor. The ramps retain the existing collisions and the masked floor leaves the thresholds where they were.

All four final HIGH and LOW bot runs with both APIs reached progression at tick 11,659 and 100 HP, with zero render errors. The last approach was the heaviest of the 24 samples at 314 draws on HIGH and 248 on LOW. All six strict L3 simulation fingerprints matched. Typecheck and ESLint passed. The previous guard run passed 109 tests. Waiting on the final guards, local changed tests and uncoupled timing run with one browser.

## 228 · Acceptance

The final WebGL2 and WebGPU runs held 60 fps in all 32 sampled HIGH and LOW windows on Metal. Worst p95 and longest frame were both 16.8 ms. Baseline minimum 59.50 fps. Setup took 3,504 / 3,409 ms for WebGL2 HIGH / LOW and 3,529 / 3,364 ms for WebGPU, one local load each. CPU checks overlapped some of HIGH. The rate is display-capped. [Frame data](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/corridor-times.csv) and [eight paired views](corridor.jpg).

109 architecture and fixture tests passed. The local changed runner from main passed 172 tests in 49 files. The runner deferred 39 files to its TEST phase, including architecture checks already run separately here. Typecheck, ESLint on changed files and the strict simulation comparison also passed. All L3 render probes finished and the servers stopped. Retired the intermediate captures. No gameplay hook needed.

LEVEL DONE: L3

## 229 · The Safe City Falls, first review

Revisited the four L4 concept boards. The civic board uses warm pools on the steps, strong pitched roof silhouettes and foliage close to the plinth. The gear board makes even a small floodlight stand read through its yellow chassis and four hot squares. The heavy transport has dressed truck beds and strong fleet markings. On the safe-zone board the architecture still reads behind civic blue banners, contrasting sandbags and lamps. Preserve the intact city during the welcome. Destruction follows the actual battle.

The high baseline reached the cellar and progression at tick 18,728 with 99.7 HP. Paired stops span 27 moments, with the effects clock aged through the final quarter second as on the police route. The three weakest things were the convoy camera staring at the roof and fading the next vehicle on the bend, a flat and nearly empty field of view around the supply counter, and the same view of the square through successive stages of the fall. Trial a follow shot using arc length along the existing convoy route, reveal the square as the buses pull in and give the desk a roof line. Follow up with civic architecture, garden detail, staging and the aftermath of each breach. No change to the convoy, control timing or damage.

## 230–231 · Convoy and registration trial, paused at PO request

Added a convoy-only pan on the existing track and a covered row of desks. Both trial builds matched all 27 WebGL2 HIGH baseline positions and reached progression at tick 18,728. Typecheck and changed-file ESLint passed. [First pairs](fair.jpg). Before proceeding on L4, fix the cropped rear of the bus, raise the relief sign off the quartermaster's face and bring the town hall into view. The camera, camp and collapse are unfinished.

## 232 · L3 reopened on 13 December at 22:10

The eight sampled pairs and timings did not establish coverage between viewpoints. The earlier acceptance is withdrawn. The PO found flat shrub clusters, a red wall, furniture and an umbrella at the side of the route. Next trace the rendered meshes at x −50.8, z 10.5, inspect the complete L2 and L3 asset populations and extend the review to side yards, service alleys and both detail tiers. Check every infected appearance and lifecycle path, beginning with L1–L3. Require the same district and infected checks before every subsequent acceptance.

### 232 · 13 Dec, 22:19 CET · L3 reopened, L4 held

Reproduced the reported corner at (−50.8, 10.5), 1.5× WebGPU LOW. A screen ray hits pal_brick at (−43.35, 3, 11.43), then inst:bld.cafe-corner at (−41.82, 2.36, 11). The nearest privacy fence is a red herring. The previous route checked mission beats and missed these side elevations. A paused teleport also left the camera at its preceding stop on short moves. The new sweep explicitly snaps the view and rejects a missed focus or zoom. The regular lattice spans the entire district including fenced lots, with dedicated alley, checkpoint and complaint stops. It's a view audit, not a claim that every point is navigable.

Three weakest reads in the new baseline
1. The ten coffee shops have disconnected faceted hedge islands even on HIGH, orange triangles for canvas, angular seats, single-block distant supports, bare lamp plinths and little separation at the table edge. Replace the kit itself and grow the planting with the leaf batches.
2. All 83 baked party walls, 79 green garden solids, plain cream pharmacy sides and blank flat-shop roof membranes. The green blocks and red shell walls live outside the placement registry. Keep their exact footprints. Add running bond, coping, planted banks and surface relief.
3. Secondary kit at the perimeter and checkpoint. Inspect the 50 concrete end walls, long highway barrier strips, security fences, bridge gates, forecourt bollards and planter rims at camera distance. Preserve detailed cedar, pickets, leaf-card street trees and garden hedge rows, roof tiles, road paint, car finishes, emergency vehicles and lanterns. Check both tiers for tier-specific omissions. Review infected bakes and the player's gait/held-item timing before resuming L4.

**L2 · D-GROVE**. Live seed 1 after decay, 1359 placements across 70 assets.

- bld — bus-stop ×1, cafe-corner ×1, clinic-annex ×1, courier-depot ×1, fire-station ×1, garage-detached ×1, gas-station ×1, house-a ×7, house-b ×8, house-c ×10, house-d ×11, house-e ×9, mainstreet-brick ×2, river-bridge ×1, supermarket ×1
- decal — blood-pool ×1, blood-trail ×1, scorch ×2
- decay — broken-glass ×2, dropped-belongings ×1, rubble-pile ×2
- kit — car-wash ×1, edge-roadwork ×9, market-doors ×2
- prop — barricade ×3, bbq ×1, bench ×22, bike-rack ×2, broken-chair ×4, carpet ×8, crates ×5, fire-hydrant ×13, flamingo ×4, flower-bed.large ×17, garden-bush ×13, garden-bush-small ×21, gnome ×2, hedge ×81, hose-reel ×3, lab-signs ×3, laundry-line ×1, lawn-chair-a ×2, lawn-chair-b ×2, mailbox-blue ×26, pallet ×3, picket-fence ×156, privacy-fence ×619, recycling-bin ×4, sprinkler ×2, street-lamp ×75, street-sign ×12, street-tree ×59, street-tree-blossom ×39, traffic-cone ×5, trash-bags ×14, trash-bin ×16, vending-machine ×1, wheelbarrow ×2
- veh — courier-van ×2, pickup-red ×3, pickup-white ×5, police-sedan ×4, police-suv ×1, sedan-blue ×4, sedan-green ×7, sedan-red ×4, sedan-white ×6, suv-dark ×2, suv-green ×3
- wpn — police-baton ×1

**L3 · D-CORRIDOR**. Live seed 1 after decay, 1470 placements across 63 assets.

- bld — cafe-corner ×9, house-a ×11, house-c ×12, house-d ×11, house-e ×13, joes-diner ×9, mainstreet-brick ×13, maple-hardware ×10, pharmacy ×29, police-station ×1, river-bridge ×1, shed ×1, supermarket ×9
- decal — blood-trail ×1
- decay — broken-glass ×38, damaged-sign ×3, dropped-belongings ×5, furniture-barricade ×1, looted-store ×5, makeshift-barricade ×2
- kit — army-checkpoint ×1, guard-tower ×4, highway-onramp ×2
- prop — armory-table ×1, barricade ×1, broken-chair ×1, crates ×2, fire-hydrant ×8, hedge ×101, hmg-nest ×1, jersey-barrier ×20, lawn-chair-a ×1, light-tower ×3, picket-fence ×121, privacy-fence ×820, sandbag-pallet ×21, shopping-cart ×3, street-lamp ×78, street-sign ×8, street-tree ×15, street-tree-blossom ×16, tear-gas-canister ×1, traffic-cone ×5, trash-bags ×1, trash-bin ×1, vending-cart ×1, wheelbarrow ×1
- veh — evac-bus ×2, military-apc ×2, military-truck ×3, pickup-red ×3, pickup-white ×1, police-sedan ×5, police-suv ×3, school-bus ×4, sedan-blue ×12, sedan-green ×2, sedan-red ×2, sedan-white ×3, suv-dark ×2, suv-green ×2, train-freight ×1
- wpn — police-baton ×1

Both WebGPU tiers captured 253 stops in L2 and 527 in L3 at 1.5×. Inspected contact sheets indexed by nearest active placement of each asset, then the problem corners at larger scale. The high café hedge also breaks into separate diamonds. Next are the café kit and the external gardens.

## 233 · 13 Dec, 22:34 · Corner rebuild and change of brief

Replaced the café's patio set in Blender with turned tables, bentwood chairs, scalloped shades and a planted trellis. Added crown sockets to seven lots with embedded planting. The café passes asset validation at 95,343 / 12,489 / 3,150 triangles. The first pack exposed coplanar brass and paving after quantization. Raising the brass fixed it. Typecheck and changed-file ESLint passed on the first preview.

Reviewed the ten LOW WebGPU pins at 1.5×. The three weakest reads were the pharmacy blank return wall, boxy condenser silhouettes and the old tent beside the checkpoint. The brick surface and trim trial helped the street but still left the old wall volumes. The new brief calls for replacement. Next are a fresh civic precinct and new façades, garden beds and wall geometry fitted to the unchanged layout. L3 remains open. Heroine cadence follows L3.

## 234–235 · 13 Dec, 22:40 · Replacing the precinct

Rebuilt the municipal hall in Blender around the original openings and proxies. Removed the old station generator and separate façade sculptures. Rebuilt 83 party walls and 79 back gardens from their surveyed bounds. Only the two obsolete visual batches are dropped from the clone. The layout, markers, lamp anchors, solids and door swing are unchanged.

First playthrough on WebGL2 HIGH reached progression at tick 11,659 with 100 HP. Ten WebGPU LOW pins exposed three issues. The plaque touched the lower windows, the pale roof looked like a packing block, and the windows and clay looked flat. The static bake quantizes AO into palette indices, losing the semantic surface key. Kept stable glass, tar and clay tokens on this export, kept AO on the frames and trim, narrowed the plaque, respaced the bays and added framed roof banks with vents. Second LOW review at 1.5× shows the blue sky band in dark glass and brick courses all the way up the hall. The yard tent, squared sandbags and stock vehicles still stand out.

The first offline bake command lacked the level registry. Loading src/levels/install.ts before the bake resolved it. Removed six unreachable precinct bakes. Final three packed tiers pass validation at 25,256 / 7,160 / 3,840 triangles and 8 draws each. Next is the alternate infected crowd surface found during the sweep, then the remaining street and evacuation kits.

## 236 · 13 Dec, 22:46 · Two routes to the turned cast

Found 81 old infected bakes. The civilian lookup removed the NPC namespace but the infected lookup did not. A resident now resolves the same surface when alive, turning, streamed live or baked as infected. A first rebake correctly rejected four facial controls absent from the infected pose contract. Bound those weights to their head parent on the turned clone. The torso, joint palette and live dialogue controls are unchanged. Replaced 27 × 3 files, leaving the living bakes byte-identical. Fixed skin joins the pallor channel and the fitted scarf and torn cuff paint bypass the donor atlas. Removed the second atlas-based sick tint. All 81 delivered resident variants pass the fitted-body and exposed-skin test. Native infected also decode with 81 two-legged fitted batches and 24 quadruped batches, including dog coats. Specialist skin colours are authored in their own scripts. Actor and render tests 49/49. Typecheck and changed-file ESLint pass.

The first game trace instrumented only CrowdView. L1 and L2 returned no samples and L3 only the final rush. The reason is important. Most townspeople keep CivilianBatch after turning. Added that observation too. WebGPU LOW L3 1.5× defence through tick 1130 drew 193 of 196 sampled people at LOD2 and 3 at LOD1. All had new meshes but a 400-triangle figure at 88 pixels still looked broken. At tick 1740 the next interval had 544 LOD2 vs 137 LOD1. Three weaknesses are coarse heads at conversational distance, shredded silhouettes when knocked down and the forced far corpse tier. Next is to retune the existing bands, compare both routes at play zoom and check crowd cost.

## 237 · 13 Dec, 22:49 · Close figures on the route

Retuned the existing crowd bands around the actual fitted models. On LOW, four close civilian slots compete by distance to the courier, with a retention margin through knockdown. HIGH gets nine. Mid-distance pedestrians use the fitted middle tier down to 38 px. Settled residents now use the configured tier at loading and at freeze. Retired the forced L3 far tier. No changes to attack phases, placement or simulation.

Paired captures at 1.5× in WebGPU, five moments per level, HIGH and LOW. For the defence through 1130, LOW changed from 193 far / 3 middle / 0 close draws to 0 / 213 / 9. The next interval at 1740 now has 0 / 579 / 102. Closer heads keep smooth caps and the sleeves stay connected. The bright hit sprites can still obscure hands and faces. All 6,688 observations in each tier over L1–L3 used fitted geometry. Both routes recorded lurch, shamble, sprint, swing, knockdown, get-up, stagger, three death poses and L2 corpse placement. The bot exercised 18 model/tier combinations per setting. The separate delivery check covers the rest of the resident variants. Typecheck, changed-file ESLint and 49 focused tests passed. See turned.jpg. Recheck the cost after the street replacements.


## 238 · 13 Dec, 22:57 · First street replacements

Replaced the two fence models across 941 instances with slotted cedar screens and scalloped pickets. New folding trestle, cast barrier, reflective rubber-foot cone, pillow-seam sandbags and dispatch table replace the checkpoint pieces. All 21 packed tiers validated. The district config selects registered prototypes. Static batches, prefetch and dressing use that choice, while layout, fit, power and interaction keys stay with the placement. This also prevents an obsolete static bake from shadowing the replacement. The original catalogue entries remain in use outside this district.

At the ten WebGPU pins, HIGH and LOW 1.5×, the reported corner now has a layered screen against the masonry and garden. The three weakest remaining reads are the blank shop returns and square roof equipment, the thin comb-like queuing rails beside the rigid tent, and the empty road verge at the ramp. The first HIGH capture was interrupted by closing the preview early. Repeated the full pin set cleanly. Next are the retail buildings and their equipment.


## 239–240 · 13 Dec, 23:06 · A street with two faces

Rebuilt six stores in Blender on the same lots. The 79 placements include a chemist with blade crosses, the grocer with striped fabric, a café terrace with metal chairs and curved canvas, a diner with an enamel clock and the original illuminated Joe's board, a sawtooth hardware shop and a multistorey mercantile. Both damage variants for the taller stores and diner keep the same frame. Removed the separate grocer roof kit, sign and shade. Original shared catalogue models are still used in other districts.

Added ten optional front and porch camera stops to the sweep. Reviewed twenty 1.5× WebGPU stops in both tiers. The first attempt failed dimensional and coplanarity checks. Found intersecting cross plates, a shutter side coincident with its glass at distance, and a bevel touching the bracket only after packing. Measured the packed face positions and reset those clearances. First review showed the café roof as a black slot, featureless delivery doors and little distinction between the copies of the pharmacy and other flat roofs. Replaced the lantern panes, introduced glazing and kick plates and added the chemist's enamel cross above the parapet. The second pass is in frontages.jpg. At the extra stops the entrance steps met grass. Extended thresholds onto the verge after the captures.

All 36 delivery rows validate after the threshold pass. Typecheck passed. ESLint found an unused x left from removing the separate canopy. Removed it and reran lint clean. Next are all four residential footprints, including the porch opening, deck heights and hinged door. The yellow house, the boxy burned bus and the unbroken rows of identical shutters still give away the old street. L3 stays open.


## 241–243 · 13 Dec, 23:12 · Residential blocks

Rebuilt 47 houses on four sets of bounds in Blender. The bungalow retains the hinge at 1.404 m, its +1.56 m Blender Y centre and the 0.54, 0.36 and 0.20 m porch heights from the emergence contract. The veranda has a sheltered picnic table, the two-storey colonial has a gambrel roof and the cottage has offset gables. All four have separate damage states, window surrounds, a stepped entry and authored distance tiers. The first bungalow used a ninth material batch, so I shared the brick token with the porch. Coincident window ends and ridge boards showed up in the unrounded tiers. Recessed the muntins and staggered the boards.

Two rounds at the twenty WebGPU 1.5× stops, both presets. Weakest in round one were the empty gable ends, bare foundations and a glaring white grate over the veranda. Added divided round attic lights, flower beds beside the porch stairs via Street planting and spaced timber spars with white headers. The paired HIGH crops in porches.jpg show the same fences and lamps with the new houses on the right. All 36 delivery rows, typecheck and changed-file ESLint pass. Outstanding at these stops are the flat base of the overturned car, repeated verge spacing and the empty road shoulders. Next is the yard equipment and shelter.


## 244–246 · 13 Dec, 23:17 · Muster and evacuation equipment

Replaced the pyramid tent at the command desk with a ribbed hoop shelter with rolled sides. Seven new registered models replace the crowd rail, folding chair, park seat, case, pallet, twin floodlight and four-head trailer. Three 1.5× WebGPU reviews at the yard and boarding pins, HIGH and LOW. First problems were the hexagonal bags in the middle tier, an end wall with no identity and masts that vanished edge-on. Rebuilt the sack profiles with a stitched fold, added the unit badge and put cooling fins and safety yellow guards on the lamp heads.

The second review found the lamp faces were dark even with illumination on the ground. Their lenses had solid yellow paint. Bound each emitting group to the original light through ss_light, using the catalogue position and direction. The third review shows the front lamp glowing again at the boarding queue in both presets. The rear stays dark when viewed from behind. See yard.jpg. All 24 delivery rows, typecheck and lint pass. The bus and overturned vehicles still read as earlier models. Next are the vehicles and their damaged versions.


## 247 · 13 Dec, 23:25 · Out-of-band guard

Logging LOD fallbacks exposed a cost shared by the old and new builds. The National Guard requested the finest mesh even on LOW. The loader measured the 0.469 m body alone at the two smaller tiers against a 0.553 m clothed width, just outside the 15 percent tolerance. The validation tool measures the visible meshes, including equipment. Counting the whole hierarchy would also include a dormant model and increase the height from 1.386 to 1.966 m.

The runtime now measures visible rest geometry, including the pack and excluding hidden parts. The same guard measures 0.549 m across. No tolerance, asset, animation or sim changes. The two guard fallback messages are gone from both WebGPU routes at the 24 traffic stops. A new small loader test checks the requested tier with visible gear and a hidden mesh. 50/50 focused tests, typecheck and lint passed.


## 248–251 · 13 Dec, 23:30 · Road fleet and response lights

Replaced ten road car silhouettes and seven damaged versions with new Blender models. Four close traffic reviews. Weakest in the first were clean undamaged crumple zones, nearly identical rooflines and the blue pulse offset from its light bar. Pressed in the impact side and bonnet, collapsed a tyre, fractured the glass, and used roof rails, a sunroof and numbered patrol roofs for recognition from the game camera. The two patrol bodies now carry the actual pulses above their new crossbars. The old bright cube remained visible in midair over a car fading for the heroine. A first masked lamp was buried too far in the recess. The final lens follows the car reveal, raised 3 cm and lit to read at the same time as its pool. The shared body finish now looks up the replacement glass profile.

Fixed an import error and two intersecting lamp and aerial mounts during export. 51/51 delivery rows pass. No fallback warnings in either WebGPU run through 24 close pins at 1.5×. See traffic.jpg for four LOW pairs. Next are the evacuation cabin and heavy transport, where the large window bands still give the old vehicles away.


## 252–253 · 13 Dec, 23:37 · Evacuation windows and the siding

Built seven new heavy vehicles and three wrecks. Twelve additional transit stops at 1.5× WebGPU HIGH and LOW. The first HIGH baseline lost its preview during shutdown, so I repeated it before comparing. The school coach has open broken windows on the damaged end. The shuttle retains transparent panes and space for the six passengers on each bus. The driver and exit markers on all seven vehicles were transferred in source coordinates. Each GLB is a parked placement. The moving vehicle rigs remain under the vehicle system.

The first bus failed the coplanar check where the door met the steel rail. Recessed the trim and shortened the mirrors. The first comparisons had a diamond-shaped zero on the roof, blank distant trailer sides and track ending immediately at the train wheels. Increased curve sampling for fleet numbers, gave the trailer a raised nameboard with a simple mark at distance, and continued the tracks across a 42 m ballasted siding with sleepers. The hauler now has straps over the canvas. Removed an unused wreck declaration for the shuttle. 30/30 delivery rows pass. Both final 34-stop runs completed with no load warnings. The figures remain inside the bus on HIGH and LOW. Typecheck and changed-file ESLint pass. See transit.jpg.

The next twelve structure stops include the west bridge and shed, the tower, gate and substation and both bends of each ramp. The current gate has a plain timber watch box, blank concrete panels and no overhead identity, the bridge merges into the road and the ramp’s back-facing gantry is blank.


## 254–258 · 13 Dec, 23:42 · Evacuation lane

Built the gate and four new open observation decks. Double-sided lane signage, channelled concrete bases, direction panels, slung canvas, lit gantry, striped moving boom, stitched ranks on the rails and bent steel braces. Kept the gateArm hinge, all four individual lens anchors, the deck elevation and the open side facing the approach. Removed the old detail pieces now supplied by the actual tower. The original checkpoint is still used by two other districts.

Two export failures were useful. The silver deck and navy edge shared a plane after packing. Offset the edge, then replaced the square sandbags, which also overlapped, with tapered soft courses. The first curved profile pushed the assembly past 30k and trimming it broke a shared index. Each tier now has its own explicit profile, 27,498 / 10,562 / 3,462 triangles for the assembly, 3,960 / 1,080 / 540 for the lookout. Independent lights and pivot surfaces take 12 draws before batching, checked against the manifest. All six delivery rows, typecheck and ESLint pass.

Three faults in the first 22-stop WebGPU HIGH and LOW review were guards hanging in air at 212,−18, a missing gantry over the crossing and duplicated boarding braces. The reveal treated an entire open structure like a solid enclosing tank. It now respects the existing open-frame trait on the replacement model. In the repeated views, the near wall and nearest part of the sign clear the courier, both soldiers retain a deck and the gate reads from both sides. See checkpoint.jpg. The plain perimeter barrier and disconnected wire hoops are still visible. Next are the west bridge, back yard, switchyard, ramp and the remaining layout geometry.


## 259–262 · 13 Dec, 23:47 · Bridge, back garden and switchyard

Replaced the river crossing with arched girders, lattices, brick piers and four lamps. The tool store now has a standing-seam roof, divided window, planters and water butts. Twin transformers sit inside the electrical yard, with porcelain stacks, a grille and a striped maintenance walk. Separated the lintel from the jamb where the export check found overlapping surfaces.

The first bridge was an almost black slab compared with the joining road, the garden view was taken inside the shed and the substation lettering vanished on LOW. The new span uses the existing highway asphalt material, deck visibility and steel expansion joints. Added three exterior pins and repeated both tiers including the old versions. The switchyard has a yellow panel in the lowest tier, with the mark reserved for closer models. See maintenance.jpg. Nine delivery rows and typecheck passed. ESLint counted 102 lines in finishBatch, so I extracted finishRoad and checked the file again. Next is the S-curve, the only district using that model.


## 263–265 · 13 Dec, 23:52 · Elevated switchback

Replaced the single-district ramp in place with a new continuous box girder profile, reflector rails, ribbed columns, new lamp fittings and a double-sided evacuation sign. The Blender script uses the existing highwayPoint centreline. Checked every element of each of the 19 collision transforms and sizes and three lamp transforms in the original GLB against each rebuilt tier. First three lamp centres were off by up to 0.488 mm due to catalogue rounding. Using the source curve resolved it. Final comparison 22/22 exact at every tier. The export helper now reads each budget from the manifest and leaves physics metadata absent on the ramp as in the original.

Three close reviews on WebGPU HIGH and LOW. A misplaced support at the first lamp, bands of unrelated colours on the rails and sharp fan shading on the turns were the weakest. Registered the stems to the curve. Interpolating palette addresses sampled unrelated colours where baked AO differed between corners. Sampled the swatches at vertices and interpolated colours. Rebuilt the pavement in six strips across the lane, sharing top-face normals only. See switchback.jpg. The small reveal hole when a survey point teleports under the road does not appear when the campaign bot climbs the road. Verified the bridge and boarding during the complete WebGL2 HIGH playthrough at tick 11,659 and 100 HP. All three assets, 50 focused tests, typecheck and ESLint pass. Next are street hardware, loose props, debris and the remaining layout batches. L3 is still reopened.


## 266–269 · 13 Dec, 23:57 · Street hardware

Seven fitted models at the street-light points, both atlas blade heights, hydrants, utility supports, towable signs and both sizes of flower container. The lamp keeps the original powered optical centre and the shared flower basket. The ambient trim selector now uses the visible model, which avoids drawing two sets of mouldings.

First issues at the new hardware pins were cables ending in air, flat lettering that lost the old board's urgency and flowers sitting too high above the leaves. An asymmetric crossarm fooled the export normalizer into a quarter turn. Centred its forward marker on the bounds, matched the cable offsets and used the open-framing trait for the supporting poles. The second review confirms the three cable ends meet the terminals even from below. Built a two-sided emissive five-column display and added outriggers and a fork. Shortened the blooms, retaining the tallest central bud in the distant tier after the source and distance checks failed on opposite sides of the height limit. All 21 delivery rows pass. See fixtures.jpg. Next are fourteen extra stops for carts, tipped chairs, bins and the abandoned shops.

## 270–280 · 14 Dec, 00:07 · The smaller streets

Replaced the trolley, juice cart, broken café chair, bag pile, wheelbarrow, deckchair, recycling pair, lost luggage, shattered glass, damaged sign, blown sandbags, desk barricade, makeshift furniture line and ransacked shop display. Fourteen registered models, 42/42 authoring and packed validation rows. The opening and both end markers on the sandbags stay at the original locations. Export rejected four carts and bins because a wheel rotated about the scene origin. Rotating at each hub fixed their bounds. An outlying price tag also caught an off-by-one in the shelf spacing.

Three weaknesses under the 1.5× WebGPU cameras on HIGH and LOW. Glass disappeared beneath 13 cm paving. The rack faced the neighbouring shop and crossed the footpath. The reveal cut erased most of the desk and rack when the pin landed inside them. Raised the two pavement references, turned the rack to face the street and gave it generic sale lettering, and added four offset angles to judge the open-frame models beside the courier. The courier disc still intentionally cuts close objects. The new luggage, trolley and gardens read particularly well together. [Five LOW pairs](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/carts.jpg). Typecheck and changed-file ESLint passed.

The next perimeter sweep found old thin silver railings around the station, steel hoops floating over the eastern verge and slab walls with nothing behind the cap. The riverside appears empty against a flat water surface. Replace the visible batches using the same survey. Keep L3 reopened.

## 281–282 · 14 Dec, 00:13 · From the bank to the base

Replaced the eleven original base layout meshes at view assembly. The new road and apron geometry, narrow paths, drains, paint, crossings, elevated deck, kerbs, ramps into the lower road and lawn use the survey and authored heights. The former steel and concrete meshes are gone. Nine security rail runs preserve the yard openings. Fifty braced checkpoint panels and two continuous coiled lines replace the floating circles. The quay has a lit parapet and water shading driven by the existing wind clock. [WebGPU LOW pairs](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/perimeter.jpg).

Three weaknesses in the first HIGH/LOW review. The bridge joints were still plain grey cuboids. The stripe colour changed at the mitres. The water and railings left the park and army verges bare. Replaced the joins and span rails in their existing owner, removed the duplicate deck overlays, and matched the amber centre and white outer markings to the approach. A dash visible across the rolled car is actually behind the cutaway. The red truck on the long eastern stop is the new articulated lorry in raking light. The next pass covers planting and glare around the trailer wheels. Typecheck passed, ESLint zero errors and five existing long test warnings. 50/50 actor and render contracts including preservation of the indexed coloured joint geometry during batching.

## 283–284 · 14 Dec, 00:18 · Privet, cherry and ash

Three issues at the extra 1.5× verge stops. Identical spherical trees, single round bushes with no understorey, and the rear tyres turning white in reflected light. Rebuilt six planting models in the foliage exporter with tapering branch forks, petal fall, exposed roots, and layered groups of three to five wind-driven crowns. The existing foliage owner takes the assigned model's crowns and preserves the simulation placement ID on each. Replaced the outside white rail profile with a retaining edge. Planted low flowers and shrubs along the exposed banks. The packed vehicle body merged the tyre names away, so the paint shader saw rubber as bodywork. The material owner now recognises the grouped rubber swatch. Reflections remain bright on the silver hubs and panels. [WebGPU HIGH comparisons](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/verges.jpg).

Packed triangle counts including the preview proxy, in order LOD0 / LOD1 / LOD2. Privet 2236/1368/888, cherry 3402/2252/1064, plane 2490/1780/912, ash 2420/1808/920, dogwood 1968/1248/828 and azalea 1128/768/558. 18/18 checks passed. I stopped preview during the tail of the first HIGH sweep. Discarded it and captured both presets again through completion at 35 stops with no reported fetch errors. Typecheck and changed source ESLint passed. Next are the small street evidence items and the checkpoint post, then the full sweep.

## 285–287 · 14 Dec, 00:31 CET · Return to the side streets

Three weak spots from the full sweep were small generic pieces on the pavements, bare repeated patches of grass beyond the built-up area and the same smoke colour in cramped alleys and the open assembly yard. Replaced the sentry post, dropped baton and discarded tin and drew two original stain textures. All 11 manifest rows passed validation. The eastern field and riverbank now have verge flowers, a distant tree line and tyre ruts. Added 20 edge stops. The first track stamps broke at bends where the turn angle was taken at the midpoint. Reprojected each stamp between its actual endpoints and checked both fields again on HIGH and LOW.

Both WebGPU qualities at 1.5× covered 527 positions each, including side gardens, the PO's corner, behind the shops and beyond the ramp. The eight pairs in [sweep.jpg](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/sweep.jpg) compare LOW against the reopened build. The rebuilt station and ramp retain their catalogue names. The remaining placed models and stains resolve to replacement assets. The smoky afternoon lighting now lifts over the span into cooler skylight and a warmer rim at the bus stands.

WebGL2 and WebGPU, both tiers, reached progression at tick 11,659 with 100 HP. All six strict L3 fingerprint cases matched. The first architecture run passed 108/109. New model selections, terrace dressing, the afternoon grade, rail profiles and the removal of the reduced corpse setting changed the actual owners of nine shared fields. Updated their declarations. Still to check the guards again, finish the isolated timing windows and close the L2 prop inventory before reacceptance.

## 288–293 · 14 Dec, 00:40 CET · Street and garden sweep

L3 now has [eight matched route pairs](corridor.jpg) and [all 64 before and after windows](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/corridor-times.csv). The checkpoint surge at entry tick 10,530 was slowest. WebGL2 HIGH/LOW averaged 56.69/59.02 fps and WebGPU HIGH/LOW 58.54/60.00. Worst frames were 49.9/49.9 ms and 33.4/16.8 ms respectively. The 96 after samples each matched the WebGL2 HIGH reference position, yaw, HP, phase and tick, with zero render errors. All 109 architecture tests passed after the ownership fix.

**L2**. Reviewed D-GROVE, including the garden rows, rear yards, service lanes, market, wrecks, fenced clinic and nine construction closures, at 1.5× WebGPU HIGH and LOW. Increased coverage from 253 to 273 stops per quality. Both new placement lists match the original byte for byte. Of 1,359 layout placements, 1,324 use replacement models across 55 source ids. The streets, trees, fences, houses, benches, stains, pickups, cars and emergency fleet share one model map with the precinct. Seven burning cars use four new burned variants with blown-out windows, scorched seats, hood damage and exposed metal.

Three weaknesses from the comparison with the old frames and the retail, street and wreck references
1. The lawn toys, red kettle, garden hose and mailbox read as single-colour blocks. Rebuilt the enamel collection box, cap and beard, curved flamingo, kettle with vent and ash pan, brass sprinkler, hose on its drum, rippling laundry, woven rug and two containers. The gnome's nose, cloth billow and far sprinkler initially exceeded the placement tolerances. Adjusted the models and checked all tiers again.
2. On LOW, the orchard stall sold solid bars. Individual fruit and the curved hem now survive all tiers. The cycle stand has an abandoned locked wheel, the cooler has recessed cans, and the small bottle bin has a raised lid. The wide bed and second recliner take the new garden models.
3. Rebuilding the clinic rubble did not cure the white blocks around it. A screen ray at (673,344) hit emi_picketWhite on walkable-height-step-edges before the masonry. Rebuilt the cap as chamfered courses on the existing height survey. Daylight now lights the new stone. Other districts retain their step treatment. Checked the same scene and the apron after this change. [Four paired close views per tier](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/backyards.jpg).

The 35 placements retaining their catalogue ids are the authored bus shelter, depot, courier vans, station, detached garage, house B, petrol station, wash, clinic, lab signs, roadworks, market and its swinging doors, bridge and scorch marks. Checked the fitted kits in both tiers. The full second construction of L2 is deferred to the requested return visit. The fuel station side wall and clinic perimeter still deserve a more distinct silhouette on that visit.

75/75 asset rows passed. Triangle counts for the additions, LOD0 / LOD1 / LOD2. Box 956/388/276, kettle 1240/612/496, gnome 1196/704/556, bird 876/496/396, hose 1836/888/732, sprinkler 648/504/360, washing 1160/616/440, rug 688/424/320, each burned saloon 8728/2456/996, cycle stand 4092/1228/908, bottle bank 1292/580/420, cooler 2083/803/524, fruit stand 9506/4476/2700, masonry 4168/2664/1320. Typecheck passed. ESLint reported no errors and five existing long-function warnings in render-contracts.test.ts.

## 294 · 14 Dec 2026, 00:43 CET · Police Collapse reacceptance

All 78 original-to-visual model pairs match the measured L3 build after sharing the street catalogue with L2. The six strict L3 fingerprint comparisons match. All four bot runs progressed with 100 HP at tick 11,659. See §§232–293 for the district audit, turned crowd coverage, three-part reviews, replacements and sampling limits. The side-street pairs and the eight mission pairs are in the report. L2 also progressed in all four runs at tick 11,188 with 99.068 HP. Final typecheck and changed-file ESLint passed with the five existing warnings. 109/109 architecture guards, 2,198/2,198 full manifest validation rows and 174/174 selected local tests passed. The local test:changed entry point from main selected 50 files. Deferred suites remain outside that result.

LEVEL DONE: L3

Next is the player's movement review, starting with held equipment at 1.5×. L4 stays paused until that review and the fixes are verified.

## 295 · 14 Dec, 00:47 CET · Motion baseline

Captured every second frame on level ground and the bicycle, and every fourth on the road ramp and exit stairs, with tick-by-tick transforms. Scene Lab, WebGL2 HIGH and LOW, female courier, tier 2, axe, zoom 1.5. A plain asphalt bicycle test failed the real pavement check, so the transfer now uses the controls-bike site and its interaction.

The three weakest reads in the strips
1. The item stayed registered to the socket to floating point precision. The long arc came from adding the full unladen shoulder swing, elbow fold and wrist flick. On HIGH the hand turned up to 12.92° per walking tick, 31.09° running. The tip moved up to 15.86 and 32.87 cm per tick relative to the body, even passing behind the cap on the run. The separate rest tilt also advanced by draw count.
2. At walk to run the clock spiked to 3.26 cycles/s and 39.19 cm per tick. The distance numerator used the live velocity but the stride denominator lagged it. At a stop the hand recoiled as the short stop overlay rose. The turn command nudged the character enough to restart the start/stop animation.
3. On the slope and stairs the far end of the item whipped over half a metre in the worst frame. It dipped below the root on the stairs. The bike transferred to the seat but the hand returned abruptly as the rider let go. Preserve the existing saddle, pedal and ground contact solves. Next author a loaded arm and wrist pose on the stride phase, bound the distance clock through pace changes and verify the transitions and all held variants.

## 296–297 · 14 Dec, 00:57 CET · Carry and transfer

First pass on the same fixtures, HIGH and LOW. Bound the stride clock at both steady speed and acceleration. Weight the carrying arm from the occupied palm socket, with the shoulder driving, elbow yielding and the wrist countering a smaller arc. Idle tilt now tracks elapsed ticks. The held tip moved at most 4.18 cm walking and 6.49 running. During the walk to run it peaked at 6.58 cm. Plant anchor displacement stayed zero through continuous contacts.

Three remaining problems and the next pass
1. The pivot restarted during a long turn. Reversing mid-pivot kicked the tip 31.38 cm in one tick. Complete the planted step, shorten its finish on reversal and ease into the next pivot. That brought the peak down to 9.19 cm.
2. On the ramp the root oscillated on a surface boundary. Transferring weight over 44 ms reduced peak world wrist rise from 17.7 to 6.3 cm. The first attempt to do the same for the stairs **failed**. The wrist dropped 33.8 cm on tick 47. The braking foot had landed 62 cm behind the moving root after the capsule briefly stopped on the riser. Next change the landing prediction itself.
3. Both hands stayed outstretched at the end of the dismount. Stagger hand placement and release within the authored transfer. The worst wrist height change in the bike sequence fell from 6.8 to 3.5 cm.

The first all-item probe checked seated grips while standing still. Scene Lab cancels travel on select. Reissued travel on selection and added separate assertions for walk and run on every item. The small test now records both clips.

Also refreshed the L2 timing CSV, README and paired rescue sheet after the final yard sweep. The four complete runs still finish at tick 11,188 with 99.068 HP and all 32 sampled windows averaged 60.00 fps.

## 298–299 · 14 Dec, 01:05 CET · Replant and verification

Predicted the landing from remaining travel for a timed foot that starts moving again. On the first stair, tick 47 now rises about 2 cm with the body. The largest wrist height change in all 260 stair frames fell from 30.6 to 11.2 cm. Ramp fell from 24.7 to 6.3 cm, bike from 5.2 to 3.5 cm. The largest change in horizontal ankle error against the rolling contact target across consecutive supported frames was below 0.01 cm on the flat, slope and stairs. The ankle itself travels around the toe during push-off.

Reviewed both paired strips. The axe now stays forward and below shoulder level through acceleration. The left arm keeps its free swing. The rear view of the turn reveals the axe cleanly on the far side. The final leg correction still raises the leading ankle sharply on a tall riser. Next test an eased contact band in the existing shoe pass. The other two inspection risks were the outfit and the transfer frames. Checked bar release at two-tick intervals. Scene Lab defaults to the delivery uniform, which has no upgrade islands. The field matrix now asks the existing CharacterView for the campaign outfit in the test page and asserts the exact drawn range for each tier. All 260 female combinations passed. Male sweep in progress.

The first new contract test confused the collision capsule height with the authored skin height. Corrected the fixture to use the skin contract. All 56 focused tests and typecheck and changed-file ESLint pass. 109 architecture tests passed before the final shoe experiment. The local changed suite deferred with code 75 during the two-browser run. Retry after captures.

## 300–304 · 14 Dec, 01:11 CET · Player movement review

The contact band alone only moved the stair ankle peak from 30.98 to 30.06 cm per tick. Changed approach. The swinging, leading shoe now samples one shoe length beyond the toe. On the first high riser the ankle now climbs through 23, 25, 36, 54, 69, 70 cm on HIGH, with the largest single-tick rise 17.89 cm on both tiers (original 39.68 cm). On a tall step it still looks brisk. There was no measurable horizontal drift against the rolling contact target across 269 supported frame pairs on level ground, 151 on stairs and 143 on the ramp per quality. These are fixture observations, not a guarantee about every possible obstacle.

[Equipment](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/equipment.jpg). Both field models, each of the 26 carryable catalogue entries, five drawn upgrade ranges and both WebGL2 qualities at 1.5×. The 520 combinations included both a walk and a run. Maximum palm socket to grip separation measured 1.78e-15 m and maximum sign-corrected quaternion distance between consecutive relative orientations was 8.89e-16. The grip check excludes changing items. The report illustrates two walking and two running poses per model and quality, rotating the illustrated tier.

[HIGH](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/stride-high.jpg) and [LOW](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/stride-low.jpg) pair the ten movement tests and two WebGPU campaign excerpts. Checked tick 1,393 through 1,770 on each build and tier in Station 3 with the unmodified campaign loader. The old axe covered its owner's head on the run past the crew. On the rerun its head stayed near the forward hand and the arm settled smoothly when approaching the engine. Across ticks 1,432–1,480 the maximum tip displacement fell from 33.61 to 13.58 cm per tick. Excluding the pickup transition it peaked at 6.68 from tick 1,443 onward. All 378 horizontal positions matched per tier. No render errors. No changes to the sim, timing, layout or models.

The HTTP build used for the last captures predates only a consolidation of the identical forward landing calculation to meet the source size guard. Typecheck, changed TypeScript lint and 56 focused tests passed. Retried the changed runner from main locally after the equipment sweep. It passed the selected 176 tests in 50 files with one worker.

The architecture and architecture-fixtures rerun passed all 109 cases in 13 files. The movement round is complete. Superseded raw runs removed. Next work is the L4 rebuild.

## 305–307 · 14 Dec · Fairhaven district inventory and civic centre

The seated pilot followed the coach, which invalidated the side-yard survey. Repeated after tick 1,875. The full baseline covers 305 camera positions at 1.5× for each of WebGPU HIGH and LOW, including 20 deliberate stops. D-FAIR has 832 placements of 53 types. The neighbourhood set covers 661 placements of 25 types and another 14 models fit 122 placements. The 49 remaining placements are the town hall, both apartment blocks, storefront row, church, garage, house B, hardware store, subway entrance, cellar, reception, small flower bed, pool and tent. Also inspect moving vehicles, live perimeter segments, casts, ground, cutaways and collapse effects separately.

Compared the four civic, camp, vehicle and safe-zone boards with the baseline. Three weakest points were the clipped coach and missed town hall reveal, featureless walls and unoccupied lawns along the square, and temporary stalls with a sign obscuring the quartermaster. The battle still needs a visible change of state.

Rebuilt the town hall around its existing approach, door pivot and roof reveal. A double stair, paired columns, evacuation banners, clock and lantern now mark the entrance. The first distant mesh had 4,548 triangles. Reduced rear bays and separated coincident roof trim. Validation passed at 26,760 / 9,124 / 3,684 triangles, eight draws. [Civic entrance](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/civic.jpg) pairs both qualities before adding the masonry surface. The clock sits outside the close framing. Next adjust the ride, rebuild street elevations and fit the camp.

## 308–310 · Convoy and street elevations

[Approach study](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/approach.jpg) at the same five WebGL2 HIGH ticks. The earlier ride clipped the coach, the reveal showed pavement rather than the destination, and the counter sign merged with the quartermaster's face. Centred the first block, framed the last turn around the clock and landing lane and lifted the sign with its fittings. Reviewed the first ten bot marks at 1× and 1.5× through tick 2,280. The clock reads during the turn. The bus stays in the lower right. The quartermaster's head is clear below the sign.

Replaced all 31 upper street elevations and their alley backs. Removed the old shopfront attachment. The walk-up uses projecting steel balconies. The taller flats have recessed bands, paired balconies and a rooftop water tank. Three shops share an arcade with individual cloth shades, glazed transoms and signs. Low tiers caught two collisions in the walk-up rail. After nudging the post exposed a second coplanar edge, seated it between the slab and rail. Separated the shop piers too. All nine deliveries passed. Walk-up 11,576 / 4,036 / 2,016, harbour 18,008 / 5,796 / 2,986, arcade 12,127 / 4,119 / 1,872 triangles.

Weakest now are the mobile fleet still on their former models, empty paving at the centre and the church silhouette at screen left. Next change the vehicle source through the actor owner, keep its pivots and verify the passengers.

## 311 · Convoy and seat check

The moving convoy used different assets from the parked fleet. Added a plain actor model mapping to the existing registry load. The logical asset ID still owns story passengers, simulation and presentation commands. The mesh key owns transparent panes, moving wheel batches and whether the model needs trim. Only this district selects the three new models. The lead carrier and haulers share the fitted transport kit. The relief coach has its own profiled rotating hubs, four wheel assemblies and four body materials. Validation passed at 9,620 / 3,092 / 1,148 triangles. Unchanged seat and exit nodes.

Reviewed WebGPU HIGH and LOW at 1× and 1.5×. The roof hides much of the interior. Measured the actual 24 posed passenger skins in coach space at tick 510 on each tier. Maximum absolute lateral coordinate was 1.172 / 1.165 m. Inner glass starts at 1.340 m. Highest point 2.360 m against a 2.669 m roof. All within longitudinal bounds, zero render errors. Typecheck and changed source ESLint passed. Next improve the registration sightline, the plain angular tents and the bare ground between them.

## 312–317 · Registration, triage and sleeping tents

[Same two views](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/intake.jpg), WebGPU HIGH then LOW, 1.5×. Deleted the separate overlay desks and canopy. The intake kit now contains a real check-in counter with task lamps, seats and forms, folded white relief tents, a marked aisle, a field clinic and a water point. Outside it are ribbed olive canvas bivouacs, strapped vents and rolled doors. Fitted the small street planters and rebuilt the side-yard pool with hollow air rings. First export overshot the pool rim with the toy boat chimney. Shortened it. Moved canopy seams and edge tape to keep them distinct after packing.

Three problems in the first close views were the flat tent backs, blank intake platform and LOW collapsing into a pitched box. Closed the backs along the full arch, brought the paving back under cable guards and kept hoop seams and vent details at distance. Compared the same twenty stops on both tiers three times. The final distant view now shows the bindings over the whole curved outline. All twelve deliveries passed. Intake 20,124 / 7,420 / 3,588, tents 4,100 / 1,336 / 1,012, planters 2,256 / 1,580 / 480 and pool 1,776 / 1,152 / 756. Source collision meshes still own the layout. No generated physics data changed.

Remaining static models are the parish church, house B, detached garage, hardware store, subway entrance and cellar. Then the live perimeter, plaza, park edges, battle vehicles, lighting and fall.

## 318–322 · Parish and gardens beyond the map rectangle

Added fourteen camera stops. The outer homes at x 94–118 were absent from the regular survey because the district ends at x 85. The expanded series has 319 stops per tier. [Paired frames](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/parish.jpg) include those yards and the west edge of registration at WebGPU 1.5×. The new parish has an open bell stage, rose windows, a copper spire and a separate vestry light. The detached carriage house and saltbox follow the old side porches, hinges and apron. Both initially exceeded eight draws. Carried the masonry tone through the millwork to free a material.

The first frames showed a featureless dark nave roof, a bare side elevation on the saltbox and a thin tower crown. Added standing seams and verge trim, a pair of shuttered side windows and belfry keystones. The first export missed the shared direction constant, fixed before packing. Reviewed all three again. The west street still has a hard grass edge and needs its park layer. Passed all nine models. Church 18,008 / 5,236 / 2,960, garage 5,560 / 688 / 580 and saltbox 15,388 / 2,036 / 1,352. Next the last three placements and the black around the lower room.

## 323 · Last three placements and first full run

[WebGL2 HIGH, ten pairs](fair.jpg). First run of the new static catalogue reached progression at tick 18,728 with 99.7 HP. Rebuilt Kessler’s Hardware around the rear shelter hinge, and the station around the shutter and stair sockets. Added a timber stock cellar with a clerestory, store shelves, hoops, fifteen stairs and a new joint for the brace door. Layered the shop floor around the cutaway and eased the indoor mask into its surroundings. The mask width and scripted convoy overrides are declared in the existing view seams. Hardware 8,534 / 2,622 / 1,288, station 9,906 / 3,130 / 1,729 and cellar 13,968 / 4,340 / 3,084. Nine deliveries passed. Typecheck and changed source ESLint clean.

All 832 placements of 53 types have replacements. Layout inventory identical at the current pins. This did not cover three separate sources of old art. The turn by Lakeshore still shows the simulation fleet through VehicleView. The stair entrance still has two red blocks. Those are in the baked district mesh, along with the remaining 32 party walls, rear retaining wall, row end, four planters, refuse and promenade. The live perimeter is still three old batches. Replace those through their owners. The indoor review also found striped joists, a dark door cut and a weak bulb. Improve these with the lighting pass. No completion signal.


## 324 · Streets from the collider and surface map

Replaced the district slabs with fresh avenue, kerb, marking, lawn, retaining wall, brick, ventilation, coping, planter and quay meshes. The lake has a tide line and wavelets. Shared layouts still receive their own treatment at load. No edits to layout generation, its output or the sim. Typecheck and changed-file ESLint passed.

[Before and after](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/boulevards.jpg) at both qualities. Captured 34 close WebGPU pins each. The metro now sits between two ventilated brick housings, the promenade meets water and the centre markings follow the road. Three weak points on review are the slab cars outside the station, bare rectangular lawns beside the public buildings and the square's repeating checker pattern. Next the six live vehicles, perimeter, park and plaza.


## 325 · Six cars left on the road

[VehicleView before and after](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/live-fleet.jpg). The live fleet now resolves the actor map for the body, while bookkeeping and physics retain the original vehicle definition. Only the six unenterable street cars use these three mappings. Built the missing charred pickup and SUV. All 27 fresh, wrecked and burned rows validate. New burned pickup 9,168 / 2,576 / 1,056, burned SUV 9,148 / 2,716 / 1,192. Both tiers at 1.5× show the fitted bodies with tyres and inset glass. Typecheck and changed-file ESLint passed. First isolated §324 square window 53.34 fps WebGL2 HIGH. Below target, keep open.


## 326–327 · Perimeter, lighthouse and alarm

Both WebGL2 HIGH and WebGPU LOW reached the north line at tick 11,490 with the new perimeter. The old tapered cube and seven sticks are gone. The footing now follows the inward normal on each side so opposite walls agree with their anchors. A folded skirt, hazard tape, tie pockets, curled wire and two-sided enamel signs share three draws. The sign backs read the right way around. The same breach slots carry sag, shake and collapse.

[Four pairs](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/harbour.jpg). In the earlier approach, lavender haze covered the town hall, the checker pattern looked like a board game and the permanent compass competed with temporary destination rings. Enabled the existing panorama setting for the bus, then eased into a cooler smoke fill and amber bounce at the alarm. New staggered courses, inlaid brass bands, receiving lane and a maritime seal carry the lighthouse on the desk flag down onto the square. The fight view keeps the red warnings clear. Typecheck and changed-file ESLint passed for both builds. Next the scripted vehicles, particularly the arrival at the end of Harbor Street, the empty east and west lawns and the stock cellar.


## 328 · Scripted vehicles and the infected audit

[Three actor inspections](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/relief-fleet.jpg), WebGPU HIGH. At tick 5,910 the camera was moved above each actor without advancing the simulation. The first shot along the road hid the truck under a roof and the reverse angle hit a brick wall. The steep inspection angle clears both. Rebuilt the raised cab and banded drum, tracked vehicle and aircraft with a split canopy and animated rotors. The tracked model was one draw over budget until its handle shared the hood finish. All twelve model rows validate. Bowser 6,546 / 2,322 / 1,140, crawler and wreck 6,236 / 2,344 / 1,272 each, Windhover 3,088 / 1,380 / 832. Unchanged links and source actors. Typecheck and changed-file ESLint passed.

Extended the infected observer to L4. Seven WebGPU close stops at 3,150 / 4,850 / 5,610 / 7,902 / 11,490 / 16,380 / 17,280 with observation between them. 19,086 samples per quality covering 18 models and 18 states including turned civilians, fallen, flung and recovering figures. HIGH LOD counts 2,464 / 10,279 / 6,343 and LOW 1,202 / 9,196 / 8,688. Corpses 5 / 2 / 8 per tier set. Every pose used the fitted geometry. Next the west lawn and heritage frontage.


## 329 · Garden courts

[Park edges, WebGPU HIGH and LOW](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/garden.jpg). Brought the Street owner's existing cypress batch into its bed callback. Combined wall-hugging cypresses, flowering borders and a brass wheel memorial at the west court. The open centre remains passable. Six more close pins at the western homes, rear shops, chapel, cellar yard and truck now bring the full sweep to 325 positions per tier. Captured 40 pins per tier. The weaker areas are the exposed stair room at the new eastern pin, the featureless roof margin on the southern turn and the dark lighting around the cellar landing. Typecheck and changed-file ESLint passed.

§328 timing WebGL2 HIGH across eight real-time windows 60 / 60 / 60 / 60 / 54.14 / 59.51 / 60 / 60. The south breach is below the gate. The profile of the same approach on §329 showed a single fireball batch drawing all 192 slots (99,840 triangles), even for a sparse burst. Check the actual live slot range and shadow load.


## 330 · The room seen from the garden

[WebGPU LOW, pin 38](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/yard-cover.jpg). The room is on a sealed eastern island, separate from the hardware entrance at the far west. A single joist was its only roof. Built a timber storehouse with a standing seam roof on the existing cutaway joint. The first pair of bakes caught coplanar rails and posts, so changed to inset panels. 16,476 / 5,024 / 3,660 triangles, three validations passed. The full WebGL2 HIGH run entered the room and finished at 18,728 with 99.7 HP. Roof clears correctly, but the actor reveal is still cutting bands out of the doorway and a very dark lamp beam. Fix the inner view before calling it done.


## 331 · South breach cost

Separated allocation capacity from the draw count on the existing fire, smoke and debris pools. Keep the highest living slot, including delays, and recycle from slot zero when the pool empties. No change to source rates, lifetime, budgets or the game clock. Focused particle and render contract suites passed 46 tests. Typecheck and changed-file ESLint passed. First WebGL2 HIGH breach retest reached 55.81 fps over 120 rAFs, 882k triangles at the mark (the previous 949k included an earlier draw of the environment). This is close to the target, so remeasure the complete build and look for more headroom.

## 332–333 · The retreat and the shop landing

[Paired WebGL2 HIGH, ticks 10,335 / 11,490 / 15,120 / 18,582](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/fallback.jpg). Three weaknesses in the first landing. The doorway vanished in the reveal mask, the lamp arm crossed the courier's face and the dark joists filled more of the frame than the room. The stock cellar now owns its cutaway, with shortened boards, exposed nail heads, a wall bracket, practical light and a steeper look down the stairs. The first light position still obscured the landing. Moving it to the left wall leaves both figures visible in the final shot. The packed room passes all three budgets at 16,396 / 4,960 / 3,612 triangles.

The retreat felt as safe as the arrival. The existing fire pool now reads a level presentation list as each defensive line falls. Two sources build to four and then twelve including the vehicles on the run home. No new hazards. The first north fire sat on bare paving and obscured the player at 10,335. Moved it to the parked truck and checked the same tick on both backends. The player and corgi are clear. Updated the view seam owners after the guard caught missing entries. Typecheck and changed-file ESLint pass. All four full runs reach 18,728 with 99.7 HP. Next check the unseen edges of the roofline and the busiest breach timing.

## 334–335 · Roofs, treeline and seawall

[Three pairs at 1.5×, WebGPU HIGH above LOW](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/roofline.jpg). The close sweep found a repeated green light well on the apartment roofs, bare ground beyond the back fences and an abrupt end to the lake. Put gardens on the walk-ups, added chimney stacks and air intakes to the flats and built fan housings above the shops. Extended the lake and the two receding road mouths behind the boundary. Continued the planted edges with the existing crown batch. The three baked sets pass nine validations. Walk-up 13,312 / 4,612 / 2,016, harbour flats 18,824 / 6,116 / 2,986, arcade 13,703 / 4,503 / 1,872.

Inspected the 325 positions per quality, including the western rail, roof probes, cellar island and all the back lanes. No old placement slipped through. The full-size check at 317 showed flat blue triangles cutting across the ripples. The water and original hazard skin nearly coincided. Raised just the visible surface to 4.8 cm and repeated the sweep. The whole row from the west corner to the east rail now has a continuous reflection. The probe goes over the wall for this inspection. The playable route stays ashore. Both final placement manifests match the previous 832 sites across 53 kinds byte for byte. Typecheck and changed-file ESLint pass. Next compare all four final routes and time the breaches with one browser.

## 336 · Full replay and a second performance peak

[Eight paired campaign stops](fair.jpg) use the original pre-rebuild baseline from before229. The arrival no longer looks straight down at the coach, the square keeps its landmark during the fight and the final interior carries through to the top of the stairs. The pillars, crest, flanking shelter banners and lit door take their cues from the civic and safe-zone boards. In the new view the square's centre reads from the coach. At the close camera it works as an orientation mark between waves.

Seed 1 at 1440 × 900. WebGL2 and WebGPU at HIGH and LOW all finish at 18,728 with 99.7 HP. Zero render errors and all 108 comparisons of tick, position, yaw, visibility, phase and HP match the original WebGL2 HIGH run. Six of six L4 fingerprint cases match. The longer fingerprint runs end at their 14,400 tick limit. Typecheck passed, ESLint on all 36 TS and MJS changes passed and both architecture projects passed 109 tests. The local changed-test runner deferred under load. After both browsers closed it ran 174 tests across 49 files on one worker, all passing. The 75 asset validations include both vehicle damage chains.

The approach at 1,730 submits more geometry than the most crowded fight. Added an independent timed entry at 1,640. This keeps the original eight windows paired at their original starts. Next review the live measurements before release.

## 337 · L4 acceptance · 14 Dec 2026

[Frame measurements](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/fair-times.csv). Matched all 32 live starts to the earlier route including position, HP, visibility and phase. A single headless browser ran one backend at a time at 1440 × 900. The two busiest battles are the south breach at 7,812 and the north defence at 11,420. South HIGH WebGL2 59.51 → 60.00 fps and WebGPU 60.00 → 55.82. South LOW 60 → 57.60 and 60 → 60 respectively. North held 60 across all four. The extra arrival view covers tick 1,730 and holds 60. The south fight has the tightest margin. Nine WebGPU HIGH frames exceeded 25 ms there.

| Renderer | Tier | Load s | Lowest mean fps | Worst p95 ms | Slowest frame ms | Arrival fps |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | HIGH | 3.89 → 3.19 | 59.02 → 60.00 | 16.8 → 16.8 | 33.4 → 16.8 | 60 |
| WebGPU | HIGH | 3.67 → 3.03 | 60.00 → 55.82 | 16.8 → 33.3 | 16.8 → 33.4 | 60.01 |
| WebGL2 | LOW | 3.62 → 3.40 | 60.00 → 57.60 | 16.8 → 16.8 | 16.8 → 33.4 | 60 |
| WebGPU | LOW | 3.40 → 2.89 | 59.51 → 60.00 | 16.8 → 16.8 | 33.4 → 16.8 | 60 |

The three remaining second-pass concerns are the occasional long frame under siege, repeated upper windows in the north row and the contrast of silhouettes in the densest crowd. The first-pass gates pass. No changes to the layout or gameplay. Next rebuild L5 only, starting with the shared district viewed from the cellar.

LEVEL DONE: L4

## 338–341 · L5 opening, 14 Dec

[WebGL2 HIGH, two lenses and the cut to the lane](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/transom.jpg). The seed 1 baseline reaches progression at 12,789 with 100 HP. Revisited four boards. The decay kit uses cut-through silhouettes, thick exposed masonry and dark pockets under slabs. The vehicle board keeps the tyres and hollow windows clear even on a burned shell. The park sheet alternates low borders with tall trees and bright isolated scraps. The weather board has a cool overcast fill with warm shafts on a few selected surfaces. The first three weaknesses were the room isolated in black, intact-looking shops and a flat red wash across the entire route.

Fitted the stock cellar from the end of the convoy story. A broken shop floor, high transom, brick stubs, joists and split masonry now surround the room. The first field light blew the floor out. Reduced the spill and lifted the view past the railing. The second version sent rays from opaque panes and revealed a bush through a gap at wide zoom. Glazed the openings, banked the debris against the near wall and softened the edge. The beams and drifting dust use the practical light batch. The outdoor view retains the story gloom and separates daylight from the warm lamps. Checked through tick 580 on WebGPU LOW and WebGL2 HIGH. Typecheck and changed-file ESLint pass.

The district probe initially photographed black outdoors. The simulation was outside while paused presentation time still held the old cellar mask. Stepping the existing effect clock after the exit cleared it. Added 55 route and side pins to the 285 lattice positions and nine cast probes. The layout reports 889 placements, 68 model and decay combinations. Next replace the street kit, including all seven devastated landmark shells, the backyards, wrecks, cave-ins and the concourse.

## 342–343 · Street survey and the first four hollow shells

Inspected 340 cameras on each WebGPU quality at 1.5×. The equal manifests cover the following old art. The active inventory is the town hall, chapel, hardware store, apartments and retail fronts including repeat rows, the station, cellar and garden buildings, utility and privacy fences, lamp standards, hydrants, mailboxes, signs, benches and bins, flower beds and boxes, hedges, fruit trees and neutral canopies, washing lines and paddling pools, cars and trucks including the convoy and school buses, barricades, bag stacks, posts and collapsed nests, masonry heaps, craters, broken signs, dropped belongings, glass and cue props. The same wall block, first paving mesh and hard end of the water persisted right to the map edges.

[Approach pairs at both tiers](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/empty-bays.jpg). Replaced the 32 hardware store, apartment and terrace placements with hollow W5 builds. The new Blender recipes have real openings, uneven stepped breaks, surviving balconies, shelves, sheared floor slabs and narrow exposed joists. The delivery door and shelter sockets remain aligned. Deleted the former hardware and pharmacy overlays. Applied the existing fitted vehicle, street and garden models at their original sites.

Budget failures were a ninth draw on the shelter lamps and an overhanging beam on the arcade. Shared the unpowered lantern finish with the ash and cut the cantilever to span the remaining wall. The arcade frame also overlapped its header on the coarser models. Measured the actual overlapping triangles and shortened the joinery. The 24 checks across four intact and four ruined sets now pass. W5 walk-up 22,220 / 5,412 / 3,204, flats 24,552 / 5,976 / 3,588, shops 24,519 / 5,963 / 3,132, hardware store 12,290 / 3,198 / 1,740. Typecheck and changed-file ESLint pass. The three weakest areas are now the plain boundary uprights and empty horizon, the school bus shell and the blank patches between ruins. Next the remaining vehicles, outbuildings and imposing civic silhouettes.

## 344–345 · The way back across the square, 14 Dec

[WebGPU HIGH then LOW, 1.5×](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/vaults.jpg). The church seen down the lane now has a hole through its copper roof over tipped pews and broken rafters. The clock stands above a split gallery and fallen column. Compared both to the L4 silhouettes. The nave, the projecting pediment and the west galleries now read very differently while the rose window, bell, thresholds and lantern establish which buildings these were. The school coach on the lake road is the yellow wreck. The two in the square are the separate burned build with a stripped roof. The broken porch failed a coplanar check on a coarse LOD. Inset the end of the broken member at the join and re-ran validation.

Triangle counts from the packed assets, near / middle / far. Burned coach 8,720 / 2,640 / 1,140, boarded saltbox 16,268 / 2,276 / 1,592, ruined bell tower 13,788 / 4,528 / 2,792 and civic centre 18,976 / 6,244 / 2,460. All checked variants pass. Checked all decay keys against the visual mapping. None falls back to intact. Typecheck and changed-file ESLint pass.

Three weakest things in the 55 paired locations are the hard cut of the lake edge, the clean picnic colours and uninterrupted green grass around the destroyed houses, and the conspicuous geometric rings in the crater models. Next the ground, waterfront and fair pavement, then fresh impact and debris models.

## 346–348 · Broken lines, 14 Dec

[WebGPU HIGH then LOW at 1.5×](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/barricades.jpg). Reused the rebuilt district owner's quay, shelter belt, boundary walls, gate, road and kerb survey. The composition supplies the lighthouse mosaic to the later scene. Removed the old compass plaza and stair decals. Drag marks follow the last convoy turn. New shifted joists and plaster fragments sit against the actual shells, with sprung suitcases and spilt glass beside the wrecks. Eight authored assets replace the generic crater, wall collapse, rubble, sandbags, sign, tanker hole and two cue props. Packed triangles near / middle / far respectively 3,140 / 668 / 440, 2,244 / 504 / 348, 1,452 / 252 / 156, 3,928 / 2,088 / 936, 432 / 160 / 144, 5,668 / 1,420 / 1,096, 468 / 300 / 128 and 632 / 248 / 216. All 24 checks pass.

Three findings from 346. First the hall cut left an isolated triangle. The existing whole-building reveal removes the shard at pin 4. A faint stippled outline is still visible. Second the tanker stood within a luminous rectangle. Probed transformed vertices at pin 46 and traced these to the walkable step caps. Now use the non-emissive, jointed stone finish. Third the old markings were still in frame. The glTF loader splits some named surfaces into groups, so matching only the child name skipped the replacement. The shared site lookup now handles both mesh and group forms and emits exactly one surface per slot. This also corrects the same site's split meshes on the inbound visit. Generated map and solids untouched.

The first 347 preview ran while registering assets and failed on an unknown model. Discarded it. Rebuilt 347b and 348 after the assets were complete and checked the two sets of 55 LOW and HIGH positions. The previous triangle and glowing rim are gone. Typecheck and changed-file ESLint pass. Next the station silhouette, the exposed stair pocket and the conspicuously clean foreground trees.

## 349 · The last stairs

[First stair trial](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/arrival349.jpg). Checked through 12,760 on WebGL2 HIGH and WebGPU LOW, both at two zooms. The damaged station uses exposed iron ribs, rear glazing broken through to the sky, a roundel and dark channels around the moving door. The adjacent concourse is a new kit with ten cast columns, tiled walls, service doors, turnstiles, booth and waiting benches fitted to the station survey. A lip overlapped the hall floor on LOD1. Recessed the floor edge before validating all nine station files. Concourse 16,368 / 5,392 / 2,612 triangles. Entrance 11,493 / 3,597 / 2,203. Strict fingerprints match 6/6, including both complete cases at 13,680 in the separate fingerprint runner.

Three failures in the trial. At 12,510 the open shutter remained as a silver rectangle above the group when the canopy cut away. The returns read like notice boards and dissolve during descent. By Sam's rescue the weather layer blanketed even the paint on the highway, erasing the road and flattening the vehicles. These are next. No change to the storm clock or the shutter timing.

## 350–352 · Ash and the stair pocket

[WebGL2 HIGH, consecutive versions](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/platform.jpg). The ash had reached full opacity, replacing upward-facing surfaces with one swatch after the first minute. The view now shows fine dust with 21% peak coverage. Snow, the storm timeline, tracks and the quantity in the simulation are unchanged. The road paint, pharmacy roof and yellow coach survive the storm. Replaced the generic walls around the stairs with porcelain returns, small route diagrams and a cut-down railing. The pinned shutter material had defeated the ordinary building cut. Removed that special case, keeping the existing whole-placement hold at closure. A second check showed grass through the steps. Applying the existing deck reveal to the stair asset now keeps the treads intact. Rounded the marquee lettering. Fallen registration and supply signs and sagging fair flags hang from the existing line of pallets.

Round 350 and 351 reached progression with 100 HP at 12,789 on all four combinations, zero differences against the 33 marks per route. The first architecture check found undeclared use of the shared district model mapping and whole-building fade. Registered both consumers and reran both suites, 109/109 pass. All 889 resolved placements, 62 source IDs and 68 model and decay pairs have replacement models, 61 distinct destinations. Validated 276 packed files including all LODs and decay variants. No mapping drops a requested damage state. The updated entrance is 11,530 / 3,634 / 2,233 triangles.

The 351 WebGPU sweeps agree at 340 positions per quality. Three weak spots were the disappearing concourse below the crowd at the north fence, bare beams ending in space, and the lack of confidence about corpses settled before clip observation began. Preserve the full platform outside the stair scene, return the beams on brackets and mark the edges in glazed tile. A coplanar service wall failed validation after compression, so the side return now ends inside the wall. The revised concourse is 24,114 / 6,786 / 3,044. Extended the inspection to read settled corpse pages. The 351 hooks saw 2,997 fitted poses per tier across five pedestrian models, the alpha suit and butcher, without a legacy mesh. Next confirm the north fence in the new sweep, inspect the static bodies, recheck both renderers and time the peak.

## 353 · Platforms and casualties, 14 Dec

[North fence at 1.5×](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/concourse.jpg) compares passes 351 and 352 on WebGPU HIGH and LOW. The deck stays under the queue, the return now meets the last column and the tile border is visible from outside. Repeated all 340 outdoor stops on each tier with identical placement manifests. On each tier 318 images matched the previous review byte for byte. Inspected all changed frames including the corners behind the brick flats.

The first two attempts to count victims from frozen instance pages returned zero. The authored street casualties enter as finished civilians who still retain health. Instrumented the actual instance writes as well. At nine bot stops per tier, 33 distinct authored victims across all six models contributed 881 fitted poses, alongside 2,997 fitted infected poses across five pedestrian models, the alpha suit and butcher. That is 3,878 / 3,878 fitted at each tier, including three falls, rising, both staggers, shamble, sprint, lurch, frail and idle. No frozen instance was present at these stops. The counts measure repeated draws, not distinct actors. Four of the 37 authored casualties were outside this bot sample.

[Eight route pairs](embers.jpg). At each of 33 marks per configuration, seed 1 matched the prior position, tick, visibility, phase and HP on both backends and tiers. All four ended at progression 12,789 with 100 HP, no render errors. HIGH peaked at the pharmacy, 555,240 triangles and 200 calls at tick 7,350. LOW peaked at the square approach, 257,483 triangles and 156 calls at 3,340. Strict fingerprints match 6/6 again. Typecheck, changed-file ESLint, both architecture suites (109 tests) and validation of 276 asset files pass. Next measure live frames with the browser alone and finish the changed suite.

## 354 · L5 acceptance, 14 Dec 2026

[All 37 placed casualties, HIGH above LOW](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/quiet.jpg). Corrected the entry above after enumerating the actual list. Four people fell outside the nine bot stops. The separate paused camera survey visits every finished civilian, including the 14 guards. Both tiers used the fitted LOD1 for 37/37, with no missing instances. Reproduce with `node docs/reports/astra-cast/infected-route.mjs 4671 victims high L5 --casualties` against the local QA preview, then repeat with low.

The changed suite ran locally and passed 174 tests in 49 files. A single headless browser at 1440 × 900 on Metal measured 60.00 fps or better across the three common windows and the additional pharmacy peak for both backends and tiers. Worst p95 16.8 ms. [24 comparable windows](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/embers-times.csv) and [full timing notes](README.md). Live placements number 885 on both surveys. Four debris piles listed in the 889-entry source layout are absent from both surveys. Left the rules and layout alone. Next is the Lakeshore shelter, with first-person controls and a continuous path into the dark.

LEVEL DONE: L5

## 355–359 · Inside Lakeshore, 14 Dec

[First lens trial against the overhead route](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/first-look.jpg) and [input sequences](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/thumbs.jpg). Baseline 11,652 ticks to result with 100 HP. All 32 bot stops still match on WebGL2 HIGH and WebGPU LOW. The latter is a route check only. No level acceptance yet.

Revisited the interiors board for luminous shop fascias, staggered ceiling heights, repeating warm and cool doorways and much smaller objects above the counter. The effects board separates the hot core of a flash from the surrounding amber glow and confines blue spill to a few surfaces. The first three weaknesses in the overhead comparison were the absence of an enclosed station, daylight through the tunnel and a string of simultaneous white impacts hiding the front line. The 1.5× WebGPU survey found 179 placements with 23 original IDs in D-SUBWAY on both tiers. The station, track, tunnel, maintenance passage, shelter camp and exit all need new geometry. The remaining inventory is the red lamps, cargo bags, barriers, medical coolers, crates, pallets, mats, refuse, folding and broken chairs, benches, cones, wreck, backdrop houses, fuel crater, radio and shopping cart. Include hatches, switches, shelters, bridges and the night street in the replacement.

The display uses the existing playable lens. Movement and aim map to the same horizontal direction. Look uses relative mouse motion, pointer lock after a canvas press, the bound aim keys or a free right thumb. The first camera exposed empty space in front of the player. A first pass isolating the arms showed the wrist more than two half-screen heights down. The wardrobe now selects arm triangles from the actual registered survivor skin and keeps the current upgrade islands, animation, hand sockets, equipped object and IK. The camera height and angle set the shoulder frame. The main view instance and ordinary pose return for story shots. No separate character asset or model download.

A pause in the capture script was accumulating whole volleys of light at one instant. Advanced the presentation clock during the sampling interval and capped flash size close to the camera. The two frame timings are intentionally different in the first lens sheet. The earlier capture had retained stale particles. The fixed centre sight initially looked for a HUD class missing in the QA shell. Attached it at the game root. The live input check sampled 18 keyboard, 20 mouse, 24 landscape touch and 15 portrait touch forward frames. Heading changed by 0.576, 0.673, 0.375 and 0.769 radians respectively. Aim dot movement exceeded 0.99 throughout and all four registered an attack. Tests exercise thumb contacts in both orders. Split two long existing input tests at their independent setup boundaries. All 12 pass, along with typecheck and changed-file ESLint.

Three weak points remain in these views. The starting aim faces an empty side of the hall. The crowd fills the frame during the retreat. The axe clips the edge of the portrait view and disappears below the frame in a low carry. Next rebuild the shelter and both platforms at eye height, restore clear space above the moving column and bring the weapon silhouettes inside the narrow view.

### Needs gameplay hook

The simulation accepts planar aim. Vertical look moves the camera and wrists, with no change to hit resolution. A distinct high or low point of impact would require pitch in the simulation. No such input was added.

## 360–361 · 14 Dec · From the shelter floor

Replaced the station model, preserving the connection points and volumes while moving the vault overhead. The three tiers passed asset validation at 11,744 / 6,000 / 2,772 triangles. The opening at tick 49 used to look out into open space. A stationary four-car train now fills the far siding beyond the walk, with a window strip behind the dividers and a destination plate. Faience friezes, relief bands in the floor, suspended directions, ticket windows and the service entrances form the sight lines. The lit circuit now admits room colour before the blackout. WebGL2 HIGH bot reached tick 5590 and the changed files passed lint and typecheck.

Three weaknesses from reviewing 49, 1000, 2290, 3340, 3640, 4170, 4650 and 5590 against the interiors board and before355. The reverse side of a suspended sign sent players away from the tunnel, so its arrow now follows increasing world X. The shrouds on the ceiling strips hide their lenses. The old permanent half-vault exposes empty sky on the retreat, especially behind the people running towards the camera. Next rebuild the full arch, make the light sources visible and seat the lanterns and rest kits on the floor.

## 362–370 · 14 Dec · From the sleepers to the pump rooms

The platform and running tunnel now use the same rebuilt rails, flanged clips, drainage channels and walks. A continuous barrel vault and its concrete ribs replace the cutaway. Recesses leave a clear mouth at each of the five service corridors. The hatches retain warning, drop bar and broken phases. Retired the quilt overlay along with the old camp mesh. The replacement includes folding legs, baffled duvets, towels, a carrier for six thermoses and a pair of lanterns. In the pump rooms two induction drums share one header and each signal cabinet has its own needle gauges.

Validation first found flush metal and dark faces at rail joints. A shorter channel alone still left a flange clash in LOD1. Rebuilt the profile as a non-overlapping stack and inspected contact coordinates for all tiers. Restored a missing distant lantern bail and inset the service roof away from the piers. Fifteen clean validation rows for station 12320/6576/2796, track 2968/1800/648, tunnel 7700/4924/2180, service room 4688/3280/1312, camp 5116/2772/1484.

At 369 the WebGPU LOW full bot ended at 11652 with 100 HP. Typecheck and changed-file ESLint passed. The new survey uses four headings at each of 117 stops. Its first sample showed three weaknesses. The service-room shutters opened onto featureless space at 320–323, now closed off beyond the portals. The dark escort crushes several faces into the bottom of the frame. The night street has a dead horizon on three sides and old props. Next address the lamps, gates, medical kit, exit and perimeter. The unmodified bot skips the optional headlamp at (1.5, −2), confirmed by the mission flag and light uniform from 49 through 11480. A separate pickup run must check looking with the lamp while the regular route remains playable without it.

## 371–375 · 14 Dec · From the gate to the overpass

Replaced the service gate in its existing slot with a real open grille. Removed the material cutout. The case and caged beacon now use registered display assets. The new street stair retained the gate pivot and attachment points with new treads, a handrail and roller ends. The old exit model still serves the next level until its own rebuild. Validated all 27 GLBs. Gate 1392/392/192, beacon 516/268/132, case 924/252/204, stair 8908/5244/2592. The generic wreck trait now selects the damaged version when a district maps a wreck to a fleet asset that offers one. The view above the steps spans a boarded street of eight businesses, a viaduct and a layered nighttime city.

373 failed to load. The cypress function returned finished geometry, while the model helper takes a Sculpt. Reused the existing planting batches instead. At 374 WebGL2 HIGH reached 11652 with 100 HP, changed-file lint and typecheck passed. A separate WebGPU HIGH walk detoured to the optional lamp before returning to the route. Verified lit floor, track edge and moving figures with the flashlight flag set at 49, 2260, 3340, 4170, 4650, 5590, 7310, 8720 and 11110.

Three issues from this review. A tiled horizon painted the moon four times. It now rises on one side and sits above the viaduct. The two sides of the street repeated the same shop signs. All eight now have their own names. The rear of a side room still shows a seam, and the back of the street needs more depth at the retaining wall. Next close those returns and check the portrait carry and flashlight against the same views.

## 376–379 · 14 Dec · Eye line, blackout and all four directions

At the default phone width the head of the carried item fell outside the frame. Moving the arm as a unit brought it in but the upper sleeve filled the near plane. The view now selects forearm triangles from the equipped skin index and restores the original on exit. Both survivors, all five outfits and all three detail tiers passed the index and restoration checks. The beam now follows pitch as well as heading. The camera rises gently above the escort in the retreat and eases down at the exit. A separate detour to the lamp at (1.5, −2) confirmed the lit floor and moving people in nine WebGPU HIGH views through tick 11110. The normal route still works in darkness.

Three weak spots found in the 468-heading survey per tier, beyond the bot route.

1. The original valve wheel in the pump room and the distant camp could still appear. Three old static caches survived a GLB change. Regenerated the maintenance and camp bakes from the registry, then checked the new drums, cabinet doors, folded bedding and lanterns. Running the bake without installing the level registry failed. Loading the normal install entry first fixed it.
2. Looking back from the last tunnel bay showed the skyline through the tracks. Raised the western backdrop clear of the tunnel. Filled the tile return by the service doors and capped the siding.
3. Two stair views were below the pavement. The survey was sampling the gap between flights. It now covers both actual paths at z 15 and 17.30.

Repeated on WebGPU at 1.5× HIGH and LOW with 121 positions × four headings per tier, including both stair runs and all five pump rooms. Matched all 179 placements in 23 families. Rebuilt assets include station 12320/6576/2796, camp 5116/2772/1484, track 2968/1800/648, tunnel 7700/4924/2180 and service room 4844/3436/1360 triangles. All 27 asset checks passed. The rest of the sweep covers the new beacon, case, gate, exit stair, chair pair, crates, pallets, rug, belongings, bags, benches, cones, barriers, radio, cart, damaged saloon, houses and crater. Across 12 infection sources and 13 clips, 1282 fitted pose observations per tier and zero misses, including knockdown, recovery and three deaths.

Four full bot completions, 11652 ticks, 100 HP, 128 aligned checks, zero differences or render errors. All six strict fingerprints matched. The keyboard, pointer, landscape touch and portrait touch runs each advanced, turned and acted. Typecheck, changed-file lint and 109 architecture tests passed after declaring the lens and model owners. Next check frame pacing at the platform crush and during the retreat before signing off.

## 380 · L6 acceptance, 14 Dec 2026

[Overhead vs eye level](tunnel.jpg) · [Close sweep](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/northgate.jpg) · [Live controls](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/thumbs.jpg) · [Beam detour](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/lantern.jpg) · [32 paired timing samples](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/tunnel-times.csv).

One headless Metal browser at 1440 × 900. On WebGL2 and WebGPU, both HIGH and LOW held 60.00 fps during the shelter, breach, retreat, street exit and an additional window spanning the draw peak on the platform. Worst p95 was 16.8 ms. HIGH setup took 2.09 s and 2.05 s respectively. The touch location badge wrapped the final letter onto its own row. Sized the label independently of the radar on this view. Rebuilt and repeated all four input sequences. Both phone views now read on one line. The objective stays clear of the centre sight. The escort can fill much of the stair view.

The local changed runner initially deferred twice while the machine was busy. After the timing run it passed 179 checks in 49 files on one worker, with 42 files deferred by the planner. The separate architecture and strict simulation checks above passed. Next up is the night evacuation.

LEVEL DONE: L6

## 381–382 · 14 Dec · The Ruined City baseline

Read the decay, wreck, heavy transport and fire boards again. Three weaknesses in the previous route and the 496-position WebGPU 1.5× sweep at both tiers. The 170 m approach is largely a blank blue slab between single orange pools. The dark figures merge into that slab during the rush and the red haze at departure erases the city. In the side streets the old box walls, fence panels, hedges, branches and vehicles still dominate. The references layer broken masonry and broken stripes around a wide clear lane. Fire should have a white core on the street and a copper reflection under the silhouettes.

Found 591 live placements of 55 types. The replacement list covers the two walkups, arcade, hardware store, church, pharmacy, supermarket, civic centre, metro building, houses, café, shed, street stairs, hedges, flower beds and boxes, small bush, three tree kinds, privacy fence, washing line, pool, benches, street lights, signs, hydrants, light tower, cases, bins, barriers, furniture, bags, spilled hessian, glass, luggage, both crater types, rubble, gables, four civilian body families, damaged cars, both army transports, tank, parked buses and the live coach. The two abandoned gates were the only placements without a rebuilt model. Rebuilt the gate in its existing slot with a sheared concrete shoe, diagonal bands, bent striped arm and stacked hessian. Preserved the four original collider records, sockets and footprint. All three asset checks passed at 1268/524/172 triangles.

Seed 1 retries the early rush, then finishes at 9433 with 100 HP. All timing runs used one Metal browser. The previous shelter approach, wave and boarding were at 60 fps. In the east mouth of the corridor HIGH fell to 48.65 WebGL2 and 38.92 WebGPU. LOW was 54.14 and 57.14. A separate trace at 7010 found 146478 middle-tier civilian triangles in the shadow pass alone. A WebGPU instrumented 180-frame sample averaged 4.71 ms for the civilian update and 7.27 ms for drawing. Single-tick frames averaged 7.57 ms for simulation. Next bound repeated pose and shadow work, then rebuild the street, towers and evacuation lights around the existing route.

## 383–387 · 14 Dec · The ramp and the crowd

Three things to fix from the first return to Northgate. The infantry behind the front rank still competed with the player for pose and shadow work. The relief on the approach ignored the steps. There was no visible distinction between the last afternoon and the next night on the civic blocks.

A first attempt to point at the rebuilt shops failed the loader. This world requests W6 and the standing ruins stopped at W5. Authored and registered W6 at all three distances for the seven affected buildings. All 63 checks including the earlier stages passed. Added a sloping camera and a cooler roof light with warm ground bounce. The new road mesh follows the five-metre terraces. Its street dressing is next.

The first cast budget reached 41.07 WebGPU fps. A trial retaining the last shadow image briefly reached 55.39. With the actual camera and moon guard the 180-frame trace gave 54.28, still short. Keep the nearest bodies and action clips at full rate. Reuse a distant world pose only within a single jog step and never drop the foot solver. Continue profiling with the full lights on.

## 388 · 14 Dec · First full street review

Clean typecheck, changed-file ESLint, all six L7 fingerprint cases identical. Empty 16 samples, complete 74 at 8880, retry 84 at 10080. The WebGL2 HIGH route completed at 9433 with 100 HP. Removed the previous three road paintings, reflector piles, old portal and stair meshes. The street now follows the terrain mesh. The paired exit uses the rebuilt stairwell, the broken approaches have mobile searchlights and the coastal stop has a lit shelter. Traced the moving bus to the evacuation set piece, distinct from the static school buses. Its view now requests the relief coach with its wheel pivots and retains the original passenger roster.

Three failures in the 42 close stops and 29 bot marks. At 7810 the white cone blows out a large part of the crowd. On the station deck the land surface spans the well, so the player stands on a black rectangle behind the header. The alleys and the plaza lose the broken edges, silhouette and fire bounce in the decay and lighting boards. Reduce beam density, give the closed station a metal deck at its real support height, then rebuild the edges, lay-bys and civic ground.

## 389–393 · 14 Dec · Pose transfers

After adding the lighting the real 120-frame corridor window measured 43.37 WebGPU HIGH. Traced the texture write to three.js. The WebGPU backend submits the entire DataTexture, including every clip and unused transition. A first version packing only the civilian batches measured 54.97, still short. A longer trace captured an 83 ms frame. The shared palette now keeps all corrected and outgoing rows on the CPU and uploads a finished row per draw slot plus the inverse binds. Removed the redundant vertex blend and the previous upload path. The lab uses the same palette. This keeps the fitted skin and both contact solvers. Slots are independent of actor IDs and clip frame indices.

The close review now shows a shutter behind the turnstiles, radial hospital paving and a translucent blue-white sweep over the road. HIGH was 52.18 in an intermediate pass. The first test used a nullable texture type and an early escort trial named two nonexistent clips. Typecheck caught both. Switched to the real gait names and verified 47 focused render tests, including a swap between a corrected pose and a fractional transitioning pose, plus typecheck and lint. Next improve the remaining cost with the complete escort, then compare the whole route and check the alley edges.

## 394–396 · 14 Dec · Perimeter, coverage and texture transfer correction

I misread the first upload trace. The underlying Three backend does upload the whole texture, but this repo already wraps it with TextureRanges. The first compact test sent many adjacent updates which that wrapper merged. Removing the ranges in the second test bypassed the wrapper. Sampling found 1.57 ms per frame in writeTexture. Each crowd batch now submits exactly one span of occupied poses through the existing texture owner. A dedicated HIGH Metal WebGPU window at 7040 reached 60.00 fps, p95 16.7, peak 16.8 ms. This was an intermediate street build, not the final performance matrix.

Inspected all 496 close stops on both tiers in 395, comparing with 381. All 591 placements match byte for byte. The swinging lights leave room for the horde now. Three misses. Stop 15 on the north branch saw the reverse approach to a horizon panel at point blank range. The step bands at both edges of Northgate still looked empty and the perimeter was a plain slab. The branches through Harbor Street, the alley and the quay still had the old road surface. Set the ridge outside the camera footprint, added the drainage grates on each generated ledge, changed the shared rail recipe to a low shoe with open posts, metal beams and amber lights and rebuilt the side roads. Added masonry, lost luggage and bent ties around the wreck footprints. Repeat the sweep before accepting.

## 397 · 14 Dec · Both Northgate routes

Reviewed the replacement skyline at stop 15 and the complete 496-stop district survey again at 1.5× on WebGPU HIGH and LOW. The north branch is clear. The exposed curb, quay and west alley all keep their own surface treatment. Camera stops and all placement records still match the old survey byte for byte. Of 10,323 HIGH and 10,326 LOW infected draws, zero used an unfitted mesh. The nine sources include turned residents and guards. Sixteen poses cover pursuit, strike, impact, collapse and recovery as well as 378 corpse observations per tier.

The guard suite exposed stale ownership declarations for framing, lighting and two convoy commands. Corrected the declarations and reran both architecture projects, 109/109 pass. Next check the four full routes and measure both horde waves without other browser load.

## 398 · 14 Dec · Convoy regression proof

All four seed-one completions reached the result at tick 9433 with 100 HP. All 116 comparisons to the original WebGL2 HIGH route matched on tick, phase, transform, HP and player visibility, with no browser or renderer errors. Each mark has the game camera and the 1.5× capture. See [the eight paired moments](ashes.jpg) and [the side street pairs](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/quay.jpg). The WebGPU LOW sheet includes stop 15 on the second evacuation route, along with the fire at stop 21 and the opposite yards. The largest submission was 917,909 triangles on WebGPU HIGH as the coach leaves.

Typecheck and changed-file ESLint pass after the ownership edits. test:changed initially deferred while the two headless browsers were busy. Reran on green locally with one worker, 50 files and 182 tests passed. Now measuring 120 live frames each on the first wave, the second wave and the extra draw peak at departure, as well as all original route timings.

## 399 · 14 Dec · The Ruined City acceptance

[32 matched timing windows](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/ashes-times.csv) plus eight additional checks, 120 live frames each after 30 settling frames. In the largest crush, WebGL2 HIGH rose from 48.65 to 58.54 fps and WebGPU HIGH from 38.92 to 60.00. LOW went from 54.14 and 57.14 to 60 on both. The entry at 7040 now submits 163 draws and 564,805 triangles on HIGH. The separate tick 7750 window held 60 across all four configurations. The departure peaked at 33.3 ms WebGL2 HIGH and 33.4 LOW, averaging 59.51 on each, with WebGPU at 60.01 and 60. The cold WebGL2 HIGH level launch took 13.77 s, longer than the warm timing. The README records both.

All checks above passed. The layout, traffic, collisions, attacks, retry, passenger roster and ending remain under the original simulation. Next work on The Zoo only.

LEVEL DONE: L7

## 400–401 · 14 Dec · The Zoo baseline

Revisited the zoo, infected animals and park boards. Use amber lamps against pine green, real stone piers and a paw crest framing a counter, layers of rock and foliage at the water, raised climbing decks and distinct shelters. The animal silhouette and warning lanes have to survive those changes. The first run left frozen particles across the route. Repeated it with a moving effects clock and 15 individual steps before each shot. The original seed-one route ends at tick 23485 with 100 HP. Surveyed the whole 300 × 240 m district on a 9 m or tighter grid with 54 extra close pins for gates, the two public loops, loading, escape and outside streets. Captured 972 WebGPU stops per tier at 1.5×.

Three biggest misses in the old art. The same thin bars and hard white thresholds frame every encounter like a cage maze. The flat red pond, lion box and empty paddock have no banks or silhouette. The arrival faces the blank back of a building and the bare promenade carries the group to another anonymous room. Even the brightest patrol lamps leave large pools of black. Replace the entrance, enclosure furniture, all baked dressing, walking surface and the lighting before grading this again.

The actual inventory is 2,325 placements in 56 families. Of these 934 are fence sections, 344 flowers and 451 trees before counting dead trees. Also found park lamps, bins, utility poles, beds, four types of hedges and shrubs, three zoo buildings, garage, petrol station, grocery, shop row, apartments, houses, tunnel mouths, corridor, watch towers, cover, log, reeds, rack, trough, climbing deck, shelter, garden walls, service cases, barrow, benches, cooler, hose, sprinklers, barriers, parked cars, lorry, wreck, beacons, spots and traffic fittings. Share the rebuilt street collection, depot fleet and subway service corridor. Rebuild the dedicated fittings in place. The perimeter, keeper gates and unplaced scenery need separate coverage.

## 402–404 · 14 Dec · Enclosure set and fittings

Built the three ticket and animal buildings, all seven habitat props and six tunnel mouths in place. Added the outdoor fence, leadwood, coneflowers, plinth and petrol station to the manifest. The existing kinetic barriers now use one instanced construction per bay with the keeper mark and shoe at ground level. Retained the original gate logic. The first export caught 11 draws at the ticket hall, 10 at the shutters, two overlapping courses, and an undersized flower. Consolidated finishes on the roof and shutters and moved the offending reveals. A second flower using bevels varied in width between LODs, so switched to shaped leaves. The trough was still generated from the feeder file. Assigned its own build script and rebuilt it. 48/48 asset validation rows now pass. LOD0/1/2 triangles include the gate 9176/1672/1092, keeper rail 1700/240/168 and climbing frame 1060/216/96.

The baseline plaza reached 54.55/54.97 fps HIGH and 55.39/56.70 LOW on WebGL2/WebGPU with a 66.6 ms hitch across all four. The herd on WebGL2 HIGH hit 133.2 ms. Check the first encounter transition, shadows and first-use uploads after the replacement ground and set dressing are visible.

## 405 · First full night trail · 14 Dec, 05:55 CET

WebGL2 HIGH followed all 48 original route samples. The plaza at tick 4310 measures 50.70 fps WebGPU HIGH. The CPU profile shows the escort, exact projected body bounds and draw submission competing with long simulation ticks. Keep simulation intact. Trial the existing dense escort policy on this cast.

Three weaknesses against the zoo boards and live fight framing
1. The flamingo pool is clear teal even as the dialogue calls out the red pond. Paint a plume into the pool and keep the attack red distinguishable.
2. The big-cat camera loses the cliffs. Cover looks like pegs and the long runs through the fights are empty. Build the foreground around the actual cover, with forage, tracks and denser bank silhouettes.
3. Distant stripes wash out and LOW never selects the foreground animal mesh. Check both paired forms in the normal crowd system, with real LOD and state receipts.

## 406–409 · 14 Dec · Enclosure detail and population

The paired animal models can now take a foreground slot on either quality. The existing screen-space budget, retention distance and per-role cap still apply. The inspection used the delivered indexed GLB triangle counts for fitted animals, whose meshes lack a detachable human head. All 1,698 samples on each tier matched the fitted body checks. LOW showed 1,079 / 596 / 23 samples at LOD0/1/2, HIGH 1,422 / 189 / 87. The live sample includes seven infected animal types and five human finishes, attacks, staggers, get-up, deaths and 23 corpse records per tier. The damage flash can still tint a zebra for a few frames.

The original 84/48-triangle cover lost its profile. Two exports exceeded the middle and far mesh limits (188 vs 150 and 60 vs 56). Changed the edge allocation by rock silhouette. Registered final LOD0/1/2 at 1,470 / 148 / 56, validation passed. Reused the same middle-distance tier rules as large folded sandbags for the seven sparse habitat fixtures. Fence runs stay on the normal instanced budget.

## 410–411 · 14 Dec · Measuring the escort

The existing packed-escort policy alone got 49.66 fps at 4310 in the next WebGPU HIGH trial. A six-tick shadow-reuse experiment cut average triangles from 678k to 412k with the contact pass intact. The game now refreshes immediately after drift, a light switch or rewind. Avoid remapping the whole fire list for identical id/state pairs, even when reloaded. Reused the actual drawn LOD partitions for health-bar occluders. New HIGH trials were 55.82 WebGPU and 56.25 WebGL2. There is still a 66.6–66.7 ms outlier. The first size check rejected growth in two view files. Extracted the existing fire sync into DistrictFire and moved the animal model set to the crowd state owner. Added a restore and mutation test.

## 412–413 · 14 Dec · Trailhead to service road

Compared the original district and new route on WebGPU at 1.5×, 54 directed stops and 918 full-district grid positions per quality. Both placement inventories and both camera-stop lists matched byte for byte. The audit includes the corner apartments, back gardens, underpasses, woods, empty paddock, service road and east gate. The large stockyard still needs to read as open land. The foreground fights now have rock skirts, reeds, animal tracks, yellow forage, fronds and cut-stump roots. The red lagoon keeps a turquoise rim, lilies and amber landing ripples.

Three weaknesses from that survey
1. The striped awning vanished from above. Its sheet had the wrong winding. Turned it outward and moved the ticket kiosk away from the welcome panel.
2. The monkey house entrance looked like two bare plinths. Used the door returns for a high rope crossing, planters and information boards. Added carved cub mascots on the welcome and lion boards. The striped roof, paw mosaic and timber posts establish a continuous trail.
3. Two gate panel sets occupied the east exit. Confirmed the source base marker and removed the redundant keeper panel. The paired leaves still turn with the original opening signal. Rebuilt wall courses, copings and pier insets either side.

Replaced the earlier district overlay and ground modules. No change to layout, rules, sim, stored contacts or spawn data. The owner guard initially reported three missing declarations. Declared both model maps and made the lighting contract explicit on the district view. 109/109 architecture checks, typecheck, changed-file ESLint and 49/49 focused tests passed. Next are live bot matches, the final 1.5× survey and isolated performance windows.

## 414 · 14 Dec · Keeper crossings and QA

Round 413 completed on WebGL2 and WebGPU at both qualities with 192/192 matching samples through progression at 23,485 and 100 HP. Its three remaining weaknesses were the unplanted strips inside the paired fences, large smooth acacia lobes seen from overhead and a change of ground with no threshold at the double gates. Replaced those strips with five shallow rock channels, added clusters to the crowns and timber crossing boards with lamps at the corners. The chase lane and gate spans remain clear. Repeated the 972-position survey per tier. The placement files and both stop lists still match the old build byte for byte. The contact sheets now show this revision.

The changed-test runner deferred the first attempt for Mac load. Local retry passed 188 tests in 50 files with one worker. After the crossings, both TypeScript projects and changed-file ESLint passed, 49 focused tests passed and the architecture projects passed 109/109. Strict full fingerprint comparison matches six of six. Its two longer scripts are capped at tick 14,400, so the browser runs supply the actual ending. Next verify the final run and record additional live peaks at 12,810 and 20,810. A static-page audit needs the intact source mesh for animals. The page itself is trimmed and the human crown flag is false on the bird rig.

## 415–416 · 14 Dec · Preserve the herd's silhouette after the last moving pose

I found three weaknesses in the first audit. The figures lost their stripes when they came to rest. A check that only identified the fitted model passed even for its 330-triangle distant zebra. The first fix worked close in but failed at the lower edge of the wide shot.

The original audit matched 1,698 live samples and 205 admissions per quality to fitted models. I added two close-camera stops, compared the frozen source against the actual delivery geometry, and inspected the same game-camera frames on HIGH and LOW. The existing crowd pages now warm and select the same detailed surface for fitted animals. This restored the 4,218-triangle flamingo at tick 5,310. At tick 12,310 the zebra still crossed the 8 m cutoff. The size of the animal now scales both entry and exit distances. The human thresholds and page capacity stay unchanged.

[Same three moments on HIGH](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/herd.jpg). The pale angular body at the bottom of the frame keeps its curved neck, ears, striped flank and folded legs at 12,310, 12,810 and 13,310. The LOW comparison shows the same correction. The brief white flash on a standing animal at 12,810 comes from the hit response. All 192 route samples on WebGL2 and WebGPU still match, including progression at tick 23,485 with 100 HP. Typecheck, changed-file ESLint, 50 focused cases and all 109 architecture tests passed. Next check close-camera frozen geometry and time the two late peaks as well as the original five.

The final 1.5× WebGPU check matched all 1,736 active draws and 247 frozen records over 16 stops per tier. The nearest fallen zebra at 12,310 and 12,810 now draws 7,504 triangles on both tiers. The distant bird is back at 184 triangles by the lion encounter.

## 417 · 14 Dec · Live frame windows

The final local changed-test run passed 189/189 across 50 files with one worker. Isolated Chromium on Metal, 1440 × 900. Five matching windows and two additional draw peaks on each renderer and quality. The plaza at 4,310 remains the slowest. WebGL2 HIGH averaged 55.82 fps and WebGPU HIGH 56.25. One 66.7 ms frame on each can produce a brief hitch. Both HIGH runs held about 60 fps for the restored herd at 12,810. The original build used the same route and host for these comparisons.

LOW measured 56.25 fps on WebGL2 and 56.69 on WebGPU in the plaza. The other six windows averaged about 60. The timing report checks the original five entry states, backend and quality before writing out the 48 windows. [Numbers](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/sanctuary-times.csv) · [Route](sanctuary.jpg) · [Ground and side areas](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/paddocks.jpg) · [Last pose](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/herd.jpg). The next rebuild is The Crossing.

LEVEL DONE: L8

## 418–419 · 14 Dec · The Crossing baseline

The bridge and town-edge concepts use pale inset stripes on riveted blue trusses, light grey masonry and a shallow bank full of reeds and boulders. The vehicle sheets show torn panels around the windows, scorched wheel arches, pinstripes and lit clearance lamps. A crossing needs to read by its flashing twin signals, diagonals and long lift arm from well before the stop. The pre-dawn road and three paths remain where they are.

I reviewed the existing driver's view, the bot's detour across the grass, the hatch hold, the hand-off and the bridge collapse. The three weakest things were the cab's fixed blades, no rear visibility and an instrument cluster obscured by dialogue. Outside the cab, there are three more big problems. The detours lead across almost featureless grass or black strips, roadside props still have old box shapes and the bridge is a flat surface between bars. The bridge and road lanes need a full structural rebuild. The camera must show a readable horizon beyond each fork.

Captured the original WebGL2 HIGH and LOW bot to result at 10,571 with 65 HP. Timed five windows in each of four configurations including the hatch at 6,720 and transfer at 8,650. Added 3,091 close survey stops over all three routes, detours and 3,358 placement centres, including the yards beyond the main course. Both surveys are running. Next check a rear camera rendered from the existing scene, the impact cues and the driver's instruments. No simulation hook required.

## 420–430 · 14 Dec · Cab and fleet

The new cab uses a 380 × 100 rear camera looking back from the actual tail, a riveted surround, a recessed instrument box and two sweep arms. Glass chips respond to hull damage. Each successive fracture is near an edge of the driver's view. The camera, damage, throttle, gear, boarding and health are read-only to the new display.

The first render used the wrong vertical texture orientation. WebGPU also rejected the extra pass with mismatched depth and sample bindings. Matched the main stencil and sample count and kept front-view depth effects out of the monitor pass. The shared SceneRenderFrame owns target binding and restores it in finally. The two seam checks caught the new camera slot and the second user of flash reduction. Updated their declarations.

The old mouse script clicked at 22% screen height, hitting sky after the earlier removal of the fake steering horizon. Tested an actual road point at 56% instead. On the first 31 steering ticks keyboard turned −0.317 rad, pointer −0.176 rad and touch −0.187 rad on both orientations. All four accelerated, steered and cycled Cab → Overhead → Chase → Cab with no page or render errors. [Frame strip](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cab.jpg). The left stick crosses the small speed dial on portrait phones. The central digits and both sticks stay usable.

Completed all 3,091 original WebGPU survey images at each quality. Random visits were thrashing the streamed cells. Resumed in geographic rows while preserving the original indices. The 58 source identities include old trees with bare stems, planar hedging, litter, bins, carts, pallet loads, fencing, private houses, forecourts, shops, civic buildings, block vehicles, signposts, lamps, a checkpoint and the crash edges. Mapped all 3,358 placements onto the replacement model inventory. The active convoy, fuel tanker and relief transport use the actor owner. A separate set of three jump props still calls the old wreck directly. Replace those in the course rebuild.

Four new Blender recipes fill the remaining holes. Triangle counts for LOD0 / LOD1 / LOD2 follow.

| Asset | LOD0 | LOD1 | LOD2 |
| --- | ---: | ---: | ---: |
| Wheeled skip | 2456 | 640 | 368 |
| Dispenser | 1600 | 544 | 384 |
| Sheared abutments | 7544 | 1704 | 816 |
| Ambulance | 7678 | 2822 | 960 |
| Wrecked ambulance | 8118 | 2942 | 1080 |
| Burned patrol | 10133 | 2949 | 1144 |
| Wrecked coach | 9852 | 3228 | 1236 |

The tyre was coplanar with the ambulance box. Adjusted its track. Two attempts at the wrecked coach failed at packing. The optimised geometry probe located the collision at the roof hatch bevel instead of the dent. Raised the lip by 17 mm. Validation passed 30/30 on all six models and their variants. Typecheck, changed-file ESLint and all 109 architecture tests passed. WebGPU HIGH reached result at 10,571 with 65 HP, matching the original 39 marks. Next rebuild the full road surface, road structures, collapse, light and horizon, then repeat the measurements.

## 431–435 · 14 Dec · Crossings, open fields and bridge

The first infected trace reported 272 bad dog draws. The inspector was asking a four-legged rig for the human head marker. Changed the report to use the registered coat and mesh counts in every chapter. Repeated the fourteen L9 stops on WebGPU HIGH and LOW. Each tier matched 1,973 moving samples and 49 frozen records. No figure change was needed here.

Replaced the old road paint, grass stripes, sky, ramp shapes, boost markings, wooden signs, gates, rack and four moving deck models. The approach now has lit route panels with the three fork directions. The backing plates and paired lamps face the driver. New masts stand at the existing light positions. The bay, fuel spill, detour and repair markings use the mission coordinates. Three crushed vehicles at the pile now use the registered wrecked saloon. The convoy fuel stop, crater and signal are also registered through the actor models.

The signal first exceeded the eight-material budget by two. Sharing the dark and metal finishes brought all three packed levels through validation at **3,616 / 1,168 / 752** triangles. Fitted the bridge trusses to the four original hinges over the terrain gap, keeping their fall delays and travel. The new views read the vehicle's interpolated transform. No layout or simulation edits. All six strict L9 fingerprints matched, including the 88-sample completed route. Typecheck, changed-file ESLint and 109 architecture tests passed on 435.

The first new course run reached result at 10,571 with 65 HP across WebGL2 and WebGPU HIGH and LOW. All 156 sampled positions, phases, health and visible counts matched the original with zero render errors.

**Three weakest points in the paired frames** compared with the town-edge and bridge boards

1. At 2,440–5,380 the headlamps made the tilled field look like long, evenly spaced rails. The same row pattern carried on for hundreds of metres.
2. At 1,290 and 1,960 the poles were freestanding. The wires in the concept establish direction and give the driver a sense of speed.
3. At 8,140–9,180 the old sandbags cut across the parked hull. The repair lamp was detached from the new board.

## 436 · 14 Dec · Second drive

Reduced the row contrast, gave the tilled surface a diagonal grain, laid broad irregular washes over it and grouped pale seed heads and flowers along the detours. The three utility conductors now hang between the short and long insulators of aligned, surviving masts. Wide gaps and radio towers are excluded. Opened the truck and crew lanes between capped gabions, and moved the repair and tower lights onto their housings.

**Second review** · [Eight pairs at matching ticks](crossing.jpg). The new wires cross the sky at 1,960. The foreground at 2,790 now breaks up into different patches in the beams. On both tiers the hull is clear of the gabions at 8,850. Three weaknesses remain. The crossing lamps have lost the red halo at 5,947, the skyline repeats on the long pasture run and the far bank above the crashed vehicle reads as a plain strip from 9,865. Next refit the signal beacons through NightAccents, vary the skyline and rebuild the creek edges, rail shoulders, apron and fire placement. Recheck the new cables at narrow bends and check for visible joins at the foot of the five ramps.

The original 1.5× WebGPU survey is retained in site419 at both qualities. Repeat all 3,091 stops on each tier after the remaining replacements. Baseline before418 ran at 60.00–60.01 fps in five windows per configuration. New timings still need a single browser without capture or test load. Also run test:changed when the Mac is free. Keep L9 open until the visual and performance checks are complete. L10 has not started.

**07:00 CET checkpoint** · Round 436 matched 156/156 across WebGL2 and WebGPU HIGH and LOW through result at 10,571, 65 HP, zero errors. Setup under concurrent capture was 4.07 / 3.90 s on HIGH and 5.12 / 4.33 s on LOW in that renderer order. The highest triangle counts among the marks were 444,221 at 8,850 on HIGH and 240,335 at 9,180 on LOW. Include both in the timing review. Typecheck, changed-file ESLint and both architecture projects passed again (109/109). Stopped both headless runs and the preview. Removed superseded captures and builds. Worktree 3.3 GB.

## 437–439 · 14 Dec · L8 follow-up, all four species

The earlier sheet only proved the zebra. Reproduced the four missing kills through the existing L8 QA hooks in a paused seed 1 mission. The first setup put a fence over the lion and water under the gorilla. Moving to the promenade fixed one sightline but put a passer-by over the gorilla. There the camera could still see a monkey 25 m from the player, in pieces. Moved the fixture to clear paving with the player at (−59, 24), lion (−55, 21), gorilla (−63, 21), elephant (−64, 28), monkey (−55, 28). Cast IDs 74–77. No change to the mission, spawns, data or generated layout.

Reviewed falls437, 438 and 439 WebGPU HIGH and LOW at 1.5×, live, 20, 55 and 180 ticks. The three weakest points in the clear 439 captures were

1. The elephant rolled onto an ear, which cut 298 mm into the surface. Its trunk tip stood 1,084 mm up. The lion hung 75 mm clear.
2. The monkey balanced on its nose with 69 mm of its head buried and feet 638–663 mm up. The gorilla propped the chest on the hands and held its feet 167 mm up.
3. Detail was decided by observer distance. A close camera alone gave no guarantee of an intact body.

## 440–444 · L8 landing and distance checks

In the existing pose bake, turn the elephant ears and trunk with the shoulder, ease the lion paws and tail down, and solve height from the coat vertices through the landing. The two primates share the prone arm spread with hand and foot thickness accounted for. The monkey tail turns at the pelvis. Contact uses the existing crowd shadow draw.

In 440–441 I compared the last moving pose with the frozen one and added a distance test. Moving the player from (−59, 24) to (−59, −32) with the camera still on each body exposed the same fragments in the medium delivery as in the smallest delivery. Retain the intact LOD0 through the manifest for both coats of the four species and lioness. Warm that surface once and switch only the soft contact. This costs more triangles if many of those animals are dead in a distant visible cell. It preserves the same surface when the nearby-body budget fills.

[Close crops of the actual game frames](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/resting.jpg). Read down for lion, elephant, monkey, gorilla. Left to right, 439 close, 441 distant failure, 442 HIGH, 442 LOW, 442 LOW distant. The preview kept zoom 1.5× throughout.

| At rest | Triangles near / far | Clearance before → after, mm | Other contacts after, mm |
| --- | ---: | ---: | --- |
| Lion | 6,842 / 6,842 | 75 → 0 | Lower rear paw 0 |
| Elephant | 7,388 / 7,388 | −298 → 0 | Ear 4, trunk tip 27 |
| Monkey | 7,586 / 7,586 | −69 → 0 | Tail 7, feet 22 |
| Gorilla | 6,868 / 6,868 | 0 → 0 | Both feet 2, palms 11 and 29 |

Reviewed `falls442-{webgpu,webgl}-{high,low}/{lion,elephant,monkey,gorilla}-{55,120,121,180,far,return}.jpg` and earlier landing strips. Death tint changes when the eye glow goes out on tick 121. The silhouette stays whole. These first four IDs all picked crumple, so I advanced the ID sequence with remote debug actors. Reviewed falls443 side and falls444 back on WebGPU HIGH and LOW at 55, 120, 121, 180 and far. All settled meshes also passed the return check. Minimum transformed vertex height agreed with local paving within 1 mm in all 96 measurements across the three viewpoints, four animals and eight runs. No render errors. Only the small sheet is tracked. Reproduce with `docs/reports/astra-cast/fallen-animals.mjs`.

Typecheck, changed-file ESLint, 53 focused tests, 109 architecture tests and 60 manifest validation rows passed. The first lint run caught two obsolete locals and an overlong animation function. Removed the locals and separated the joint transform helper. No gameplay hook required.

The strict L8 simulation comparison returned 6/6 identical, including retry. The fingerprint horizon is 14,400 ticks. The previous full-route result at 23,485 is separate. Retiming the seven windows including the primate enclosure in a single browser before updating the performance table. The first WebGL2 HIGH plaza sample averaged 56.69 fps.

**L8 timing follow-up** · All 28 retimed windows passed backend and quality checks. Plaza HIGH measured 56.69 fps WebGL2 and 57.15 WebGPU. LOW minima were 57.15 and 56.70. Primate and lion windows held 60. The longest WebGL2 LOW frame in the herd window lasted 100 ms. [Window timings](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/sanctuary-times.csv) include these stalls and the original comparison rows. The timing pass used one headless browser. A build and typecheck overlapped part of the LOW run.

## 445 · 14 Dec · Rail lights, transfer and river

Replaced the old lamp and brush-fire lists with a pass along the live placements and lane edges. The alternating pair of rail lights now follows the head and the extended road opening on each of the three routes. Added steel fasteners over sleepers, ballast, new approach paint and guide stakes. The evacuation apron now has numbered pull-through bays, braking tracks, drains, hatching and crosswalks. Smoke from the industrial skyline breaks up the view down the pasture. Rebuilt the banks with exposed shelves, stones and reed beds. At 5,947 on WebGL2 HIGH the red flash now lights the tower and ballast. Bot still finished at tick 10,571 with 65 HP.

**Three weakest new views** · WebGPU LOW 1.5×. Stops 10, 3,091 and 3,103 still show the old straight dirt ditches. Stops 3,108 and 3,109 expose a hard water cutoff where the stream rises at the two ends of the canyon. The new ramp faces have a blunt leading step and an unbroken rear plane.

## 446–447 · Heights and draw ownership

The old red strips were a separate terrain draw. The district declares that it supplies the visible surface. TerrainView still streams the same height data for feet, wheels and effects, and now omits the duplicate GPU batches. The raw layout view remains available. A contract test checks transformed support height, zero duplicate meshes and release on eviction. No layout or simulation changes. The first architecture check caught the missing owner of two existing fire controls. Declared both. Typecheck caught the test's generic material array, now an explicit material. Six contact tests and 109 architecture tests passed.

Compared 446 HIGH and LOW at all directed stops, including the five ramp starts and five boost strips. The old ditches are gone. The ramp has a fitted toe, anti-slip ribs, steel straps and a marked back. The channel now follows the rising floor. Its first tree islands looked like three straight columns in the river at 3,108. Tied them back into the slope and broke up the parallel channels with rocks and varying ledges. Reviewed 447 at 3,104–3,109 again. The stranded car, rooted trees, rising surface and abutments now read together.

**Next three** · The houses and outbuildings float visually in open grass (4, 746, 2,492–2,563). The gas station and diner have no forecourt (745 and 2,613). The isolated bare trees have no fallen material around their roots (1,373 and 2,203). Add ground work around these lots and repeat the close sweep. The extra 21 pins are appended after the original 3,091 for direct pairing.

## 448–449 · Roadside service

The first full survey paired 3,091 original WebGPU stops on HIGH and LOW at 1.5×, then extended both to 3,112. All 3,358 placement records in 58 families still match the old build. The 448 repeat included the seeded grass beds, fallen stones, uneven stepping stones and kerbs around the outbuildings. Looking at 745, 746 and 2,613 beside the roadside diner concept, three things still let these lots down. The road looked at an almost black slab, the diner lost the pool of light where people would walk in, and the large flat roof was empty. Fitted three rolling bays facing traffic with ribbed doors, handles, fascia and vents. Added work lights and a warm row over the diner entrance.

449 repeated the 151 stops within 68 m of either service lot per tier, retaining the unchanged 2,961 elsewhere. Compared 745, 746, 747, 2,613, 2,814 and 2,958. The roof missing at 746 is a deliberate cutaway when the player is teleported **inside** the detached garage. It is present from the forecourt. Also checked 0–21, 1,373, 2,203, 2,492 and river and ramp details. [Eight roadside comparisons](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/roadsides.jpg) include both tiers. Checked the full inventory and camera coordinates programmatically. Visual review was by samples across the route, not a claim to have examined each pixel in 6,224 captures.

Strict L9 comparisons returned 6/6 identical. The retry comparison ran to its 14,400 tick budget, separate from the complete bot. The first two changed-test plans deferred under local load. Will run the local planner in a quiet interval.

**Play and controls** · QA449 replayed all 39 marks on WebGL2 and WebGPU at both HIGH and LOW. 156/156 matched position, visible count, phase and HP. Four finishes at tick 10,571 with 65 HP and no render errors. Re-ran [controls](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cab.jpg) with the rebuilt horizon. All four schemes accelerated, turned and cycled views. At tick 103 the two touch orientations both reached yaw −0.187. Typecheck and changed-file ESLint passed. Both architecture projects returned 109/109.

**Frame review** · At 3,880 the cab sees the most draws (160 HIGH). At 7,780 it sees the largest geometry load (569,660 HIGH triangles). The two hatch shots near 8,850 and 9,180 are also expensive. Added all four windows to the five comparison windows. In both builds narrow streaks run across the verge in the collapse closeup at 9,830. Checked the next cut at 9,865 on both tiers. The wreck is on its feet and the heroine is clear of the breach. For the later art pass, break up the angular highway bends around pins 2 and 3, soften those streaks and give the empty parking stalls more varied wear.

The local changed-test plan ran when the load dropped, 191/191 tests passed in 50 files with one worker. This covers the selected tests. The planner left the remainder to the integration suite. The first two WebGL2 HIGH stress windows, 3,880 and 7,780, both averaged 59.51 fps. Waiting for the other windows and tiers.

## 449 · 14 Dec · The Crossing release check

[56 frame windows](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/crossing-times.csv). Five paired entries on each backend and tier matched tick, phase, position, visible count, health and renderer. All averaged at least 60 fps in both builds. Four extra stress windows per configuration returned 59.51–60.00 fps WebGL2 HIGH, 60 WebGPU HIGH and 60 on both LOW runs. One 33.4 ms frame at each of the two WebGL2 HIGH peaks. Setup 3.34–3.67 s in this run with uncontrolled caching. The bot, four control schemes, [39-stop route sample](crossing.jpg), [close survey](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/roadsides.jpg), infected trace and code checks are recorded above. No new gameplay hook. Next up is The Cure.

LEVEL DONE: L9

## 450 · 14 Dec · The Cure baseline and asset survey

The highway and helipad sheet uses low inset signal lights, cream edging, ribbed deck pads, amber corners and a single unmistakable letter on a pad. The roadside kit uses the light beneath a petrol canopy and pools of amber under a striped awning to lead the eye. From the golden hour weather frame I want long connected shadows and warm edges on the courtyard, leaving cool pockets beneath trees. The walk home should have daylight between the heads and the background.

Reviewed the earlier [campaign comparison](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-cast/cure-webgl-high.jpg). Three weak areas stand out. The road and fields look painted straight across large slabs. The watch posts, lab and fences lack depth against the ground. The delivery yard and console disappear in a flat wash of grey. The district has 3,367 original placements across 92 asset types, plus the campaign layer. Adding directed shots and coverage of the whole road, anchors and individual lots to the inspection runner. The previous WebGL2 HIGH boss window measured 54.96 fps and a 150 ms worst frame in this run.

Reusing the existing model table for the neighbourhood, armoured convoy and responders. The 788 military panels and 211 isolation panels get separate open diamond wire and red exclusion panels. Their old blocking dimensions remain unchanged. I am rebuilding the garden walls with the duplexes instead of using the stone plinth from the earlier district.

## 451–462 · 14 Dec · Field buildings and perimeter kit

The live seed 1 list has 5,324 placements across 126 types. The earlier 3,367 count describes a subset. Checked the full 3,526 stops on WebGPU HIGH and LOW at 1.5×. Placing the player inside a building caused automatic roof removal and made some images unusable for façade review. Added 606 exterior elevations to the coverage and captured those on both tiers. The original L10 WebGL2 runs reached progression at 87,019 with 100 HP. Extended the HIGH replay by 15 stops through the wave and credits. Release is visible at 77,100 and the city pullback at 80,400 turns into dark islands in flat pink sky. The panorama needs its own ground, roads and sunrise.

Built 15 replacements with their original placement, roof joints and colliders. Each asset's notes give triangle counts for all three distances. The first duplex exceeded 12,000 triangles after AO subdivision. Widened the cuts and varied the eaves to stop their gable faces overlapping. Separated colliding door headers on the utility house. All 45 manifest checks passed. The stock static bake command needed the level registry installed. Preloaded it, rebuilt those 15 records, removed the stale compressed files. No generated layout, nav or collision bake changed.

461 failed to load due to missing burned variants (93 trees and 17 coaches). Made charred skeletal trees and a steel coach skeleton with an open saloon and broken roof. Validated 15 tiers including the original versions. 462 loaded and matched the live inventory. Reviewed 59 stops on both tiers, including 753, 790 and 3,526–3,581. The preview still reports an old placeholder power line and the helicopter's fallback LODs. Both remain on the replacement list.

**Three fixes next** · The security canopy is electric blue. The windows are almost black against the service buildings. Black rectangular strips between the fields show through the old ground at 49, 1,420 and 2,080. Refit the roof, begin the dawn transition earlier, light the active windows and replace the terrain surface along the actual road graph. L10 is open.

Typecheck, changed-file ESLint and all 109 architecture tests passed on 462.

## 463–467 · 14 Dec · From moonlight to the far bank

Replaced the strip terrain with ground across the full bounds. Height sampling stays with the streamed district. Lane ribbons and stone shoulders follow its 49 road edges. Rebuilt the security canopy in deep blue-green (7,464 / 3,048 / 360 triangles), placed porch lights on the fitted bounds, brought the shadows up and tied the sunrise to the release. Checked all 59 matched stops on both tiers, including the field seams at 0–4, the booth at 3,527 and the lab at 3,579. WebGL2 HIGH reached progression in 463.

**Three weaknesses in 463** · The release burned a white hole around the courier. The montage loaded the original streets and vehicles directly. The credits camera erased the valley in pink fog. Lighting was overwriting the altitude correction. Restored that correction and replaced the cone forest and boxes with a relief map based on the actual road graph, roof footprints, wooded fields and a winding river. Rebuilt the stage ground, skyline, lighting and set dressing, retained the cast performance clock, and added seven matched stops. In 464 the haze hid the crest, the trees made a single wall and the river approach stopped in grass. In 467 the spray catches more light, trunks break up the skyline and the road reaches both bank supports. Reviewed 77,100 / 77,650 / 77,900 / 78,100 / 78,350 / 78,650 / 79,300 / 79,600 / 80,400 / 80,900. The two camera sheets are cure.jpg and sunrise.jpg.

**Roadside sweep** · Replaced the pink placeholder at 2,652 with a fallen mast fitted to the 11 × 2.8 m footprint, 2,100 / 1,100 / 548 triangles. The worker poses now come from the current skinned crowd via StaticCorpses, 1,000 / 830 / 410 per pose. Rebuilt both abandoned cars from touring and taxi shells, 8,914 / 2,514 / 929 each. The crash helicopter's three GLBs fit but the renderer's rotated bounding boxes exceeded tolerance. Rescaling alone failed. Flattening the roll first lost a body pivot during optimisation. Kept the hierarchy, detached the rendered surfaces and baked the transforms into their vertices. All three distances now load, 6,160 / 2,864 / 1,616. No collision bake. All 33 delivery rows passed. Inspected WebGPU HIGH and LOW at 1, 4, 8, 11, 919, 965, 1,905, 2,615, 2,648, 2,652–3, 3,192, 3,197–8 and 3,455. Both previews ran without the prior fallback or missing asset messages.

WebGL2 HIGH 467 reached progression at 87,019, 100 HP. All 81 marks matched the frozen 449 preview in transform, health, phase and visibility. Zero rendering errors. Typecheck and changed-file ESLint passed. Architecture 109 passed on 464. Three issues remain especially visible at 1.5×. The farming implements still have thin open shells, the hangar and plant repeat the same glowing rectangle, and large polygonal puddles sit on pale tiles at the cargo bike (49,050). Next replace the remaining farm silhouettes and the two work floors, and check the arena cutaways. No completion marker yet.

### 14 Dec · Field equipment and cutaway study · 475

Rebuilt each piece of the farm in Blender on its own footprint. Base LOD0 / 1 / 2 triangle counts for barn 3414 / 1726 / 654, house 2506 / 1426 / 582, tractor 2248 / 920 / 232, combine 2316 / 972 / 268, irrigator 648 / 296 / 56, scarecrow 524 / 224 / 40, fallen stock 692 / 288 / 52, maize 3300 / 1500 / 200. Fire variants retain the frame under missing courses of roofing and burnt-out cab glass. The first hose loops and combine tyres exceeded the middle-tier limits (320 and 1036). Fewer sides on the small arcs and axles left room for the hubs. All 36 delivery rows passed. Replaced the old separate apron boxes with the same strip builder as the roads, now including drains, bay paint and wet patches. Removed the unused shared box extension.

**Three weaknesses in 473** · The grass ended at the first road seam, alternate tips in the corn looked torn and the farm entrances were lost in shadow. Ran stubble along the route in culled patches outside the paved paths. Switched hard soil ovals to overlapping soft washes. Fixed downward-facing leaves, coupled tip and base colours and gave the tassels a separate band. Porch lights in 474 floated in the cutaway at 2640 and 3195. Used a pool of light at each actual sill instead, retained the footing, board floor and thresholds in the cutaway. Reduced the contrast of the alternating planks after review.

WebGPU HIGH and LOW 1.5× 475, 3192, 3199, 2998, 2986, 3197, 3198, 2640, 2641, 492, 493, 494, 2778, 3191, 3189, 3194, 3195, 3578, 719, 753, 3530, 3531, 3533, 3534, 3. All 24 requested stops on both tiers present and the entire 4,132-stop index and placements identical to 450. See headland.jpg. Typecheck, changed-file ESLint and both architecture projects passed on 474 (109 tests). Outstanding in this stretch are the cow, generic field props and distressed work camp, plus the lab and release machinery further on.

### 14 Dec · Hospital approach and plant · 484–486

Original Blender models for the five field vignettes replace the simplified zebra and box props. LOD0 / 1 / 2 triangles are 712 / 288 / 52 for the cow, 176 / 140 / 36 for the cross, 508 / 224 / 60 for the canvas bag, 192 / 160 / 56 for the cordon, 144 / 132 / 60 for the spade. The 33-row vignette delivery passed. Kept the original joints, sockets and physics declarations for the canister, pedestal and ten dispersal assets. The narrow dark trace and clamp assembly replace three bright rectangles. Added a decontamination aisle and service islands, supply pipes, apron trenches, valve and duct runs, catwalk, impellers and double-skinned storage, with an octagonal base to separate pump hardware from danger circles. The live perimeter now uses one instanced steel screen fitted to the five existing spans. The relay and tower lamps still use the original state changes.

**Three weaknesses** · The old screen was unreadable at 32,610, cutaway 55,200 erased the catwalk under the courier and the field props lost their profile on LOW. The new geometry passed after thinning repeated ribs and reducing the pedestal feet to six. The platform runner first went below grade, and after raising it two 159 cm² overlaps remained at opposite ends of the deck. Inset the end trim. 36 / 36 canister and plant deliveries pass. Verified all the added equipment at 10, 11, 23, 3579, 3584–3609 on WebGPU HIGH and LOW and the field props at 2644, 903, 3342, 965, 2648. See plant.jpg.

The plant used whole-building fades even for a walkable surface. At 55,200 in 484 the courier appeared to float. The existing bounded deck mask resolved it in 485. At 53,250 the stair still cut through its own steps. At 34,300 a pipe overlapped the doorway. Scoped whole-stair retention to its actual width, split the north service rack around the opening and rechecked 32,610 / 34,300 / 34,600 / 53,250 / 54,100 / 55,200 at 486. Updated cure.jpg and sunrise.jpg. 484, 485 and 486 WebGL2 HIGH reached progression 87,019 / HP 100, zero drift across all 81 camera positions, zero render errors. Typecheck and changed-file ESLint green on 485, architecture 109. Next are the moving tent flaps, gantry, warning suits and full route proof.

### 14 Dec · Field hospital, roadside services and checkpoint visibility · 487–494

The three weakest readings in 487 were missing lettering on the far gantry on LOW, open tents giving way to bare dirt and older service vehicles among the rebuilt fleet. Kept the lettering across all tiers, stretched a tarpaulin under the treatment area, and replaced the seven outstanding service models via the district asset map. The original placement, sockets and collision data stay with the level. The clinic first used ten draws against eight allowed. Sharing the enamel solved that. Reprofiled a transformer tie, removed a duplicate brace on the bicycle and brought the papers back into bounds.

Of 126 placed model types, 73 resolve through the replacement tables, 51 use rebuilt local assets and the other two use the rebuilt tunnel and shelter. Ten tankers, eleven clinic wings, 25 transformer compounds, two bus shelters, five sign groups, one delivery cycle and one flyer scatter use the new table entries. Replaced the six temporary medical and quarantine builds and removed the separate effigy simplification step. The Blender recipes use local geometry throughout. Asset validation passed on all 42 deliveries including the burned clinic.

| Model | Triangles at LOD0 / 1 / 2 |
| --- | ---: |
| Tanker | 10192 / 3560 / 1276 |
| Clinic and burned clinic | 2976 / 848 / 568 and 3240 / 920 / 544 |
| Substation | 3760 / 1248 / 864 |
| Shelter | 1012 / 276 / 276 |
| Medical signs | 1418 / 618 / 300 |
| Delivery bicycle | 2040 / 792 / 648 |
| Leaflets | 352 / 96 / 96 |
| Stretcher | 1288 / 736 / 548 |
| Scarecrow | 2016 / 1200 / 654 |
| Effigy | 1896 / 1128 / 606 |
| Tent | 1522 / 994 / 602 |
| Billboard | 2144 / 1920 / 1520 |
| Gantry | 2198 / 1974 / 1574 |

493 WebGPU 1.5× sweep covered 4,132 / 4,132 indices on each tier, including side lots and the exterior approaches. The full placement list matched 450. Visually inspected selected frames including 399, 749, 1241, 2666–2684, 3586, 3588, 3590, 3596, 3600, 3603, 3604 and 4063. [LOW comparison](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cordon.jpg). Six open checkpoints used the building fade and lost their towers, leaving cones in midair. Changed the sector to bounded foreground cuts and added a camera contract test. Repeated all 854 affected stops per tier in 494 with unchanged coordinates and placement records. Checked 1392–1397 and 3775, 3777 and 3781 on both tiers. [Checkpoint comparison](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/open-lanes.jpg).

**Three weaknesses on the 494 drive** · A hard line separates the campus and the burned fields at 37,700. The orchard at 8,250 lacks fallen leaves and groups of low growth. The salvage lots at 11,730 and 14,520 lack any trails leading between the equipment. Next, soften the boundaries and add ground-level detail that leaves the traversable space clear.

494 typecheck, ESLint, 14 focused tests and 109 architecture tests passed. The two HIGH replays reached progression. Both LOW replays are still running.

### 14 Dec · Field margins and finale camera · 495–496

495 uses a transition tile at each of the six sector changes. Each side picks up the correct position in the adjacent ground painting. The seam follows an irregular bank. Wheel tracks in the tilled, salvage and burned ground now form continuous ruts. Added leaf litter and taller islands of flowering grass across the headlands. A 33-position WebGPU sweep focused on those transitions, HIGH and LOW at 1.5×. Reviewed the margins around 2236, 2281, 2288, 2336, 2399 and 2430 and the interference between tracks and buildings at 3875 and 4038. The 37,700 line is gone. The tracks are ambient and do not determine the route. All 498 validation rows for the 125 distinct resolved model IDs passed. Six strict sim fingerprints matched. The scripted 494 and 495 routes each reached progression in all four render configurations at tick 87,019 with 100 HP, zero errors and zero differences across 324 marks.

**Three issues in the return sequence** · At 79,300 the survivors walked out in front of a window wall. The two sides of the doorway lacked a clear frame. The direction arrow and minimap from the test UI stayed on the cutaways. Rotated the stage copy of the building so its entrance faces the players, placed the three actors beyond its canopy, and grouped the beacons and planters at the sides. The ending and the story shots now use the same visibility predicate for the waypoint, map and health bars. The caption and credits skip remain available. Compared the WebGPU stages in [margins.jpg](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/margins.jpg) and the [whole montage](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/sunrise.jpg). WebGL2 and WebGPU HIGH agree on the survivors, walking townspeople and valley at 78,930, 79,300, 79,600 and 80,900.

The first version of the ending test touched a long existing camera suite and triggered its existing 184-line ESLint warning. Moved the check to the small level-owned cutaway suite and left the existing camera suite alone. 496 typecheck, zero-warning changed-file ESLint and 15 focused tests passed.

Both tiers on both backends reached progression on 496. The 81 seed-one marks at two zooms give 648 images and 324 state comparisons. All matched 449, including visibility, and the finish matched at 87,019 with 100 HP. Reviewed LOW at 11,730, 14,520, 26,000, 34,300, 37,700, 48,100, 55,200, 56,980 and through the release and the return sequence. The 109 architecture tests passed with exit 0. Vitest reported a worker teardown timeout on the level-rules sentinel with two simultaneous capture runs. Recheck that sentinel alone before sign-off. The closest prior timing failure was 54.96 fps on WebGL2 and 53.34 on WebGPU at 62,900. Measuring 14 live windows per configuration, including those and the most expensive frames for triangle count (78,930) and draw calls (80,900).

### 14 Dec · 09:14 CET · The Cure acceptance

Rechecked the architecture sentinel by itself, one worker. Passed cleanly. The local changed-test runner chose 58 files and passed 206/206 in 39 seconds. It left 37 files to the integration phase, including architecture checks already run here. This covers the requested gates. No simulation, collision, routing, spawn, level rule or generated layout edits. No gameplay hook needed.

[80 timing windows](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/cure-times.csv) comprise six paired baseline and rebuilt entries plus eight additional stress points per configuration. One headless browser on Metal, 1440 × 900. Every comparison matched tick, transform, HP, visibility, phase, quality and backend. Both HIGH runs reached 60 fps at 62,900. The slowest of the fourteen means was 59.51 fps on each backend and tier. Five frames exceeded 25 ms in 6,720 measured frames. Four were over the valley, one over the WebGL2 HIGH release. Peak 33.5 ms. The raw comparison sets and superseded sweeps were removed after review.

| Renderer | Tier | Load s | Lowest matched fps | Lowest of 14 fps | Worst p95 ms | Slowest frame ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | HIGH | 12.74 → 5.25 | 54.96 → 60.00 | 59.51 | 16.8 | 33.5 |
| WebGPU | HIGH | 7.31 → 4.58 | 53.34 → 60.00 | 59.51 | 16.8 | 33.3 |
| WebGL2 | LOW | 4.92 → 4.67 | 60.00 → 60.00 | 59.51 | 16.8 | 33.4 |
| WebGPU | LOW | 4.49 → 4.42 | 60.00 → 60.00 | 59.51 | 16.8 | 33.3 |

[Road to release](cure.jpg) · [Dawn and the way home](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/sunrise.jpg) · [Final margins](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/margins.jpg)

LEVEL DONE: L10

## 14 Dec · 09:28 CET · Second pass, L1 · What gets lost in play

I used the pre-pass build at 39ab0b26, seed 1. In addition to the 18 paused marks and two 253-stop district sweeps, I let the campaign bot run in real time with the normal HUD. The four walk498 recordings use WebGPU HIGH and WebGL2 LOW, default and 1.5× magnification (radius 2/3). The old sweep's literal zoom setting of 1.5 is the *wide* end. Live screenshots are sampled around their named tick. Only the paused comparisons lock exact ticks.

Side by side with the two l1v2 neighborhood kits, l1v2-key-locations and the Sunset Grove combat mockup, these are my five priorities.

1. The Annex handover leaves the corgi looking away with the pack and rump toward us. At 2790 the usual approach clears the courier but the camera has no way to guarantee this if the player stops on the last tread. Need a deliberate side mark, feet grounded, dog watching the parcel. Check the doorway and a skipped line separately.
2. At 2790–3000 the clinic looks closed. Unlit cross, grey canopy, flat blue glass, bare landing. The key art has a pool of cool light and a working lab behind the glass. During the accident the little gate lights change colour but the doorstep barely changes with them.
3. At 978–1100 almost all the craftsmanship of the parcel depot disappears behind its open door. The big grey pane, plain tile flank and cold awning take more space than the clerk. The neighborhood kit sells it with a gold sorting room and the little illuminated lettering.
4. The long blocks either side of the delivery repeat hard fence tops, dry purple lanes and pavement. In the first pursuit the runners stack on one another and the courier is small at normal zoom. The fight illustration uses deep foreground plants, individual gardens, larger actors and a strong edge of warm light. Keep the morning and the actual danger radius.
5. The garage is weakest. In the 5177–5520 sequence the cutaway reduces a whole building to a dark freestanding pegboard. There is no roofline, inviting work light or sense of a resident mid-repair. Against that emptiness the hit, stagger and fall are harder to separate from a passing crowd. Keep the physical opening and the grab visible.

### 09:35 · The Annex approach

All four live replays reached result. Default ended at tick 6919 with 62.625 HP on both tiers and close ended at 6907 with 51.283 HP on both tiers. The live lens changes what the existing simulation sees. Use like-for-like lenses for comparisons.

The old approach fixture relocates only the courier. On the paving the dog was still eight metres away when the receipt changed hands, so that comparison could miss a bad placement. I repeated the first three approaches with the dog already beside the player and kept the natural late arrival for the doorstep and the skip. At the tread the pack covers the courier, and at the door it arrives in the middle of the exchange.

Compared door498b with door499b at 1280 × 800 WebGPU HIGH. All 37 logs of the player, dog, technician, parcel owner and story clock match byte for byte. I checked the paving at 2498/2660/2758, west side 2650, tread 2632, the late arrival at 2614/2627/2642/2680/2742/2810 and the eight skip frames 2750–2802. The dog now stops beside the courier and watches the package. The first return crossed her path at 2762 when I skipped and moved immediately. Now the dog waits for the 32-tick backward step to finish. Recheck that return and the narrow phone lens with the new lighting. The companion uses the existing hero staging command, so the single-caller entry for that command is retired.

### 09:55 · L1 · Doorway, workshop and residential blocks · 500–504

Compared the receipt at 1002, sorting counter at 1100, approach at 2620, transfer at 2870 and the warning at 3750. Both halves of the lab entrance now show the same bright reception room. The glass rides the actual door hinges. A light over the landing, a cross, a reader, the entrance and the gate lamps share the alarm state. Warm pools at the depot, workshop and two bay lamps light the figures through the existing field. At the garage I moved the comparison to 5178. By 5322 the player has already stepped away. A bicycle on a repair stand, drawers, small tools and a lit cut roof now stay when the outer walls open.

I reviewed all five approaches at 1280 × 800 HIGH and LOW and 390 × 844 LOW, including 2750–2802 on a skip. The dog can now be seen on the phone and both actors can pass the parcel without a bag over their legs. The 37 desktop HIGH samples in door501 were identical to door498b. Three remaining weaknesses drove the next iteration.

1. The east post still came between the phone and the box at west-gate tick 2650. Checking both people against the post in 502 missed the space between their hands. Removed that check. The portrait camera looks over the finial for this direction of approach in 503. Rechecked 2498/2650/2748.
2. In 501 the street texture stopped abruptly at a very regular kerb. I brought the camera in at normal zoom on wide screens, gave the figures an amber edge against cooler shade and added wheel wear and broken reflections along the gutter. The shared asphalt and weather material still supplies the aggregate, cracks and wet response. The zoom endpoints are unchanged.
3. At 1395/1700 and 4666/4800/5880 a few long stretches of picket and cedar still dominated the action. In 502 I added planted wall boxes, cypress, rose clusters and occasional pink tin garden ornaments using the street batches. The number of birds competed with faces at the chase corner, so reduced their frequency. In 504 I brought in the residential kit for the houses, fences, parked cars, foliage and furnishings. The shop and café shells keep their fitted ironwork and glass.

Round 504 WebGPU HIGH matched all 24 pre-pass positions, headings, health values and phases. At 2870 geometry rose from 1,111,036 triangles to 1,281,796 and calls fell from 208 to 203. Next check both tiers across the entire district, the moving close camera and the frame cost before accepting the new kit.

### 10:03 · Side yards, sign backs and forecourt · 504–505

Route 504 finished at tick 6919 with 62.625 HP in all four cases. 24 matched marks × 2 lenses × 4 configurations, same player values and result as 497. WebGPU LOW went from 417,729 to 440,018 triangles at the densest mark and from 172 to 170 calls.

Captured 253 overlapping views at radius 1.5 on each tier with the same stops as site497. In the yard survey I compared the station corner at 0/232, gardens and parked vehicles at 1–5, 48, 62–64, 86–89, 107, 125, 165, 187 and 220–225, café at 157/194 and back of the Annex at 103. The big remaining gap was Elm Street looking back over the fuel stop. The three misses against the roadside diner and service station concept were the blank blue back of the price pylon (192), the empty wash panel on its middle model (199), and a blank shop wall (228/229).

Kept the working forecourt shell. Added the shop's matching prices, an enamel Sunny Suds print tied to the roof cutaway, a service hatch with rain cover and twin condensers. Repeated 192, 198–202, 227–230 and 237–239 in site505, HIGH and LOW. Checked both sides of the pylon and the short view back down the wash. Neither sign blocks a shop door or adds a solid. The district placements are unchanged.

### 10:09 · L1 · Motion and performance · 505

- Rechecked the opening and running turn at 1–120, the receipt at 948–1156, porches at 1370–1450, approach and exchange at 2540–3110, alarm at 3672–3850, exodus at 4150–4240, pursuit at 4608–4850, workshop fight at 5050–5585 and station at 6440–result. In walk505 the bot plays the intervals between those beats with paused steps, then the live clock runs during each recording. The labels are the last tick sampled before an asynchronous screenshot. These are frame strips, with about 11 ticks between observations. On a large step the follow camera sometimes needs a few frames to centre again, particularly at 4608. Added 45 ticks of live lead time to future return visits. The four original walk498 sessions were live throughout.
- Recorded 228 HIGH default, 229 HIGH close, 228 LOW default and 227 LOW close states. Reviewed selected strips alongside the nearby actor states. The courier runs clear of the bench, comes to a walk at 2639, holds the parcel at 2858–2868 with the corgi looking on, then ducks in red light. The corgi is following its live path again during the chase. Side-by-side with 498 the leading hand, tool, foot plant and impact trail travel together. The workshop light warms the floor and pack through the action. The chase still gets tight against the fence at 5480. At close zoom I could follow the swing through the group and the first infected going down between 5279 and 5286. I checked the residents fleeing, the grab and bite, the fallen model and the crew at the bay. No soldier or police roles in this mission.
- All four visits matched the corresponding 498 results. Tick 6919 and 62.625 HP at default, tick 6907 and 51.283 HP at close. The six strict L1 fingerprints match the fixture, including complete and retry to 7200 on both tiers. Typecheck and changed-file ESLint were clean. Separate 497/505 timing runs passed 80 matched windows. Minimum average 60.00 fps and worst p95 16.8 ms on this machine in both versions.

### 14 Dec · L1 · Interpolated contact and cast review · 506

The stills missed a jump. At 10% of the first frame after changing from the live follower to a staged pose, the corgi root rose 22 cm above the paving. On a skipped handover it dipped 32 cm at tick 2806. The two samples described different points on the same actor. NpcView now samples both at body height on the local surface and subtracts the root offset once.

I inspected foot506 on WebGPU HIGH and LOW. At frame fractions 0.1 and 1, the largest root-to-surface difference was 4.5 mm on the paving (150 HIGH and 154 LOW samples) and 55.9 mm on the skipped route (506 samples each). The latter peak occurs crossing the step at tick 2597, away from either switch (2554 and 2806). The approaches script now checks against a 75 mm limit. These measurements track the actor root, not each animated paw.

The figure505 close reviews at 3980, 4194, 4666, 5090 and 5412 found 868 of 868 infected observations using fitted figures on each tier. They included idle, lurch, search, frail, sprint, swing, both staggers and both falling clips. The paused checks missed a settled corpse. I checked the fallen figure separately in walk505.

I checked the 506 handover at 2660 and the skip sequence at 2751, 2762, 2783 and 2802. The dog stands off the courier's left on screen and they cross paths again after control returns. The new [paired views](l1-second.jpg) show the handover at 2870, fight at 4666 and garage at 5178. The 497 and 506 route checks compared 24 stops in four configurations, with both lenses captured at each. All saved gameplay fields matched, including health, player transform and finish at 6919. [Timings](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l1-second-times.csv) compare 497 with 505 before the final height correction.

### 10:25 · L1 · Validation

The first guard run found missing ownership for the morning grade and direct asphalt mask, and an obsolete one-caller declaration for placement lookup. Updated the catalogue after checking the actual writer list. No test exceptions. The rerun exhausted the default 4 GiB Node heap, even after separating the owner tests. One fork with a 5632 MiB limit passed all 109 architecture tests in 13 files with no browser open. Typecheck and changed-file ESLint passed. The local changed-test planner from main used its timing file via a temporary symlink, removed on exit. Against 39ab0b26 it ran 118 tests in 18 files, all passed. It also recommends full campaign fingerprints because the residential subset is exported by the shared model map. That comparison is running separately.

### 14 Dec · 10:35 · First delivery

Strict full-state campaign comparison passed 60/60 fixture cases using one job and the runner's default shared tier sampling. Some later fixtures end at their tick budget. L1 reached completion on both normal and retry inputs. The separate browser runs reached the station on both renderers and tiers. See the [handover, street fight and workshop pairs](l1-second.jpg).

PASS2 DONE: L1

### 14 Dec · 10:42 · L2 · Second pass, first look

Walk507 followed the active bot with HUD, running the chosen story beats in real time and stepping the gaps. WebGPU HIGH default/close had 322/354 observations, WebGL2 LOW 322/352. Both default runs reached progression at 11188 with 99.068 HP, both 1.5× magnified runs at 11488 with 100 HP. I looked at the approach to the rack and truck, the seated ride, release, cart, café and bench fights, fallen infected, garden escape and police reception. The courier switched between idle, walk, run, interaction, swing and hurt. The moving dog, fleeing shoppers, crew, pursuing infected and police are present. No player death or soldiers in these successful runs.

Compared against emergency-services-buildings-vehicles-and-props, emergency-responders-and-survivor-allies, shops-interiors-and-retail-props and explosions-fire-smoke-and-lighting-fx. Five weaknesses stand out.

1. The station sign is clipped at close range. At 49 and 495 even the nearby bench and crew disappear into a warm veil. The widened lens pushes them into the distance haze. The right service wall is almost bare behind the reel.
2. The shop looks closed even as the team frees the survivors. The empty grey windows at 3796 and 4043 lack the product silhouettes and jewel colours of the retail concept.
3. At 5116 and 6641 the café pavement blows out to white. Tables and a pursuit play across a hard rectangle of glare, right where the axe and legs should be easiest to follow.
4. The long back lane is a blank strip between identical fences. At the bend the canopy reveal forms a hard circle around the pair. Main now places four infected at (20, 48). This checkout still uses Maple, so the QA sightline survey uses a disposable group under the same tree.
5. The checkpoint reads as a parking lot. A white vehicle roof is the brightest spot at 11152. The lamps on the police cars do little to separate the uniforms or identify safety at the end of the run.

Lane507 revealed another cause. The four QA runners stand near x 19.2–20.83, z 47.17–48.65, with the closest tree rooted at (24, 51.8). From the west with default framing the pack is outside the bottom of the picture at 7, 10 and 12 metres on both tiers. The wide view shows the first heads at 7 m. From the east the dense crown on the left hides the pack. Try a longer view down the lane with a lead-in from the cross street and thin the specific crown using the existing foliage service.

### 10:51 · L2 · First revision

The 508 WebGPU HIGH playthrough on the branch reached 11188 and 99.068 HP. Compared 49, 1495, 1800, 2328, 3750, 4032, 5100, 6660, 8884, 9774, 10380 and 11130 with 507. At 1495 I can read both reels and individual helmets through the red beacon pulse, and the station crew hold their contrast as the lens pulls away. The orange at the shop corner is in shadow. Shelf stock, lamps and a brass rail frame the shoppers coming through the opening. The green border and parasol medallions read across the full café terrace in both vehicle and pursuit shots. The crossing has police light spill but the roofs are still very bright.

At the garden junction I checked lane508 at 12, 10, 7, 4 and 0 m west and 7 m east. The wider camera helped but it pulled away from the player for too long, and thinning produced noisy leaves across the nearest infected. Removed that use of the thinning service. The next revision prunes the leaf volume of the single street tree using the existing district build and keeps the trunk, roots and collision fixed. The camera lead falls away before the running pair reaches the tree.

### 10:55 · L2 · Cross street

The pruned crown cleared the four heads on the west approach in lane509. The live HIGH default replay reached progression at 11188 but the player ran too near the HUD returning up the side street at 9431. I stopped that batch before recording the other lenses. Looking at the motion trace, the bot approaches the junction twice, once from the west and again along x 18. Added the second line and its true diagonal ranges to the test. The gap was real. In cross509 the actors below the frame could not be seen at 12 metres. Build 510 moves the focus toward the junction from either side. The temporary station dialogue in this debug scene still covered the group at 12 metres. Testing a midpoint framing with a lower vertical target.

### 10:56 · L2 · Sightlines

Checked [these paired frames](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l2-sightlines.jpg) and the surrounding range series. For lane511 the four heads are clear of the tree and dialogue at 12, 10 and 7 m from the west and along the x 18 cross street. WebGPU HIGH and LOW at default, radius 1.5 and radius ⅔. The camera fits the gap when approaching on landscape displays and returns to normal for close quarters. The authored tree keeps its location, trunk, shadow casting and solid. Its foliage radius is 56% of the original. The camera lead depends only on the intersection and follow target. This changes neither simulation zoom nor the director. Narrow portrait retains the standard focus and benefits from the crown change only.

The check uses four idle runners at (19.2, 48.65), (20.68, 48.52), (19.35, 47.25) and (20.83, 47.17). It uses the QA spawn API on a paused disposable scene, so the opening dialogue is visible. The third pair shows the intermediate west-only revision against the final two approaches. Check again against the actual roaming group after the gameplay changes land.

### 11:05 · L2 · Live retest

Replayed the alarm, engine ride, exit, café, breaks in the crowd, both approaches to the garden junction and the police line. The four live recordings in walk511 captured 288 HIGH default, 318 HIGH close, 289 LOW default and 319 LOW close samples. Compared the turn near 9430, the detached garage cutaway at 9612, the way back past the lamp and the garden run at 9830–9900. At default the courier no longer runs into the HUD during the turn. The close camera deliberately pulls back for the intersection and comes back in for the fight at the corner. The garage roof opens just in time to keep the courier visible through the topiary. There is still a tight cluster at the fence in the 7905–8039 hit sequence. The bite at 4096–4117, first chase at 4925–5161 and police line beyond 11100 read on both tiers. The live results match 507 at each lens. Default 11188 and 99.068 HP, close 11488 and 100 HP.

The [regular route comparison](l2-second.jpg) checks 19 stops with both lenses captured in four renderer/tier combinations. The saved health, player transform, visibility, mission phase, render errors and end result matched at each stop. I reviewed the paired boarding, rescue doors and café samples at 1495, 4032 and 5100.

### 14 Dec · 11:10 · The Failed Rescue

[Timing report](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l2-second-times.csv) covers eight before and ten after windows on each renderer and tier. Slowest average 60 fps, worst p95 16.8 ms. The two additional windows start on the approach at 9325 and the garage encounter at 9600. The HIGH triangle peak was at Station 3, LOW at market arrival. Setup was 98–248 ms slower across the four single observations. Typecheck and changed-file ESLint were clean. All 109 architecture tests and 120 selected tests passed, with one worker and browsers closed. Six strict L2 fingerprints matched. The displaced group remains a separate [staged comparison](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l2-sightlines.jpg). The [three mission pairs](l2-second.jpg) use the ordinary complete bot with no staged actors.

PASS2 DONE: L2

### 14 Dec 11:17 CET · L3 second pass, critique before changes

Reviewed walk512 from ba1197ec with HUD and continuous action around the encounters. WebGPU HIGH default and WebGL2 LOW default reached progression at 11659, HIGH close at 17894. LOW close also shows the same hard cut from bright street to opaque brown at the desk. Compared with emergency services, street and camp, wrecks and destruction boards. Five weaknesses in play

1. At 48 the precinct reads as a sign pasted onto apartments. The board's strong cobalt brow, civic metalwork and entrance lights make a much better first impression.
2. At 224 the desk and benches disappear into tobacco haze a step behind the sergeant. The light bars are tiny bright pixels during the defence and the squad's navy uniforms merge into shadow on the truck side.
3. At 7436 the parked vehicles and broad street could be a normal afternoon between the attacks. The wreck board has broken glass, skid trajectories and objects spilling out of cars. Our oil marks are confined to actual wrecks.
4. Long close fight 13787–15201. Ash fills every lane equally and leaves the pack and their shadows on an unbroken beige surface. The viaduct reveal loses its ground plane beneath the columns and trees too.
5. The green overhead board comes right through the close shot at 15998, leaving the courier framed in a small hole. The bus pull then shrinks all the action into the lower right. Keep the squad, crowd and both sides of the barrier legible.

11:29 · LOW close also finished at 17894 with 100 HP. Its frame 15791 confirms the overhead board problem. Inspected both site512 sets at the flagged privacy fence and neighbouring yards. The portal and fluted jambs now project from the precinct bay, with two amber pools. Extended the existing flashing cruiser field. Haze follows the composed lens, street traffic breaks up the ash via the existing accumulation mask and the kerbside jam has a trail of luggage, glass and braking marks. The camera rises over the ramp boards and tightens on the final line on wide displays.

First revised HIGH run (round513) reached 11659 / 100. The desk was clearer but the two pools bleached the pavement and the yard under the flyover still read as empty. Reduced both intensity and reach and painted worn truck bays and a broken grass edge into the existing freight bed. Changed-file lint clean. Full comparison in progress.

11:46 · L3 review of 71365339 against ba1197ec

* walk514 and walk512 on the HUD run reached progression at 11659 / 100 HP default and 17894 / 100 HP close in both builds, on WebGPU HIGH and WebGL2 LOW. In the longer run the bot died and retried. Reviewed movement from the desk, officer fire and courier swings around 1645–1700, recoil and death around 12006–12084 and the corgi and pursuing pack at 15738–16023. At 15795 LOW the courier and dog now have clear ground behind them. The near edge of the structure still grazes the bottom of the shot a few frames earlier.
* Inspected site512 and site514, pins 0–9 both tiers, including the pharmacy yard and café near (−50.8, 10.5), the narrow passages, ramp and staging areas. Reviewed fig514 at 1130, 1740, 2025, 4190 and 10530. Each tier used fitted geometry for all 4,310 sampled draws across seven model IDs and 15 states including the stagger, knockdown, recovery and three falls. Repeated frames count as draws. No changes to clips, gameplay or layout.
* [Three pairs](l3-second.jpg) and [frame times](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l3-second-times.csv). All four standard routes ended at 11659. HIGH surge draws fell from 302 to 264, LOW from 236 to 211. HIGH minimum 59.51 fps WebGL2 and 60 WebGPU. LOW 60 on both. Worst p95 16.8 ms. First typecheck caught a TSL colour passed to a vec3 input. Selected its RGB channels explicitly and restarted the checks.

11:54 · The next architecture run failed the field ownership guard. Moved road and ash mask construction to Materials.sweptAsphalt, leaving the wear pattern with the local street survey. No guard changes. Typecheck, changed-file ESLint, 109 architecture tests, 104 selected tests and all six strict L3 fingerprints then passed. Final round516 repeated all four routes, each ending at tick 11659 with 100 HP. Against the timed revision 168 of 196 JPEGs matched byte for byte. Largest mean absolute channel difference across the remaining images was 0.315% of full scale. Timing CSV is from round514, before moving the same shader into Materials. Next up is the civic square.

PASS2 DONE: L3

### 14 Dec 12:02 CET · L4 second pass, before changes

Compared walk517 WebGPU HIGH and WebGL2 LOW at both HUD zooms with civic buildings and park, event props, heavy vehicles and the safe zone. The default ride and fight reached progression at 18728, close at 18283 on both tiers. The route and death timing differ with zoom. Compare like lenses.

1. For the length of Church Road the coach roof dominates. At 804 the parade reads as a single bus driving into shadow. The heavy transport sheet shows the character in the profile, convoy spacing and wheels.
2. Arrival at 1730 has a lovely dome and a strong seal but identical upper windows and a vacant east half. At the handover all that civic scale falls away. The emergency tent is cut off where the player is asked to register.
3. At 7900 a bus corner, soldiers, blood, brutes and fire all compete for the same patch of screen. More separation at the courier matters more here than more particles.
4. Harbor Street at 16380 could be a day before the siege. The long hot run from the breach ends in spotless tarmac between repeated shop bays. The emergency boards suggest lit street standards and evidence of the convoy.
5. The final doorway is an anonymous black rectangle. Inside, the overhead light is hard to locate and the room is almost empty apart from barrels, cartons and a rug. Make the last refuge recognisable from both sides.

12:21 · First revision round518 reached progression at 18728 / 99.7 HP. Stronger view down Harbor Street, but at 415 a foreground roof still crossed the turning bus. The warm practicals were too small to separate registration from green tents. Changed the curve to rise over the corner and fitted contrasting stitched strips above the canopy. Frame 416 in walk519 keeps the coach fully in view. Added striped upper blinds and numbered hardstanding. Matched the shop name on the fascia to the workbench, hung two hood lights and kept the desk behind the barrels. The retreat leaves soot and tyre marks where the three Harbor Street car fires start.

Both HIGH HUD runs matched the original results. At 16376 close a blue pennant was hanging in space above a destroyed lamp. Stopped the redundant comparison during LOW and switched from a permanent strip of flags to individual fittings on the existing lamp references. DistrictDressing.model now returns the constructed mesh to its caller. The view drops that flag when the post switches to its broken pieces. Rechecking from the start in walk520.

12:37 · The first fix failed. In walk520 HIGH close, frames 16376 and 16409 still showed a banner over an empty stretch of pavement. A missing lamp in the frame is not reliably signalled by the placement's destruction flag. Removed that dependency and reverted the mesh return change. Moved to weighted, free-standing fair displays along the opposite arcade, batched into one model clear of the coach route.

In walk521, compared HIGH 16321–16415 and LOW 16326–16408. The dog and courier clear the street corner, with no free-floating banner. Reviewed the convoy corners and arrival, the first shot and the short melee, flinch and fall sequences around 5345–5519, and the breach and retreat in both tiers. The choked entrance is still busy. The raised camera separates more heads and keeps the coach corner off the player. Both lenses repeated their previous finish ticks and health.

12:46 · Reopened the lighting review after the feedback on Boulevard and Last defence. At 804 the coach was blue-grey on blue asphalt, at 1730 the church shaded the entire aid centre and the street at 16380 kept the same warm daylight after the siege. The civic buildings board gives public entrances a strong silhouette and a ceremonial centre. The safe zone board separates small pools of practical light from cooler surroundings.

Round522 turned the shadow caster and dialled up the emergency lights at the alarm. This burned out the papers at the counter, both lamp pools at the door and almost the entire cellar floor. Still too much shadow over the coach. In round523 I rotated the sun farther down Harbor Street, pulled the lamps in, capped their strength and separated the indoor setting. Reviewed the full WebGL2 HIGH route through progression, then stopped the other captures to refit the portico.

Round524 at 804, 1730 and 5610 on HIGH. The bus roof now catches gold above the cool street. The clock stands above pleated bunting and two long fair ribbons, with a matching yellow-and-white check-in canopy below it. The relief centre and tent fronts catch sunlight against the arcade shade. At the alarm the direct light fades to a cool sky fill, leaving the aid lights on. The steeper angle shows more of the gaps between the fighters. The crush still makes the courier hard to pick out among the helmets. Full checks in progress.

13:09 · [Parade, City Hall, refuge](l4-second.jpg) · [Timings](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l4-second-times.csv). Compared the civic and safe-zone boards again with the two arrival lenses. The sun picks out the portico and the tents now read against the arcade. All 26 marks at both camera distances on WebGL2 and WebGPU HIGH and LOW matched the baseline positions, visibility, health and mission state. Each run reached progression at 18728 with 99.7 HP.

Reviewed walk524 HIGH and LOW at default and close magnification, including 3100–3140 at first contact, 5410–5480 for the swing and fall, 7810–7902 at the breach, 13730–13805 under fire and 16358–16410 running with the dog. Default progression 18728 / 99.7 HP and close 18283 / 100 HP repeated on both tiers. The moving crowd can briefly overlap the player at the breach. In fig524 each tier had 18,202 fitted samples across 18 model keys and 19 states plus 74 frozen records.

All eight timing windows per backend and quality held 60 fps before and after at 1440 × 900. Worst p95 16.8 ms. Single setup samples changed by +98 / +168 ms HIGH and −21 / +216 ms LOW in WebGL2 / WebGPU order. Typecheck and changed ESLint passed. Single-worker architecture 109 passed and changed selection 47 passed. Six strict L4 fingerprints identical through the fixture budget of 14,400 ticks. The browser bot ran beyond that to progression.

PASS2 DONE: L4

## L5 · Second pass · 14 Dec · 13:18

Played walk525 with the HUD at default and close magnification on HIGH and LOW. Compared the moving route and round525 against decay-and-destruction, wrecked-and-burned-vehicles, parks-baseball-field-and-campsite and weather-and-time-of-day-moods.

1. The descent landing reads as a dark box on LOW. The sun shaft disappears and the matching Kessler workbench from the preceding room is missing. Restore the visual link and make the light reach the floor.
2. Harbor Street has bright, pristine canvas all the way past the bakery. At 907 the red brick and clean pavement suggest a closed shop. The boarded openings, messages, torn boards and loose brick in the decay board tell a much stronger story.
3. At 1980 and 6200, grey atmosphere erases the distant edge of the square while the figures look pasted on top. The daylight reference has directional light on broken silhouettes and cool, distinct shadow planes. Give the remaining daylight a direction and reserve the dust for depth.
4. Sam’s school coach at 5010 has little to distinguish it as a rescue site. The bodywork is the same dull value as the road. Give the signal a visible source and leave evidence of evacuation by the doors.
5. The last approach and closing shutter have a fine sign floating between blank stepped side walls. Frame the entrance like a piece of city infrastructure worth finding. Carry the lights and colour down to pavement height where the group enters.

13:27 · Round526, WebGPU HIGH. The level’s lighting preset and mission already track sunset. Set the key below the west roofline with amber direct light and blue-purple shade, carrying that fade through the rescue. The broken workbench, two tins, open case and drawer fragment make the cellar recognisable. The torch now pulses from Sam’s bus window over the strapped cases. Kept the original signal timing. The new light on the bakery revealed interference across the lettering. The two large station globes looked unlit and the fire at 6200 sat on clean stone.

Round527 on WebGL2 LOW. Moved the braces clear, separated the six glass bulbs into one emissive mesh, added a charred timber core to the three fires in the square and broadened the scorch and fractures. The steel ribs and globes now stand out against the shutter. Round528 added debris from the shuttered shops. Pulling the sign forward actually made more of the lettering disappear. The circular edge in the crop at 907 identified the culprit as the broad character reveal mask. Switched just the board and supports to the existing tight hull mask. Round529 WebGL2 HIGH shows all letters at 907 in both views. Checking the live approach and group descent.

13:41 · [Arcade, square and shutter](l5-second.jpg) · [Timings](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l5-second-times.csv). Compared the broken supports and missing canvas in the decay board, long angled shadows in the weather study and the brass fixtures in the park reference against the final arcade, rescue and metro views. The arcade now reads as closed even on LOW. The burn scar and wreck silhouettes survive the dust at the plaza. The copper fans and six luminous globes frame the closing shutter.

Reviewed walk529 on both quality settings and both lenses, including the bakery approach 875–935, the survivor pickups around 1410 and 3340, the blink on the luggage at 4870–4970, the church, squad at 6200, falls around 8400 and the follow through the shutter. A street tree crosses the bottom of the bus view briefly. In fig529 all 4,014 samples on each tier used fitted models, eight model keys and twelve states including sprint, stagger, fall and get-up. These samples do not cover every attack.

All 33 paired stops matched across both lenses and all four configurations. Bot progression at 12789 / 100 HP, live close at 12901 / 100 on both tiers. Lane, plaza and stair windows held 60 fps with worst p95 16.8 ms. Single setup samples 64–96 ms faster. Typecheck, changed ESLint, 109 architecture tests, six strict fingerprints and 50 selected tests passed. The retry fixture ends at its tick budget.

PASS2 DONE: L5

## L6 · Second pass · 14 Dec · 13:50

Played walk530 with the first-person HUD on HIGH and LOW at default and close magnification. Both default runs ended at 11652 with 100 HP. Close runs ended at 11599 with 75.97 HP. Compared interiors and explosions-fire-smoke-and-lighting-fx with the shelter, power cut, escort and street exit.

1. The train almost disappears in a grey veil at 49. The references give painted shopfronts a luminous frame and a clear separation between the warm interior and the cool street.
2. At 2290 the platform is a vacant grid of tan tiles with light cones cut off in midair. Give the overhead practicals visible housings and use colour to lead the eye down the platform.
3. At 3640–4170 only the sign lettering survives the power cut convincingly. Separate the edge of the platform from the dark track bed with emergency markers.
4. The long push through 5590, 6980 and 8720 repeats the same blank grey panels. The gate openings lack distinct silhouettes and there is no way to tell how far along the route you are by looking ahead.
5. The escort’s hats fill the reticle, especially on the escalator. At close zoom a single head and the objective diamond occupy almost the whole centre. Retain the first-person heading while improving eye clearance, and make the last climb legible from below.

13:56 · Round531 brought the carriage fronts out of the haze, with cool spill on the platform, brighter sleeper compartments against it and two lines of suspended fluorescent troughs. On loss of power the diffusers extinguish. At 11110 the raised eye put the objective cone across the reticle. At 4170 the platform warning strip buried the battery markers. Gate frames helped with distance, but between them the wall went blank.

Round532 at WebGL2 LOW. Added wall chevrons in the direction of travel with a colour change after each gate. The close stair marker gives way to illuminated rails inside 2.4 m, using the existing objective presentation. Reduced the remaining obstruction by carrying the escort lift up the slope and easing it out under the final gate. At 11110 both lanes are readable again. In round533 the row of light studs sits between the two tactile strips on the raised warning lip. The Northgate name is visible under the moon on the bridge fascia. Tested sightlines on the platform under mains and at 4170 in emergency light, at 8260 through the second door and at the top landing. No changes to the route, controls or objective triggers.

14:07 · [Breach, sector 03, escalator](l6-second.jpg) · [Timings](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l6-second-times.csv). Against the interiors and lighting FX boards, the station now has a stronger rhythm of warm and cool light. A line of warm battery markers remains when the white troughs go out. Checked walk533 around 2290, 3620–3670, 4200, 4990, 5590, 6980, 7310, 8720, 11110 and 11480. The player can see over more of the retreating group now. Heads can still cross the sightline at very short range. Reviewed the four input strips in eye533, including portrait. Keyboard, pointer, touch and portrait advance, turn and action checks passed. Fig533 returned 1,281 fitted samples per tier across 12 model keys and 13 states.

All four renderer/quality runs matched the original 32 stops, both camera distances and result at 11652 with 100 HP. Real-time close magnification repeated its own 11599 / 75.97 HP baseline on both tiers. The first timing export pointed at a stale baseline directory. Re-ran the comparison against round530 and round533. All 32 samples including both builds held 60 fps, worst p95 16.8 ms. Single setup samples changed by 0 to +55 ms. Typecheck and changed ESLint passed, architecture 109 passed, six strict fingerprints identical and 53 selected tests passed.

PASS2 DONE: L6

### 14 Dec · second pass · L7 Northgate critique

Played the escape in walk534 on HIGH and LOW at default and close magnification, including the break through the first crater, the chase into the corridor and boarding. Compared the moving views with decay-and-destruction, heavy-and-special-vehicles and especially the street lighting row of explosions-fire-smoke-and-lighting-fx.

1. The very low moon leaves dark purple planes on both sides of the player. The reference has cool, directional light across the top edges of vehicles and people.
2. At 510 the empty road between the pools goes black. Fire reads on the shoulder but its colour stops abruptly at the kerb. There is no broken glint across the carriageway.
3. At the descent, the group swallows the heroine and corgi. At close range the patrol and infected silhouettes overlap and the next safe opening is almost off screen.
4. The bend becomes a broad unmarked void at close zoom. Lakeshore has the same lane rhythm as the service streets even in the middle of evacuation.
5. The coach looks parked and cold. The objective ring does most of the work at boarding. On departure violet air obscures the front grille and the light of the fires behind it.

L7 review 535 → 536. Raised the moon off the horizon, brought a cool rake across the approach, moved the camera ahead around the elbow and raised it over the chase. Added glints across the wet bitumen, striped barriers on the four piles and cold pools against the burning shoulders. The turn and coach lane now have reflective studs, bus stencils and a teal boarding bay. Coach cabin spill and beams track the moving relief coach. The first light strengths stacked on the crossings and the coach nose until both went white. Reduced fixed and sweeping pools and cut the road lift for 536. Against the lighting reference the wet road now carries broken blue and amber, with much less continuous purple. Frame 2360 close shows the courier between heavies with the corgi and the running escort behind. The crowd can still cover her briefly on the default route in the middle of a hit. Kept the actual escort and enemy positions.

### 14 Dec · QA priority · main integration and zoo railings

Merged main be902d85 into 9b86c6dd as 1681f1a1. No conflicts. Generated layouts, src/sim and the base fixture matched the incoming tree byte for byte. Typecheck passed, 109 architecture tests passed in one worker, then 60/60 strict full fingerprint cases matched main, including runs ending at the fixture budget. L7 pictures are committed but the interruption cut off its second-pass timings and final LOW motion check. L7 signoff remains open.

**L8 clearance.** Checked the PO's LAGOON capture and reproduced both boards in the merged build. The ticket booth at (7.7,79.5) and the TRAIL sign on the approach at (20.56,44.86) are distinct locations. The latter crossed the rail at x 20.9 and overlapped a flower bed. LAGOON crossed the fence return at x −3.1. Checked the rotated footprints of all nine boards and six kiosks against the zoo layout, including gate boxes. Seven signs had overlaps or too little clearance. Moved TRAIL, LAGOON, LIONS, MONKEYS, ZEBRAS, GORILLA and ELEPHANT. Rejected a first ELEPHANT candidate crossing the closed gate at z 39. The first MONKEYS change cleared the fence but sat in the pedestrian lane. Turned it along the edge and rechecked both tiers. The ZOO and EXIT signs stayed in place.

Two striped kiosks intersected rails, one roof grazed the hedge and another sat in the trees. Moved all four with their lamps. The public layout's bench and bin bounds showed no fence overlaps. The remaining layout candidates were 54 fence corner joins, 17 hedge/rail bounds and two hedge joins. Reviewed the fence and promenade coverage as contact sheets with individual enlargements of the reported areas. Foreground railings can still obscure the lower feet from certain angles. No geometry, placement or gate changes in the sim.

[TRAIL, LAGOON, promenade kiosk before and after](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/zoo-clearance.jpg). WebGPU runs rails537 and rails538, plus near538 at reciprocal camera radius for true 1.5× magnification. 340 viewpoints per tier per lens in 538, then recheck539 at MONKEYS. For reproduction use district-sweep.mjs with --fixtures --pins and repeat with --magnify. These are paused camera checks.

**L8 escape performance and minimap.** [Measurements](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/zoo-escape.csv) at 1440 × 900 LOW WebGPU, seed 1, 30 settling frames and 120 live frames each. Both 537 and 539 had 54 living infected and 45 living civilians at the booth (0,70) and promenade (11.3,64.4). Both ran at 60 fps, mean 16.67 ms, p95 16.7 ms. The two locations cost 104 draws / 311,330 triangles and 112 / 451,115. These counts are from the whole world at entry, and the civilian count excludes non-civilian pedestrians. The PO's exact 47 pedestrians and manual route were not reproduced. First-pass timings had no booth window. Plaza tick 4310 went from 111 draws / 316,159 triangles and 56.7 fps in sanctuary-times.csv to 108 / 304,671 and 59.02 fps on merged main and the refit, including a 50 ms outlier. New gameplay changes the route and timings, so the shared tick is indicative. No evidence that this refit increased the ticket booth or plaza cost.

Correction to 537 and 539. These used the compact HUD, so the zero pin count did not measure the minimap. Those CSV fields are now blank. In be902d85 the level HUD sent an empty threat filter outside an arena.

**14 Dec · QA follow-up.** Merged main be783373 as 1bd322e8 after 109 guards, typecheck, changed-file ESLint, the new minimap regression and 60/60 strict fingerprints passed. It includes the minimap fix and samples the debug FPS display during play. Added --hud to rescue-route.mjs so the test fails if the full map is absent. In compare541 the same seed showed three threat pins with 54 living infected at 2900 and 3200, then eleven at 4310. The game filters by distance and arena. The active HUD run held 60 fps at both booth and promenade, 58.54 at plaza.

**Earlier districts.** rails539 WebGPU HIGH / LOW at 1.5× magnification followed fixture positions and fence lines, plus opposed first-person views underground. Per tier L1 222, L2 220, L3 304, L4 165, L5 188, L6 484, L7 130. Reviewed sampled contact sheets and checked layout bounds for fences, walls, signs, street furniture, planters and lamps. Fence corners and hedge joins account for most overlaps. Tested the five bench candidates against actual transformed GLB triangles at LOD0, 1 and 2. The Grove hydrant and four lamp pairings across Main, Residential and Shop had no triangle crossings. No earlier-level edits warranted from these checks. The layout test cannot cover every procedural decoration and not every captured image was inspected at full resolution.

### 14 Dec · L7 closeout after integration

[Embankment, turn and coach comparisons](l7-second.jpg) · [Timings](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l7-second-times.csv). The 30 matched stops at two zooms across four combinations were captured before the gameplay merge. The default bot reached result at 9433 with 100 HP in all four. Close HIGH reached result at 8729 with 100 HP. Repeated LOW close after the merge and reviewed the attack, retreat, dog run, elbow and boarding sequence through result at 8729 with 100 HP. The infected probe recorded 10,220 HIGH and 10,221 LOW samples across nine models and sixteen states, all fitted, plus 1,600 frozen records per tier. No changes to hit timing.

Round540 on main be783373 measured 60 fps in all 16 new windows including the crowded corridor. Worst p95 was 16.8 ms. Round534 predates the main merge, so these are paired ticks and not a controlled art-only comparison. First WebGL2 HIGH setup spiked from 3,248 to 12,202 ms. New browser repeats measured 3,220 and 3,319 ms. Kept the spike in the table. The other three setup times grew by 127–414 ms. Changed-file lint, typecheck, 109 architecture tests, 60 strict comparisons and 58 selected tests passed. No browsers ran during Vitest.

PASS2 DONE: L7

### 14 Dec · L8 second pass · live review

walk541 follows the merged route on HIGH and LOW at default and close. Compared to animals-pets-and-zoo, infected-animals and parks-baseball-field-and-campsite. The route now continues well past the old evacuation stop. The following weaknesses stood out in motion.

1. The ticket crowd melts into the copper floor. There is a paw emblem but no silhouette above the counter to pull the camera toward the entry.
2. The brick walk repeats the same little diamonds all the way to the plaza. The march through the rails lacks a landmark and the cross street is almost black.
3. At the lagoon the pink birds, warning rings and dark water compete. The reflected light is lifeless compared with the board.
4. The lions vanish against flat rust earth and the late elephant fight repeats that flatness at a larger scale. The reference gives each animal a distinct dark contour and brighter leading edge.
5. The walk past the den into the service yard has dead black patches and blank tarmac during the long wait. The exit needs a brighter pool and a visual connection to the ticket side.

**L8 review 542.** The updated entrance mosaic, taller pennant silhouette, cool moon and lagoon glints give a much clearer motif. The first stream looked like a painted racing circuit. Its parallel edges competed with the warning circles, and the moon pushed the yard toward daytime. Replaced the stripes with overlapping silt fans and scattered gravel on the outer bends. Reduced the moon and the fixed fill. Retimed the capture route for the current escape. The old 22640 evacuation mark now lies by the gorilla den. The merged default route ends at 33642 and the close route at 33268 on both tiers. The comparison needs fresh baseline captures through the late elephant and yard sequence.

**L8 escape, 14 Dec, rounds 544–545.** The new plaza lighting cost three draws at the booth and four along the promenade. A separate issue was that doors drawn at zero scale still submitted all of their triangles. The gate batch now packs visible sections on a state change or during the collapse. In the full HUD WebGPU LOW run the geometry savings persisted across all nine windows. The number of draws did not change between 544 and 545.

| Escape tick | Draws | Triangles before packing → after | Mean fps | p95 ms | Threat pins |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2900 booth | 107 | 321516 → 310364 | 60 | 16.7 | 3 |
| 3200 promenade | 116 | 460829 → 438525 | 60 | 16.8 | 3 |
| 4310 plaza | 115 | 314823 → 303669 | 59.02 | 16.7 | 11 |

The first two samples had 54 infected and 45 living civilians. I could not reproduce exactly 47 pedestrians. The plaza had 59 infected and a 50 ms outlier. The merged pre-art booth and promenade measured 104/311330 and 112/451115 respectively. The gate change makes both lighter in triangles despite the new art. It does not explain the PO's slowdown on the old build.

The 544 figure trace recorded 1661 fitted samples across 11 models and 205 frozen records per tier. I reviewed the plaza, lagoon, lions, herd and service area at both qualities. The darker edge of the lion now separates from the silt even in the middle of the warning ring. The lagoon has clearer water movement but the red hazard colour still dominates the right half during an attack.

**L8 signoff, 14 Dec 16:25.** [Arrival, pond, lions](l8-second.jpg) · [40 matched windows](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l8-second-times.csv). Against the zoo and park boards the pennants and teal compass give the entry a strong graphic shape. The lagoon has a cool moving edge beside the warm sand and the lion yard has irregular shadow bands. Reviewed the close escape including the open gate and truck on HIGH and LOW. Both reached progression at 33268 with 100 HP. All four default runs reached progression at 33642 with 77 HP rounded. Slowest HIGH WebGL2/WebGPU windows 58.54/59.01 fps and LOW 59.02/58.54. Worst p95 16.8 ms, one LOW WebGPU frame at 66.6 ms. Typecheck and changed ESLint clean, 109 architecture and 58 changed tests passed. Six strict cases matched main through their recorded horizons (complete and retry cap at 14400). Next is the driver's view and road in L9.

PASS2 DONE: L8

### L9 second pass · 14 Dec · drive 546

WebGPU HIGH and WebGL2 LOW, live beats from the fork to the wreck. Both tiers reached result at 10571 default and 10581 close, 65 HP. Compared the town edge, roads, wrecks and vehicle boards. The cab holds its field of view while zoom affects the exterior beats.

1. The skyline becomes a flat blue strip once the road bends. The reference has distinct landmarks above the silhouette. The small moon disappears behind the cab header.
2. Headlights bleach the centre stripe almost white, so both edges merge in the distance. The reference separates dark tarmac, warm markings and cold steel.
3. The long pasture drive looks like scattered weeds on green carpet. The camera has no way to judge speed alongside the fields.
4. The hatch hold spends hundreds of ticks looking down at plain asphalt and a small cross. The little red signal barely reaches the vehicle and people.
5. The handoff and bridge use the same grey base. The truck and people disappear into it as the view rises. Give the rescue lane its own colour and light the bridge edges.

**L9 547 → 548.** The new moon and ridgeline sit below the cab header. The sunset-orange horizon is a backlight for the city and the cool key catches the vehicle edges. Broken rust shoulders flank the double line. The first field rows looked like painted bands, the white bridge studs bloomed and the red junction landed behind the APC. Reduced the row contrast and lamp size. Moved the box to the departure side and removed the redundant crosses and bars there. Kept the inbound stop markings. The teal evacuation lane now breaks up the concrete, with blue shoulders and recessed guides toward the bridge.

[Convoy, chase, rail hold](l9-second.jpg) · [Both renderers and tiers](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l9-second-times.csv). The three pairs now read at thumbnail scale. Compared with the bridge and town edge boards, the warm sky and railway signal are the clearest changes. The skyline still moves as a painted background. The active bridge remains clear of stationary paint. The hatch and wreck beats give the clearest view of the cast. The crew are mostly concealed in the cab. The 14 close probes per tier recorded 1,974 fitted samples across 15 models and 14 clip names, including sprint, windup, flung, knockdown, get-up, side and back deaths. Reviewed the close sequences around the signal, transfer and crash. Both close runs finished at 10581 with 65 HP and all four standard runs at 10571 with 65 HP, matching the corresponding baselines. All 20 new windows held at least 60 fps with a 16.8 ms worst frame.

14 Dec 16:49 · L9 typecheck and changed ESLint passed after extracting shoulder paint from the overlong surface function. Architecture 109 passed, six strict comparisons identical, 74 changed tests passed. Next review the cure fringe at (990, 80).

PASS2 DONE: L9

### L10 second pass · 14 Dec · drive and walk 549

Compared HIGH WebGPU and LOW WebGL2 default and close live beats with the weather, roadside and highway boards. Both tiers reached progression at 75482 default and 85382 close, 100 HP. The old route study ran to 87019. It now photographs menu screens after the end. Need new closing marks.

1. At (990,80) the duplex at (993,89.5) covers the bottom half with dotted grey roof. The red wall appears on the next step. Nothing picks out the shelter opposite. Confirmed at both tiers with the lane survey.
2. The farm plots and roadside share a flat grey value. The heroine and dog are strongest against black earth, weakest against the blown-out tyre tracks. The crops have little of the boards' angled light.
3. The checkpoint and the vehicle return repeat the same strip of silver road, without much sense of the changing hour. In the ruin approach dust bleaches the ground.
4. The pump yard is grey on grey with tiny hard-to-read strips where the big fight happens. It needs a visual centre that leaves the red attack warnings legible.
5. The release cuts from a grey arena to a yellow veil. The homeward sequence loses the shadows, colour contrast and silhouette separation that make the dawn reference hopeful.

**L10 checkpoint before the rail merge.** Round 550 retimed the finale against the merged gameplay. At the checkpoint the 551 framing cleared the duplex on both tiers and both lenses, but the lettering was too large and the release clipped to white on the new copper spokes. Reduced the lettering, added tyre wear and lowered crest brightness for 552. The interrupted run only covered the first checkpoint stops. Repeat the final route after integration. L10 remains open.

**Evidence check.** [Northgate](l7-second.jpg) is committed in 9b86c6dd and [zoo clearance](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/zoo-clearance.jpg) in 9ecba3f9. The worktree excluded report JPEGs via sparse checkout. Restored the second-pass and zoo sheets locally and opened both. In other sparse worktrees using the same exclusions, run `git sparse-checkout add '/docs/reports/astra-l1c/l*-second.jpg' '/docs/reports/astra-l1c/zoo-clearance.jpg'`.

**14 Dec · second main integration, 791fca4b.** Clean checkpoint 7d85a48b. Main merged without conflicts. The first architecture run flagged the shelter camera. Registered L10 in the existing composeFollow declaration. No changes to the guard. Typecheck passed, both architecture projects passed 109 tests, all 60 strict fingerprint cases matched main's identical base fixture, and 24 rail stall, vehicle and composition tests passed. Changed visual and report files pass ESLint with zero warnings. Lint including main's vehicle tests reported five long-function warnings, no errors. Left the incoming tests intact. The browser runs remain necessary beyond the fingerprint tick limits.

**14 Dec · merged browser review.** On build 32216157 the reworked rail encounter ran in the cab, switched overhead for the hatch, then returned to driving. Reviewed live frames around ticks 5900, 6260, 6770 and 6910. WebGPU HIGH and WebGL2 LOW both finished with 100 HP at 10236. The earlier L9 pairs predate the change to 15 seconds.

**L10 rounds 553–554.** The 553 shelter survey checked (990,80), (983,80), (997,80) and (1017,80) at default and close on both tiers. The duplex now clears the player's silhouette at the respawn. The roof returns at the far end of the lane. The close replays also passed the shelter, research room, ride, stairs, fight and release at 100 HP, reaching progression at 85382. The woman and dog remain distinct under the searchlight. At the gate there is still brief crowd overlap. All 4988 sampled moving poses per tier used the fitted models, 19 models with 20 clip names plus seven frozen records. The wave and copper collectors are readable after reducing the flare. The harvest pair still read as nearly identical. Moved the camera down to the near row as the wave reaches the people. The standard runs on round 554 again reached progression at 75482 on both renderers and qualities.

**L10 signoff · 14 Dec 17:58.** [Searchlight, dispersal, harvest](l10-second.jpg) · [Checkpoint at both tiers](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l10-shelter.jpg) · [80 frame windows](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l10-second-times.csv). Warm light through the crop rows now frames the recovered people as they straighten up. The close camera deliberately loses some peripheral figures while tracking the near row. I reviewed the live 554 sequence at both tiers from the console flash through the wave and recovery. Both reached 75482 with 100 HP. Six paired windows per configuration held 60 fps. Eight additional windows per configuration bottomed at 59.51 fps with p95 at most 16.8 ms and a 33.5 ms worst frame. The final camera edit only changes harvest. That window at 66030 separately held 60 fps, p95 16.7 ms and max 16.8 ms on all four. Typecheck, zero-warning visual lint, 109 architecture tests, six strict L10 cases and 65 local changed tests passed. The planner deferred 12 files, including architecture and vehicle files also exercised explicitly. Next review the rescue and police lighting again.

PASS2 DONE: L10

### L2 return · 14 Dec · 555

After main the live route finishes earlier (8854, 92.75 HP, both tiers and lenses). Moved the last timing windows and camera marks ahead of the result. Compared the four live sequences with the emergency buildings, retail and fire boards.

1. Pale light on the pavement and strong orange fill everywhere make the red engine lose its profile at boarding.
2. The wet service court reads as dry grey concrete except directly under the bay doors.
3. The market plaza is one colour from the door to the bike rack. The orange spill competes with the people in the queue.
4. The short awnings have little silhouette or warmth in the shadows around the display cases.
5. The final gate is easy to lose against the pale road and cars. The fence rail dominates the foreground.

[Return pairs](l2-second.jpg) · [64 timing windows](../../../../minorincident-evidence/astra-l1c/0818dc47/docs/reports/astra-l1c/l2-return-times.csv). Low sun separates the red cab from the cool street. Reflections follow the open bays. Extended striped canopies shade the stalls, and a citrus mosaic sets the market apart from the forecourt. The gate camera clears the foreground rail. After checking the first revision I reduced the apron glare and moved the mosaic away from the rescue group.

Both close runs and all four standard runs reached progression at 8854 with 92.75 HP. At each tier the five infected samples returned 549 fitted observations across 14 states, including knockdown and corpse. Eight windows per backend and quality averaged 60 fps each, worst sampled frame 16.8 ms. Typecheck, changed lint, 109 guards, all six strict comparisons and 122 selected tests passed. The planner deferred four files.

PASS2 DONE: L2

### L3 return · 14 Dec · 558

Compared the emergency services, street props, wrecks and decay boards with moving HIGH and LOW footage. Both defaults finished at 11743. HIGH close took a longer route to 30337. The interruption cut LOW close at 21775.

1. The precinct's beige fill flattens the bright stone and dark police uniforms together.
2. At Oak the verge smoke crosses the intersection and hides the dog.
3. At the boulevard the asphalt fills most of the view with little to guide the eye past the wrecks.
4. The wide defence pull loses people against the grey overpass and distant fog.
5. The checkpoint's approach has the same surface and rhythm as an ordinary road. The barrier needs a distinct stopping area.

[Return pairs](l3-second.jpg). Turned the sun across the station, thinned kerb smoke at crossings and added a worn red bus lane and a striped inspection bay. The first revision still lost cars under the flyover. Ash mixes sky colour into the road independently of distance haze. Cooler, darker fog and a tighter defence pull now separate the piers, parked vehicles and squad. Smoke is still visible above Oak.

All four standard runs reached progression at 11743 with 100 HP. All eight final timing windows on HIGH and LOW for WebGL2 and WebGPU averaged 60 fps rounded, maximum sampled frame 16.8 ms. Typecheck, changed lint, 109 architecture tests, all six strict comparisons and 89 selected tests passed. The planner deferred 11 files including guards run separately.

PASS2 DONE: L3

### Merge review · evidence retention

Archived the full 0818dc47 report trees at /Users/wesner/Workspace/minorincident-evidence/astra-l1c/0818dc47/docs/reports/. Verified each extracted file against its Git blob ID before removing 412 files from the index. The archive includes zoo-clearance.jpg and both original return studies. The ten second-pass sheets include the latest L2 and L3 comparisons. Git retains four Markdown documents and twenty JPEGs below 300,000 bytes each. The sparse checkout may omit JPEGs.

### 14 Dec · Merge review, placements and controls

Removed the district fixture path. The generators now append 13 solids and three glass decals to D-GROVE at W1, 118 solids and two decals to D-CORRIDOR at W2. Dropped 199 items including two wrecks and their associated fires in the road. The first attempt failed the road validator. Removed the exceptions and dropped all lane overlaps. Both generated layouts pass validateLayout, preserve the original arrays as exact prefixes and retain every new placement in the level loader. Checked placementColliders for each solid. Gameplay acceptance still needs an independent L2 and L3 run.

Removed the postal district label from the shared HUD and mailboxes. Removed ViewLook and playLens.look. PlatformView actually supplied the old callback, so game/playerInput owns the eye-level mouse, drag and arrow conversion. The driving cursor uses the overhead camera in all three modes. Added a held-cursor regression and left camera cycling unbound when V is occupied.

#### L2 placement ledger

Original zero-based index, asset, x, z and disposition. No moves.

- 0 veh.fire-engine (-78.45, 44.95) collider
- 1 prop.traffic-cone (-75.66, 40.55) collider
- 2 prop.traffic-cone (-75.66, 44.96) drop overlap
- 3 prop.traffic-cone (-75.66, 46.14) drop level clearance
- 4 prop.orchard-stall (-48.73, -45.48) collider
- 5 prop.vending-cart (-45.85, -46.18) collider
- 6 prop.crates (-46.32, -44.54) collider
- 7 prop.shopping-cart (-44.86, -44.34) collider
- 8 prop.vending-machine (-56.52, -46.15) drop overlap
- 9 prop.vending-machine (-57.61, -46.15) drop overlap
- 10 prop.crates (-58.85, -46.11) drop overlap
- 11 prop.crates (-58.96, -45.01) drop overlap
- 12 prop.shopping-cart (-48.55, -36.54) drop clearance
- 13 prop.crates (-50.20, -37.36) drop clearance
- 14 prop.crates (-51.31, -37.13) drop clearance
- 15 decay.dropped-belongings (-68.14, 14.76) collider
- 16 decay.broken-glass (-68.16, 13.27) flat
- 17 decay.dropped-belongings (-28.42, 42.39) drop road lane
- 18 prop.trash-bags (-17.11, 45.29) collider
- 19 decay.broken-glass (-14.10, 47.49) flat
- 20 decay.dropped-belongings (16.97, 44.60) drop road lane
- 21 decay.broken-glass (43.86, 46.47) flat
- 22 prop.recycling-bin (53.42, 45.61) collider
- 23 decay.dropped-belongings (59.16, 45.22) collider
- 24 prop.trash-bags (69.25, 45.26) collider
- 25 prop.light-tower (81.80, 23.53) collider
- 26 prop.crates (80.80, 21.69) collider
- 27 prop.traffic-cone (81.12, 28.63) drop clearance
- 28 prop.traffic-cone (81.56, 29.24) drop clearance
- 29 veh.sedan-red (-77.20, 32.25) drop clearance
- 30 veh.sedan-blue (-42.23, -47.91) drop clearance
- 31 veh.sedan-white (-75.71, 3.78) drop clearance
- 32 veh.sedan-white (-32.98, 20.05) drop road lane
- 33 veh.sedan-blue (-64.38, 11.46) drop clearance
- 34 veh.sedan-red (14.16, 40.94) drop clearance
- 35 veh.sedan-green (53.06, 41.98) drop road lane

#### L3 placement ledger

Original zero-based index, asset, x, z and disposition. No moves.

- 0 prop.barricade (-155.72, -3.64) drop road lane
- 1 prop.barricade (-155.72, 3.64) drop road lane
- 2 prop.sandbag-pallet (-154.05, -3.93) collider
- 3 prop.sandbag-pallet (-153.01, 4.93) collider
- 4 prop.traffic-cone (-154.59, 2.67) drop clearance
- 5 prop.traffic-cone (-155.21, -2.01) drop clearance
- 6 prop.crowd-fence (-151.51, 3.90) collider
- 7 prop.crowd-fence (-148.92, 4.30) collider
- 8 prop.stop-here-sign-trailer (-147.20, 6.45) collider
- 9 prop.folding-chair (-141.53, -8.93) collider
- 10 prop.crates (-139.37, -10.15) collider
- 11 prop.sandbag-pallet (-137.93, -10.12) collider
- 12 prop.sandbag-pallet (-136.44, -10.12) collider
- 13 prop.light-tower (-138.08, -12.22) collider
- 14 prop.traffic-cone (-141.69, -5.46) collider
- 15 prop.crowd-fence (-137.22, -5.49) collider
- 16 prop.crowd-fence (-134.70, -5.49) collider
- 17 prop.sandbag-pallet (-132.48, -5.80) collider
- 18 prop.sandbag-pallet (-130.88, -5.64) collider
- 19 prop.barricade (-129.25, -7.29) collider
- 20 prop.crates (-129.53, -5.63) drop overlap
- 21 prop.barricade (-127.50, 4.39) collider
- 22 prop.traffic-cone (-128.59, 3.17) collider
- 23 prop.traffic-cone (-129.46, -5.05) collider
- 24 prop.crowd-fence (-137.44, 5.23) collider
- 25 prop.sandbag-pallet (-136.15, 6.27) collider
- 26 decay.blown-sandbags (-118.40, -4.29) drop road lane
- 27 decay.dropped-belongings (-101.30, -3.68) collider
- 28 decay.broken-glass (-91.50, 6.32) flat
- 29 prop.trash-bags (-91.09, 14.33) collider
- 30 decay.dropped-belongings (-79.45, 24.36) collider
- 31 decay.broken-glass (-68.17, 26.53) drop road lane
- 32 decay.makeshift-barricade (-60.30, 24.65) drop road lane
- 33 decay.dropped-belongings (-57.83, 16.83) drop road lane
- 34 prop.broken-chair (-29.80, -3.97) collider
- 35 prop.trash-bags (-13.94, -15.25) collider
- 36 decay.broken-glass (-14.33, -19.52) flat
- 37 decay.broken-glass (-6.24, -23.69) drop road lane
- 38 decay.dropped-belongings (-16.94, -30.62) drop road lane
- 39 prop.traffic-cone (-4.65, -26.92) drop clearance
- 40 decay.dropped-belongings (7.59, -24.98) drop overlap
- 41 prop.broken-chair (8.82, -24.51) drop overlap
- 42 decay.dropped-belongings (23.80, -23.74) drop road lane
- 43 prop.traffic-cone (32.39, -26.96) drop clearance
- 44 decay.broken-glass (33.66, -26.53) drop road lane
- 45 decay.blown-sandbags (71.44, -24.13) drop road lane
- 46 decay.broken-glass (76.83, -23.56) drop road lane
- 47 decay.dropped-belongings (121.26, -24.86) drop road lane
- 48 prop.barricade (125.06, -18.17) drop road lane
- 49 prop.traffic-cone (126.77, -18.06) drop clearance
- 50 decay.broken-glass (133.43, 1.17) drop road lane
- 51 prop.sandbag-pallet (137.03, -5.12) collider
- 52 prop.stop-here-sign-trailer (139.36, -5.31) collider
- 53 prop.street-tree (-85.42, 23.73) drop road lane
- 54 prop.flower-box (-82.96, 23.81) drop clearance
- 55 prop.flower-box (-81.58, 23.81) drop clearance
- 56 prop.garden-bush-small (-75.71, 24.05) collider
- 57 prop.street-tree-blossom (-70.23, 22.77) drop road lane
- 58 prop.bench (-63.31, 23.87) collider
- 59 prop.flower-bed (-57.91, 20.14) drop road lane
- 60 prop.flower-box (-57.91, 18.46) drop clearance
- 61 prop.street-tree (-58.59, 15.58) drop road lane
- 62 prop.garden-bush-small (-58.12, 14.28) drop road lane
- 63 prop.trash-bin (-52.12, 10.77) collider
- 64 prop.broken-chair (-52.27, 11.97) drop road lane
- 65 prop.garden-bush-small (-58.27, 6.17) collider
- 66 prop.street-tree (-58.56, 7.79) drop road lane
- 67 prop.utility-pole (178.43, -11.58) collider
- 68 prop.utility-pole (192.15, -11.58) collider
- 69 prop.utility-pole (205.87, -11.58) collider
- 70 bld.power-substation (180.50, -16.30) collider
- 71 veh.box-truck (193.30, -14.00) collider
- 72 veh.semi-trailer (203.67, -22.38) drop overlap
- 73 prop.pallet (196.10, -19.88) drop clearance
- 74 prop.crates (197.49, -19.49) collider
- 75 prop.pallet (199.70, -19.77) drop clearance
- 76 prop.traffic-cone (197.18, -15.54) collider
- 77 prop.traffic-cone (199.24, -15.18) collider
- 78 prop.traffic-cone (201.29, -15.07) collider
- 79 prop.street-tree (186.21, -14.72) collider
- 80 prop.tree (155.70, -14.78) collider
- 81 prop.tree (165.40, -15.34) collider
- 82 prop.garden-bush (196.85, -8.51) collider
- 83 prop.garden-bush (199.18, -8.73) collider
- 84 prop.garden-bush-small (194.74, -8.56) collider
- 85 veh.sedan-red (172.00, 6.84) collider
- 86 veh.sedan-green (175.16, -5.70) collider
- 87 prop.garden-bush (187.39, 8.52) collider
- 88 prop.garden-bush-small (189.40, 8.67) collider
- 89 prop.garden-bush-small (190.91, 8.50) collider
- 90 prop.street-tree (195.61, 8.03) collider
- 91 prop.street-tree (192.72, 16.45) collider
- 92 prop.garden-bush (201.64, 8.63) collider
- 93 prop.garden-bush-small (202.66, 7.03) collider
- 94 prop.garden-bush-small (199.80, 8.77) collider
- 95 prop.garden-bush (166.01, 8.33) collider
- 96 prop.garden-bush-small (163.98, 8.61) collider
- 97 prop.light-tower-trailer (190.10, -6.47) collider
- 98 prop.light-tower-trailer (146.00, 8.35) collider
- 99 prop.crates (197.58, -13.60) collider
- 100 prop.crates (197.56, -12.40) collider
- 101 prop.barricade (210.45, -5.91) collider
- 102 prop.barricade (210.85, 6.22) collider
- 103 prop.traffic-cone (211.40, -4.67) collider
- 104 prop.traffic-cone (211.66, 4.65) collider
- 105 prop.crowd-fence (219.95, 4.29) drop level clearance
- 106 prop.crowd-fence (222.52, 4.29) drop level clearance
- 107 decay.dropped-belongings (224.12, 3.49) collider
- 108 prop.crates (221.32, -4.37) drop overlap
- 109 prop.crates (222.71, -4.58) drop overlap
- 110 decay.dropped-belongings (229.25, -2.64) collider
- 111 prop.traffic-cone (228.02, -2.47) drop clearance
- 112 prop.light-tower (231.89, -6.48) collider
- 113 prop.light-tower (232.67, 5.42) collider
- 114 prop.sandbag-pallet (234.23, -4.37) collider
- 115 prop.sandbag-pallet (235.72, -4.37) collider
- 116 prop.garden-bush (-164.86, -31.44) drop overlap
- 117 prop.garden-bush-small (-164.92, -30.32) drop road lane
- 118 prop.garden-bush (-164.96, -10.77) drop overlap
- 119 prop.garden-bush (-164.72, 12.62) drop overlap
- 120 prop.garden-bush-small (-164.80, 13.43) collider
- 121 prop.garden-bush (-164.62, 21.88) drop overlap
- 122 prop.garden-bush-small (-164.75, 22.98) collider
- 123 prop.garden-bush (-164.66, 35.22) drop overlap
- 124 prop.garden-bush (-164.52, 36.57) collider
- 125 prop.garden-bush-small (-164.73, 37.64) drop overlap
- 126 prop.garden-bush (-161.46, 21.76) drop overlap
- 127 prop.garden-bush-small (-161.14, 20.72) collider
- 128 prop.garden-bush (-161.18, -21.55) drop overlap
- 129 prop.garden-bush-small (-161.22, -20.47) collider
- 130 prop.garden-bush (-154.22, -35.34) collider
- 131 prop.garden-bush-small (-153.11, -35.56) drop overlap
- 132 prop.garden-bush (-147.08, -44.61) drop overlap
- 133 prop.garden-bush-small (-148.14, -44.44) collider
- 134 prop.garden-bush (140.74, -44.82) drop overlap
- 135 prop.garden-bush (167.81, -44.79) drop overlap
- 136 prop.garden-bush-small (168.97, -44.62) collider
- 137 prop.garden-bush (195.41, -44.76) drop overlap
- 138 prop.garden-bush (202.69, -44.81) drop overlap
- 139 prop.garden-bush-small (203.77, -44.78) collider
- 140 prop.garden-bush (208.17, -40.68) drop overlap
- 141 prop.garden-bush-small (208.18, -39.62) collider
- 142 prop.garden-bush (208.28, 27.18) drop overlap
- 143 prop.garden-bush (208.18, 28.46) collider
- 144 prop.garden-bush-small (208.31, 29.52) drop overlap
- 145 prop.garden-bush (207.41, 44.38) drop overlap
- 146 prop.garden-bush-small (206.28, 44.65) collider
- 147 prop.tree (129.00, -47.71) drop outside boundary
- 148 prop.garden-bush (129.51, -45.42) drop overlap
- 149 prop.tree (134.49, -47.58) drop outside boundary
- 150 prop.garden-bush (135.00, -45.42) drop overlap
- 151 prop.tree (139.55, -47.51) drop outside boundary
- 152 prop.garden-bush (140.06, -45.42) drop overlap
- 153 prop.tree (144.79, -47.79) drop outside boundary
- 154 prop.garden-bush (145.30, -45.42) drop overlap
- 155 prop.tree (150.10, -48.33) drop outside boundary
- 156 prop.garden-bush (150.61, -45.42) drop overlap
- 157 prop.garden-bush (153.87, -45.42) drop overlap
- 158 prop.tree (158.72, -48.46) drop outside boundary
- 159 prop.garden-bush (159.23, -45.42) drop overlap
- 160 prop.tree (165.07, -48.44) drop outside boundary
- 161 prop.garden-bush (165.58, -45.42) drop overlap
- 162 prop.tree (169.67, -46.71) drop outside boundary
- 163 prop.garden-bush (170.18, -45.42) drop overlap
- 164 prop.tree (176.33, -47.40) drop outside boundary
- 165 prop.garden-bush (176.84, -45.42) drop overlap
- 166 prop.tree (182.09, -47.88) drop outside boundary
- 167 prop.garden-bush (182.60, -45.42) drop overlap
- 168 prop.tree (185.42, -46.93) drop outside boundary
- 169 prop.garden-bush (185.93, -45.42) drop overlap
- 170 prop.garden-bush (191.39, -45.42) drop overlap
- 171 prop.tree (196.18, -47.53) drop outside boundary
- 172 prop.garden-bush (196.69, -45.42) drop overlap
- 173 prop.tree (201.87, -46.85) drop outside boundary
- 174 prop.garden-bush (202.38, -45.42) drop overlap
- 175 prop.tree (205.45, -47.38) drop outside boundary
- 176 prop.garden-bush (205.96, -45.42) drop overlap
- 177 prop.tree (209.45, -48.19) drop outside boundary
- 178 prop.garden-bush (209.96, -45.42) drop overlap
- 179 prop.tree (212.66, -48.32) drop outside boundary
- 180 prop.garden-bush (213.17, -45.42) drop overlap
- 181 prop.tree (217.87, -48.01) drop outside boundary
- 182 prop.garden-bush (218.38, -45.42) drop overlap
- 183 prop.tree (221.50, -47.42) drop outside boundary
- 184 prop.garden-bush (222.01, -45.42) drop overlap
- 185 prop.tree (227.39, -48.37) drop outside boundary
- 186 prop.garden-bush (227.90, -45.42) drop overlap
- 187 prop.tree (231.72, -48.45) drop outside boundary
- 188 prop.garden-bush (232.23, -45.42) drop overlap
- 189 prop.tree (236.65, -47.94) drop outside boundary
- 190 prop.garden-bush (237.16, -45.42) drop overlap
- 191 prop.tree (240.29, -48.48) drop outside boundary
- 192 prop.garden-bush (240.80, -45.42) drop overlap
- 193 prop.garden-bush (244.08, -45.42) drop overlap
- 194 prop.garden-bush-small (185.68, -43.84) collider
- 195 prop.garden-bush-small (165.88, -43.45) collider
- 196 prop.garden-bush-small (204.36, -44.28) drop overlap
- 197 prop.garden-bush-small (163.53, -43.63) collider
- 198 prop.garden-bush-small (201.02, -43.39) collider
- 199 prop.garden-bush-small (148.43, -43.94) collider
- 200 prop.garden-bush-small (156.41, -44.56) collider
- 201 prop.garden-bush-small (170.26, -44.33) collider
- 202 prop.garden-bush-small (173.58, -44.25) collider
- 203 prop.garden-bush-small (141.26, -44.53) collider
- 204 prop.garden-bush-small (184.72, -43.83) collider
- 205 prop.garden-bush-small (141.82, -44.31) drop overlap
- 206 prop.garden-bush-small (136.30, -44.47) collider
- 207 prop.garden-bush-small (194.08, -43.85) collider
- 208 prop.garden-bush-small (162.12, -44.08) collider
- 209 prop.garden-bush-small (193.93, -44.51) drop overlap
- 210 prop.garden-bush-small (148.24, -44.27) drop overlap
- 211 prop.garden-bush-small (180.29, -43.89) collider
- 212 prop.garden-bush-small (184.59, -44.56) drop overlap
- 213 prop.garden-bush-small (138.80, -44.20) collider
- 214 prop.garden-bush-small (190.17, -43.94) collider
- 215 prop.garden-bush (129.51, 45.42) drop overlap
- 216 prop.tree (133.98, 47.40) drop outside boundary
- 217 prop.garden-bush (134.49, 45.42) drop overlap
- 218 prop.tree (138.38, 47.99) drop outside boundary
- 219 prop.garden-bush (138.89, 45.42) drop overlap
- 220 prop.garden-bush (143.61, 45.42) drop overlap
- 221 prop.tree (149.18, 47.08) drop outside boundary
- 222 prop.garden-bush (149.69, 45.42) drop overlap
- 223 prop.tree (153.46, 48.46) drop outside boundary
- 224 prop.garden-bush (153.97, 45.42) drop overlap
- 225 prop.tree (159.27, 47.19) drop outside boundary
- 226 prop.garden-bush (159.78, 45.42) drop overlap
- 227 prop.tree (163.38, 48.48) drop outside boundary
- 228 prop.garden-bush (163.89, 45.42) drop overlap
- 229 prop.tree (166.94, 46.99) drop outside boundary
- 230 prop.garden-bush (167.45, 45.42) drop overlap
- 231 prop.tree (171.99, 46.87) drop outside boundary
- 232 prop.garden-bush (172.50, 45.42) drop overlap
- 233 prop.garden-bush (176.97, 45.42) drop overlap
- 234 prop.tree (179.99, 47.96) drop outside boundary
- 235 prop.garden-bush (180.50, 45.42) drop overlap
- 236 prop.garden-bush (186.59, 45.42) drop overlap
- 237 prop.tree (190.73, 48.39) drop outside boundary
- 238 prop.garden-bush (191.24, 45.42) drop overlap
- 239 prop.tree (195.30, 47.48) drop outside boundary
- 240 prop.garden-bush (195.81, 45.42) drop overlap
- 241 prop.tree (201.14, 47.41) drop outside boundary
- 242 prop.garden-bush (201.65, 45.42) drop overlap
- 243 prop.tree (207.46, 48.02) drop outside boundary
- 244 prop.garden-bush (207.97, 45.42) drop overlap
- 245 prop.tree (213.20, 47.68) drop outside boundary
- 246 prop.garden-bush (213.71, 45.42) drop overlap
- 247 prop.tree (219.62, 47.63) drop outside boundary
- 248 prop.garden-bush (220.13, 45.42) drop overlap
- 249 prop.tree (225.93, 48.33) drop outside boundary
- 250 prop.garden-bush (226.44, 45.42) drop overlap
- 251 prop.tree (229.95, 47.10) drop outside boundary
- 252 prop.garden-bush (230.46, 45.42) drop overlap
- 253 prop.tree (234.33, 47.30) drop outside boundary
- 254 prop.garden-bush (234.84, 45.42) drop overlap
- 255 prop.tree (240.10, 47.01) drop outside boundary
- 256 prop.garden-bush (240.61, 45.42) drop overlap
- 257 prop.garden-bush (244.81, 45.42) drop overlap
- 258 prop.garden-bush-small (195.42, 43.55) collider
- 259 prop.garden-bush-small (178.85, 44.10) collider
- 260 prop.garden-bush-small (186.93, 43.65) collider
- 261 prop.garden-bush-small (146.10, 44.42) collider
- 262 prop.garden-bush-small (183.82, 43.99) collider
- 263 prop.garden-bush-small (138.16, 44.40) collider
- 264 prop.garden-bush-small (140.41, 43.45) collider
- 265 prop.garden-bush-small (142.50, 43.63) collider
- 266 prop.garden-bush-small (173.40, 43.47) collider
- 267 prop.garden-bush-small (173.07, 43.93) drop overlap
- 268 prop.garden-bush-small (191.55, 44.47) collider
- 269 prop.garden-bush-small (189.80, 43.68) collider
- 270 prop.garden-bush-small (196.56, 44.13) collider
- 271 prop.garden-bush-small (138.93, 44.03) drop overlap
- 272 prop.garden-bush-small (152.75, 43.60) collider
- 273 prop.garden-bush-small (147.63, 43.54) collider
- 274 prop.garden-bush-small (200.89, 43.66) collider
- 275 prop.garden-bush-small (190.88, 43.71) drop overlap
- 276 prop.garden-bush-small (153.82, 44.42) collider
- 277 prop.garden-bush-small (177.15, 44.49) collider
- 278 prop.garden-bush-small (189.44, 44.12) drop overlap
- 279 prop.street-tree (249.54, -44.00) drop outside boundary
- 280 prop.street-tree (250.03, -39.41) drop outside boundary
- 281 prop.street-tree (249.92, -34.51) drop outside boundary
- 282 prop.street-tree (249.33, -30.23) drop outside boundary
- 283 prop.street-tree (249.62, -25.09) drop outside boundary
- 284 prop.street-tree (249.88, -20.46) drop outside boundary
- 285 prop.street-tree (250.16, -15.57) drop outside boundary
- 286 prop.street-tree (250.11, -10.81) drop outside boundary
- 287 prop.street-tree (250.10, -6.56) drop outside boundary
- 288 prop.street-tree (249.45, -1.96) drop outside boundary
- 289 prop.street-tree (249.27, 2.70) drop outside boundary
- 290 prop.street-tree (250.09, 7.53) drop outside boundary
- 291 prop.street-tree (249.48, 11.87) drop outside boundary
- 292 prop.street-tree (249.86, 16.69) drop outside boundary
- 293 prop.street-tree (249.44, 20.94) drop outside boundary
- 294 prop.street-tree (249.80, 25.17) drop outside boundary
- 295 prop.street-tree (249.28, 29.47) drop outside boundary
- 296 prop.street-tree (249.75, 34.01) drop outside boundary
- 297 prop.street-tree (249.79, 38.60) drop outside boundary
- 298 prop.street-tree (249.61, 43.35) drop outside boundary

### 14 Dec · Catalogue ownership

The initial strict comparison after the layout change matched all six L1 cases. All twelve L2/L3 cases diverged. The complete and retry runs finished in L2. L3 finished the complete run, but its retry reached the 14,400-tick limit. The fingerprint baseline remains unchanged. The full comparison after model migration is running.

Moved 137 catalogue mappings into the manifest, including both bus-stop identities. Removed obsolete source and shipped models and 277 static bakes. The evacuation bus now uses one coach with spinning wheels when intact and authored wrecked and burned shells. Only the mobile tanker, local railings and debris, and the dropped baton in place of its held rig use local overrides. The first full asset validation passed before the coach shell consolidation.

### GAMEPLAY FOR ORCHESTRATOR

L3 seed 1, forced retry at tick 3000 near (−112.1, −2.1). Between ticks 5100 and 8400 the bot repeatedly returned to (−50.9, 4.4) and backed up to (−51.2, 8.7). It reached (−41.6, 0.7) at 8700. At 13500 it had 30 HP near (131.8, −8.3), then at 13800 it was back at (113.2, −23.2) with 100 HP. Another reset followed between 14700 and 15000. The 240-second retry missed its budget. The same run at 330 seconds passed the last sample at 17400 near (225, 0.2) and completed. Please recheck follower clearance and retry difficulty with the new solids. No bot or mission changes.

### 14 Dec · Merge checks and presentation

The first catalogue comparison exposed a dependency on filenames for placed lights. Restored the original authored anchor IDs and the six placement extents where artwork differed from the authored dimensions. No change to the fingerprint reference.

Merged the HUD styles into ui.css and mission.css, removed the PNG portrait setup and moved vehicle hint styling out of inline CSS. Cached the full skin samples and vertex buffers used for projections crossing the eye plane. Added coverage for changes of mask and instance transform. The headwear mock checks all three current shader arguments on every call, including both masks. Documented civilian poses, sign ownership and browser checks in README.md. Added the runtime Sculpt budget warning.

### 14 Dec · Merge review gates

MERGE READY

Typecheck and full assets:validate passed. Architecture passed 109 tests and focused input, binding, driving, pose and render contracts passed 63. ESLint on changed TypeScript has zero errors and five pre-existing long-function warnings in render-contracts.test.ts. Strict full comparison against main 791fca4b matched 48/60 cases with the new layouts. Only L2 and L3 differed. A second run using main's two original district layouts in memory with the same branch code matched all 12/12 remaining cases. No reference hashes changed. L3 retry timing and the Browser QA checklist still require gameplay acceptance.

### 14 Dec · Procedural audio

Replaced the weapons downloads and their recording recipes with a generated mono bank. The existing graph and cue registry own variation, playback, position and reverb. The LOW OfflineAudioContext study included seven isolated examples and a 140-shot burst at 20 per second with alternating contact and room effects. In the first render I heard continuous hiss across the burst and pitched metal pings. Shorter noisy transients, a second contact rattle and capped overlap made individual beats easier to hear in the second render.

The final 16-second offline study took 210.8 ms wall time to build 16,293,124 bytes once. Scheduling averaged 0.0743 ms per shot including the extra cues. Offline rendering took 713.7 ms total. Peak absolute left-channel amplitude was 0.450. LOW reached 10 of 16 voices with zero failed requests, down from 16. The longest run under 0.0001 amplitude in the steady burst was one sample. These are offline timings, separate from gameplay frame costs. No full-mix or campaign sign-off yet.

The first live L1 run exposed two bat swishes four ticks apart. The hearing event on a kill replayed the swing. Melee and throw audio now starts on the attack, with a separate landing cue. Hand selection now drives equip, and a firefighter's close attack gets the axe cue. Added tests for car, hard surface and duplicate noise handling. Typecheck, ESLint and 17 focused tests passed.

#### Needs gameplay hook

The mapper classifies reported contacts. An unreported miss has no material or contact point, so it only plays the attack. No synthetic gameplay events or damage changes.

### 14 Dec · Merge review round two, collision provenance

The first sign-off missed reproducibility. The art catalogue now has a separate build-time collision catalogue. Recovered GLBs by matching each table's SHA-256 against the repository history, including distinct static and pushable revisions of the same model. 225 source GLBs (64 MiB on disk) stay under assets/collision and out of public. The remaining 43 distinct inputs still match the delivered source bytes. Fresh uncached geometry extraction and physics generation reproduced all 200 static and 160 physics entries with every field except source paths identical to c6fafd63, including hashes, sizes and mass properties. The new assets:collision:check checks formatted output and extra files without writing. Layout checks use the same read-only physics check.

The first rebuild corrected world envelopes and replaced the blanket solid override. Removing the bin at (−52.12, 10.77) and applying catalogue flags brought L3 retry to the 12,000 sample on both tiers, but HIGH ordinary play now reached the budget. Holding the baseline pending a route trace.

The uncached assets:collision:check passed. L2 HIGH and LOW completed at the 9,000 sample and both retries at 10,440. L3 ordinary crossed (−50.9, 4.4) at tick 5,400 and reached (−37.9, 0.4) by 5,700. The delay came from deaths at the precinct and on the eastern approach. Testing wider clearance on those two approaches.

Round two presentation changes put the van and station district lettering in the L1/L2 views and presentation data. Other vans carry a generic cold-chain label. The L5 survivor cards now use the same WebP portrait variants as the main HUD. Added L6 controls and L9 steering to the browser QA list.

### Round two · L2 and L3 accepted bot runs

After widening the two approaches the ordinary run finished, but retry still exceeded 14,400. Keeping the original precinct assembly area clear for followers fixed both routes. The final generator restores manifest solidity and uses world.footprint for placement bounds and clearance. No generated JSON was edited by hand. Every main collider and placement is unchanged in its original slot.

Separate seed-1 runs per tier with 120-tick sampling reached these last samples before completion. The retry inserts one death at 3,000.

| Level | HIGH complete | HIGH retry | LOW complete | LOW retry |
| --- | ---: | ---: | ---: | ---: |
| L2 | 9,000 | 10,440 | 9,000 | 10,440 |
| L3 | 11,760 | 12,240 | 11,760 | 12,240 |

Only the twelve L2 and L3 cases were replaced in the fingerprint fixture, including the idle controls. All other cases and the fixture header match 791fca4b. The following supersedes the earlier blanket collider ledger. No additional moves.

D-GROVE by placement ID in c6fafd63. Original main placement and collider arrays remain exact prefixes.

- Non-blocking (12) prop.traffic-cone:1315, prop.orchard-stall:1316, prop.crates:1318, decay.dropped-belongings:1320, decay.broken-glass:1321, prop.trash-bags:1322, decay.broken-glass:1323, decay.broken-glass:1324, prop.recycling-bin:1325, decay.dropped-belongings:1326, prop.trash-bags:1327, prop.crates:1329.
- Solid (4) veh.fire-engine:1314, prop.vending-cart:1317, prop.shopping-cart:1319, prop.light-tower:1328.

D-CORRIDOR by placement ID in c6fafd63. Original main placement and collider arrays remain exact prefixes.

- Dropped (24) prop.sandbag-pallet:1247, prop.sandbag-pallet:1248, prop.crowd-fence:1249, prop.crowd-fence:1250, prop.stop-here-sign-trailer:1251, prop.folding-chair:1252, prop.crates:1253, prop.sandbag-pallet:1254, prop.sandbag-pallet:1255, prop.light-tower:1256, prop.traffic-cone:1257, prop.crowd-fence:1258, prop.crowd-fence:1259, prop.sandbag-pallet:1260, prop.sandbag-pallet:1261, prop.barricade:1262, prop.barricade:1263, prop.traffic-cone:1264, prop.traffic-cone:1265, prop.crowd-fence:1266, prop.sandbag-pallet:1267, prop.sandbag-pallet:1275, prop.stop-here-sign-trailer:1276, prop.trash-bin:1279.
- Non-blocking (29) decay.dropped-belongings:1268, decay.broken-glass:1269, prop.trash-bags:1270, decay.dropped-belongings:1271, prop.broken-chair:1272, prop.trash-bags:1273, decay.broken-glass:1274, prop.utility-pole:1281, prop.utility-pole:1282, prop.utility-pole:1283, veh.box-truck:1285, prop.crates:1286, prop.traffic-cone:1287, prop.traffic-cone:1288, prop.traffic-cone:1289, prop.street-tree:1290, prop.tree:1291, prop.tree:1292, veh.sedan-green:1297, prop.street-tree:1301, prop.street-tree:1302, prop.crates:1310, prop.crates:1311, prop.barricade:1312, prop.barricade:1313, prop.traffic-cone:1314, prop.traffic-cone:1315, decay.dropped-belongings:1316, decay.dropped-belongings:1317.
- Solid (67) prop.garden-bush-small:1277, prop.bench:1278, prop.garden-bush-small:1280, bld.power-substation:1284, prop.garden-bush:1293, prop.garden-bush:1294, prop.garden-bush-small:1295, veh.sedan-red:1296, prop.garden-bush:1298, prop.garden-bush-small:1299, prop.garden-bush-small:1300, prop.garden-bush:1303, prop.garden-bush-small:1304, prop.garden-bush-small:1305, prop.garden-bush:1306, prop.garden-bush-small:1307, prop.light-tower-trailer:1308, prop.light-tower-trailer:1309, prop.light-tower:1318, prop.light-tower:1319, prop.sandbag-pallet:1320, prop.sandbag-pallet:1321, prop.garden-bush-small:1322, prop.garden-bush-small:1323, prop.garden-bush:1324, prop.garden-bush-small:1325, prop.garden-bush-small:1326, prop.garden-bush:1327, prop.garden-bush-small:1328, prop.garden-bush-small:1329, prop.garden-bush-small:1330, prop.garden-bush-small:1331, prop.garden-bush:1332, prop.garden-bush-small:1333, prop.garden-bush-small:1334, prop.garden-bush-small:1335, prop.garden-bush-small:1336, prop.garden-bush-small:1337, prop.garden-bush-small:1338, prop.garden-bush-small:1339, prop.garden-bush-small:1340, prop.garden-bush-small:1341, prop.garden-bush-small:1342, prop.garden-bush-small:1343, prop.garden-bush-small:1344, prop.garden-bush-small:1345, prop.garden-bush-small:1346, prop.garden-bush-small:1347, prop.garden-bush-small:1348, prop.garden-bush-small:1349, prop.garden-bush-small:1350, prop.garden-bush-small:1351, prop.garden-bush-small:1352, prop.garden-bush-small:1353, prop.garden-bush-small:1354, prop.garden-bush-small:1355, prop.garden-bush-small:1356, prop.garden-bush-small:1357, prop.garden-bush-small:1358, prop.garden-bush-small:1359, prop.garden-bush-small:1360, prop.garden-bush-small:1361, prop.garden-bush-small:1362, prop.garden-bush-small:1363, prop.garden-bush-small:1364, prop.garden-bush-small:1365, prop.garden-bush-small:1366.

### Round two · Full district rebuild

The first all-district check reproduced both requested districts and exposed additional catalogue drift. Regenerated canopy markers in RES, MAIN, SCHOOL, SHOP, CIVIC, PARK and EDGE. Compared each JSON with the committed source. Placement, route and collider arrays matched exactly. Only four geometry hashes changed. Discarded three equivalent W5 encodings.

CROSSING hashed a retired crash GLB by name and its seeded verge list could newly select a burned fire engine. The cache key now follows catalogue sourceGlb and the authored verge list keeps its previous selection. All 3,358 placements and the rest of the generated district reproduced exactly. CURE's two standalone wrecks (2892 and 2977) gained unwanted decay flags when the replacement model gained variants. The fill generator now keeps standalone wrecks in their original state.

MERGE READY 2

14 Dec, 20:28 CET. Typecheck, changed-file ESLint (zero warnings), 109 architecture tests with one worker, assets:validate and assets:collision:check passed. The second full layouts:check reproduced all 13 generated districts, including the tool's decoded-geometry equivalence checks. Strict full fingerprint comparison matched 60/60. Checked the fixture against main 791fca4b separately, with changes confined to the twelve authorized L2/L3 cases. A matching bounded fingerprint is not a full campaign playthrough. Independent gameplay acceptance and the README browser QA list remain open.

Split mesh extraction, component clipping and rectangular coalescing into named functions and repeated the uncached collision check. No table drift. No push or deployment.

AV DONE: L1

[Gameplay contact sheet](l1-av.jpg) · HIGH WebGPU 1× above, LOW WebGL2 1.5× below. Both seed-1 runs reached result at tick 6,907, with zero reported rendering or audio errors. Reviewed frames and listened to excerpts across the parcel pickup, handover, street warning, garage fight and station. The corgi stood to the side at the handover. The same three-second emergency sound obscured each dispatch message and dipped the score during the bat pickup. Dispatch now has a short phone alert with a faster urgent variant. Captions remain. The repeated broadcast is gone, equip is audible at 5,133 and bat swings no longer double on kills. The firefighter swing at 5,668 precedes contact at 5,692 on both runs. The station guitar still comes forward strongly, with the last hits audible. No gameplay handoff. The bot travelled on foot, so this run does not cover the optional bike.

WEAPONS DONE

14 Dec · All 35 action IDs have a procedural action cue, equip, dry, reload and three contact cues (infected, hard, car). These follow emitted events, so silent misses stay silent and actions without a reload never play one. The mounted HMG also uses a synthetic report. No weapon sprite files or runtime references remain. No simulation edits.

Each comparison plays the old bank first and the new synthesis second in the same order, with a single gain adjustment across both halves. These are isolated cues. Environmental reflections, score, dialogue and additional contact effects are excluded.

- [Melee](weapons-melee.ogg) switches at 5 s. Fists have a short rush, kick a low cloth sweep, bat a hollow low note, crowbar a metallic arc, machete a broad hiss, knife a quick high pass, nail bat a rougher swing, shovel a longer hollow sweep, police baton a short snap, fire axe a late heavy rush and katana a high narrow sweep.
- [Ranged](weapons-ranged.ogg) switches at 6 s. Pistol has a short high crack, handgun a lower body, shotgun a second scatter transient, nail gun a tight click, hunting rifle a longer decay and rocket launcher a rising exhaust plume. The internal test projectile also has a short synthetic pulse.
- [Bursts](weapons-bursts.ogg) switches at 6 s. SMG, assault rifle, machine gun, army MG, rotary minigun and mounted HMG each have distinct pitch, brightness and decay. The rotary whir follows spin. Five hits per example, with variation.
- [Special](weapons-special.ogg) switches at 4 s. Flamethrower ignition (sustain and release in play), grenade toss, Molotov glass ring, pipe bomb low ring, firecracker lure fizz, smoke grenade hiss and flashbang flick.
- [Abilities](weapons-abilities.ogg) switches at 3 s. Corgi lure whistle, ground slam bass drop, shield bubble rising interval, adrenaline heartbeat and turret burst cue.
- [Handling](weapons-handling.ogg) switches at 4 s. Dry click, handgun reload, pump and rifle reload. The former generic cues precede their new equivalents. Equip follows changes of active item.

Listened to all six pairs and adjusted swing filtering, report decay and handling transients. LOW Chromium OfflineAudioContext at 24 kHz, 140 army MG reports at 20/s with car hits and interior reflections. Scheduling averaged 0.075 ms per shot including extras. Peak 10 active voices, zero misses, longest below-threshold interval one sample during sustained fire, left peak 0.452. Rendered 16 s in 550 ms after a 231 ms one-time bank build. Offline timing cannot establish device playback reliability. Typecheck, changed-file ESLint and 17 targeted tests passed.

L1 supplemental ride · Watched and listened to the optional cargo bike at both settings. The original trace played grass footsteps while riding across asphalt. The base terrain polygon covered all road and sidewalk overlays. Audio now checks the last painted surface first, skips passenger and driver steps, and uses quiet rolling cues on the pedal bike. Both recaptures logged 14 tire cues over tile, asphalt and gravel with a tile footstep after dismount. Typecheck, ESLint and 18 targeted tests passed including the new overlapping terrain check.

AV DONE: L2

[Gameplay contact sheet](l2-av.jpg) · HIGH WebGPU 1× above, LOW WebGL2 1.5× below. Both seed-1 runs reached progression at tick 8,958. Reviewed sequences and heard excerpts from Station 3, the ride, market escape and bridge. The siren continued behind the rescue, hidden passengers played footsteps, each infected emerging from a refuge replayed the gate, and eight lines shared an unrelated emergency recording. The ride now owns the quieter siren and speed-sensitive engine. Hidden riders skip steps. Dispatch calls get a brief alert and local lines retain captions. The HIGH replay reached the same ending with no audio or render errors. Heard the siren stop as the crew arrived. No player steps during ticks 1,700–3,100. Gates now sound at 3,878 and 8,538. Axe swing at 4,030, contact at 4,036. No gameplay handoff. Typecheck, ESLint and 18 targeted tests passed.

AV DONE: L3

[Gameplay contact sheet](l3-av.jpg) · HIGH WebGPU 1× above, LOW WebGL2 1.5× below. Seed 1 completed on both. Reviewed the forecourt defence, pursuit, roadblocks, checkpoint crowd and evacuation in motion and listened to the mixes. Local instructions triggered overlapping emergency broadcasts and a looping siren. A single warning sweep now marks the attack. Only actual dispatch lines retain filtered radio audio. Split wall and garden batches along both ground axes after a 39,384-triangle, 70,368-vertex warning. Replayed the first 30 seconds at both settings. No mesh warnings, no overlapping radio and one siren at tick 568. The pistol and handgun are audible over the score. Typecheck, ESLint and 18 targeted tests passed.

### GAMEPLAY FOR ORCHESTRATOR

L3 seed 1 browser complete bot. HIGH finished at 11,785 ticks. LOW took 23,770 including three deaths, exceeding 14,400. Last zero-health samples before restores were tick 7,707 at (−16.27, −12.68), 16,598 at (104.40, −22.79) and 20,839 at (146.54, 1.95). The third was surrounded by the crowd on the approach. No persistent route blockage seen. Please assess the tier difference.

AV DONE: L4

[Gameplay contact sheet](l4-av.jpg) · HIGH WebGPU 1× above, LOW WebGL2 1.5× below. Complete seed-1 runs reached progression at 19,037 and 17,761 ticks. Reviewed the convoy, defensive lines, retreat through the burning camp and cellar. Heard sustained allied volleys dominating player fire and a loud broadcast over the cellar line. Lowered allied fire to 42% of its former gain here, retained local captions and a short fallback alert, and kept the filtered cellar pulses. Reserved rounded geometry for larger rubble after a shop-floor upload of 85,816 vertices. Replayed 66 seconds on each tier with no mesh warnings. The score and isolated shots come through more clearly on LOW. HIGH remains very dense at the breach. No gameplay handoff. Typecheck, ESLint, 109 architecture and 18 targeted tests passed after declaring both existing loop-option owners.

AV DONE: L5

[Gameplay contact sheet](l5-av.jpg) · HIGH WebGPU 1× above, LOW WebGL2 1.5× below. Seed 1 reached progression at 12,789 and 12,901 ticks. Reviewed the hardware store exit, rescue group, vehicle wrecks, foggy crossing and metro approach. The opening remained quiet until rescue as intended, except for repeated radio over narration and local speech. HIGH had two identical broadcasts at 9,579. Kept only the positional radio clue. Replayed the opening at both settings and heard one radio at tick 1,023 from (−30.37, −44.4), then the pickup and calm music. Reduced small rubble bevels at the cellar after the mesh exceeded both budgets. Neither replay warned. The shotgun report and pump are distinct in spaced shots, although the pump is less audible during sustained fire. Typecheck, ESLint and 18 targeted tests passed. No gameplay handoff.

AV DONE: L6

[Gameplay contact sheet](l6-av.jpg) · HIGH WebGPU 1× above, LOW WebGL2 1.5× below. Seed 1 reached result at 11,658 and 11,599. Reviewed the shelter, first-person breach, emergency lighting, tunnel escort and exit. Heard a repeated broadcast every ten seconds and street reflections inside the station. The generic interior preset now resolves to a large room, with at most three overlapping weapon reflections. The shelter keeps its timed radio activity with a quiet switch click after the first transmission. Two 98-second replays through power loss and retreat verified one broadcast each and zero street tails, with 288 and 254 interior tails. Heard the final decay between bursts. The escort can fill much of the lower frame. Manual pointer lock and touch feel remain unverified. Typecheck, ESLint and 18 targeted tests passed. No gameplay handoff.

AV DONE: L7

[Gameplay contact sheet](l7-av.jpg) · HIGH WebGPU 1× above, LOW WebGL2 1.5× below. Both seed-1 runs reached result, HIGH at 9,433 and LOW at 8,729 including a death near (123.09, 15.38) at 2,269 and a successful retry. Reviewed the exit, rocket blasts, crowd warnings, boarding and bus departure. The launch wash masked flight, contact and score, especially on LOW. Shortened and varied its decay and refreshed the [ranged comparison](weapons-ranged.ogg). Reduced escort gunfire and kept intro narration captioned without the unrelated radio. In 30-second repeats on both tiers the travelling effect, blasts and corgi warning separate more clearly. Dense fighting is still loud. Typecheck, ESLint and 18 targeted tests passed. No gameplay handoff.

## 14 Dec · Infected audio

ZOMBIES DONE

All new infected calls use synthesized pulses, turbulent breath, moving vocal resonances and timed impacts. The five dedicated banks now render once in Web Audio. For shared files the registry replaces only the infected steps, idle, transformation and panic slices. The old bytes remain in those mixed files to preserve unrelated recordings and offsets. No human dialogue, weapon recipe, music stream, director or score trim changed.

- [Close voices](infected-voices.ogg) switch at 5 s. Runner and sprinter have separate windups. Runner variants include higher teen skater and student and lower worker voices. Crawlers and leg-loss use a low broken rasp. Idle, notice, pursuit breath, attack, bite, flinch, stagger, fall, downed groan, recovery and dying exhale use event or observed reaction timing. No separate child archetype in the catalogue.
- [Warnings](infected-warnings.ogg) switch at 5 s. Riot police and armored have hard accents, firefighters have two breath pulses, hazmat a filtered hiss, nurse a high call. Player-directed tells get priority and positional panning from the attacker.
- [Heavies](infected-heavy.ogg) switch at 7 s. Brute bass, butcher double grunt, bloated flutter, screamer intake and shriek. Alpha brute, thrower, screamer, suited leaper and armoured use their move families and role pitches. Mega gets separate roar, charge, footstep, slam, impact, grab, rip, projectile, throw and leap cues.
- [Animals](infected-zoo.ogg) switch at 8 s. Lion and higher lioness, gorilla chest accents, elephant trumpet, monkey chatter, flamingo honk, zebra bray and K9 bark. Each has idle, notice, pursuit, tell, attack, pain and death. The comparison pairs the old monkey idle on alert with the new notice. A one-second animal hurt call now has 1.1 s between starts.
- [Contacts](infected-contacts.ogg) switch at 3 s. Bone, wet splashes, body contact and run-over. Gore still respects the player's setting.
- Four close emitters, a rotating cluster swell from nine within 30 m, six infected slots on LOW and twelve on HIGH. Short releases on stolen voices. The existing room send carries the station and exterior calls are filtered in vehicles.
- Headless Chromium LOW offline graph, 54 rotating source keys, 140 calls at 20/s plus nine directional warnings. Six peak voices, 66 lower-priority calls declined, all warnings admitted. Scheduling averaged 0.031 ms per iteration. Five banks used 33,341,768 bytes and took 753 ms to prepare including yields. All slices finite with faded edges. Peak 0.853, longest near-silent run two samples in the dense window. I heard no abrupt cuts in the stress excerpt. Offline rendering cannot measure device underruns.

The first half of each comparison uses trimmed and gain-adjusted excerpts of the previous game sprites. The second uses the current synthesis. The same normalization applies to both halves. Original recording credits for the excerpts follow.

- telegraph.runner — CC0: Zombies sound pack: zombie-1 — artisticdude · [source](https://opengameart.org/content/zombies-sound-pack) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- telegraph.crawler — CC0: Zombies sound pack: zombie-14 — artisticdude · [source](https://opengameart.org/content/zombies-sound-pack) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- telegraph.brute — CC0: Zombies sound pack: zombie-4 — artisticdude · [source](https://opengameart.org/content/zombies-sound-pack) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- telegraph.screamer — CC0: Zombies sound pack: zombie-9 — artisticdude · [source](https://opengameart.org/content/zombies-sound-pack) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- telegraph.sprinter — CC0: Zombies sound pack: zombie-6 — artisticdude · [source](https://opengameart.org/content/zombies-sound-pack) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- telegraph.bloated — CC0: Zombies sound pack: zombie-16 — artisticdude · [source](https://opengameart.org/content/zombies-sound-pack) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- telegraph.hazmat — CC0: Zombies sound pack: zombie-5 — artisticdude · [source](https://opengameart.org/content/zombies-sound-pack) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- telegraph.butcher — CC0: Zombies sound pack: zombie-1 — artisticdude · [source](https://opengameart.org/content/zombies-sound-pack) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- telegraph.nurse — CC0: Zombies sound pack: zombie-9 — artisticdude · [source](https://opengameart.org/content/zombies-sound-pack) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- telegraph.dog — CC-BY 4.0: Zombie Sound Effects: growl — Bendzer · [source](https://opengameart.org/content/zombie-sound-effects-by-bendzer) · [license](https://creativecommons.org/licenses/by/4.0/)

- screamer.scream — CC-BY 3.0: 6 Zombie Sounds: Roar2 — ChibiBagu · [source](https://opengameart.org/content/6-zombie-sounds) · [license](https://creativecommons.org/licenses/by/3.0/)

- gore.squelch — CC0: 12 wet towel impacts — Iwan Gabovitch (qubodup) · [source](https://opengameart.org/content/12-wet-towel-hittingfallingpunching-floor-sounds) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- gore.bone — CC0: 12 wet towel impacts — Iwan Gabovitch (qubodup) · [source](https://opengameart.org/content/12-wet-towel-hittingfallingpunching-floor-sounds) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- gore.splat — CC0: 12 wet towel impacts — Iwan Gabovitch (qubodup) · [source](https://opengameart.org/content/12-wet-towel-hittingfallingpunching-floor-sounds) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- vehicle.zombie-hit — CC0: 8 wet squish/slurp impacts: impactsplat03 — Independent.nu · [source](https://opengameart.org/content/8-wet-squish-slurp-impacts) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- vehicle.zombie-runover — CC0: 8 wet squish/slurp impacts: impactsplat07 — Independent.nu · [source](https://opengameart.org/content/8-wet-squish-slurp-impacts) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- infected.vocal — CC0: Zombie moans — Darsycho · [source](https://opengameart.org/content/zombie-moans) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- infected.alert — CC0: Voice Effects Zombie-Skeleton-Monster Human Male: zombieYell2 — ArcadeParty · [source](https://opengameart.org/content/zombie-skeleton-monster-voice-effects) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- infected.hurt — CC-BY 3.0: 11 male human pain/death sounds: pain2 — Michel Baradari · [source](https://opengameart.org/content/11-male-human-paindeath-sounds) · [license](https://creativecommons.org/licenses/by/3.0/)

- infected.death — CC0: Voice Effects Zombie-Skeleton-Monster Human Male: zombieDeath1 — ArcadeParty · [source](https://opengameart.org/content/zombie-skeleton-monster-voice-effects) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- infected.bite — CC0: 80 CC0 creature SFX: eat_01 — rubberduck · [source](https://opengameart.org/content/80-cc0-creature-sfx) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- animal.lion.attack — CC0: Lion loud — Bidone · [source](https://freesound.org/people/Bidone/sounds/69570/) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- animal.flamingo.idle — CC0: Flamingos — Breviceps · [source](https://freesound.org/people/Breviceps/sounds/535778/) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- animal.zebra.death — CC0: Zebras — TheKingOfGeeks360 · [source](https://freesound.org/people/TheKingOfGeeks360/sounds/850661/) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- animal.gorilla.tell — CC-BY 4.0: Balema singing (S1 File) — Eva Maria Luef, Thomas Breuer and Simone Pika · [source](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0144197) · [license](https://creativecommons.org/licenses/by/4.0/)

- animal.monkey.idle — CC0: Affen schreit.mp3 — Bidone · [source](https://freesound.org/people/Bidone/sounds/67361/) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

- animal.elephant.attack — CC0: Elephant sound — ikbenraar · [source](https://freesound.org/people/ikbenraar/sounds/819668/) · [license](https://creativecommons.org/publicdomain/zero/1.0/)

Typecheck and changed-file ESLint passed. Single-worker architecture and focused tests passed 128/128.

### L8 capture checkpoint before the infected audio change

The original HIGH recording stopped at tick 32,238 during boarding. LOW was interrupted around 29,879. Neither run counts as complete. During the first run repeated animal damage restarted long cries. This is covered in the infected audio change. The promenade kerbs now join across paving cells, reducing 66,528 triangles to 11,880. The split backdrop and simpler small rocks and planting brought the measured maximum to 28,460 per mesh, with no remaining budget warnings in the geometry check. The local captions no longer replay generic radio. The broadcast and departure have separate cues. Both full runs still need review with the new audio.

### L5 · Infected replay

[Gameplay contact sheet](l5-av.jpg) · HIGH WebGPU 1× above, LOW WebGL2 1.5× below. Same progression ticks 12,789 and 12,901, no reported audio or rendering errors. Reviewed sampled motion and listened to both mixes. One radio at tick 1,023. Runner warnings cut through near 6,800 and the Alpha inhale was audible near 8,940. Ordinary notice snarls were too frequent in the crowd (237 and 239 per run). Increased their shared interval from 0.35 to 1.15 seconds for subsequent runs. Windup timing unchanged. No gameplay handoff.

### L6 · Infected replay

[Gameplay contact sheet](l6-av.jpg) · HIGH WebGPU 1× above, LOW WebGL2 1.5× below. Both reached result at 11,658 and 11,599. Reviewed the shelter, first attack, power failure, red tunnel markers and exit. Heard both Alpha inhales at 122–124 s on each tier. The LOW brute warning is audible during gunfire at 154 s. The escort still occupies much of the lower centre, especially when turning. No new audio or rendering errors, no gameplay handoff.

### L7 · Infected replay

[Gameplay contact sheet](l7-av.jpg) · HIGH WebGPU 1× above, LOW WebGL2 1.5× below. Both full runs reached result. Reviewed the mass pursuit, attack rings, boarding and departure. Distant battles competed with local warnings. Of 272 HIGH Alpha cues, 215 originated beyond 25 m. Fade incidental calls from 5 m to 16 m and incidental tells to 25 m before voice allocation. Player-directed warnings and the cluster bed retain their reach. In two 44-second repeats, through tick 2,600, Alpha counts fell from 32 to 21 and 39 to 26. Runner counts held at 72 and 68. I heard clearer gaps between calls. The close pack remains loud. Typecheck, ESLint and 19 tests passed. No gameplay handoff.

### Merge review 3 · 14 Dec, 23:24 CET

- C1 and C2. Gave the follower-bar host its required view and loaded vehicle roof geometry from all three manifest paths. The original roof coverage assertion passes on the alias targets.
- C3. Reproduced 103 new fidelity diagnostics. Retained grille spacing, fan vanes, aid-centre queue cords, herd profiles, farm equipment, field memorials and habitat structures in the Blender tiers. Corn now carries the same outer leaves across all three tiers. The existing mesh simplifier handles selected lower tiers of 18 smaller models and their aliases. The full fidelity test passed without changing the baseline, budgets or thresholds. Asset validation caught two overlapping fan faces. Trimming the roots alone was insufficient. A shallow vane pitch passed the isolated check at 500 triangles. Full validation running again.
- C4. Dropped D-CORRIDOR garden bush 1269 at (196.85, −8.51) and light tower trailer 1284 at (190.10, −6.47). The initial relocation cleared the ramp but hit the fence, crates and utility pole. The regenerated layout passes the L1–L9 placement test across tiers 0–6, with no baseline edits.
- C5. The sculpted heads bypassed both authored attachment bounds and measured skull fitting. Fit each sculpt to its source frame before using the existing shared fit for the living and frozen pieces. Removed the redundant smoothing path. Unchanged accessory test passed. Inspected WebGPU Station 3 at 1.5×, HIGH and LOW ticks 75, 450 and 1,270. The helmet rims stay above the eyebrows, and civilian caps sit down on the hair. Zero reported render errors. Local captures hat-{high,low}{75,450,1270}.jpg.
- C6. Isolated the extra market shopping cart 1319 at (−44.86, −44.34) by removing each of the four added Grove solids separately in memory. Only the cart removal restored 24/24. Dropped that cart in the generator. The unchanged HIGH and LOW wave census both report 24 authored, admitted and reached. Only the three known L8 rows fail on each tier (south gate 3/4, leg 32 actual IDs 8/4 and admitted/reached 8/4).
- Regenerated only D-GROVE and D-CORRIDOR. Re-recorded just the 12 L2/L3 empty, complete and retry cases. Both tiers finish L2 at 9,120 and retry at 11,760, L3 at 11,760 and retry at 12,480. The other 48 cases compare equal to main. Typecheck and collision reproduction passed. Architecture, navigation, roof and accessory run passed 125/125 with one worker. Changed TS lint had zero errors and seven existing function-length warnings in the two test files.

MERGE READY 3

14 Dec, 23:41 CET. Commit 741ba3d1. Final fan geometry passed the unchanged catalogue LOD fidelity test and assets:validate (2,420 entries, zero errors). All 13 districts reproduced with layouts:check, including decoded equivalence. Strict full fingerprint comparison matched 60/60 against the reviewed fixture. Outside L2/L3 the 48 cases match main, including its bounded runs that end at the tick limit. Typecheck, architecture guards, collision reproduction, navigation, vehicle roofs, accessories and placement checks passed. Wave census still exits red on the three pre-existing L8 rows described above, with no new failures. No changes to the test thresholds or placement baseline. No push or deployment.

AV DONE: L8

15 Dec · [Zoo gameplay](l8-av.jpg), HIGH WebGPU 1× above and LOW WebGL2 1.5× below. Real-time seed 1 recordings reached progression at 33,642 and 33,268 ticks. Inspected sampled frames and motion sequences through the entrance, animal fights and departure. Listened to excerpts of the captured output. No reported audio or render errors. Sustained fire can still mask the softer breaths.

- The elephant sounded like a fresh charge with each hit. Kept the trumpet for the threat and used a low, rough exhalation on pain, pursuit and death. The departure caption fired a second unpositioned engine sound. Removed it. One high engine layer on departure in LOW, down from two at tick 33,162 in HIGH.
- LOW kept reclaiming the heartbeat voice for incidental hits. Replayed LOW to the same end tick with priority 100 under directed attack warnings. The retained trace went from 301 pulse starts to four at 20,579, 22,403, 27,216 and 30,400, with the cap still 16. Moved the same priority from the tested play option into the cue definition to respect the AudioService size limit. No music, mix level or weapon changes.
- No new gameplay handoff from these runs. The existing wave-test exceptions remain with the orchestrator.

AV DONE: L9

15 Dec · [Crossing gameplay](l9-av.jpg). HIGH WebGPU 1× reached result at 10,236, LOW WebGL2 1.5× at 10,278. Reviewed excerpts through the cab, stampede, pursuit, rail stall, evacuation and river. The wipers clear the centre and the stalled camera exposes the roof and the approaching pack. The automatic cut back outside at the gate is abrupt. The bot spent much of the drive on grass. No new gameplay blocker or handoff.

The same three-second transmission played 13 times over unrelated in-cab captions. Kept the gate radio and preserved the passenger captions. LOW replay recorded one radio cue. Capped traffic audibility at the existing panner distance, protected occupied engine layers and gave vehicle loops a short release. External engine starts now leave two slots for higher-priority transients. LOW with 16 voices went from 178 engine starts to 63 (the player vehicle from 100 to two). External loops still yield during heavy fighting. Both LOW replays reached the identical result tick and HP. No reported render or audio errors. Rechecked the stall, restart and gate audio. Lint, typecheck, 121 level-audio and architecture tests passed. No music, weapon or driving changes.

AV DONE: L10

15 Dec · [The Cure gameplay](l10-av.jpg). Seed 1 reached progression on HIGH WebGPU 1× at 75,275 and LOW WebGL2 1.5× at 85,382, both at 100 HP. Recorded both full runs with game audio and reviewed sampled sequences and sound across the farm escape, hangar, vehicle chase, siege, gold release wave, reunion and credits. No reported audio or render errors. The distant fields have conspicuous bands and the return-home facades look sparse. Revisit in pass three. No new gameplay handoff.

The same three-second transmission interrupted each face-to-face hangar line. Preserved captions, the research recording and remote calls. A LOW replay of ticks 31,800–34,080 had zero radio starts. The retained pursuit traces had 93 HIGH and 822 LOW heartbeat starts. Shared the low-health pulse's priority with the pursuit effect. LOW at 55,000–56,800 went from 113 starts to 18. Priority 101 gave the same 18, so kept 100. The pulse still retriggers under pressure. No voice cap, weapon, music or simulation edits. Changed-file lint, typecheck, 122 audio and architecture tests and QA build passed. Vite still warns about chunk size.

### 15 Dec · Third pass · L1 first look

Recorded the seed-1 route on both tiers with sound. Compared against l1v2-key-locations and sunset-grove-combat-gameplay-mockup. Five weaknesses stood out.

1. The staffed Annex has disappeared behind the solid infirmary model. Dark teal rectangles obscure the animated entry, reception, sign and cross.
2. The blast no longer has the window contrast or the visible interior it needs to sell the change from morning to panic.
3. At street distance the courier and dog lose their edges against warm paving. The reference has a strong peach rim and cooler shadows.
4. The roadway dominates the escape, with weak separation of tyre wear, damp kerb and dry centre.
5. The calm bird and bicycle details are hard to hear, and the HIGH trace repeats the birds and running cues three times in a row.

PASS3 DONE: L1

15 Dec · [Before and after](l1-third.jpg). Rebuilt the staffed Annex as a level-owned choice through the manifest and district model mapping. The generic infirmary lacks its moving doors and breakable glass. Reused the fitted shell recipe, closed wall and coping overlaps, inset the vent feet and retained the distant roof, paving and leaf materials. LOD0/1/2 have 93,021 / 12,872 / 3,627 triangles. All three pass validation without exceptions. The cooler doorway, red alarm, glass fracture and exposed interior now read in sequence. Longer morning shadows and stronger rims separate the courier and dog. Picked up warm reflections along the kerbs and darkened the tracks. Brought quiet traffic details closer and excluded the previous random street cue from the next draw. Scripted screams still arrive together.

Full before and after runs with audio, HIGH WebGPU 1× and LOW WebGL2 1.5×, reached result at 6,907. Reviewed excerpts at the depot, handover, blast and escape. No reported render or audio errors. Both revised runs ended at 73.67 HP. Changed-file lint, typecheck, collision reproduction, 115 architecture, asset and escort tests and the nightly LOD fidelity test passed. No gameplay or layout edits.

### 15 Dec · Annex outbreak follow-up

The L1 handover smoke route requested a burned reception building that the pass-three manifest did not supply. Rebuilt the damaged variant from the same fitted shell, trimmed the sill and divided the concave soot outlines into strips to prevent overlapping faces. Burned LOD0/1/2 have 70,853 / 13,031 / 3,978 triangles. All six reception tiers passed assets:validate. Desktop and Pixel 7 outbreak smoke checks passed on the next run. No gameplay or collision edits.

GPU LIMITS FIXED

15 Dec · Packed the painted civilian surface once on the retained bake and on fallback binding through the existing crowd interleaver, including alternate hand and scalp positions. The seven static streams now share one buffer. Compared 4,057,790 components across 81 painted deliveries after packing and cloning. All matched at float32 precision. Inspected the L1 game camera and street lineup on both backends. Pedestrians, faces, clothes, hats and shadows render consistently. The compact touch caption had obscured pedestrians in both orientations. It now sits above the portrait controls or between the landscape controls.

QA build and the requested three Playwright specs with @smoke, headless pool, one worker, port 4689 passed 18/18 in 8.7 minutes. WebGPU compiled 84 crowd pipelines with maxima of 5 buffers, 12 attributes and 14 varyings. WebGL linked 80 crowd programs with maxima of 12 attributes and 14 varyings. All layout checks passed unchanged, including the seven-buffer target. No sim or test edits.

### 15 Dec · L2 third pass review

Compared both route recordings with emergency services and shops. Five weak spots stood out. The station brick and sunlit apron merge into one orange plane. The engine loses its warning colours against the road. The awnings cast a flat shadow over the produce. At the market the siren simply cuts out. The back lane looks like blank asphalt for several blocks and the fire line barely reaches it.

PASS3 DONE: L2

15 Dec · [Paired station, market and path frames](l2-third.jpg). Angled the key lower across the apron and cooled the fill. The strongest change is at the grocer where the warmer pool under the awning separates the fruit from the truck shadow. Raised the existing fire radiance and painted weathered yellow chevrons along the escape path. The fire line itself is still mostly behind garden fences. Added a short brake hiss and compartment clank to the arrival and crew exit events. Music, weapons and gameplay unchanged.

Before and after, HIGH WebGPU 1× and LOW WebGL2 1.5× reached progression at tick 9314 with 100 HP and no reported errors. Reviewed sampled frames and audio including siren release, market fight and running footsteps. Lint, typecheck, 122 architecture and level audio tests and QA build passed.

### 15 Dec · L3 third pass review

Against emergency services and street and camp props, the entrance lanterns disappear in amber fill, cruiser colour stops short of the officers, the boulevard and uniforms share an orange cast, the assembly yard reads as grey pavement from above, and the gate sounds the same opening and closing. LOW revisited the precinct and boulevard and still finished at tick 23770. HIGH finished at 11785.

PASS3 DONE: L3

15 Dec · [Precinct, squad retreat and assembly](l3-third.jpg). Reversed the afternoon key across the facade, cooled the bounce from the road and strengthened the lanterns and alternating patrol lights. Pulled the boarding camera closer. The last row now shows soldiers against the shadow of the tower. Patrol flashes are at different phases in the middle pair. The boom now plays from its actual location, with a slower closing sound and a metal catch. Reviewed sampled gameplay frames and audio including the gate close at tick 10885 HIGH and 22570 LOW. The music and weapons are unchanged.

Full before and after runs with audio reached progression at tick 11785 HIGH WebGPU 1× and 23770 LOW WebGL2 1.5×. Revised runs ended at 100 HP with no reported errors. Lint, typecheck, 122 architecture and audio tests and QA build passed. No gameplay changes.

### 15 Dec · L4 third pass review

Compared both convoy and collapse recordings with the civic buildings reference. The coach rides the bottom edge of the frame, the square is hard to read through the packed defence, the courier gets lost against the floodlit paving, shadows hide her on the last cross streets, and the war alarm uses a loop-capable cue without an explicit end.

PASS3 DONE: L4

15 Dec · [Convoy, west line and retreat](l4-third.jpg). Reduced coach lead, raised the battle view over the sandbags and closed the camera back in at the retreat. A lower sun cuts across the shopping street and stronger rims help separate the courier and dog from the road. Boosted the relief lights and softened the barred door into a lower, muffled close. Correction to the review above — the live alarm is already supplied by l4.firstTurn. Removed the experimental handler for the unused l4.war event. No change to the alarm, music or weapons.

Sampled convoy, siege, retreat and cellar footage with audio. Before and after reached progression at 19037 HIGH WebGPU 1× and 17761 LOW WebGL2 1.5×. No reported errors. LOW ran slower in the second recording, 386 seconds versus 330. Changed-file lint, typecheck, 122 architecture and audio tests and QA build passed. No gameplay changes.

### 15 Dec · L5 third pass review

Compared both runs with decay and destruction. The even light on the first street gives the boarded shop little depth. Wreck glass reads as black rectangles. The rescue party blends into the tarmac in the last stretch, the station light falls short of the crossing and the shutter sounds like a plain gate. Preserve the quiet search and the first music entry.

PASS3 DONE: L5

15 Dec · [Shop, rescue and metro](l5-third.jpg). Angled the key across the storefronts, replaced dark chips with low triangular glass, lifted the courier rim as dusk sets in, and gave the shutter a slower roll and scrape. Both complete before and after runs with audio reached progression at 12789 HIGH WebGPU 1× and 12901 LOW WebGL2 1.5×. Reviewed excerpts including the quiet search, rescue fights and shutter. The first brighter station pools washed out the steps. Reduced their overlap and rechecked both tiers at the entrance. The final sheet uses these rechecks.

P3-10 · The reported destroyed depth error did not reproduce in seven WebGPU loads across L4, L5 and L6 before the change. Deferred release of post-processing targets through the last outstanding compile and added a two-lane unload test. An early attempt to restore full-scene bindings immediately produced a sample-count mismatch. Kept the full-scene target bound during warm-up and repeated all seven loads with zero errors. The exact cause of the original intermittent failure remains unconfirmed. Lint, typecheck, 123 tests including architecture, and QA build passed. No gameplay or music changes.

### 15 Dec · L4 pre-deploy follow-up

P3-2 through P3-5. Separated the shared coach fans to leave the roof number clear. Reused the courier chevron when five people surround her within five metres, raising and enlarging it without changing the foreground cut. Checked both roof views at 9 s and inspected the marker at 75 and 147 s on HIGH and LOW.

Civilian saves and revivals now share a quiet pickup sound with a two-second cooldown. Actual objective stingers are unchanged. During complete seed 1 runs, counted 4 objective cues HIGH and 2 LOW, with 42 and 12 pickup sounds respectively including ordinary pickups. Reviewed audio at 80 and 180 s on both. The horde remains prominent in the crush. Preserved the procedural wave shapes and trimmed voices by state. At 24 kHz, base alert, runner warning, idle vocal and chase measured −22.35, −20.59, −20.09 and −20.46 dB RMS respectively before cue gain. No edits to weapons or music.

Both runs reached progression at 19037 and 17761 with zero reported errors. Lint, typecheck, architecture and level audio tests and build passed. Added a check for simultaneous rescue events and reset at next level.

### 15 Dec · L6 third pass review

Against the interiors reference, the tunnel loses its arch overhead, the same blue and red pools repeat for 210 m, switch boxes repeat at every bay, the evacuees read as dark silhouettes against dark track and service gates have a wooden impact. Keep the unpowered stretches dark between battery fittings.

PASS3 DONE: L6

15 Dec · [Tunnel sectors](l6-third.jpg). Fitted battery tubes to the underside of the collars, with gaps at the cable trays and paired arcs on the gate approaches. Alternated switch cabinets and separated cold approach, damaged red, amber camp and pale exit circuits. Increased unpowered fill on the evacuees. Gate closures now play a positional metal slide and catch. Confirmed the HIGH cues at x 90 and 150, ticks 7075 and 8688. Sustained fire can still mask the catch.

Sampled shelter, breach, retreat and exit images and audio. HIGH WebGPU 1× and LOW WebGL2 1.5× reached result before and after at ticks 11658 and 11599, with no reported errors. Lint, typecheck, 122 architecture and audio tests and QA build passed. No weapon, music or gameplay changes.

### Third pass · Northgate

Compared the two full bot recordings with the destruction and fire FX sheets. The dark hats repeat like drums, the wet road goes dry between isolated marks, the boarding area lacks a clear pool, the crush hides the courier and several simultaneous breaths compete with the attack cue. At tick 1500 the caps in the QA crop belong to civilian-man-b.aftermath. The guards in the same scene have olive dome helmets.

PASS3 DONE: L7

15 Dec · [Northgate before and after](l7-third.jpg). Same tick 1500 HIGH close comparison, then LOW approach and coach. Lowered and narrowed the cap crown, curved the sides, shortened the bill and picked out the seams. Rebuilt both versions and their infected bakes. Triangles remain 9942/1150/436 and 10294/1194/452. Raised the camera over the crush, cut haze, deepened wet wheel tracks and separated blue approach lights from green boarding light.

Sampled both recordings through the fight, rescue and departure. Nearby breath voices now share power (four voices each down 6 dB), with attack calls unchanged. The growls still cut through overlapping fire. HIGH WebGPU 1× and LOW WebGL2 1.5× reached result at 9433 and 8729 before and after with zero reported errors. Lint, typecheck, 124 tests including accessories, architecture and audio, assets:validate and QA build passed. No gameplay or music changes.

### Third pass · Sanctuary

Compared both runs with the infected animals and zoo references. The gorilla loses the separation between dark arms and back, the flat hit wash erases the brow, bosses often fall behind the bottom tray, the canopy casts a nearly black stripe across the primate house and continuous fire masks animal warnings. Preserve the PO's free zoom and avoid a scripted arena pull.

### GAMEPLAY FOR ORCHESTRATOR

L8 · P3-7 · seed 1 HIGH. The QA shot (courier about 102,57, tick 25022) shows the extended trunk entering the rear door of the truck at 100,54, with rear feet over the low log barrier at 106.5,60.5. The truck is a charge target. The long animated trunk and rear feet can reach beyond the body clearance. Please verify allowed contact depth and charge separation from both solids. On this branch, tick 24679 had elephant 47 at 97.20,55.32 and courier 100.49,60.57. At 25022 elephant 47 was at 97.25,55.91 and courier 104.60,59.10. The truck obscures part of the animal there. At 30100 the elephant was at 99.89,65.06 by the exit. I could not reproduce the exact QA pose. Kept the figure aligned with its damage and movement origin. No collider, route or actor edits.

PASS3 DONE: L8

15 Dec · [Primate house](l8-third.jpg), HIGH ticks 17700, 20408 and 22780. Rejected a first revision with two round pale patches on the shoulders. Painted the silver saddle into the back, tapered the side fur and raised the gaze, including teeth and brow. Close HIGH at tick 17700 now shows muzzle, ears, eye and individual knuckles. The two gorilla builds and six bakes are within budget (FIGURES.md). Animal portraits keep their detail at smaller projected sizes within the same foreground cap. Hit feedback follows coat colours. Added canopy litter, light breaks and warmer soil. Adjusted free-follow framing to give more space below the courier. Extreme close zoom can still put a charging animal off camera.

Full seed 1 recordings before and after reached progression at 33642 HIGH WebGPU 1× and 33268 LOW WebGL2 1.5×. Zero reported errors. Reviewed sequences and audio excerpts. Gave the two large animals' warnings 3 dB more level. Continuous fire can still mask the call. Elephant contact reported above. Lint, typecheck, 134 tests including architecture, QA build and assets:validate passed. No gameplay, music or weapon edits.

### Third pass · Crossing

The HIGH and LOW captures reproduce the 68032 / 48064 triangle warnings at Crossing's riverbank call. Compared with the bridge and town-edge sheets, the city is a dark strip behind a grey horizon, the valley fields lose surface definition, dust is a row of bright triangles in the cab and the engine is barely audible over the score. Keep the existing music gain.

PASS3 DONE: L9

15 Dec · [Driver's view](l9-third.jpg). Traced the Sculpt warning to the creek. Kept the shared strata continuous and grouped stones and reeds by bank and side of the bridge. HIGH now uploads 6480, 14872, 15904, 13532 and 17244 triangles. LOW uploads 6480, 10040, 10752, 9132 and 11660. Identical totals and no warning in either replay.

Softened the headlamp triangles into round drifting motes. Moved the moon clear of the HUD on the long approach, lit tower edges and opened up distance contrast. The first low engine voice went from 0.161 to 0.240 in the cab. The score is still prominent. Sampled both recordings through the drive, crossing and escape. HIGH WebGPU 1× and LOW WebGL2 1.5× repeated result ticks 10236 and 10278 with no reported errors. Lint, typecheck, 122 architecture and audio tests and QA build passed. No steering, music or gameplay changes.

### 15 Dec · The Cure, third review

Against weather-and-time-of-day-moods and highway-helipad-and-safe-zone the five weakest areas are the monotonous stripes across pasture, a dim blue key that loses wreck silhouettes, the blank service slabs under the camera cut, a pickup outline projected onto an upstairs wall, and the lack of a distinct dawn soundscape. The QA frames at x 2238 and 2374 include wrecked tanks and a burned evacuation bus as well as the trucks along the route. The pale rectangles match the exposed concrete motor pads. The hangar objective still tells a player standing inside to enter while the conversation plays.

PASS3 DONE: L10

[Farm, wrecks, service bays and hangar](l10-third.jpg) · Before on the left. Lifted the blue-hour key and shadow floor, removed the repeated colour washes, broke up rows with seed heads, flowers and irregular soil, and lit the towers and wrecks. The first light pass still left the coach frame nearly black. Rebuilt the burned coach (5,896 / 1,936 / 804 triangles) and wrecked crawler (6,236 / 2,344 / 1,272) with ash and weathered paint separate from soot. Marked out the service bays with drains, tracks and safety stripes. Checked the QA camera at ticks 6,996, 24,950 and 26,750 on both tiers. The red house now hides the pickup circle. Interaction progress remains visible. The hangar tracker asks the courier to stay for the conversation and drops the distance until she leaves.

Wind replaces residential traffic at night. Birds return with daylight, with the original score and mix intact. Neighbours now glance or wave at different times after the front passes. Simplified distant hills and crowns after a 40,476-triangle warning. Reusing an entity between rendered frames could leave a frozen body pointing at a missing GPU slot. Retain its placement ID through removal. Replayed the same long seek from 26,770 to 65,775 on HIGH, down from 35 failed frames to zero. Added reuse and dawn ambience checks.

The pool capped the continuous recording at ten minutes. Ran seed 1 with the bot stepping between real-time AV excerpts from the escape through final thanks. Compared HIGH WebGPU 1× and LOW WebGL2 1.5× and listened across both, including the hangar, fight and release. Progression at 75,275 / 85,382 with no logged render or audio errors in either final replay. No skyline warning. Typecheck, 171 tests including architecture, both selected nightly LOD checks, assets:validate and QA build passed. ESLint had zero errors and five existing long-function warnings in render-contracts. Vite still warns about chunk size.

15 Dec · L1 P3-13 · [Depot pickup, last pair](l1-third.jpg). Replayed ticks 838–1,220 with audio on HIGH and LOW. The low camera put the bike behind the dog, with the lamp beside the wheel. The first higher angle put the tyre under the caption. Framing 1.75 m toward the forecourt separates the pannier and wheel from the corgi and keeps the parcel between the clerk and courier visible. No actor, bike, lamp or sim camera movement. QA build, lint, typecheck and all 109 architecture tests passed.

### 15 Dec · L2 predeploy follow-up (P2-3, P3-1, bay lighting)

The station's static engine inherited the block's power and lit both beacon colours at once. Parked emergency models now keep inactive lamps in both district reference paths. The working engine retains its controller. See the last row of [the sheet](l2-third.jpg). The path at x44 z46 had large white-edged panes at ground height. Rebuilt the shared glass as short teal chips with dark bevels. Shipped LODs total 28,120 bytes, down from 48,200.

Inspected and listened to stepped HIGH WebGPU 1× and LOW WebGL2 1.5× bot excerpts through tick 8801, including the station and approach to the bridge. No reported errors. Fresh contexts, HIGH WebGPU, loadLevel through screenshotReady, four trials before and after. Medians 3289 → 3018 ms (3013/3020/3016/3025), below QA's 3560 ms reference. Run variance prevents assigning the whole difference to the asset. ESLint, typecheck, 122 tests including architecture, QA build, assets:validate and both LOD invariants passed.

### 15 Dec · L3 predeploy follow-up (P2-3, P3-1, P3-2)

The shop pavements measure 0.130 m. The two road glass clusters at (−91.5, 6.32) and (−14.33, −19.52) were already at 0.055 m and the view raised them again. Limited the lift to glass authored at zero. [Last pair](l3-third.jpg) shows the height correction at the second cluster. Checked both at close zoom and the area near (87, −23) on HIGH WebGPU and LOW WebGL2. No suspended lavender panes visible. The exact incidental FX in QA's last frame could not be isolated. Also inspected both parked coaches at x225 on both tiers. The 04 sits between the roof vents.

The road markings now reuse one 3375-chip wear mask instead of drawing 40500 chips during load. HIGH WebGPU fresh-context loadLevel through screenshotReady measured 6062/2982/2978/2977 ms before and 2855/2875/2882/2874 after. Median 2980 → 2874.5 ms, below QA's 3200 ms reference. The first run was an outlier. These timings include the shared glass reduction and use the local build, without a concurrent PROD rerun.

Reviewed stepped bot video and audio excerpts on both tiers through the precinct, pursuit and checkpoint. HIGH reached progression at 13207, LOW sampled through 16011, zero reported errors. Full runs recorded above. ESLint, typecheck, 122 tests including architecture and QA build passed. Final strict-full comparison against the committed branch base matched all 60/60 cases across L1–L10, including scenarios capped at 14400 ticks. No baseline edits.

## PO camera review · 15 Dec

Merged main through ece078fb. Removed the display-only follow composition seam and eight district overrides, including the 26° polar angle at the farm shelter. Restored the original L1 exchange and L5 shutter framing. L6 uses first person only in first/fails. L9 defaults to cab and switches directly to overhead, with the same steering projection.

Reviewed [all ten follow views](po-camera.jpg) at tick 1, seed 1, HIGH WebGPU, 960 × 540, briefing UI hidden. Each pair shows 791fca4b then the merged build with the camera fix. L9 uses the overhead toggle in the comparison. The road edges and player anchors align at both zooms. No render errors reported. QA build and 114 architecture, driver and follow tests passed. Typecheck passed before the final L5/L6 edits. ESLint reported four pre-existing function length warnings in the L7 helper.

## PO ordinary infected · 15 Dec

Reviewed [L10 staged close-ups](po-infected.jpg), HIGH above LOW, old left and rebuilt right. The worker, jogger and suburban resident use narrower jawlines, recessed asymmetric lids, smaller teeth, fitted hair, a torn cheek and overlapping wrist and palm sections. The red eyes had been clipped by a circular UV mask meant for textured discs. Sculpted eyes now use their own silhouette. The fitted skin palette shifts from mint toward grey olive.

Rebuilt 23 Blender figures at three LODs, including the six ending costumes. Replaced the 51 affected crowd bakes. All 69 delivered meshes passed asset validation after adding knuckles and nails on the crawler's dragging hands. Counts are in FIGURES.md. Accessory invariants passed on the first rebuild. The camera inspection samples three ordinary looks up close, not every distant LOD. L10 WebGPU reported zero errors on both tiers.

## PO Alpha · 15 Dec

Reviewed [the two Alpha families](po-alpha.jpg) at the L10 roadside. Mega HIGH and LOW above a regular suited Alpha HIGH. The Mega's old ivory mask covered the face. The new split mandible leaves the brow and eyes exposed. Swept back plates, tapered sleeves, a fractured shoulder, warm hands and hooked nails replace the paired rounded masses. The other five Alphas use the revised face and limb sections under their own costumes. Kept the original joints, animation clips and simulation footprints. Repacked and validated 8 × 3 meshes, rebuilt 24 bakes, updated FIGURES.md. No render errors in the staged WebGPU captures.

## L10 roadside investigation · 15 Dec

Seed 1 complete bot at tick 1906 was at (673.65, 7.77). Returning to (596.88, −2.96) showed three intact black bags by the drain and no nearby infected. I could not reproduce the original player's three downs from that bot route. The cropped object is consistent with a partially visible reduced infected body, but the original entity ID and cause remain unconfirmed.

Recreated three downs with the debug hooks on the same road. On settlement the nearby worker's face, hands and feet became angular fragments. [Before above, after below](po-roadside.jpg) shows tick 660, HIGH WebGPU 0.74. Nearby regular infected now retain their full surface when available on HIGH. LOW keeps the medium surface. Separate fallback pages prevent a late full mesh from inheriting the streamed proxy. No changes to the number or lifetime of bodies. Typecheck, ESLint and 49 accessory, render and pose checks passed. The PO crop still needs verification against a matching replay.

## Performance baseline · 15 Dec

[Campaign timings](PERF.md) cover 40 tier/backend/level combinations, two zooms and three stops per combination, 11,520 measured frames. All sampled phases were playing. The browser pool stopped during the first LOW WebGL2 finale sample. The retry repeated that entire configuration and finished the remaining six. No reported renderer errors in the retained runs. Worst window averages stayed above 50 fps but frame pacing failed, notably at the elephant.

### GAMEPLAY FOR ORCHESTRATOR

L8 seed 1 complete bot, start at tick 26800 (87.98, 62.42), elephant yard. Tick 26816 takes 112–120 ms on both tiers and both backends. WebGPU HIGH SimWorld.update took 84.8 ms in one call, including 18.3 ms of NPC update. LOW took 81.7 ms including 17.7 ms of NPC update. No simulation edits.

Separate direct-to-stop trace, L8 seed 1 at tick 26800 (104.88, 65.50), spike at 26834. Infected update took 34 ms, 19 NavGrid.path calls took 32 ms. CPU samples show expand under path called from arenaCarriers. The player reached a different spot than in the three-stop replay. Do not equate this call stack with tick 26816 without a matching trace. [CPU, GPU and port assessment](PERF.md) includes all ten profile stops. Typecheck and changed profiler lint clean.

## Ground cover and crown uploads · 15 Dec

Cached static planting bounds at installation. The existing camera, frustum, caster margins, placement order and tier policy still decide visibility. Ground cover uploads only when the visible prefix changes or grows. Crown matrices only upload the live prefix. No count, persistence or geometry cuts.

[Reviewed HIGH WebGPU pairs](perf.jpg) at 0.74, left before and right after. No visible loss in the ten pairs. All 30 HIGH stops had the same start tick and player transform. LOW L7 varied by up to 1.49 m at two stops. HIGH view CPU mean 5.84 → 5.37 ms, submit 2.95 → 2.69 ms. LOW view 5.38 → 5.05 ms, submit 2.56 → 2.36 ms. Separate runs include machine and cache variation. The zoo stall remains at 117.8 ms HIGH.

### GAMEPLAY FOR ORCHESTRATOR

Confirmed the L8 seed 1 three-stop elephant replay. Approach at tick 26800 (87.98, 62.42), tick 26816 checkpoint restore, HIGH WebGPU 118 ms. SimWorld.update 81.2 ms, NavGrid.setBlocker 2,058 calls totalling 48.0 ms. Chrome samples point to PropSystem.restore calling clearNavigation and dispatching blocker changes into updateBlockerCells. Investigate unchanged footprint re-announcement on restore with strict retry parity. The separate tick 26834 carrier path burst has a different call stack.

## Campaign remeasurement · 15 Dec

[Before and after](PERF.md) cover 40 configurations each. Worst window 53.65 fps after. The 60 fps target remains open, as does the restore spike above 33 ms. The two LOW WebGPU L7 position differences are recorded in the report. Typecheck and changed-file ESLint pass.

Strict full comparison against the merged base matched 60/60 cases, both tiers, all ten levels, empty, complete and retry. This includes the existing tick-budget outcomes for L4, L8 and L10 complete and retry, and L5, L6 and L9 retry. It verifies parity only. Architecture, follow, driver, rendering and accessory run passed 162 tests. Added a regression test for replacing a visible plant with a different one at unchanged count, moving to an empty frustum and returning. Ground cover rerun passed 3/3, typecheck and test lint clean. Raw sheets' source frames removed. Measurement JSON and scripts archived outside git under minorincident-evidence/astra-l1c/94ac9dbd.

The rendering and measurement round is complete with the frame-time exceptions above handed to gameplay. Exact identification of the original L10 crop still needs a matching player save or replay.

PERF DONE

## PO roadside correction · 15 Dec

QA identified entity 8, a live crawler. My staged corpse experiment addressed a separate loss of detail. Repeated QA's seed 1 teleport to (593.5, −4.5) on the merged build. At tick 141 entity 8 was at (591.24, −6.98), in the crawl clip, about 3.36 m away. All four before samples selected LOD2. Crawlers had been excluded from human thresholds and measured by their short vertical extent. They now use their body span and qualify for the existing foreground budget inside the close-body radius. The draw budget remains unchanged.

[Inspected entity 8](po-crawler.jpg) before on the left and after on the right, HIGH then LOW, zoom 0.74 then 1.5 each. All four after samples selected LOD0. The crawler has a head, hair, two arms and shoulders beside the cone. WebGPU reported zero errors.

## PO guard helmets · 15 Dec

Verified IDs 88–95 in the L7 standalone group use npc.national-guard. Refit their olive shell, rim, temple pads, mounting block and camouflage to the skull. The widest rim went from 0.558 to 0.458 m, with a rounder taper. Rebuilt the Blender model at 10,544 / 1,220 / 462 triangles, repacked three validated skins and all six living and turned bakes. [Inspected the two soldiers beside the truck](po-guards.jpg), tick 1 at zoom 1.5, HIGH above LOW, before left. The helmet no longer extends out to the shoulders. The separate blue caps belong to the shelter civilians.

## Transition attachment lifetime · 15 Dec

Three's compileAsync can allocate the scene pass at its initial 1×1 size. The first draw then resizes and disposes both attachments. Start at the drawing-buffer size that PassNode.updateBefore uses, including pixel ratio. The lifetime test checks the size at compile, repeats first-draw sizing, and checks that unloading still waits for both pending compiles.

[Inspected L3 entry after L2](po-transition.jpg) on HIGH WebGPU, seed 1 at tick 1. Three repeated debug level changes per build, with a second of live bot play between loads. Traced colour/depth attachments and texture bindings through queue submission. No destroyed-texture submits or pipeline errors on either build. All six L3 captures have identical hashes. This removes a known reallocation, but the original intermittent validation failure did not reproduce, so its root cause remains unconfirmed.

## Station 3 cab colour · 15 Dec

[Inspected the parked engine](po-alarm.jpg) with the alarm on at tick 1495, HIGH WebGPU zoom 1.5. Redirecting the beacon onto the apron and lowering the bay lamps helped with overexposure but left a pink cab. The outdoor sky reflection was washing out the paint under cover. The static dressing trait now excludes the red body swatch from that reflection. The right-hand crop shows a red cab with reflective glazing and trim, the red dome above it and warm light on the apron. The moving engine keeps its original material. All four sampled frames reported zero render errors.

## Crawler regression coverage · 15 Dec

Kept the foreground rule in lodPolicy to respect the CrowdView size limit. The regression checks promotion from LOD2 at 3.36 m, unmodified projection at distance and no loss of detail for a large close silhouette. The first combined architecture and renderer run passed 169 tests.

## PO verification · 15 Dec

Merged gameplay through a3c1f397, preserving the cab jolt while the overhead camera stays steady. Also merged b159fe03, main's fixture-only follow-up for the elephant. Strict full comparison matched 60/60 against that baseline. This verifies replay parity including the existing tick-budget outcomes. No local simulation, layout, music or baseline edits. Typecheck passed. Changed-file ESLint finished with zero errors and the four existing function-length warnings in tests/helpers/l7Uat.ts. The final focused run passed 10 tests including the new crawler regression.

[Camera](po-camera.jpg) · [Infected](po-infected.jpg) · [Alpha](po-alpha.jpg) · [Crawler](po-crawler.jpg) · [Helmets](po-guards.jpg) · [Engine](po-alarm.jpg) · [Transition](po-transition.jpg)

The intermittent WebGPU error remains unconfirmed. The [campaign timings](PERF.md) predate the latest gameplay merges and these follow-up QA changes. They measure the foliage change and do not certify the current head against all targets.

PO FIXES DONE

## GAMEPLAY FOR ORCHESTRATOR

L9 seed 1, approach at tick 4720 (191.21, −299.94), zoom 0.74. At tick 4766 one simulation update took 12.6–13.1 ms on each of HIGH and LOW WebGPU and WebGL2. Frame intervals were 28.1, 30.9, 30.3 and 26.0 ms respectively. In the separate HIGH WebGPU CPU trace the matching callback spent approximately 9.95 ms under Game.saveCampaign → write (14 inclusive samples). The signal handler saves on every l9.* signal. Check the synchronous serialization cost and whether any writes duplicate work before considering changes to save timing. The callback also included a second simulation tick in the profiled replay. A later shader graph build was a separate event. No persistence or simulation changes here.

## Performance verification after PO fixes · 15 Dec

Merged the identical squash 9a86fbf6 into the lane. [Fresh results](PERF.md#merged-build-verification) cover the merged tree across all 40 configurations and ten additional WebGPU profiles. Inspected all 30 HIGH WebGPU stops. Repeated L5 on both backends and tiers after correcting the paused capture clock and checked all four street frames.

The 11,520 regular intervals averaged 60.06 fps on WebGPU HIGH and 60.02 on LOW. The slowest HIGH window was 59.81 fps and the longest HIGH frame took 28.1 ms. Strict level averages fell just below 60 on HIGH L6 and LOW L1, L3, L5 and L6. No regular interval exceeded 33 ms. The more heavily instrumented L9 profile hit 34.0 ms at 4766. L8 took a different approach, leaving the earlier checkpoint restore unresolved. No additional quality, population or persistence tradeoffs. Raw measurements are archived outside git under minorincident-evidence/astra-l1c/33d35d17.

PERF DONE

### 15 Dec · Follow-camera review after batch 230

Merged main in c5e7d5e8. QA's portraits showed the face detail, but at play distance the crowns and high shoulders covered it. The bright tops also competed with the courier. On LOW, the four closest bodies could leave a large Alpha behind them with no eyes.

- Rebuilt 30 standing human infected with their clothing and headgear fitted together in bind space. Lifted chins, enlarged ordinary heads 11%, narrowed elbows and hollowed the waist except on the distended body. Muted fabric dyes and fixed uniform colours, added an irregular bloodstain over one shoulder and opened the eyes a little, including on the crawler. The first pass left bright red clothes because the wound colour exemption was too broad.
- Rebalanced the eight Alpha looks with 24% larger heads, lower trapezius and sleeve caps, leaner arm sections and smaller hands. LOW retains the nearest four portraits and can draw up to eight in a small close group. In a crowd, extra slots only go to nearby Alpha faces. The role cap and four reserved effects still apply. The extra LOW portraits cost geometry when active.
- Kept the rig, clips, entity counts, collision, camera and simulation unchanged. Compared the 33 source GLBs against the merged tree. Joint nodes, skins, animation entries and triangle counts matched. The exporter's front marker follows mesh extent. All 99 shipped [LOD checks](FIGURES.md) passed asset validation. The first head offset left the worker 0.712 m high after falling. Reducing the forward reach 27 mm brought the back, side and crumpled poses to 0.685 m with the lowest point on the floor.
- [Lagoon and railing](look-lagoon.jpg), left before and right after. HIGH 0.74 and LOW 1 at (0, −25), then HIGH at the southwest rail in the arena-elephant replay, tick 28324. Removed 128 overlapping red washes in the bed paint and used one translucent blue-green depth gradient. Curled the lower trunk back beneath the jaw on both elephant skins. The red tip is visible on the yard side in the replay. The fence and charge still use their original geometry and movement.

Reviewed paired 1440 × 900 WebGPU game-camera crops, before on the left. Rows show HIGH 0.74, HIGH 1, LOW 0.74 and LOW 1. Seed 1. The crowd stops used the complete bot and moved the courier to the densest nearby group for three ticks. Ticks and positions matched between builds.

- [Plaza, tick 4953](look-L4.jpg). The orange brute and yellow suits recede behind pale heads, blood and the courier. Mean HSL saturation across the four whole crops fell from 0.314 to 0.277, including scenery.
- [Northgate, tick 1503](look-L7.jpg). The figures retain their silhouettes against the crossing. The improvement is subtler here. Backlighting, overlaps and muzzle flashes still obscure individual faces.
- [Farm road, tick 6](look-L10.jpg). Staged eight debug spawns beside the courier to hold distance and facing constant. LOW now selects LOD0 for all eight instead of four, including all three Alpha actors. The eyes and jaw survive the tier change. The 8.5 art target still needs an independent score.

Validation passed for changed-file ESLint, typecheck, 155 architecture, render and accessory tests, and 60/60 strict fingerprints. The compiled crowd GPU gate passed for 80 WebGL2 and 84 WebGPU programs, with maxima of 12 attributes, 14 varyings and 5 WebGPU crowd buffers.

#### Live follow-camera timing after the figure changes

Replayed the three comparison setups above on the local QA build with one headless WebGPU browser at 1440 × 900 in the exclusive browser pool. Each tier started at the listed tick. Play continued from zoom 0.74 to 1. Each window measured 60 animation frame intervals after six warm-up frames. All eight staged figures started at LOD0 on both tiers.

| Scene | HIGH fps at 0.74 | HIGH fps at 1 | LOW fps at 0.74 | LOW fps at 1 | Longest interval |
|---|---:|---:|---:|---:|---:|
| L4 plaza, 4953 | 59.98 | 60.06 | 60.62 | 59.76 | 28.4 ms |
| L7 crossing, 1503 | 60.11 | 60.04 | 60.13 | 60.17 | 21.2 ms |
| L10 staged group, 6 | 59.92 | 60.04 | 60.10 | 60.04 | 19.5 ms |

No render errors across 720 intervals. The short windows show local performance at the comparison stops. Timing jitter around the 60 Hz refresh can lift averages slightly above 60. These samples exclude load and warm-up stalls and cover only part of each encounter.

#### Checkpoint restore merge verification

Merged main `c7b9049e` in `3daf648e`. The navigation update left the reviewed render code, levels and assets unchanged from `206e60e1`. Typecheck and all 113 architecture and navigation tests passed with one worker. The strict replay comparison matched main in 60/60 cases across both tiers, including the L8 restore. Cases that reached the baseline tick limit establish parity only. The timing table above predates this merge.

Merged main `fdd71142` in `e5136e94`. This updates navigation, checkpoint handling, corgi material reuse and QA tools. The infected models, crowd renderer and lagoon are unchanged. Typecheck and 124 architecture, navigation and QA driver tests passed with one worker. All 60 strict fingerprints matched this main revision, including the runs that hit their baseline tick limits.

LOOK DONE

### 15 Dec · Draft comparison, street cast

Merged main 79062766 in 6eb5ca72. This round follows the civilian sheet and the Sunset Grove combat mockup. I retired the grey cloth wash, narrowed the jaw in profile on the worker to keep his fallen silhouette low, and lifted the night value limit on fitted people. The first review showed identical grins and dull teeth. The next cut varies the opening and tooth gaps, adds blood running off the jaw and lets the red eyes keep a hot centre. The turning shader also drains living skin towards pale peach. Named people retain their own clothes and hair.

[Follow camera comparison](draft-civilian.jpg) with the mockup in the header. Each row starts with the character design. The four columns are HIGH 0.74 and 1, then LOW 0.74 and 1. Staged L10 on the road at (597, −3), seed 1, tick 6, 1440 × 900 WebGPU. The two zooms share a crop scale. The crops show nearby bodies, not the distant LODs.

| Civilian reference | Fitted look | Existing animation source |
|---|---|---|
| Common worker | inf.common-worker | own |
| Pink visor jogger | inf.jogger | own |
| Construction | inf.construction-worker | inf.firefighter |
| Teen skater and second hoodie | inf.teen-skater and inf.skater | inf.jogger |
| Baseball cap | inf.baseball-cap | inf.delivery-driver |
| Schoolgirl | inf.college-student | inf.cashier |
| Suburban mom | inf.suburban-mom | own |
| Barbecue dad | inf.bbq-dad | own |
| Delivery driver | inf.delivery-driver | own |
| Cashier | inf.cashier | own |
| Bathrobe neighbor | inf.bathrobe-neighbor | own |
| Crawling wounded | inf.crawler | own |

Five formerly cinematic costumes now have individual crowd bakes on the donor rigs. Selection uses a stable appearance sample in the renderer. The sim still chooses the same models. Only the visual skin bounds changed in the catalogue. The small lettering and bag are hard to see from the front at this angle. Colour, headgear and teeth carry most of the recognition.

| Validated skin | LOD0 | LOD1 | LOD2 |
|---|---:|---:|---:|
| inf.baseball-cap | 5158 | 334 | 226 |
| inf.bathrobe-neighbor | 5484 | 458 | 240 |
| inf.bbq-dad | 5484 | 464 | 240 |
| inf.cashier | 5372 | 442 | 236 |
| inf.college-student | 5954 | 514 | 260 |
| inf.common-worker | 5210 | 426 | 228 |
| inf.construction-worker | 5438 | 360 | 238 |
| inf.crawler | 4336 | 206 | 190 |
| inf.delivery-driver | 5492 | 452 | 240 |
| inf.jogger | 5648 | 474 | 248 |
| inf.skater | 5248 | 344 | 230 |
| inf.suburban-mom | 5696 | 484 | 250 |
| inf.teen-skater | 5752 | 482 | 252 |

### Draft look / responders, mutants and Alphas

I reviewed [the ten specials](draft-special.jpg) and [the eight Alpha looks](draft-alpha.jpg) against the reference crops and combat mockup. Each row uses the Courier follow camera on golden asphalt in Scene Lab, WebGPU at 1440 × 900, HIGH and LOW at 0.74 and 1. These are crops of staged poses. Nearby actors use LOD0 on both tiers. The sheets don't demonstrate every distant mesh.

| Draft | In-game look | What reads from above |
|---|---|---|
| Riot cop | inf.riot-cop | Dark helmet, shield, slit and chevron |
| Hazmat | inf.hazmat | Yellow hood, filter mask and black straps |
| Firefighter | inf.firefighter | Red crest with 23 and reflective cuffs |
| Bloated | inf.bloated | Round belly, torn shirt and growths |
| Screamer | inf.screamer | Long open throat, torn hem and spread arms |
| Sprinter | inf.sprinter | Two-tone cap and racing shoes on the jogger rig |
| Football | inf.armored-football | Red pads, cage, 86 on jersey and helmet |
| Butcher | inf.butcher | MEAT cap, apron and cleaver |
| Nurse | inf.nurse | Cross cap, white tunic, bloody sleeves |
| Brute | inf.brute | Orange vest, broad shoulders and hanging fists |

The first review exposed clean sleeves and a hidden 86. Added irregular cloth stains and repeated the number on the helmet after the shoulder placement also failed from above. Colour and face silhouettes survive the smaller framing better than small print. The drafts have no separate Alpha lineup. I used the brute for inf.alpha and the three spined inf.mega-alpha variants, construction for inf.alpha-worker, firefighter for inf.alpha-fire, the office worker for inf.alpha-suit and screamer for inf.alpha-hoodie. The hood and spines remain encounter identifiers.

I also inspected eight follow frames from staged gameplay at the L4 west breach (tick 4953) and L7 evacuation road (1503), both zooms and tiers, zero reported render errors. Yellow, orange and red silhouettes separate well on the plaza. In the darker road pack the smoke, overlapping bodies and backs still obscure some faces.

| Validated skin | LOD0 | LOD1 | LOD2 |
|---|---:|---:|---:|
| inf.alpha | 7492 | 688 | 328 |
| inf.alpha-fire | 7448 | 674 | 326 |
| inf.alpha-hoodie | 6430 | 562 | 282 |
| inf.alpha-suit | 6732 | 600 | 296 |
| inf.alpha-worker | 6982 | 626 | 306 |
| inf.armored-football | 6630 | 574 | 290 |
| inf.bloated | 6412 | 556 | 282 |
| inf.brute | 6196 | 542 | 272 |
| inf.butcher | 6134 | 526 | 268 |
| inf.firefighter | 6522 | 568 | 286 |
| inf.hazmat | 6218 | 538 | 272 |
| inf.mega-alpha | 7246 | 658 | 318 |
| inf.mega-alpha-ashen | 7246 | 658 | 318 |
| inf.mega-alpha-ember | 7246 | 660 | 318 |
| inf.nurse | 6012 | 512 | 264 |
| inf.riot-cop | 6884 | 608 | 302 |
| inf.screamer | 6004 | 508 | 264 |
| inf.sprinter | 5126 | 334 | 224 |

### Draft look verification

The final QA build, changed-file ESLint, typecheck and all 162 architecture, accessory, render contract and skin tests passed with one Vitest worker. Asset validation passed for the 31 affected looks across 93 LODs. Joint nodes, skins and animation declarations matched the merged sources (excluding the front marker). All six extra outfits matched their donor's pose bytes at every LOD. The WebGL2 and WebGPU crowd checks passed with 80 and 84 crowd programs respectively. WebGPU used at most five crowd buffers against the limit of seven.

Strict full fingerprints matched all 60 baseline cases, with no fixture edits. This verifies simulation parity. The baseline itself reaches 14,400 ticks on L4, L8 and L10 complete and retry runs and L5, L6 and L9 retries. Raw captures were removed after review.

DRAFT LOOK DONE

### Draft look / infected zoo extension

Merged main at b59ae994, including the full subway first-person view. No camera edits. In [the animal comparison](draft-zoo.jpg), the first game column shows the earlier HIGH 0.74 frame. The next four show the staged WebGPU Courier follow camera on HIGH then LOW at 0.74 and 1. These are crops. The first elephant was too close to the frame edge and the monkey's tail left its crop, so I moved those two actors for the final views.

- The lion and lioness use the infected lion reference. Replaced the line of back nodules with raked coat stains, lifted the open muzzle and canines, rebuilt the tail as a continuous curve and separated copper mane locks from the golden coat.
- The gorilla uses the infected silverback. The reference has no individual monkey design, so the smaller primate borrows the lifted face, with cinnamon fur, pale muzzle and a curled tail. The flamingo uses the crimson bird, with brighter coverts, longer feather fan and dark tips.
- The elephant and zebra use the silhouettes and palette of the zoo sheet's panicked animals with the infected sheet's glowing eyes. Warmer ears and highlights separate the elephant's head from its trunk. Ivory and charcoal stripes break up the zebra's back.
- Early LOD1 crops showed missing eyes and a detached tail tip. The asset reducer now prioritizes emissive eyes and marked facial details on these skins within the existing triangle limit. A regression test checks for emissive vertices in each delivered animal bake. Lower tiers still show angular cheeks and feet.

| Validated skin | LOD0 | LOD1 | LOD2 |
|---|---:|---:|---:|
| inf.elephant | 7430 | 688 | 326 |
| inf.flamingo | 4294 | 210 | 188 |
| inf.gorilla | 7622 | 884 | 334 |
| inf.lion | 6500 | 565 | 285 |
| inf.lioness | 5216 | 335 | 229 |
| inf.monkey | 7804 | 724 | 342 |
| inf.zebra | 7504 | 696 | 330 |

The LOW review also exposed a detached flamingo toe and disappearing stripes. I joined the web and ankle on the existing foot joint, reserved the supporting leg and head pieces and weighted contrast on the striped sections. LOW retains fewer bands than HIGH. Asset validation passed 21/21. The joint hierarchy, bind transforms and animation declarations matched before and after. No changes to camera, collision, clips, entity counts or simulation inputs. The GPU check measured five crowd buffers on WebGPU and passed on WebGL2. The single-worker guard run passed 163 tests.

DRAFT LOOK DONE

## L1 quality comparisons

Each sheet pairs L1 (garden, medical annex, street fight) with the same seeded bot stops before and after the level work. Read down each set of four for HIGH 0.74, HIGH 1, LOW 0.74 and LOW 1. Captures use the shipped cameras, including first person for the subway and the driver's seat while driving. The zoom settings have little effect on first person. FPS figures below are short quiet-pool WebGPU samples at zoom 1, 1280 × 800, 72 running frames per stop. They do not establish whole-level minima. L1 measured 60/60/56 HIGH and 60/60/60 LOW.

### L6 · [Lakeshore](bar-L6.jpg)

Compared with the layers of garden trim, annex light and broken pavement in L1 and the interiors reference, the shelter tiles looked too clean, the breach lost its ceiling completely, and the tunnel ribs disappeared into one another. Overhead beams now carry copper conduit and lit crossbars, with amber battery markers that keep the roof visible during the blackout. Tile wear and reflected colour break up the platform, red spill silhouettes the barricades, and alternating inspection lamps pick out the service side on retreat. The dark floor under the cots still has less texture than the platform. My visual assessment is 8.5/10. At ticks 950, 3660 and 8430 both tiers held 60/60/60 before and after. Changed-file lint, typecheck and single-worker architecture checks passed.

L1 BAR: L6

### L10 · [Fields and cordon](bar-L10.jpg)

L1 frames even a quiet walk with warm light, varied planting and built edges. Here the generator, orchard fight and restricted-zone approach all sat on near-empty mottled ground. Brought the low warm light and lavender shade of the golden-hour study forward, widened existing grass fans and painted paired tractor tracks with flower banks. The first review showed identical banks recurring inside the restricted zone. Broke up the drifts, faded the tread and replaced industrial and cordon beds with worn precast panel walks, drain slots and yellow edges. The second review reads as three distinct places. My score for these frames is 8.5/10. The repeated ground tile can still form parallel paths. No change to layout or collision.

At 1906, 8430 and 20100 both tiers measured 60/60/60 before and after with zero reported render errors. These are route samples through the restricted zone, not a dispersal benchmark. Lint, typecheck and architecture passed.

L1 BAR: L10

### L7 · [Northgate](bar-L7.jpg)

On the first run the boarding area looked like a snowfield, the crater like a pile of white slabs and the ramp like a blank runway. The contrast between L1's lavender shadows and bright pavement and the wet reflections in the fire study made the lost colour especially visible. Reduced settled ash with the existing weather seam, retained airborne ash, cooled the road and cut glare from sweeping lights. Paired amber lines, studs and westbound chevrons now carry the evacuation lane across the cracked deck. In the recapture the crater reads as a burn and the concrete, vehicles and clothing retain colour. My score is 8.5/10. The densest cluster can still hide individual followers.

Quiet samples at 1560, 3950 and 6950 were 60/60/60 on both tiers before, 60/60/59 HIGH and 60/60/60 LOW after. Live timing between stops means later positions can vary. HIGH boarding moved from x −37.52 to −36.31 and 525,298 to 550,374 triangles. LOW reached the same position in both runs. Lint, typecheck and architecture passed.
Repeat HIGH measured 59/60/60 with 528,330 triangles at boarding. No repeatable boarding slowdown appeared in these short runs.

L1 BAR: L7

### L4 · [Convoy, west breach and withdrawal](bar-L4.jpg)

Compared to the civic draft and L1, the bus was nearly black on HIGH, the plaza lost its motif under the crowd and the last truck looked grey through the fire. Changed the afternoon key and bounce, added check-in light pools, paired lane paint and an outer compass ring on the civic seal. The coach now holds a similar exposure on both tiers and the withdrawal picks up orange reflected light. The fight still has bright highlights and a dense crowd. My visual assessment is 8.5/10.

The initial plaza recapture showed badly fragmented silhouettes. At tick 5200 no frozen pages were drawing. Hiding animated figures removed the fragments. Testing alternate texture binding and vertex paint left them intact, while forcing LOD0 cleared them at considerable triangle cost. The final implementation keeps normal LOD selection. In the shared skin reducer, protect the long axis of each joint's main piece, reserve the mouth and eye pieces and spend more triangles on fewer islands. I reviewed the re-baked crowd at both zooms and tiers and checked the brute, riot and hazmat silhouettes in a native crop. Angles and lost costume details remain at distance. All 93 delivered human variants and tiers kept the previous animation matrices byte for byte and retained jaw and emissive tags. Added a reduced outfit regression check.

Quiet WebGPU at 1300, 5200 and 10200 held 60/60/60 before and after on HIGH and LOW. The following counts supersede the earlier human skin table. All tiers passed asset validation.

| Skin | LOD0 | LOD1 | LOD2 |
|---|---:|---:|---:|
| inf.alpha | 7492 | 868 | 328 |
| inf.alpha-fire | 7448 | 862 | 326 |
| inf.alpha-hoodie | 6430 | 744 | 282 |
| inf.alpha-suit | 6732 | 780 | 296 |
| inf.alpha-worker | 6982 | 808 | 306 |
| inf.armored-football | 6630 | 768 | 290 |
| inf.baseball-cap | 5158 | 456 | 226 |
| inf.bathrobe-neighbor | 5484 | 504 | 240 |
| inf.bbq-dad | 5484 | 508 | 240 |
| inf.bloated | 6412 | 742 | 282 |
| inf.brute | 6196 | 718 | 272 |
| inf.butcher | 6134 | 568 | 268 |
| inf.cashier | 5372 | 486 | 236 |
| inf.college-student | 5954 | 552 | 260 |
| inf.common-worker | 5210 | 468 | 228 |
| inf.construction-worker | 5438 | 494 | 238 |
| inf.crawler | 4336 | 228 | 190 |
| inf.delivery-driver | 5492 | 498 | 240 |
| inf.firefighter | 6522 | 756 | 286 |
| inf.hazmat | 6218 | 720 | 272 |
| inf.jogger | 5648 | 524 | 248 |
| inf.mega-alpha | 7246 | 840 | 318 |
| inf.mega-alpha-ashen | 7246 | 840 | 318 |
| inf.mega-alpha-ember | 7246 | 840 | 318 |
| inf.nurse | 6012 | 696 | 264 |
| inf.riot-cop | 6884 | 798 | 302 |
| inf.screamer | 6004 | 556 | 264 |
| inf.skater | 5248 | 470 | 230 |
| inf.sprinter | 5126 | 454 | 224 |
| inf.suburban-mom | 5696 | 528 | 250 |
| inf.teen-skater | 5752 | 530 | 252 |

WebGL2 and WebGPU crowd compilation passed, with five WebGPU crowd buffers. Lint, typecheck and all 164 architecture, accessory, rendering and skin checks passed.

L1 BAR: L4

### L5 · [Aftermath streets](bar-L5.jpg)

The outer streets lacked L1's textured edges. At the shop exit the facade went black, along the rescue route bare pavement filled half the view and on the station approach the fence and building merged together. Compared with the decay study, the evacuation left too little physical evidence. Turned the sun across the shopfronts, cooled the late fill, preserved long shadows and added a seeded scatter of torn programmes, masonry and scorch marks via one DistrictDecals batch. The review shows broken material against the kerbs and warm brickwork on both tiers. The papers are flat decals and can repeat. My visual assessment is 8.5/10 for the sampled streets.

At 390, 5900 and 10400 HIGH and LOW each held 60/60/60 before and after. The first stop is outside the cellar. These samples exclude the cellar interior and closing shutter. Changed-file lint, typecheck and architecture passed.

L1 BAR: L5

### L8 · [Zoo courts and paddocks](bar-L8.jpg)

Compared with L1’s changing pavement light and the zoo draft’s warm enclosures, the paw emblem looked printed and the sand flattened into uniform tan. Cut the compass into glazed tiles, painted banks of palm shade into the dry habitats and cooled the bounce beneath the lanterns. At 14500 the charge lines remain visible across the shade. LOW is still near the zebra gate there and closer to the elephant at 26800. Compare within each tier. My assessment is 8.5 for the sampled stops.

Quiet WebGPU at 1900, 14500 and 26800 held 60 fps before and after on both tiers. Changed-file lint, QA build, typecheck and all 109 architecture tests passed.

L1 BAR: L8

### L2 · [Station 3 and the evacuation route](bar-L2.jpg)

The engine bay already had the draft’s warm light. Compared with L1’s Annex the pavement and fenced corner lost their purpose and the bay reflection ended abruptly. Added reflected emergency red, a cool shelter light, worn yellow loading marks, roadside drain and blown notices, then a sodium pool at the gate. Reviewed both zooms. The loading lane stays clear of the centre line and the crew stands out against the cool footway. I rate these stops 8.5.

Quiet WebGPU 1100, 4800 and 7470 held 60 fps on HIGH and LOW both ways. QA build, changed-file lint, typecheck and 109 architecture tests passed.

L1 BAR: L2

### L3 · [Police line, boulevard and storefront](bar-L3.jpg)

Against L1 and the emergency services draft the convoy and uniforms shared too much amber with the road. Turned the afternoon key, cooled shadows and separated the dispatch blue, street sodium and shop light. Glass, papers and tyre marks trace the damaged frontage. The first light pass lost the pavement to white glare at 9150. Reduced the three pools independently and checked the recapture. Now the glass and tile pattern both survive. My assessment is 8.5 at these stops.

Quiet WebGPU 1180, 4830 and 9150 showed 60 fps before and after on both tiers. Changed-file lint, QA build, typecheck and all 109 architecture tests passed.

L1 BAR: L3

### L9 · [Across the fields to transfer](bar-L9.jpg)

L1’s layers of foreground detail disappeared in the headlights here. Against the power and rail draft the city also ended abruptly above the fields. Painted transmission spans and a lit ridge below the towers, deepened the furrows and added harvester tracks. The first tracks resembled rails. Reworked them into worn chevrons and softened the ridge into the existing distance fog. The transfer bay has striped lane borders clear of the pedestrian crossing. I rate the sampled sequence 8.5. The open field still has a broad bank of fog at distance.

The driving frames use the cab and the bridgehead hold uses the existing mission view. The zoom settings do not reframe the cab. Quiet WebGPU 1310, 4720 and 8080 held 60 fps before and after on both tiers. Changed-file lint, QA build, typecheck and all 109 architecture tests passed.

L1 BAR: L9

### Final comparison and simulation check

I reviewed all nine sheets against L1 and would put the sampled scenes at or above 8.5. This is a visual self-review. Each sheet covers three bot stops per tier at both zoom settings. The original follow, subway and driving cameras remain intact. Timings are short quiet-pool WebGPU samples at zoom 1. They do not measure a whole-level minimum. All 13 draft and level sheets are under 300 KB each. Removed raw comparison frames and closed the preview.

Strict full replay with one worker matched 60/60 cases against the unchanged 0bee5c1f baseline merged in b59ae994. Later main re-recorded L8 for lion gameplay in 8e936079. This branch does not include that subsequent gameplay update. The baseline and replay both hit 14,400 ticks on L4, L8 and L10 complete and retry, and on L5, L6 and L9 retry. These runs establish parity only.

L1 BAR DONE

### 15 Dec · Shelter placement and station shell

Merged main through d89a2158 in b14c740d, including the first-person cursor release and station collision work. Kept the original L6 eye view. The concourse now backs the hall returns and both north platform edges. Moved both stair benches west of the stair, the platform bench clear of the medics and the ticket gates into two banks. Validated both station catalogue IDs at 24,290 / 6,834 / 3,092 triangles.

The repeated camp kits put cots across seats, standing marks and the medic pairs. Five instanced cots now match the resting marks and fold flat when vacated. Each sleeper starts in the settled side pose. The six sitters follow the rendered slat height and the live bench position and yaw. During the first breach the fifth bench slid from x 3.83 to 3.15. A second capture confirmed the sitter now travels with it.

Reviewed [shelter-contact.jpg](shelter-contact.jpg) and the larger source frames on HIGH and LOW WebGPU, including the reported starting position, all six seats and five beds, both sides of the hall, medics and the platform. The regression test checks 29 L6 shelter residents, 40 L7 corridor actors and six L10 hangar actors against placement bounds, then mesh triangles for candidates. The L7 tree crown and checkpoint span open space at body height. No L7 or L10 furniture needed moving. This is a staged cast check for the default roster, not a continuous collision test during combat.

### 15 Dec · Civilian fear and evacuation gait

Followers in the subway retreat were still in calm AI state at about 2.2 m/s, below the ordinary 2.5 m/s run threshold. Facial expression now responds to flight, alarm, hiding, grabs, bites, attack timers and level-owned danger phases across all ten presentations. The evacuation run starts at 1.8 m/s for frightened walkers with free hands. It leans forward, raises the elbows and turns the head back over the shoulder. Gait stays tied to distance. The existing face palette hides the smile, exposes the breathing mouth, widens the eyes and raises a separate brow joint without shifting the glasses.

Reviewed [evacuation-faces.jpg](evacuation-faces.jpg) on HIGH and LOW. The same seated resident changes expression after the breach. Two first-person frames of the moving tunnel escort show the glance and arm swing, followed by the L7 evacuation group at follow zoom 1.5. The far faces are small at isometric distance. The posture carries more of the signal there.

Typecheck, changed-file ESLint, QA build, 51 focused tests and all 109 architecture tests passed. Split the architecture checks after a combined worker hit its heap limit. One worker throughout, with browsers closed for Vitest. The GPU limits suite passed on WebGL2 and WebGPU with 80 and 84 crowd programs respectively. Crowd maxima were 12 attributes, 14 varyings and 5 WebGPU buffers. No camera, layout, collision, AI or simulation edits.

Strict full simulation replay matched 60/60 cases against the unchanged d89a2158 fixture. L6 complete and retry both finished at tick 11,280. The 14,400-tick ceiling was reached on L4, L8 and L10 complete and retry, plus L5 and L9 retry, exactly as on the baseline. Reviewed raw captures removed.

## 15 December 2026 · Independent review fixes

- Restored the original platform kits at x −24, −12 and 0. The kit at x 20 intersected eight medics in the placement test. That bay and the two hall camps now draw decks from the walkable collider bounds and lanterns from each existing anchor, using the shared lamp power texture. The placement check covers the replacement deck corners, six lens bounds and actor clearance. All six camps retain their two fixtures. No layout, simulation, camera or ticket gate changes.
- Reused shelter transforms, cot indices and live bench indices. The warm-up draw includes the instanced beds and replacement decks. The batch samples the evacuation alarm once per update. Only LOD0 receives the extra panic correction, with a reusable callback and brow tags confined to the portrait arcs. Corrected the Scene Lab outfitKey comment.
- Reviewed WebGPU HIGH and LOW in first person in the hall, platform camp, medical bay and escort. [Lamp on, broken and escort](review-lamps.jpg) shows HIGH above LOW. For the middle frames I set the broken flag on one lamp in a temporary QA session. Its lens and pool went dark independently. Brims and fringe stayed intact on the close runners. From level load through tick 5636, drawBuilds stayed at 68 HIGH and 57 LOW.
- Reduced all 15 prior sheets to 69–78 KB each. All 115 relative archive links resolve from the standard checkout. QA build, typecheck, changed-file ESLint, 51 focused tests and 109 architecture checks passed across split runs. The first field ownership run caught writes to Sculpt tags. Switched to read-only vertex offsets and reran the ownership, seam and placement suites successfully.

REVIEW FIXES DONE

### TRELLIS four-view preparation, 15 December

Merged main at d0b67478. Discarded the interrupted animal sculpt experiment, including the dog coats. No game assets or simulation changes in this checkpoint.

[Alpha comparison before reconstruction](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/trellis-alpha-baseline.jpg) shows the original draft, four generated reference angles and the existing WebGPU models at HIGH 1, HIGH 1.5, LOW 1 and LOW 1.5. Reviewed the game camera at tick 45 with both actors facing the lens. Scene Lab measures these zooms as camera distance multipliers. The teal hood hides the screamer's hair, the helmet dominates the firefighter's face and the Mega's spikes replace the draft's orange vest silhouette.

Stored separate front, back, left and right PNGs in the permanent trellis-highs directory under each listed source's views folder. The regular and Mega brutes share the same orange-vest reference. Corrected the suit sleeves across the back and profiles.

| Game look | Reference set | Existing triangles LOD0 / LOD1 / LOD2 | Manifest LOD0 ceiling |
|---|---|---:|---:|
| inf.alpha-hoodie | astra-alpha-hoodie | 6430 / 744 / 282 | 7000 |
| inf.mega-alpha, ashen, ember | astra-mega-alpha | 7246 / 840 / 318 each | 10000 |
| inf.alpha | astra-mega-alpha | 7492 / 868 / 328 | 8000 |
| inf.alpha-worker | astra-alpha-worker | 6982 / 808 / 306 | 8000 |
| inf.alpha-fire | astra-alpha-fire | 7448 / 862 / 326 | 8000 |
| inf.alpha-suit | astra-alpha-suit | 6732 / 780 / 296 | 8000 |


### TRELLIS inference ledger

Using the authorized fallback Space `microsoft/TRELLIS.2`. The reviewed cpuai app initializes an external BRIA background removal client and loads a remote logo, so it failed the network restriction. No duplicate created or art uploaded to cpuai. Front views are masked and squared locally for the official generate_glb function. The three remaining views are visual references.

- Excluded (zero GPU use) — astra-alpha-hoodie, microsoft/TRELLIS.2, front, seed 42, 1024, 300k / 2048.
  Hugging Face rejected the 360-second ZeroGPU reservation before generation. The authenticated account reports isPro=false. No GLB returned. The failed event remains recorded separately.

- astra-alpha-hoodie on microsoft/TRELLIS.2 via authenticated Gradio, front, seed 42, 1024, 300k / 2048.
  Also excluded. Gradio sent the environment credential on both queue calls. The Space rejected the requested duration before generation. Hugging Face whoami returned HTTP 200 with access-token authentication and isPro=false. No GLB returned. GPU usage remains 0 of 25.

### Four-view references and pre-reconstruction measurements

[All 41 turnarounds](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/trellis-views.jpg) in filename order, read across each row. Each of the 41 skin.inf models has a set of four PNGs under trellis-highs/astra-<model suffix>/views. These are generated design references. No new mesh is in the build. The 25-run ceiling applies across the cast. Shared variants will need to reuse source geometry or existing archived highs.

[Zoo baseline](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/trellis-zoo-baseline.jpg) from WebGPU Scene Lab at frame 45 on grass. The original QA group put the elephant in front of the gorilla. The sheet separates actors in pairs and turns them toward the unchanged game camera. Zoom is the Scene Lab distance multiplier. The lioness uses the lion draft for markings. Zebra and elephant use the zoo sheet for anatomy. Neither supplied sheet has a clear monkey turnaround. The elephant has a raised row of red spots, the gorilla loses the separation between jaw and chest, and the flamingo wings collapse into the torso.

Current triangle counts from the indexed skinned GLBs, in addition to the Alpha rows above.

| Model | LOD0 / LOD1 / LOD2 |
|---|---:|
| inf.armored-football | 6630 / 768 / 290 |
| inf.baseball-cap | 5158 / 456 / 226 |
| inf.bathrobe-neighbor | 5484 / 504 / 240 |
| inf.bbq-dad | 5484 / 508 / 240 |
| inf.bloated | 6412 / 742 / 282 |
| inf.brute | 6196 / 718 / 272 |
| inf.butcher | 6134 / 568 / 268 |
| inf.cashier | 5372 / 486 / 236 |
| inf.college-student | 5954 / 552 / 260 |
| inf.common-worker | 5210 / 468 / 228 |
| inf.construction-worker | 5438 / 494 / 238 |
| inf.crawler | 4336 / 228 / 190 |
| inf.delivery-driver | 5492 / 498 / 240 |
| inf.dog | 5492 / 354 / 240 |
| inf.dog.black | 5492 / 354 / 240 |
| inf.dog.cream | 5492 / 358 / 240 |
| inf.elephant | 7430 / 688 / 326 |
| inf.firefighter | 6522 / 756 / 286 |
| inf.flamingo | 4294 / 210 / 188 |
| inf.gorilla | 7622 / 884 / 334 |
| inf.hazmat | 6218 / 720 / 272 |
| inf.jogger | 5648 / 524 / 248 |
| inf.lion | 6500 / 565 / 285 |
| inf.lioness | 5216 / 335 / 229 |
| inf.monkey | 7804 / 724 / 342 |
| inf.nurse | 6012 / 696 / 264 |
| inf.riot-cop | 6884 / 798 / 302 |
| inf.screamer | 6004 / 556 / 264 |
| inf.skater | 5248 / 470 / 230 |
| inf.sprinter | 5126 / 454 / 224 |
| inf.suburban-mom | 5696 / 528 / 250 |
| inf.teen-skater | 5752 / 530 / 252 |
| inf.zebra | 7504 / 696 / 330 |

Verified all 164 view PNGs. All 24 WebGPU Scene Lab checks passed across the original groups and separated pairs. For the paired lions both tiers drew LOD1 for 60/60 frames at 1 and LOD2 for 60/60 at 1.5. At LOD2 the lioness loses her muzzle. L8 configures a separate paired-animal close range in CrowdView, so these results do not establish which LOD a live L8 session draws.

The lane contains the requested d0b67478 squash. Only reports changed since the merge at 6e7d1cbb. Main subsequently moved to 874694b2 with collision and fingerprint changes. No simulation edits or new fingerprint comparison in this preparation step.

### Four-view handoff

The [preview](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/trellis-views.jpg) covers 8 Alpha variants, 10 animals including coat variants, and 23 other infected humans. Use the individual PNGs in `/Users/wesner/Workspace/trellis-highs/<id>/views/`. Each folder contains exactly `front.png`, `back.png`, `left.png` and `right.png`. Left and right indicate the direction the profile faces on screen. Replace the `astra-` prefix with `skin.inf.` for the catalogue ID.

Regenerated the lioness to remove a divider at her muzzle. Centered the figures on plain 768 × 768 canvases with proportional scaling. Verified 164 distinct PNGs, at least 55 pixels of margin and at most six pixels of height variation per set. Small differences in markings remain in the generated art. The earlier baseline sheets show the original framing. No further 3D submissions.

VIEWS READY: astra-alpha-hoodie, astra-mega-alpha, astra-alpha, astra-mega-alpha-ashen, astra-mega-alpha-ember, astra-alpha-fire, astra-alpha-suit, astra-alpha-worker

VIEWS READY: astra-lion, astra-lioness, astra-gorilla, astra-elephant, astra-zebra, astra-flamingo, astra-monkey, astra-dog, astra-dog.black, astra-dog.cream

VIEWS READY: astra-armored-football, astra-baseball-cap, astra-bathrobe-neighbor, astra-bbq-dad, astra-bloated, astra-brute, astra-butcher, astra-cashier, astra-college-student, astra-common-worker, astra-construction-worker, astra-crawler, astra-delivery-driver, astra-firefighter, astra-hazmat, astra-jogger, astra-nurse, astra-riot-cop, astra-screamer, astra-skater, astra-sprinter, astra-suburban-mom, astra-teen-skater

### fal.ai front-view reconstruction

The funded TRELLIS.2 run uses the front PNG for inference and all four views for review. Each archive under `~/Workspace/trellis-highs/astra-<id>` retains the raw high and original bakes. To reproduce the matched surface, copy downstream/fal-trellis-2/lod0.glb into its matched/ subdirectory and run the pipeline's `v2/colour_match.py views/front.png downstream/fal-trellis-2/matched/lod0.glb --report downstream/fal-trellis-2/matched/report.json` from the figure archive. The Blender scripts use the pipeline Python for the welded surface and skin weights. Set TRELLIS_HIGHS and PIPELINE_PYTHON for alternate paths.

For shared animations the fitted reconstruction joints are mapped onto the existing bind positions before export. Shoulders align with the fitted spine in depth. The renderer still samples the original inverse binds. Surface colour is vertex paint, with no new texture, shader, or crowd attribute. The game LODs are reduced from the fitted surface to respect the smaller packed budgets above. Sheet crops are resized to compare apparent size. The hoodie ledger already included three completed requests totalling $0.62, reused without another submission.

FAL ROUND: alpha-hoodie IN GAME

[Draft, four views and WebGPU game cameras](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-hoodie.jpg) at HIGH and LOW, zoom 1 and 1.5. Packed triangle counts for alpha-hoodie [6070, 696, 256]. Raised the face and restored the open mouth. The game idle leans farther forward than the draft and foreshortens the jacket. Asset validation passed.

FAL ROUND: alpha-worker IN GAME

[Draft, four views and WebGPU game cameras](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-worker.jpg) at HIGH and LOW, zoom 1 and 1.5. Packed triangle counts for alpha-worker [6070, 722, 266]. The hard hat and orange vest read clearly. The helmet brim shades more of the face than in the draft.

### Alpha hoodie review revision

[Updated comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-hoodie-v2.jpg) · [HIGH shamble and roar](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-hoodie-anim.jpg). These supersede the first hoodie result. The first export discarded UVs and used warm emissive paint. Restored the matched base-colour texture per LOD using one sRGB decode in the existing crowd sampler. No garment tint or warm body emission. Red emission is restricted to the separate eyes. Combat feedback remains. The jacket shoulders follow the torso more closely and the torso is more upright. The game retains the scene's warm key and cool shadow.

WebGPU at both zooms drew the HIGH subject for 160/160 frames with no console errors. The track recorded infected-idle, shamble at 13, alpha-roar at 57 and death-back at 139. Maximum planted slide was 0.6 cm and p95 was 0.5 cm. The light hit during the roar did not interrupt the special. LOW idle captured at both zooms. The 2100 px sheets enlarge the crops for comparison. The raw row shows the uncorrected downstream LOD0. The game face still lacks some detail in the painted draft.

The original UV seams prevented the previous index reducer from preserving the body. Reduced the welded matched scan to 600 and 180 triangles, then used the pipeline bake.py for fresh 512 and 256 px atlases before binding. Packed counts including caps and eyes are 6070 / 672 / 261. All three pass asset validation. Accessory invariants, actor skins and render contracts passed 55 tests. No further fal submissions. Ledger $1.82 including worker, fire, suit and mega at $0.30 each.

### Alpha worker review revision

[Worker comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-worker-v2.jpg) · [HIGH walk, approach and strike](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-worker-anim.jpg). Neutralised the excess blue in the trousers. The first strike pulled a strip of the vest up with the wrist. The new bind follows the inside sleeve edge and blends weights only through mesh edges. Reviewed the same raised-arm frames again at both zooms. Both traces show shamble, lurch, alpha-strike and death-back. Maximum measured slide 0.5 cm, no browser errors. Packed 6086 / 680 / 268, all validated.

For the matched archive, run the pipeline Python on `tools/blender/figures/bake_lods.py <matched/lod0.glb> <pipeline/v2/bake.py> 6000 600 180` before rebuilding the Alpha skin. The exporter now writes the three sRGB albedo WebPs into the manifest's skinned models directory.

FAL ROUND: alpha-fire IN GAME

[Fire comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-fire-v2.jpg) · [Walk and bash](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-fire-anim.jpg). Replaced the generated helmet digits with 23 in the matched UV atlas and lifted the dark rear fabric before baking both lower levels. Verified the number in the game camera. Asset validation passed at 6088 / 686 / 270. The first trace showed a stationary bash with 108.9 cm cumulative sliding across one contact, requiring a foot correction before acceptance.

FAL ROUND: alpha-suit IN GAME

[Suit comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-suit-v2.jpg) · [HIGH walk through strike](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-suit-anim.jpg). The Leaper's low idle uses alpha-pounce. Both traces show shamble, infected-lurch, alpha-strike and death-back. Maximum measured slide 1.3 cm, p95 0.8 cm. Restored depth after the far mesh lost part of its silhouette. All three pass asset validation at 6082 / 677 / 267. The tie merges visually with the blood on the chin at follow distance.

The bash now solves the ankles against stationary targets at each sample. Rebuilt all affected Alpha bakes. Maximum horizontal displacement across all 24 baked frames dropped from 56.0 to 0.77 cm on the left and from 20.0 to 0.17 cm on the right. Added a 1 cm guard on both ankles to the existing test that checks the forward hip drive.

FAL ROUND: mega-alpha IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-v2.jpg) · [HIGH motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-anim.jpg). Validated 6078 / 670 / 269 triangles. Both HIGH zoom traces show idle, lurch, windup and death-back with 0.5 cm maximum slide. The orange front straps read well. The rear lacks the draft's full crossed reflection stripes.

### Lion input comparison before rigging

[Reference and raw meshes](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lion-input.jpg). Front input gave a length/height ratio of 1.064 and a stub tail. Left input gave 1.578 and retained the tail tuft, flank wounds and waist. Selected left. The mane is narrower from the front and both need warmer fur. Pipeline commit 865f7d8 keeps the original front jobs intact and saves side jobs in from-left/ with separate state. The original lioness request resumed using its existing ID. The ledger booked $2.72 through the second lion, including the first lioness. New cumulative limit $19.

[Hoodie roar revision](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-hoodie-anim.jpg). Capped head pitch at 8° during the fitted roar when preparing the atlas. The torso still arches, but the mouth and eyes remain visible through the inhale at both HIGH zooms.

[Firefighter revision](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-fire-v2.jpg) · [Walk and bash](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-fire-anim.jpg). Lifted the turnout coat to warm brown-orange in the matched atlas and retained bright yellow reflective bands and helmet 23. The baked ankle guard alone missed 47.9 cm of slide during the transition and impact. Including the stationary bash in crowd foot planting reduced the complete 160-frame trace to 1.2 cm maximum at both HIGH zooms, p95 0.6 cm. Asset validation passed at 6088 / 686 / 270.

FAL ROUND: lion IN GAME

[Profile reconstruction in game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lion-v2.jpg). Corrected the eye anchors against the pale socket texels, warmed the mane with the matched diffuse texture and lifted the muzzle and jaw together. WebGPU HIGH/LOW at both zooms. A 162-frame HIGH trace covered shamble, sprint and death-back. Maximum measured slide 0.2 cm. The fallen body remained together. Packed 6084 / 556 / 278 against 6500 / 565 / 285. All three passed asset validation. The mane is denser and the open mouth smaller than in the draft.

FAL ROUND: lioness IN GAME

[Lioness comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lioness-v2.jpg). The reference at left is the male lion side painting. The mane-free four views define the female coat. The warmed result keeps flank marks, teeth and the tail tuft, though the sunlit shoulders are more orange than the input. Packed 5212 / 333 / 226 against 5216 / 335 / 229, validated. Both cats stayed whole through death-back. The lioness trace recorded shamble and sprint with 0 cm maximum contact slide.

Added a regression check on every fitted hoodie roar frame in LOD0 and LOD2. Typecheck passed, 55 focused checks and 3 architecture checks passed with one worker. Changed TypeScript has zero ESLint errors and five existing function-length warnings in render-contracts. The strict replay was interrupted after L1 and is still pending.

FAL ROUND: zebra IN GAME

[Profile and cameras](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-zebra-v2.jpg). The mane, striped shoulder, lifted hoof and red eyes read across tiers. The coat is warmer than the grey stripe reference. Packed 6090 / 695 / 329 against 7504 / 696 / 330. Asset validation passed.

FAL ROUND: elephant IN GAME

[Elephant comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-elephant-v2.jpg). The side mesh arrived broadside and was rotated to the bind axis. Weighted the raised trunk, tip and ears and blended the neck across adjacent edges. The dark area behind the ears was in the baked atlas on a closed mesh. Repaired dark samples from neighbouring hide. A small crease remains at the collar. The left crop shows the healthy silhouette and the four views supply the infected palette. Packed 6090 / 686 / 322 against 7430 / 688 / 326. Asset validation passed.

FAL ROUND: gorilla IN GAME

[Gorilla comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-gorilla-v2.jpg). Corrected profile axes and fitted the knuckles to the original hand chains. Raised the gaze and moved the red glints lower on the brow. The face remains more shaded than in the draft. The 162-frame HIGH trace with elephant showed 0 and 0.1 cm maximum slide respectively. Both bodies remained whole on the ground. Packed 6086 / 874 / 334 against 7622 / 884 / 334. All passed asset validation.

### Living cast budget · 15 December

The fal ledger closed the infected queue at $13.22. The final $0.30 ember request had completed before the budget change. The remaining $5.78 covers 19 new living bases at $0.30 apiece, projected cumulative $18.92. Check the ledger before each submission and stop if the next one would exceed $19. No more paid variants or animal retries. Courier and corgi excluded. The monkey tail will be reshaped locally.

Planned costs below are estimates, not charges. Rows after 19 are outside the current paid queue. Shared outfits, group actors and pose variants use local work. Draft allies without an individual asset are listed separately.

| Order | Living figure | fal estimate | Plan |
|---|---|---|---|
| 1 | firefighter-alive | $0.30 | Planned |
| 2 | police-officer | $0.30 | Planned |
| 3 | national-guard | $0.30 | Planned |
| 4 | paramedic | $0.30 | Planned |
| 5 | civilian-man-a | $0.30 | Planned |
| 6 | civilian-woman-a | $0.30 | Planned |
| 7 | civilian-man-b | $0.30 | Planned |
| 8 | civilian-woman-b | $0.30 | Planned |
| 9 | civilian-elderly | $0.30 | Planned |
| 10 | civilian-kid | $0.30 | Planned |
| 11 | marcus.aftermath | $0.30 | Planned |
| 12 | mia.aftermath | $0.30 | Planned |
| 13 | rosa.aftermath | $0.30 | Planned |
| 14 | dale.aftermath | $0.30 | Planned |
| 15 | sam.aftermath | $0.30 | Planned |
| 16 | mr-okafor.aftermath | $0.30 | Planned |
| 17 | brother | $0.30 | Planned |
| 18 | lab-tech-a | $0.30 | Planned |
| 19 | lab-guard | $0.30 | Planned |
| 20 | civilian-adult-f | $0.00 | Local reuse |
| 21 | civilian-adult-m | $0.00 | Local reuse |
| 22 | civilian-elderly.aftermath | $0.00 | Local reuse |
| 23 | civilian-man-a.aftermath | $0.00 | Local reuse |
| 24 | civilian-man-b.aftermath | $0.00 | Local reuse |
| 25 | civilian-woman-a.aftermath | $0.00 | Local reuse |
| 26 | civilian-woman-b.aftermath | $0.00 | Local reuse |
| 27 | companion | $0.00 | Local reuse |
| 28 | depot-clerk | $0.30 | Deferred |
| 29 | helicopter-pilot | $0.30 | Deferred |
| 30 | hunter-ally | $0.30 | Deferred |
| 31 | lab-tech-b | $0.00 | Local reuse |
| 32 | mechanic-ally | $0.30 | Deferred |
| 33 | mrs-alvarez | $0.30 | Deferred |
| 34 | paramedic.aftermath | $0.00 | Local reuse |
| 35 | shelter-survivor.bandaged | $0.00 | Local reuse |
| 36 | shelter-survivor.lying | $0.00 | Local reuse |
| 37 | shelter-survivor.sitting | $0.00 | Local reuse |
| 38 | survivor-female | $0.30 | Deferred |
| 39 | survivor-group | $0.00 | Local reuse |
| 40 | survivor-group.aftermath | $0.00 | Local reuse |
| 41 | survivor-group.aftermath.bun-woman | $0.00 | Local reuse |
| 42 | survivor-group.aftermath.cap-woman | $0.00 | Local reuse |
| 43 | survivor-group.aftermath.dale | $0.00 | Local reuse |
| 44 | survivor-group.aftermath.sam | $0.00 | Local reuse |
| 45 | survivor-male | $0.30 | Deferred |
| 46 | teen-ally | $0.30 | Deferred |

VIEWS READY: astra-live-firefighter-alive

The four individual firefighter references are saved. The initial portrait aspect was rejected locally with no charge. The padded front passed validation and booked $0.30, cumulative $13.52.

FAL ROUND: dog IN GAME

[Dog comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog-v2.jpg) · 5492 / 354 / 239 triangles against 5492 / 354 / 240. The left input preserves the long tail. Repositioned eye emission using the painted sockets. The warm coat and red collar hold up, but the mouth and teeth lose definition at follow distance. HIGH and LOW captured at 1 and 1.5.

FAL ROUND: monkey IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-monkey-v2.jpg) · [HIGH walk and chase](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-monkey-anim.jpg). Compressed the extra horizontal branch into the curl during bind, kept the existing socket and corrected hand weights. Fitted length 1.52 → 0.94. 6090 / 722 / 339 triangles against 7804 / 724 / 342. Asset validation passed. The loop is still angular, with some stretching along the back. The chase trace transitions to idle without a separate attack clip. No paid retry. The original animal painting has no monkey panel.

VIEWS READY: astra-live-police-officer

Both responder front requests completed. Raw meshes are archived. The police officer added $0.30 to reach $13.82, leaving at most 17 more full requests.

FAL ROUND: flamingo IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-flamingo-v2.jpg) · [Walk and chase](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-flamingo-anim.jpg). The first distant meshes lost both legs. Rebuilt with bake_lods.py --preserve-legs and the rigged knees and feet in the figure script. Filled black gaps in the feather bake. Final 4290 / 198 / 185 triangles against 4294 / 210 / 188. Validated both game zooms and tiers. Fine feather edges and the bill remain angular at LOW.

FAL ROUND: firefighter-alive IN GAME

[Station firefighter](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-firefighter-alive-v2.jpg) · [HIGH walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-firefighter-alive-anim.jpg). The civilian bake now preserves the UVs, samples the sRGB albedo through the existing registry, and carries the exposed face mask through the turn. Repainted 23 and raised the face under the brim. The uniform is warm gold, with the eyes still partly shaded at follow distance. Scene Lab tracked look-around, walk and run at both zooms, maximum foot slide 0.3 cm, zero console errors. Triangles 5994 / 824 / 369 versus 10490 / 1214 / 460. All three asset checks passed. Typecheck, 55 focused tests including turning, and three architecture checks passed. ESLint had zero errors and five warnings. No claim yet about campaign performance or shader builds.

FAL ROUND: police-officer IN GAME

[Officer comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-police-officer-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-police-officer-anim.jpg). Matched the navy uniform and replaced the blurred POLICE patch on front and back before reducing. 6000 / 827 / 366 triangles versus 10036 / 1164 / 440. Asset validation passed, zero console errors, maximum 0.2 cm foot slide at either HIGH zoom. The shoulder holds a pronounced angle in look-around and the cap shades the face.

VIEWS READY: astra-live-national-guard

Four separate views, front request $0.30, cumulative $14.12.

FAL ROUND: national-guard IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-national-guard-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-national-guard-anim.jpg). 5998 / 825 / 369 triangles versus 10544 / 1220 / 462. Asset validation passed. Both HIGH zooms recorded 0.2 cm maximum slide and zero console errors. Raised the gaze after the first capture. The helmet still shades the eyes in the final run frames.

VIEWS READY: astra-live-paramedic

Front $0.30, cumulative $14.42. Used the existing adult female skinned rig for the rigid paramedic. The passenger material also loads the fitted albedo when supplied.

FAL ROUND: paramedic IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-paramedic-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-paramedic-anim.jpg). 5994 / 811 / 358 triangles versus 10678 / 1238 / 468. Paramedic and Rosa asset validation, typecheck, 55 focused tests and three architecture checks passed. Maximum slide 0.3 cm, zero console errors. Fringe hides one eye. The backpack replaces the hand case in the reference.

VIEWS READY: astra-live-civilian-man-a astra-live-civilian-woman-a astra-live-civilian-man-b

Front generations $0.30 each, cumulative $14.72, $15.02, $15.32 respectively.

FAL ROUND: civilian-man-a IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-a-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-a-anim.jpg). 5996 / 827 / 350 versus 9094 / 1052 / 400. Asset validation passed. Refitted sleeves and narrowed shoulder silhouette. Stiff elbows in look-around, clean walk and run transitions. Maximum 0.2 cm slide at both HIGH zooms, zero console errors.

VIEWS READY: astra-live-civilian-woman-b

Front $0.30, cumulative $15.62.

FAL ROUND: civilian-woman-a IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-a-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-a-anim.jpg). 5992 / 792 / 363 versus 10694 / 1548 / 470. Asset validation passed. Removed the extra hat through the bun by skipping separate accessories on textured crowd bodies. Hem follows the stride but folds sharply in the run. Both HIGH zooms recorded 0.3 cm maximum slide and zero console errors.

FAL ROUND: civilian-man-b IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-b-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-b-anim.jpg). 6000 / 827 / 369 versus 9942 / 1150 / 436. Asset validation passed. Gold hoodie, beard and blue cap remain distinct at both tiers. Shoes are paler than the draft. Maximum slide 0.2 cm with no console errors on HIGH.

VIEWS READY: astra-live-civilian-elderly astra-live-civilian-kid

Front generations $0.30 each, cumulative $15.92 and $16.22. Revised plan after inspecting the original outfits. Marcus, Mia, Rosa and Mr Okafor share the civilian A, paramedic and elderly designs. Reuse those meshes with local clothing and complexion adjustments. Move their four paid slots to distinct designs for the clerk, second lab tech and two adult survivors.

FAL ROUND: civilian-woman-b IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-b-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-b-anim.jpg). 5998 / 816 / 365 versus 10078 / 1456 / 442. Asset validation passed. Refitted sleeves and reduced face tilt. Round frames and lanyard preserved, shoulders still wider than draft. Maximum slide 0.3 cm on HIGH with no console errors.

FAL ROUND: civilian-elderly IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-elderly-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-elderly-anim.jpg). 5996 / 823 / 368 versus 9732 / 1128 / 428. Asset validation passed. Cap and moustache are distinct. Vest diamonds are subdued and the cane is absent. Maximum slide 0.1 cm with no HIGH console errors.

VIEWS READY: astra-live-dale

Front $0.30, cumulative $16.52.

FAL ROUND: civilian-kid IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-kid-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-kid-anim.jpg). 6000 / 806 / 323 versus 8512 / 1234 / 374. Asset validation passed. Maximum slide 0.2 cm with no HIGH console errors. The pack extends further to one side than in the draft.

VIEWS READY: astra-live-sam

Front $0.30, cumulative $16.82.

FAL ROUND: dale.aftermath IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dale.aftermath-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dale.aftermath-anim.jpg). 6000 / 826 / 368 versus 9654 / 1118 / 424. Used the mechanic outfit reference with Dale’s existing identity and dressing. Asset validation passed. Maximum slide 0.2 cm with no HIGH console errors. Fringe obscures much of the face when leaning forward.

FAL ROUND: sam.aftermath IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-sam.aftermath-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-sam.aftermath-anim.jpg). 5996 / 827 / 368 versus 10096 / 1170 / 444. Hunter silhouette, retained Sam’s olive field colours and bound shin. Asset validation passed. Maximum slide 0.2 cm with no HIGH console errors. The knee dressing reads more clearly than the vest pockets.

VIEWS READY: astra-live-brother astra-live-lab-tech-a

Brother front $0.30 brought the ledger to $17.12. Lab technician A front submitted with the $19 cap.

FAL ROUND: brother IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-brother-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-brother-anim.jpg). 6000 / 828 / 369 versus 10014 / 1452 / 440. Scene Lab child rig, 0.1 cm reported slide and zero console errors. The red cap and backpack read clearly. His face is softer at 1.5. Campaign passenger poses still need checking.

Rebuilt eight dependent outfits after moving their original patterns into town.py. Positions, indices, weights and colours matched. The current exporter changed joint indices and added 64 bytes to the near skin. Kept the committed meshes pending a separate rig check.

VIEWS READY: astra-live-lab-guard

Lab technician A and guard front models downloaded. Each cost $0.30, cumulative $17.42 and $17.72. Lab sheets use style references because the paintings lack these specific uniforms.

FAL ROUND: lab-tech-a IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-tech-a-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-tech-a-anim.jpg). 6000 / 827 / 364 versus 9718 / 898 / 426. Asset validation passed. Maximum measured slide 0.3 cm with no HIGH console errors. The gloves and goggles read well. The coat bunches at the left shoulder.

Confirmed that all eight resident rebuilds have the same joint names for every nonzero weight. The extra groveBrows entry accounts for the index shift.

VIEWS READY: astra-live-depot-clerk astra-live-lab-tech-b

Clerk front $0.30 at $18.02 and technician B front $0.30 at $18.32. Both survivor outfits are loaded by the player wardrobe. Keep them unchanged and reserve those two slots for Mrs Alvarez and the pilot.

FAL ROUND: lab-guard IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-guard-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-guard-anim.jpg). 5998 / 828 / 368 versus 10710 / 1242 / 470. Refit sleeves to the narrower body and moved the belt outside the wrist region. Maximum slide 0.3 cm, zero HIGH console errors. The badge reads at both zooms. Some dark streaking remains beneath the right sleeve.

FAL ROUND: depot-clerk IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-depot-clerk-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-depot-clerk-anim.jpg). 5996 / 812 / 363 versus 10038 / 1452 / 440. Refit the neckline and shoulders. The red apron and striped sleeves read at follow distance. The chin remains partly obscured by the collar. Maximum slide 0.2 cm with no HIGH console errors.

VIEWS READY: astra-live-mrs-alvarez

Mrs Alvarez front submitted for $0.30. Cumulative $18.62 booked. Last affordable run $0.30.

FAL ROUND: lab-tech-b IN GAME

[Draft and WebGPU comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-tech-b-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-tech-b-anim.jpg). 5994 / 827 / 367 versus 10118 / 1172 / 444. Maximum slide 0.1 cm with zero HIGH console errors. Glove and scrubs colours stayed distinct. The blue mask under the chin loses definition at distance.

### Animal motion review

HIGH WebGPU, zoom 1 and 1.5. [Lion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lion-anim.jpg) and [lioness](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lioness-anim.jpg) showed 0.5 cm maximum slide. [Zebra](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-zebra-anim.jpg) and [gorilla](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-gorilla-anim.jpg) showed 0.2 cm and [elephant](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-elephant-anim.jpg) 0.1 cm. The [dog](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog-anim.jpg) transitions to dog-gallop and dog-lunge-bite with up to 2.1 cm slide. All six strips show the live walk and chase command. Some chase frames show windup or sprint only. These frontal crops make the eyes easy to compare but hide much of the rear gait. Monkey and flamingo strips are linked above.

VIEWS READY: astra-live-helicopter-pilot

FAL ROUND: dog.black IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog.black-v2.jpg) · [Shared gallop and bite](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog-anim.jpg). 5492 / 354 / 239 against 5492 / 354 / 240. Lifted the charcoal coat after the first capture lost the paw markings. Local dye on the base dog, $0.00. Scene Lab required allowRigid in the temporary scene for this coat alias. The skinned bakes were validated separately.

FAL ROUND: dog.cream IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog.cream-v2.jpg) · [Shared gallop and bite](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog-anim.jpg). 5492 / 354 / 239 against 5492 / 358 / 240. Light fur separates from the ground, though the bright side loses detail. Local dye on the base dog, $0.00. Scene Lab required allowRigid in the temporary scene for this coat alias. The skinned bakes were validated separately.

### Cast verification before the final paid slot

Strict fingerprint comparison returned **60/60 identical** against the unchanged branch fixture. L4, L8 and L10 hit the recorded tick limits for complete and retry, as did L9 retry. This verifies parity on the lane. Main has since re-recorded collision changes in 1082ab99 and has not been merged.

Typecheck passed. The focused render, skin and accessory suite passed 55 tests and architecture-fixtures passed 3. Focused ESLint reported 5 warnings and no errors. The passenger test now supplies an atlas alongside its scaled model. Its intentional 1.8× scale triggered the LOD fallback log. All shipped LOD1 and LOD2 body extents for atlas skins fit their manifest tolerance. The 84 retained WebGPU motion and tier logs contained no console errors.

QA build passed. Headless Chromium with one worker passed WebGL2 and WebGPU crowd gates. Maximum crowd attributes and varyings were 12 and 14 on each backend. WebGPU used at most five crowd buffers. L2 vehicle entry passed the in-frame shader warm-up check. This smoke test does not cover every cast transition.

### Budget stop

The pilot front request booked $0.30 at **$18.92 of $19**, leaving $0.08. No further paid requests. The 19 living requests cost $5.70 total, starting from $13.22. The player outfits and corgi are unchanged.

32 figures have in-game entries, including 17 living figures, five Alpha figures and eight animal bases plus two local dog coats. The following work remains.

- Finish rigging, binding and in-game motion comparisons for Mrs Alvarez and the helicopter pilot. No additional inference needed.
- Local living work includes marcus.aftermath, mia.aftermath, rosa.aftermath, mr-okafor.aftermath, civilian-adult-f and -m, civilian-elderly.aftermath, civilian-man-a and -b aftermath, civilian-woman-a and -b aftermath, companion, paramedic.aftermath, the bandaged, lying and sitting shelter survivors, survivor-group and its aftermath, bun-woman, cap-woman, Dale and Sam group looks. The current legacy builds remain in place.
- No new high models for hunter-ally, mechanic-ally or teen-ally. Check the existing Sam and Dale bases for reuse first. Both player survivor outfits remain excluded.
- Reuse the existing mesh for alpha, mega-alpha-ashen and mega-alpha-ember. No paid variants.
- 23 generated infected humans still require cleanup, rigging and game comparisons. They are common-worker, jogger, cashier, construction-worker, suburban-mom, delivery-driver, nurse, firefighter, riot-cop, hazmat, butcher, armored-football, baseball-cap, bathrobe-neighbor, bbq-dad, bloated, brute, college-student, crawler, screamer, skater, sprinter and teen-skater. Lift the riot uniform toward navy, repaint MEAT and 86, match the reference colours and isolate emission at the eyes.
- Confirm campaign-specific passenger poses and attack contact where Scene Lab only showed chase or windup. The last strict fingerprint run used this lane’s baseline, before main’s later collision updates.

Both final GLBs passed the header and declared-length checks, each with a mesh and two embedded image entries. Mrs Alvarez finished local colour matching and LOD baking. The pilot is at raw GLB and needs local downstream processing first. No campaign integration is claimed for either.

### Review corrections

Withdrew the infected monkey reconstruction. Its compressed tail and distorted torso failed visual review. Restored the pre-scan meshes, script, manifest and three crowd bakes. Asset validation passed. The previous monkey entry and sheets are historical only. The cumulative cap is now $30, with $18.92 booked. All player and corgi alternatives stay outside live selection.

### Dale aftermath colour correction
[Dale](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dale.aftermath-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dale.aftermath-anim.jpg)
The olive capped source was filed under Sam. Reused the capped body for Dale with model-space plaid, blue denim, white beard and red/white cap. Sam's assets are unchanged. The beard reads shorter than in the draft. Checked WebGPU HIGH/LOW at 1 and 1.5 and HIGH walking/running. Skin validation passed at 5996/827/368 triangles. No paid request.

### Building entrances
Raised the sectional garage door overhead. Turned the zoo booths and open leaves along X and lifted the braces. Added three grocery treads at 0.163, 0.327 and 0.490 m. The 15 asset checks including garage-detached and supermarket aliases passed. Tested triangle bounds in all three source LODs. Zero intersections in the central garage opening from 0.32 to 2.2 m and the zoo passage at |Z| < 1.105 from 0.02 to 2 m. Layouts and simulation data unchanged. Campaign camera review pending.

FAL ROUND: mrs-alvarez IN GAME
[Mrs Alvarez](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mrs-alvarez-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mrs-alvarez-anim.jpg)
Elderly resident rig, 6000/813/363 triangles. Skin validation passed. WebGPU Scene Lab HIGH and LOW at 1 and 1.5, HIGH motion at both zooms, no console errors and maximum measured slide 0.2 cm. Floral apron and glasses show through. Shoulders look broader than the input. Campaign escort and passenger checks pending.

FAL ROUND: helicopter-pilot IN GAME
[Pilot](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-helicopter-pilot-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-helicopter-pilot-anim.jpg)
Civilian male skeleton, 5998/823/367 triangles. Skin validation, changed-file ESLint and typecheck passed. WebGPU Scene Lab HIGH and LOW at 1 and 1.5, maximum measured HIGH slide 0.2 cm with no console errors. The helmet stripe and visor read clearly. No campaign pilot placement verified.

### Healthy zoo models
VIEWS READY: astra-live-lion
One left-profile TRELLIS.2 request for astra-live-lion completed and saved under from-left. $0.30 charged, $19.22 cumulative against $30. Local animal processing pending. No new request for an outfit or colour variant.
The two new living rigs passed 55 focused tests and three architecture checks. Removed their six unused rigid deployment files after confirming that the manifest points to the shared rigs.

FAL ROUND: amb.lion IN GAME
[Healthy lion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.lion-v2.jpg) · [Walk and fast walk](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.lion-anim.jpg)
The local bake was repeated with animal settings using the same download. 6000/675/230 triangles versus 6270/726/274 previously. Skin validation passed. Checked WebGPU HIGH/LOW at zoom 1 and 1.5. Healthy lions use the walk clip at both speeds. The mane and warm coat read clearly, with a rounder tail tuft than the reference. HIGH slide maxima 1.8 and 1.3 cm. No console errors.
Scene Lab now supplies the schedule required for healthy enclosure actors and routes walk and run commands to that schedule. Scheduled enclosure animals were previously also registered as turned humans. Excluded them from that duplicate render path. No campaign schedule changes.

### Firefighter facial expressions
[Revised face](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-firefighter-alive-v2.jpg) · [Walk to flight](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-firefighter-alive-anim.jpg)
Enlarged the head by 14% around the neck. Painted larger eyes, brows and a smile, plus a separate frightened face in the same atlas. Fear selects the second panel through the existing overlay without a second sampler, vertex stream or pose correction. The optional atlas doubles texture width for this figure. Only the firefighter opts in so far.
WebGPU HIGH/LOW game camera, HIGH motion at both zooms. Flight at frame 64, open mouth and raised hands visible, maximum slide 0.3 cm. No console errors. Skin 5994/824/369. Asset validation, changed-file ESLint, typecheck, 56 targeted tests and three architecture checks passed.

VIEWS READY: astra-live-lioness, astra-live-zebra
Each left profile completed once at $0.30. Lioness brought the cumulative spend to $19.52, zebra to $19.82. The zebra is in local processing.

FAL ROUND: amb.lioness IN GAME
[Lioness](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.lioness-v2.jpg) · [Walk and fast walk](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.lioness-anim.jpg)
The habitat draft shows only a male. Used the lioness views for shape. The in-game muzzle and eye markings look subtler than in those views. WebGPU HIGH/LOW at both zooms, HIGH gait slide 1.3 cm at both speeds sampled together, zero console errors. Validated 5190/550/184 against 5238/606/230.
The QA build through d710efd0 passed the WebGL and WebGPU crowd gates (12 attributes, 14 varyings, 5 WebGPU crowd buffers) and the shader warm-up smoke test. These checks predate the lioness.

FAL ROUND: amb.zebra IN GAME
[Zebra](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.zebra-v2.jpg) · [Walk and fast walk](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.zebra-anim.jpg)
Stripes remain clear through the gait. WebGPU HIGH/LOW at both zooms, HIGH slide 0.7 cm at both. No console errors. The 965-triangle LOD1 failed the byte limit. Reprojected the reduced skin with leg preservation. Final validation passed at 5998/749/239 against 7010/1016/308.

VIEWS READY: astra-live-elephant
Left-profile high model saved. One $0.30 request, $20.12 cumulative.

FAL ROUND: amb.elephant IN GAME

[Elephant comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.elephant-v2.jpg) · [Walk and fast walk](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.elephant-anim.jpg). The matched warm grey hide is much lighter than the raw bake. The trunk curls toward the camera during the stride and the tusks stay together. The eyes are smaller than in the draft. HIGH and LOW at both zooms, existing walk clip at both speeds. Validated 5992 / 732 / 226 triangles against 6748 / 978 / 296.

VIEWS READY: astra-live-gorilla. Corrected the rear reference to remove the tail. One left-view request at $0.30 brings the cumulative ledger to $20.42 of $30.

VIEWS READY: astra-live-flamingo. One front-view request at $0.30. Raw GLB downloaded, ledger $20.72 of $30.

FAL ROUND: amb.gorilla IN GAME

[Gorilla comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.gorilla-v2.jpg) · [Walk and fast walk](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.gorilla-anim.jpg). The silver saddle and individual arm swings read at both zooms. The face is in shadow beneath the brow. No tail or stretched knuckles in the sampled frames. HIGH and LOW validated at 5287 / 576 / 203 against 5354 / 620 / 234.

VIEWS READY: astra-live-monkey. Submitted once from the front with the tail behind the rump. Estimated $0.30. The infected monkey stays on its existing mesh.

VIEWS READY: astra-live-hound. One left-view hound and the front-view monkey both downloaded at $0.30 each. Cumulative ledger $21.32 of $30. Black and cream share the brown hound source.

FAL ROUND: amb.flamingo IN GAME

[Flamingo comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.flamingo-v2.jpg) · [Walk and fast walk](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.flamingo-anim.jpg). The healthy right ankle rests 49 cm above the ground. Replaced the scan legs with overlapping segments at the rig pivots after the first LOW capture exposed a detached knee. The revised knee stays connected, with 0.1 cm maximum measured slide. The lowest detail wings and bill remain angular. HIGH and LOW at both zooms. Validated 3468 / 338 / 169 against 4016 / 372 / 176.

FAL ROUND: amb.monkey IN GAME

[Healthy monkey](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.monkey-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.monkey-anim.jpg). Neither animal draft includes this species, so the first panel shows the initial fit. The front scan came back without a tail. Reused the continuous Blender tube sweep with shorter control points and softened the shoulder transition. The hands remain large on the existing knuckle rig. HIGH and LOW at both zooms, 0.1 cm maximum recorded slide. Validated 6430 / 818 / 269 against 6582 / 954 / 288. The rejected infected scan is still excluded.

FAL ROUND: hound-brown IN GAME

[hound-brown comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-brown-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-brown-anim.jpg). The reference is the infected retriever because the draft has no healthy retriever. The four healthy views and raw GLB show the common brown base. The pet renderer now loads the registered albedo with LOD0 on HIGH and LOD1 on LOW. This restores the ears and paws at an extra 3498 and 191 triangles per visible pet respectively versus the first scan test at LOD1 and LOD2. A local bake repair fills the dark patch at the tail tip. Scene Lab pet routine at both zooms, HIGH and LOW. The pet trace has no clip name, so the strip labels the scripted actions. Validated 3813 / 315 / 124 against 3882 / 360 / 170.

FAL ROUND: hound-black IN GAME

[hound-black comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-black-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-black-anim.jpg). The reference is the infected retriever because the draft has no healthy retriever. The four healthy views and raw GLB show the common brown base. Local charcoal dye retains the red collar and cream points. Checked for residual orange ridges with seed 1. Scene Lab pet routine at both zooms, HIGH and LOW. The pet trace has no clip name, so the strip labels the scripted actions. Validated 3813 / 315 / 124 against 3882 / 360 / 170.

FAL ROUND: hound-cream IN GAME

[hound-cream comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-cream-v2.jpg) · [Walk and run](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-cream-anim.jpg). The reference is the infected retriever because the draft has no healthy retriever. The four healthy views and raw GLB show the common brown base. Seed 3 shows the local cream coat. The highlights are bright in afternoon lighting while the muzzle and collar remain distinct. Scene Lab pet routine at both zooms, HIGH and LOW. The pet trace has no clip name, so the strip labels the scripted actions. Validated 3813 / 315 / 124 against 3882 / 360 / 170.

After the healthy zoo and hound changes, changed-file ESLint, typecheck, 56 targeted render, accessory and fear tests and 3 architecture fixture tests passed. The earlier strict simulation run matched 60/60. No new frame-rate measurement yet.

[Police officer](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-police-officer-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-police-officer-anim.jpg). The calm smile changes to wide eyes and an open mouth at the flee transition. The cap partly shades the eyes during the look back. Validated 6000 / 827 / 366 triangles. Maximum reported slide 1.6 cm.

[national-guard](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-national-guard-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-national-guard-anim.jpg). The helmet sits above the new eyes and the mouth opens during flight. Validated 5998 / 825 / 369 with 0.4 cm peak slide.

[paramedic](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-paramedic-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-paramedic-anim.jpg). The fringe still partly covers one eye. The open mouth and raised hands read through the flee turn. Validated 5994 / 811 / 358, 1.5 cm maximum recorded slide.

[civilian-man-a](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-a-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-a-anim.jpg). Both eyes clear the hair and the mouth opens during the flee turn. Validated 5996 / 827 / 350 with 0.2 cm peak slide.

[civilian-man-b](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-b-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-b-anim.jpg). The cap and beard stay in place during the panic turn. The beard reduces mouth contrast, but the wider eyes read clearly. Validated 6000 / 827 / 369 with 0.3 cm peak slide.

[civilian-woman-b](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-b-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-b-anim.jpg). Round frames stay aligned on both panels, with a clear open mouth on the run. Validated 5998 / 816 / 365 and 0.2 cm peak slide.

[civilian-woman-a](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-a-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-a-anim.jpg). Hair clears the widened eyes on the run. The mouth and raised hands read at both zooms. Validated 5992 / 792 / 363 with 1.5 cm maximum recorded slide.

[civilian-kid](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-kid-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-kid-anim.jpg). The backpack clears the hair during the turn, and the eyes and mouth widen when the child runs. Validated 6000 / 806 / 323 with 0.2 cm peak slide.

[civilian-elderly](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-elderly-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-elderly-anim.jpg). Kept the scanned outer rims after the first capture showed doubled glasses. The moustache sits above the open mouth in flight. Validated 5996 / 823 / 368 with 0.3 cm peak slide.

FAL ROUND: civilian-adult-m IN GAME

[civilian-adult-m](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-adult-m-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-adult-m-anim.jpg). Reused the teal polo scan. Verified the face changes on flee after fixing the missing panic panel flag. Validated 5996 / 827 / 350 against 9094 / 1052 / 400.

FAL ROUND: civilian-adult-f IN GAME

[civilian-adult-f](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-adult-f-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-adult-f-anim.jpg). The floral dress and hair retain the original pedestrian silhouette. Checked the visible change to the frightened face at both zooms. Validated 5992 / 792 / 363 against 10694 / 1548 / 470.

FAL ROUND: marcus.aftermath IN GAME

[marcus.aftermath](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-marcus.aftermath-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-marcus.aftermath-anim.jpg). Reused the polo scan with an upper left arm dressing and olive trousers. Compared against the base civilian design. Walk and flee show 0.2 cm peak slide. Validated 5996 / 827 / 350 against 9446 / 1084 / 414.

FAL ROUND: mia.aftermath IN GAME

[mia.aftermath](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mia.aftermath-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mia.aftermath-anim.jpg). Compared against the civilian dress reference. Forearm dressing blends into the cardigan, and the hand clears the skirt in the sampled frames. Validated 5992 / 792 / 363 against 11118 / 1610 / 488 with 0.3 cm peak slide.

FAL ROUND: mr-okafor.aftermath IN GAME

[mr-okafor.aftermath](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mr-okafor.aftermath-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mr-okafor.aftermath-anim.jpg). Reused the argyle scan with a warmer dark complexion and right arm dressing. Corrected the gap between cane handle and palm and checked floor contact. 46 render contract tests passed. Validated 5996 / 823 / 368 against 9868 / 1140 / 434.

FAL ROUND: rosa.aftermath IN GAME

[rosa.aftermath](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-rosa.aftermath-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-rosa.aftermath-anim.jpg). Reused the paramedic scan with red braces, white shirt and reflective trousers. Checked idle, walk and flee. 5994 / 811 / 358 against 10366 / 1196 / 456.

FAL ROUND: civilian-man-a.aftermath IN GAME

[civilian-man-a.aftermath](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-a.aftermath-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-a.aftermath-anim.jpg). Right sleeve dressing, calm and alarmed face in the same texture. Maximum slide measured 0.2 cm at both zooms. Reused civilian-man-a with no new inference. 5996 / 827 / 350 triangles against 9446 / 1084 / 414.

FAL ROUND: civilian-man-b.aftermath IN GAME

[civilian-man-b.aftermath](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-b.aftermath-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-b.aftermath-anim.jpg). Left sleeve dressing and fitted cap. Checked calm and alarmed poses with 0.2 cm maximum slide. Reused civilian-man-b with no new inference. 6000 / 827 / 369 triangles against 10294 / 1194 / 452.

FAL ROUND: civilian-woman-b.aftermath IN GAME

[civilian-woman-b.aftermath](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-b.aftermath-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-b.aftermath-anim.jpg). Checked glasses and wrapped left forearm through idle, walk and flee. Maximum slide 0.3 cm. Reused civilian-woman-b with no new inference. 5998 / 816 / 365 triangles against 10430 / 1502 / 458.

FAL ROUND: shelter-survivor.bandaged IN GAME

[shelter-survivor.bandaged](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.bandaged-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.bandaged-anim.jpg). Amber polo and right arm dressing visible in walk and flee. Maximum slide 0.2 cm. Reused civilian-man-a with no new inference. 5996 / 827 / 350 triangles against 9270 / 1072 / 406.

FAL ROUND: shelter-survivor.lying IN GAME

[shelter-survivor.lying](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.lying-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.lying-anim.jpg). Teal shirt and left wrap. Four occupied cots checked at two angles on both tiers. The fifth was folded for the current roster. Reused civilian-man-a with no new inference. 5996 / 827 / 350 triangles against 8686 / 1004 / 382.

FAL ROUND: shelter-survivor.sitting IN GAME

[shelter-survivor.sitting](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.sitting-v2.jpg) · [Walk and flee](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.sitting-anim.jpg). [L6 contact](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-contact.jpg) at tick 48 on HIGH and LOW. Five occupied seats and one empty bench. A divider obscured the second seat from one angle, checked contact from the reverse. All 60 targeted tests, 3 architecture tests and typecheck passed. Reused civilian-man-a with no new inference. 5996 / 827 / 350 triangles against 8630 / 998 / 378.

## Player and companion previews

VIEWS READY: astra-live-corgi, astra-live-courier, astra-live-courier-male

Three fal TRELLIS.2 submissions at $0.30 each. Corgi left $21.62, courier front $21.92, courier-male front $22.22. Verified the cumulative ledger under the $30 cap. Four separate references and raw GLBs retained in trellis-highs. The side references differ slightly in hand angle and pocket details.

**Scene Lab only** — set `candidate` to `corgi` for the [companion comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-corgi-v2.jpg), or `corgi-bark` for the warning clip in the [motion strip](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-corgi-anim.jpg). The bark fixture requests the animator clip directly. No warning event or AI change. The jaw is subtle, with most of the movement in the head lift. The teal pack patch is softer than the reference. No live switch.

Validated 6048 / 675 / 300 triangles against 8072 / 706 / 330. WebGPU HIGH at both zooms, 166 frames from idle through walk, trot and gallop. Maximum slide and sink 0 cm across 29 contacts after shortening support on the preview rig and keeping the knees bent. The initial 105-frame acceleration showed 25.3 cm on this rig and 24.7 cm on the live one. LOW checked at idle. Did not modify live paw timing.

**Scene Lab courier candidates**. Set `candidate` to `courier` and set the courier actor's `look.model` to `female` or `male`. Use `look.gearTier` from 0 to 4, or `look.carrying` set to `parcel` with an empty loadout. Campaign selections are unchanged.

[Heroine](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-courier-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-courier-anim.jpg). Validated 9324 / 1109 / 608 against 16284 / 1494 / 716. Lifted the fringe by tilting the face, painted the eyes and smile, and fitted the scan's palms to the existing finger chains. The ponytail is more angular on LOW.

[Hero](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-courier-male-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-courier-male-anim.jpg) · [Both couriers in gear tiers 1–4](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/candidate-gear.jpg) in female HIGH, female LOW, male HIGH, male LOW row order. Validated 9320 / 1104 / 613 against 15072 / 1694 / 660. The first 1.413 m mesh failed the loader height check. Refit to 1.502 m, lifted the mask and brought the plate forward to clear the jacket. LOW simplifies the mask and vest.

WebGPU HIGH 134 frames each at zooms 1 and 1.5, maximum recorded slide 0.1 cm on each. Idle → start → walk → run → bat combo. Parcel checked separately. Both LOW zooms checked at idle. The grip uses the existing fingers, with fewer distinct fingertips in the scan. These fixtures do not cover every weapon. Typecheck passed, 60 focused tests and three architecture checks passed. ESLint had five existing test-length warnings and no errors. Ledger $22.22.

FAL ROUND: monkey IN GAME

[Rejected scan and replacement](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-monkey-v2.jpg) · [Walk, sprint and grab](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-monkey-anim.jpg). The two monkey rigs have identical binds. Used the healthy scan with a separate infected bake, stained muzzle and shoulder, emissive eyes, and the continuous curled Blender tail. No paid retry. The comparison uses the rejected scan since the zoo draft has no monkey. The front camera foreshortens the curl, so the sheet shows the side. The grab fixture isolates the monkey and does not show the courier. Checked both HIGH and LOW at both zooms. Maximum recorded slide in the 174-frame HIGH side runs was 0.7 cm. Validated 6520 / 701 / 326 against 7804 / 724 / 342. Reproduce the infected reduction from the healthy matched LOD0 under astra-live-monkey/infected with targets 6000 / 564 / 184.

FAL ROUND: common-worker IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-common-worker-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-common-worker-anim.jpg). The runner fixture initially displayed a random turned resident. Used the sprinter lunge fixture with a named native model and checked the recorded identity at HIGH and LOW, both zooms. HIGH includes shamble, lurch, attack windup and death. The tie remains darker than the reference. Validated 5210 / 425 / 228 against 5210 / 468 / 228. Maximum recorded slide 0.4 cm.

FAL ROUND: jogger IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-jogger-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-jogger-anim.jpg). Refit both emissive eyes below the visor and checked the sprint and attack at both zooms. The largest drift is at frame 101 in the approach. No floor sink. Validated 5642 / 510 / 242 against 5648 / 524 / 248. Maximum recorded slide 3 cm.

FAL ROUND: construction-worker IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-construction-worker-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-construction-worker-anim.jpg). The fitted hard hat and vest now use the firefighter rig without losing the mesh identity in Scene Lab. The validator checks the mesh and donor. All 11 QA driver tests passed. Validated 5430 / 486 / 238 against 5438 / 494 / 238. Maximum recorded slide 0.3 cm.

[Entrance review](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/entrances.jpg). Scene Lab WebGPU HIGH on the top row, LOW below. Open garage, zoo gate looking straight down the walkable passage, three steps to the grocer. The first LOW capture exposed a stale static bake that still had the old bars. Rebuilt the gate cache, removed the two stale files and fixed the registry bootstrap for the static bake command. LOD1 uses the packed GLB because the bake exceeds the transfer threshold. No collision or layout edits.

FAL ROUND: cashier IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-cashier-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-cashier-anim.jpg). Red apron and hair silhouette hold across tiers. Shortening stance regressed worker contacts, so the shared gait stays unchanged. The lunge still slips briefly. Validated 5358 / 431 / 231 against 5372 / 486 / 236. Maximum recorded slide 6.1 cm.

FAL ROUND: suburban-mom IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-suburban-mom-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-suburban-mom-anim.jpg). Pink shirt, torn jeans and handbag read through the forward lean. The arm obscures part of the mouth at peak windup. Validated 5686 / 512 / 244 against 5696 / 528 / 250. Maximum recorded slide 0.5 cm.

FAL ROUND: delivery-driver IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-delivery-driver-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-delivery-driver-anim.jpg). Blue cap and pack stay distinct in motion. The brim shades the face, and the back logo is softer than the draft. Restored depth on LOD2 to prevent mesh fallback. Validated 5492 / 498 / 240 against 5492 / 498 / 240. Maximum recorded slide 0.4 cm.

FAL ROUND: nurse IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-nurse-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-nurse-anim.jpg). Re-centred the eyes on the offset head and pulled in the sleeve weights after the first capture. The cap cross is clear. The tilted idle still partly hides the far eye. Validated 6012 / 696 / 260 against 6012 / 696 / 264. Maximum recorded slide 2.6 cm.

FAL ROUND: firefighter IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-firefighter-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-firefighter-anim.jpg). Checked helmet 23 in an enlarged HIGH capture. Warm turnout fabric and bright stripes remain visible in both tiers. The rear tank is darker than the reference. Validated 6088 / 754 / 286 against 6522 / 756 / 286. Maximum recorded slide 0.6 cm.

FAL ROUND: hazmat IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hazmat-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hazmat-anim.jpg). Rotated the scan to face forward before binding. Both lenses stay lit through the strike and the hood stays yellow. The pack lacks the source label. Validated 6088 / 716 / 272 against 6218 / 720 / 272. Maximum recorded slide 0.7 cm.

FAL ROUND: riot-cop IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-riot-cop-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-riot-cop-anim.jpg). Lifted navy and grey armour and moved the emission off the mouth onto the eyes. Verified in enlarged HIGH capture. This isolated body comparison lacks the draft shield. Validated 6090 / 796 / 302 against 6884 / 798 / 302. Maximum recorded slide 0.7 cm.

FAL ROUND: butcher IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-butcher-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-butcher-anim.jpg). The first mask cut out lettering where the cap curves behind the spine plane. Adjusted its depth and confirmed MEAT on the red and white cap in the final game crop. Wide attack nearly fills the frame. Validated 6088 / 566 / 268 against 6134 / 568 / 268. Maximum recorded slide 0.3 cm.

FAL ROUND: armored-football IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-armored-football-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-armored-football-anim.jpg). Repainted front and rear 86. Added a HIGH rear capture to the comparison. The darker cloth patch above the digits masks the old marking. In idle the helmet partly obscures the front number. Validated 6072 / 750 / 290 against 6630 / 768 / 290. Maximum recorded slide 0.1 cm.

FAL ROUND: baseball-cap IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-baseball-cap-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-baseball-cap-anim.jpg). Corrected the initial glow on the visor and checked both eyes under the brim. The reconstructed uniform is lighter than the painted trousers. Validated 5158 / 456 / 226 against 5158 / 456 / 226. Maximum recorded slide 0.4 cm.

FAL ROUND: bathrobe-neighbor IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bathrobe-neighbor-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bathrobe-neighbor-anim.jpg). Adjusted spine and elbow landmarks after pinching in the loose sleeves. The waist tie and slippers read in motion. The shoulder folds remain angular. Validated 5482 / 502 / 240 against 5484 / 504 / 240. Maximum recorded slide 1.1 cm.

FAL ROUND: bbq-dad IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bbq-dad-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bbq-dad-anim.jpg). Painted GRILL across the apron and verified the text on HIGH. The apron obscures the top of the shorts. Feet stay spread in the attack. Validated 5478 / 502 / 240 against 5484 / 508 / 240. Maximum recorded slide 0.5 cm.

FAL ROUND: bloated IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bloated-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bloated-anim.jpg). Both eyes and the abdominal wound read through the windup. The raised shoulder and close arm partly hide the wound during the approach. The orange area is the game telegraph. Validated 5978 / 545 / 280 against 6412 / 742 / 282. Maximum recorded slide 2.5 cm.

FAL ROUND: brute IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-brute-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-brute-anim.jpg). Checked the eyes in close crop after the vest attracted the first fit. Captured the native early windup and charge separately. The head sits lower between the shoulders than in the draft. Validated 6068 / 692 / 266 against 6196 / 718 / 272. Maximum recorded slide 0.3 cm.

FAL ROUND: college-student IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-college-student-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-college-student-anim.jpg). Repositioned glow from the red ribbons to the eyes under the fringe. Pigtails and plaid read on both tiers. A brief sprint contact still slips. Validated 5952 / 506 / 256 against 5954 / 552 / 260. Maximum recorded slide 3.4 cm.

FAL ROUND: crawler IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-crawler-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-crawler-anim.jpg). Compared side-on with the draft using a lateral approach. Arms reach alternately, with some compression at the rear under the existing short rig. The attack uses the crawl clip with the game attack overlay. The low pose spans the sheet horizontally. Validated 4312 / 202 / 186 against 4336 / 228 / 190. Maximum recorded slide 0.7 cm.

FAL ROUND: screamer IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-screamer-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-screamer-anim.jpg). Moved the lights off the red collar. The scream precedes the approach in the fixture. The purple waves cross the face for part of the scream. The hoodie is closer to coral than pink in this light. Validated 6002 / 554 / 260 against 6004 / 556 / 264. Maximum recorded slide 2.8 cm.

FAL ROUND: skater IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-skater-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-skater-anim.jpg). The cap faces forward on the supplied turnarounds and the scan, unlike the backward cap in the draft. Checked the sleeve and glove silhouette in the sprint. Brief sliding at top speed. Validated 5248 / 470 / 230 against 5248 / 470 / 230. Maximum recorded slide 3 cm.

FAL ROUND: sprinter IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-sprinter-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-sprinter-anim.jpg). Corrected the raw quarter turn. Eyes sit under the brim, and the red shoes are visible in the sprint. The shorts bunch higher under the existing hip pose than in the source. Validated 5123 / 329 / 222 against 5126 / 454 / 224. Maximum recorded slide 3 cm.

FAL ROUND: teen-skater IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-teen-skater-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-teen-skater-anim.jpg). Backward cap, open mouth and contrast hood stay distinct. The coat shoulders end in a sharper point than the reference and the sprint has a brief slide. Validated 5750 / 526 / 248 against 5752 / 530 / 252. Maximum recorded slide 3 cm.

FAL ROUND: alpha IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-anim.jpg). Local Mega Alpha texture variant at zero fal cost. Brightened the vest and corrected the sleeve boundary below the fist so the hand no longer pulls the knee. Recorded shamble, roar, stagger and fall. Validated 6078 / 670 / 269 against 7492 / 868 / 328. Maximum recorded slide 0.5 cm.

FAL ROUND: mega-alpha-ashen IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-ashen-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-ashen-anim.jpg). Local Mega Alpha variant with ash-coloured hair, trousers and boots. Limited the fabric mask after the first capture picked up the fists. Both tiers use the same corrected knee weights. Boot edges retain some red. Validated 6078 / 670 / 269 against 7246 / 840 / 318. Maximum recorded slide 0.5 cm.

FAL ROUND: mega-alpha-ember IN GAME

[Comparison](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-ember-v2.jpg) · [Motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-ember-anim.jpg). Local red vest and boot dye on the same scan. Both HIGH traces show the approach, windup and fall. The shoulder briefly blocks the face during the turn. Validated 6078 / 670 / 269 against 7246 / 840 / 318. Maximum recorded slide 0.5 cm.

Rechecked [Mega Alpha](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-v2.jpg) and [motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-anim.jpg) after the variant review. Extended the sleeve boundary below the hands on the base as well. The knee no longer follows the fist. Both eyes are visible. All three LODs pass and both HIGH traces retain 0.5 cm maximum slip.

Moved both lights up to the centres of the [mask lenses](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hazmat-v2.jpg) and captured the [approach and windup](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hazmat-anim.jpg) again. The earlier capture had a second pair of red marks below the lenses.

Adjusted the [delivery driver](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-delivery-driver-v2.jpg) eyes for the offset head bind, then repeated the [movement capture](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-delivery-driver-anim.jpg). Both are visible in HIGH under the cap, though the brim shadows the far eye.

[Separate dog.black motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog.black-anim.jpg). Captured and inspected the actual coat in the native dog gallop and bite on HIGH at both zooms. The trace reports 2.1 cm maximum slip. The two coat colours are visually distinct despite the alias lacking an appearance field in the trace.

[Separate dog.cream motion](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog.cream-anim.jpg). Captured and inspected the actual coat in the native dog gallop and bite on HIGH at both zooms. The trace reports 2.1 cm maximum slip. The two coat colours are visually distinct despite the alias lacking an appearance field in the trace.

Corrected the [worker](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-common-worker-v2.jpg) profile depth by 10% and checked the [new strip](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-common-worker-anim.jpg). The three repaired death poses now settle at 0.662, 0.661 and 0.652 m. Largest final edge stretch is 1.36 times bind length. No tolerance changes.

### Reduced street outfit regression

The six alternate meshes now tag the front jaw triangle at each authored mouth height on the continuous scan. Rebuilt and validated construction-worker, baseball-cap, college-student, skater, sprinter and teen-skater. Their texture maps and triangle counts are unchanged. Both original assertions for jaw and eye roles pass on LOD1 and LOD2. All 71 targeted tests and three architecture checks passed.

## FAL review index

The first three figures are opt-in previews only. The live couriers, their field outfits and the corgi still use the original assets. [Gear tiers](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/candidate-gear.jpg) show the two candidates in HIGH and LOW. [Entrance review](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/entrances.jpg) covers the raised garage door, aligned zoo passage and greengrocer steps.

### Scene Lab previews only

| Figure | Comparison | Motion |
| --- | --- | --- |
| courier | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-courier-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-courier-anim.jpg) |
| courier-male | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-courier-male-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-courier-male-anim.jpg) |
| corgi | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-corgi-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-corgi-anim.jpg) |

### Responders and story cast

| Figure | Comparison | Motion |
| --- | --- | --- |
| firefighter-alive | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-firefighter-alive-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-firefighter-alive-anim.jpg) |
| police-officer | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-police-officer-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-police-officer-anim.jpg) |
| national-guard | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-national-guard-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-national-guard-anim.jpg) |
| paramedic | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-paramedic-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-paramedic-anim.jpg) |
| dale.aftermath | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dale.aftermath-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dale.aftermath-anim.jpg) |
| sam.aftermath | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-sam.aftermath-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-sam.aftermath-anim.jpg) |
| brother | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-brother-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-brother-anim.jpg) |
| lab-tech-a | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-tech-a-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-tech-a-anim.jpg) |
| lab-tech-b | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-tech-b-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-tech-b-anim.jpg) |
| lab-guard | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-guard-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lab-guard-anim.jpg) |
| depot-clerk | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-depot-clerk-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-depot-clerk-anim.jpg) |
| mrs-alvarez | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mrs-alvarez-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mrs-alvarez-anim.jpg) |
| helicopter-pilot | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-helicopter-pilot-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-helicopter-pilot-anim.jpg) |
| marcus.aftermath | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-marcus.aftermath-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-marcus.aftermath-anim.jpg) |
| mia.aftermath | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mia.aftermath-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mia.aftermath-anim.jpg) |
| mr-okafor.aftermath | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mr-okafor.aftermath-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mr-okafor.aftermath-anim.jpg) |
| rosa.aftermath | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-rosa.aftermath-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-rosa.aftermath-anim.jpg) |

### Pedestrians and shelter

| Figure | Comparison | Motion |
| --- | --- | --- |
| civilian-man-a | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-a-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-a-anim.jpg) |
| civilian-man-b | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-b-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-b-anim.jpg) |
| civilian-woman-a | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-a-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-a-anim.jpg) |
| civilian-woman-b | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-b-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-b-anim.jpg) |
| civilian-elderly | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-elderly-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-elderly-anim.jpg) |
| civilian-kid | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-kid-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-kid-anim.jpg) |
| civilian-adult-f | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-adult-f-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-adult-f-anim.jpg) |
| civilian-adult-m | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-adult-m-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-adult-m-anim.jpg) |
| civilian-man-a.aftermath | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-a.aftermath-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-a.aftermath-anim.jpg) |
| civilian-man-b.aftermath | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-b.aftermath-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-man-b.aftermath-anim.jpg) |
| civilian-woman-b.aftermath | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-b.aftermath-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-civilian-woman-b.aftermath-anim.jpg) |
| shelter-survivor.sitting | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.sitting-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.sitting-anim.jpg) |
| shelter-survivor.lying | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.lying-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.lying-anim.jpg) |
| shelter-survivor.bandaged | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.bandaged-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-shelter-survivor.bandaged-anim.jpg) |

### Healthy animals

| Figure | Comparison | Motion |
| --- | --- | --- |
| amb.lion | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.lion-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.lion-anim.jpg) |
| amb.lioness | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.lioness-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.lioness-anim.jpg) |
| amb.zebra | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.zebra-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.zebra-anim.jpg) |
| amb.elephant | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.elephant-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.elephant-anim.jpg) |
| amb.gorilla | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.gorilla-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.gorilla-anim.jpg) |
| amb.monkey | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.monkey-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.monkey-anim.jpg) |
| amb.flamingo | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.flamingo-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-amb.flamingo-anim.jpg) |
| hound-brown | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-brown-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-brown-anim.jpg) |
| hound-cream | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-cream-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-cream-anim.jpg) |
| hound-black | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-black-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hound-black-anim.jpg) |

### Alphas

| Figure | Comparison | Motion |
| --- | --- | --- |
| alpha-hoodie | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-hoodie-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-hoodie-anim.jpg) |
| alpha-worker | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-worker-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-worker-anim.jpg) |
| alpha-fire | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-fire-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-fire-anim.jpg) |
| alpha-suit | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-suit-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-suit-anim.jpg) |
| alpha | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-alpha-anim.jpg) |
| mega-alpha | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-anim.jpg) |
| mega-alpha-ashen | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-ashen-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-ashen-anim.jpg) |
| mega-alpha-ember | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-ember-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-mega-alpha-ember-anim.jpg) |

### Infected animals

| Figure | Comparison | Motion |
| --- | --- | --- |
| lion | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lion-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lion-anim.jpg) |
| lioness | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lioness-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-lioness-anim.jpg) |
| zebra | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-zebra-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-zebra-anim.jpg) |
| elephant | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-elephant-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-elephant-anim.jpg) |
| gorilla | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-gorilla-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-gorilla-anim.jpg) |
| monkey | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-monkey-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-monkey-anim.jpg) |
| flamingo | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-flamingo-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-flamingo-anim.jpg) |
| dog | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog-anim.jpg) |
| dog.black | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog.black-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog.black-anim.jpg) |
| dog.cream | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog.cream-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-dog.cream-anim.jpg) |

### Street infected

| Figure | Comparison | Motion |
| --- | --- | --- |
| common-worker | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-common-worker-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-common-worker-anim.jpg) |
| jogger | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-jogger-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-jogger-anim.jpg) |
| construction-worker | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-construction-worker-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-construction-worker-anim.jpg) |
| cashier | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-cashier-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-cashier-anim.jpg) |
| delivery-driver | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-delivery-driver-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-delivery-driver-anim.jpg) |
| suburban-mom | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-suburban-mom-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-suburban-mom-anim.jpg) |
| bbq-dad | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bbq-dad-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bbq-dad-anim.jpg) |
| baseball-cap | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-baseball-cap-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-baseball-cap-anim.jpg) |
| bathrobe-neighbor | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bathrobe-neighbor-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bathrobe-neighbor-anim.jpg) |
| teen-skater | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-teen-skater-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-teen-skater-anim.jpg) |
| skater | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-skater-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-skater-anim.jpg) |
| college-student | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-college-student-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-college-student-anim.jpg) |
| crawler | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-crawler-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-crawler-anim.jpg) |

### Other infected

| Figure | Comparison | Motion |
| --- | --- | --- |
| firefighter | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-firefighter-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-firefighter-anim.jpg) |
| nurse | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-nurse-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-nurse-anim.jpg) |
| riot-cop | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-riot-cop-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-riot-cop-anim.jpg) |
| hazmat | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hazmat-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-hazmat-anim.jpg) |
| butcher | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-butcher-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-butcher-anim.jpg) |
| armored-football | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-armored-football-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-armored-football-anim.jpg) |
| brute | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-brute-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-brute-anim.jpg) |
| bloated | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bloated-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-bloated-anim.jpg) |
| screamer | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-screamer-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-screamer-anim.jpg) |
| sprinter | [Draft and game](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-sprinter-v2.jpg) | [Frames](../../../../minorincident-evidence/astra-l1c/62022ffb/docs/reports/astra-l1c/fal-sprinter-anim.jpg) |

### Scope and checks

All 82 in-game figures and three Scene Lab candidates have matching comparison and motion sheets. All 170 JPEGs are tracked, at least 1,600 pixels wide and under 300 KB each. The low crawler is framed horizontally. The infected animal draft has no monkey, so the monkey comparison shows the rejected long-tail scan beside the replacement. The older shared bite links are superseded by the separate dog strips above.

The 85 albedo entries all resolve on disk. The only other skinned entries are the six existing player and corgi skins, including the field outfits. The provisional hunter, mechanic and teen ally names did not resolve to separate skins in the current catalogue.

Checked 75 completed fal requests, $22.22 total against the $30 cumulative cap. This includes earlier raw generations for the base Alpha, both Mega variants and both dog colours. The final variants use the shared base models and local colour edits. No further paid retries were necessary.

Typecheck passed. ESLint on all changed TypeScript and MJS files reported six function-length warnings in tests, zero errors. All 71 targeted tests and all three architecture checks passed on one worker. The QA build passed with a chunk-size warning. WebGL2 and WebGPU crowd checks passed, with 12 attributes and 10 varyings at most and five WebGPU crowd buffers. The vehicle-entry shader warm-up smoke test passed. That fixture does not exercise every character transition.

Remaining visual limits include a 6.1 cm peak slide on the cashier's lunge approach, smaller sprint slips and the compressed rear of the crawler. Shortening shared stance regressed worker contacts and was reverted. Hounds use a closer LOD in each tier, adding up to 3,498 triangles per HIGH hound and 191 per LOW hound compared with the first scan preview. No full performance sweep was run for this round. See the candidate notes above for the checked actions and gear.

Strict full fingerprint comparison matched the committed branch baseline in all 60 cases. No baseline edits.

### GAMEPLAY FOR ORCHESTRATOR

Both tiers reached tick 14,400 in L4, L8 and L10 on the complete and retry fixtures, plus L5 and L9 on retry. Those traces match the baseline exactly. The fingerprint summary does not report end positions. No gameplay changes were made.

FAL ROUND DONE
