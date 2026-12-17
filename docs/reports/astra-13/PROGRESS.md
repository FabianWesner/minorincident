# Kessler’s cellar across the overnight transition

[Compare the barred door in L4 with the L5 opening](cellar.jpg). Each row uses the same camera pose in both levels. HIGH and LOW each show zoom 1 and 1.5.

Both levels already place the same basement model, stairs and door. The two dressing passes built different workbenches, broken floorboards and lights. Both now use ShopFloor at the cellar anchor, with the same materials, stock, hardware sign, pendant, work light, colour grade and cutaway distance. The jars stand clear of the bulb and stay visible when the nearer stair panels fade.

The seed 1 L4 bot reached the barred door at tick 8811. At tick 8851 the courier stands by the brace with the corgi on the rug. At L5 tick 31 they have moved toward the bench. No other survivors occupy the room in these scenes. The stair and near wall cut away around the courier, so their visible outlines change as she moves. The morning objective and supplies follow the mission state.

The room placement and all six cellar collision boxes match. No simulation, layout, camera controls or plaza changes.

Verified in headless WebGL2 on Metal, with the active renderer tier recorded for each shot. Typecheck, changed-file ESLint, 48 render tests and all 13 architecture and fixture files passed in single-worker groups. The shared cellar mask now owns the 3.8 m fade distance.

## Shelter and first-person arms
Mia's scanned palms were already flexed forward before the cower clip bent her arms. Aligned the forearms on each prepared civilian copy with the bind wrist, easing the correction through the elbow. [Eye-height check](elbows.jpg) at 1.3 m. Tested gesture, cower, give, carry, flee and walk on the 11 shelter looks in the live mission with scripted clips, HIGH and LOW.

The cropped player sleeve exposed the inside of the mesh. Guns now have closed profiled forearms, textured vertex colours and curved fingers in weapon space, accounting for camera clearance. Each weapon JPEG compares the original main HIGH grip to both couriers at both tiers. Captured at the live Lakeshore start with forced rack slots for weapons outside the regular loadout. The [handgun](handgun.jpg) and [army MG](army-mg.jpg) sheets include batch 241 QA frames. The release ranged path matches main in source. I did not run a fresh production session. A second failure at wall contact could hide the gun and hand but leave the cuff. The first-person depth slice now preserves the grip against nearby walls without lifting the dog or adding a silhouette.

## Street scatter
[Exit, kerb, street and luggage](street.jpg). The rectangular atlas sheared programmes and masonry. Use separately yawed square instances with height samples, reject edges and overlapping sheets, including suitcase contents. The same scatter handles the other printed street atlas in the checkpoint district. No changes to collision.

## Lakeshore blackout

[Emergency and flashlight comparisons](blackout.jpg) include the start, survivor area, tunnel, infected eyes with the flashlight off and tile at contact. Emergency pools, guide strips and battery lanterns carry the route. Dust brightens inside the beam. The audio layer schedules distant vocals and a filtered tick for drips. Visual QA used muted headless Metal WebGL2.

The new session starts with metro-main off and metro-emergency on. The second breach only announces a mains failure if an older session still had power. The existing headlamp moves from (1.5, −2) to (5, −0.65) on the opening line of travel. Walk forward to collect it. The beam turns on at pickup. F uses the secondary interact alias in eye view, E still interacts, and custom F mappings retain their action. The switch is checkpointed with mission state. The replay codec records the single press in the existing action bitset.

Checked on the branch camera and with the later 6b59a192b eye-height changes temporarily applied for integration QA. The after frames and 7.6 s clip use the latter. The clip cuts from the live pickup and switch to a staged tunnel encounter. This branch contains no camera-height edit. Keep the newer height on integration.

Typecheck and changed-file ESLint clean. 109 architecture tests and 72 focused tests passed. L6 empty, complete and retry were simulated independently for both tiers. All six full digests reproduced and the tiers match. Complete and retry both end at tick 11040. The old shared fixture differs at tick 1 for empty and first sample 120 for both bot cases. Left the batch baseline for the integration run. Clip and independent hashes are in the local evidence archive under `astra13.d5bBzP/blackout.mp4` and `astra13.d5bBzP/independent.json`.

## Green infected in the street and zoo

[Running mission comparisons](infected.jpg). The first three rows isolate the production shading options on the same local build, camera and seed. The last four rows include a native riot officer in the flashlight beam and a native jogger next to civilian-bodied runners.

Spawning runners through the infected system in active missions produced `bornInfected` records. The outbreak system dresses them before the first draw. Those records use the civilian batch even on a level with a restricted infected cast. L8 uses the zoo-night preset. With the production masks restored, eye glow also drove the night threat clamp and grading across the body. The atlas was bound throughout. Bullet damage downed the woman on the left with recovery enabled, keeping the live overlay. Explosive damage permanently killed the man on the right, clearing eye glow and restoring full colour. Neither result required hit flash. These are scripted damage events in the running mission, not a replay of the PO session.

The shared civilian fix from 72619fdc6 already reaches these spawns on main. Keep it together with this change. Both crowd paths now resolve their albedo from the same costume and UV layout. Native fitted bodies also skip the extra legacy eye mask since their base already subtracts the iris. The render contract traces the base colour to the actual atlas sampler and rejects the legacy masks across the campaign. It covers 41 native looks and 31 resident looks, with file checks for all three LODs in both tiers. No simulation or cast changes for this issue.

Verified in running L6, L7 and L8 missions on Metal WebGL2 and WebGPU at HIGH and LOW. Typecheck, changed-file ESLint, 55 focused tests and 109 architecture tests passed. Repeated the second architecture group after transient disk exhaustion prevented fixture creation.

### Why L10 looked different on 0dacdd823

[Lighting control in the L10 and L8 openings](night-control.jpg). The production source has two independent differences.

| Mission | Lighting | Spawned runners | Crowd settings |
| --- | --- | --- | --- |
| L6 | subway, nightThreat 1 | Outbreak assigns resident bodies | castOnly, infectedOnlyCast, hero tiers |
| L7 | city-night, 1 | Outbreak assigns resident bodies | castOnly, infectedOnlyCast, regular infected, full loading tiers |
| L8 | zoo-night, 1 | Outbreak assigns resident bodies | castOnly, intermediate Alpha sharing |
| L10 | night-run with a position-dependent override, initially 0 | Native infected bodies | castOnly, infectedOnlyCast, regular infected, full loading tiers, shared human surface |

L10 blends from golden afternoon toward dusk. Its lighting controller sets nightThreat to the fraction of travel from x 547 to 4002, reaching 1 at the end or on dispersal. The native fitted material already omitted the threat mask on production. The three seed 1 test spawns in the hangar were a jogger, bathrobe neighbour and delivery driver with no resident appearance record. The zoo spawns all had bornInfected records. Both levels use the shared HIGH mid and LOW low texture policy.

The control runs used headless WebGL2 HIGH on the local branch with and without the production civilian mask arguments. The right column forces only nightThreat for the next two ticks. The fog, colour grade, camera, textures, LOD policy and cast settings stay under mission control. Turning that uniform off restored L8 shading with the legacy masks. Turning it on left native L10 textures intact. The corrected civilian material preserves detail at both values. No additional level override is needed.
