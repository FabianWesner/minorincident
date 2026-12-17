# Kessler’s cellar across the overnight transition

[Compare the barred door in L4 with the L5 opening](cellar.jpg). Each row uses the same camera pose in both levels. HIGH and LOW each show zoom 1 and 1.5.

Both levels already place the same basement model, stairs and door. The two dressing passes built different workbenches, broken floorboards and lights. Both now use ShopFloor at the cellar anchor, with the same materials, stock, hardware sign, pendant, work light, colour grade and cutaway distance. The jars stand clear of the bulb and stay visible when the nearer stair panels fade.

The seed 1 L4 bot reached the barred door at tick 8811. At tick 8851 the courier stands by the brace with the corgi on the rug. At L5 tick 31 they have moved toward the bench. No other survivors occupy the room in these scenes. The stair and near wall cut away around the courier, so their visible outlines change as she moves. The morning objective and supplies follow the mission state.

The room placement and all six cellar collision boxes match. No simulation, layout, camera controls or plaza changes.

Verified in headless WebGL2 on Metal, with the active renderer tier recorded for each shot. Typecheck, changed-file ESLint, 48 render tests and all 13 architecture and fixture files passed in single-worker groups. The shared cellar mask now owns the 3.8 m fade distance.

## Shelter and first-person arms
Mia's scanned palms were already flexed forward before the cower clip bent her arms. Aligned the forearms on each prepared civilian copy with the bind wrist, easing the correction through the elbow. [Eye-height check](elbows.jpg) at 1.3 m. Tested gesture, cower, give, carry, flee and walk on the 11 shelter looks in the live mission with scripted clips, HIGH and LOW.

The cropped player sleeve exposed the inside of the mesh. Guns now have closed profiled forearms, textured vertex colours and curved fingers in weapon space, accounting for camera clearance. Each weapon JPEG compares the original main HIGH grip to both couriers at both tiers. Captured at the live Lakeshore start with forced rack slots for weapons outside the regular loadout. The release ranged path matches main in source. No direct production capture.

## Street scatter
[Exit, kerb, street and luggage](street.jpg). The rectangular atlas sheared programmes and masonry. Use separately yawed square instances with height samples, reject edges and overlapping sheets, including suitcase contents. The same scatter handles the other printed street atlas in the checkpoint district. No changes to collision.
