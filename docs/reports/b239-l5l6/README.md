# b239-l5l6 — L5 metro overlap and L6 passive G-13 after the 12-16 merges

## L5 skilled seed 1 `mission-failed` (collision invariant, corgi #2 vs survivor #14, tick 12821)
- Bisect (L5 low seed 1 native probe, first-parent merges since 43055ef6a): complete at b82c5c9cb, b04495f75, 043982007, e95f7809c; fails from b6efc97b4 (l8-sim-perf).
- Split of l8-sim-perf at HEAD: without the corpse-detour hold → complete; without the sweep bucket filter → still fails. The hold fired once (follower #12 at (46.4, 40.9), tick 10185) and shifted the later crowd timing.
- Cause (trace): the corgi wedged on the metro stairs had `letPass` = #14 (until 12850); #14 walked through the dog's body (exempt). At tick 12821 `contactGoal` replaced the pass with #15 while #14 was still 0.19 m inside the spine → invariant failure.
- Fix (`src/levels/L5/contactObservation.ts`): the pass moves on only once the current passer is clear of the dog (radii + 0.4 m half spine) or its 120 ticks expire.

## L6 G-13 SLOW_FOLLOWER:8 (passive retreat)
- Follower 8 walked on its column slot (gap ≈ 1 m) at the column pace 2.2 m/s. The window's group median (3.7) came from #3 and #26 catching up at the 5.2 m/s cap. #26, a sheltered survivor, had fled 40 m down the tunnel in phase `first`, chased by the wave-1 armored front whose shared target lock moved 1→28→8→16→18→26 (held flight = repeated 4 m legs away, no leash). At 30ace43c7^1 #8 was already at 44 % of the window median but had 9 samples (< 10).
- Fix (`src/sim/npc/threatReaction.ts`, shared): a held person's flight stays within `leashM` 10 m of its held spot; past it the next leg runs across the threat's line toward that spot, else it turns to face the threat (cornered rule). "Zombies attack survivors too" is unchanged: the chaser still targets and reaches the survivor.

## Browser QA needed
- L6, phase `first` (≈ tick 2100–3250), HIGH then LOW, zoom 1 and 0.5: sheltered survivors flee a chasing infected only a few metres from the shelter and do not jitter visibly at the leash edge (sideways legs).
- L5 metro stairs (≈ tick 12700–12850, skilled route), HIGH, zoom 1.5: survivors pass the wedged corgi one at a time, no body visibly inside the dog.
