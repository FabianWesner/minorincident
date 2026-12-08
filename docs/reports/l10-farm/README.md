# L10 farmstead: frozen encounters and stall investigation

Status: farm candidate committed as WIP `0fe6e96c`; approved bot repair committed separately as `81568d95`; controller-size cleanup `f7201a80`. The two pursuit repairs described below are verified in an isolated checkout and await scope approval. The five-seed “after” receipt contains canonical runLevel validation of that provisional state: all five complete, zero collision failures. The lane has not installed those pursuit repairs.

The final canonical check of the committed lane itself completes seeds 1, 2, 3, 5 with zero deaths; seed 4 reaches credits with zero deaths but fails the collision invariant at 535.17 s. Its gameplay times are 1165.22/1196.40/1178.48/1134.05/1121.33 seconds. The isolated repair below passes 5/5 with zero collision failures. Both results are preserved separately in the receipt; the provisional repair is not presented as an installed lane result.

The PO directed this lane to stop encounter tuning and retain the candidate with gaps below 20 seconds and at least 17 attacks. Visibility remains below the original target and was explicitly declared nonblocking for this lane. No infected or weapon stats, authored route points, story weapon finds, checkpoints, Mega sighting triggers, or assets were changed. No browser or fingerprint checks ran.

## Authored groups

27 additional infected, in eight once-only groups. Standard archetypes retain their shared stats. New arrivals use the ordinary camera-safe admission check and additionally remain clear of paved lanes, including bends and end caps. Two industrial groups retain a lateral approach. Unseen hunters already passed by the courier retire from the farm budget; their slots stay consumed. New farm groups stop admitting after x1860.

| Place / station | Kind and number |
| --- | --- |
| Farm yard (748, −35) | 1 runner, 1 sprinter, 1 dog |
| Broken paddock (1090, −39) | 1 screamer, 1 runner, 1 firefighter, 1 dog |
| Orchard fence (1135, 63) | 1 crawler, 2 runners |
| Service yard (1355, −24) | 2 runners, 1 sprinter; side approach |
| Workshop yard (1535, −28) | 1 firefighter, 2 runners, 1 sprinter |
| Broken fence (1625, 43) | 1 screamer, 2 runners; side approach |
| Field edge (1740, 128) | 2 runners, 1 crawler |
| Military verge (1810, −73) | 1 firefighter, 2 runners, 1 sprinter |

## Five seeds

HIGH, skilled `complete`, x660–1860. Gameplay duration excludes the 101-second credits sequence. Distance means a living infected within 18 m. Visible additionally requires the native camera frame and no building occlusion. The initial approximately 20% figure was a distance proxy; a fresh camera-aware baseline measured 6.8%. Separate player line-of-sight results are in the JSON receipt.

| Seed | Distance % before → after | Visible % before → after | Attack starts before → after | Max quiet seconds before → after | Whole-level deaths before → after | After reaches credits |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 17.98 → 43.38 | 6.28 → 19.63 | 5 → 26 | 54.07 → 16.83 | 0 → 1 | yes |
| 2 | 18.93 → 37.54 | 7.12 → 15.68 | 5 → 17 | 59.87 → 19.13 | 0 → 0 | yes |
| 3 | 18.48 → 40.30 | 7.00 → 17.98 | 4 → 20 | 60.67 → 18.20 | 1 → 0 | yes |
| 4 | 18.85 → 42.95 | 5.57 → 17.50 | 5 → 20 | 60.20 → 16.83 | 0 → 1 | yes |
| 5 | 17.56 → 39.93 | 7.87 → 18.07 | 5 → 25 | 60.70 → 18.13 | 0 → 0 | yes |
| Mean | 18.36 → 40.82 | 6.77 → 17.77 | 4.8 → 21.6 | — | 0.2 → 0.4 | 5/5 |

The canonical provisional runs' total living farm peak, including the Mega, is 13,14,14,13,14: all below 15. The observer records no new-group visible appearance or road-surface admission violations. The 45% visibility target is **not met**.

[Five-seed receipt](five-seeds.json).

## What caused the stalls

The farm changes expose existing navigation failure paths. They do not exhaust rifle/rocket ammunition: those campaign weapons have bottomless magazines/reserves. Snapshots contain no living farm cohorts or farm-owned reservations at hangar or finale entry. Main also temporarily has negative ordinary admission room under finale reservations and still completes, so that arithmetic alone does not explain the stall.

**Earlier seed 2 Mega stall.** Main `53329ef9` seed 2 reaches credits. A prior farm candidate (new-group release at 60 m, workshop at x1570) repeatedly stalls the Mega at (3313.90, −7.36), over 700 m from the player, with 3000 HP through 1800 seconds. `coarseNavigate` forces the live player target while `holdingPosition` is true, overriding its own requested authored-route fallback. Honouring `coarseRouteFallback` during the hold makes the same failed case complete: 1224.75 gameplay seconds, one death. No route nodes, speed, health, or arrival timer changes are needed.

[Main / stalled / repaired seed-2 snapshots](seed-2-comparison.json) include weapons and ammunition, player health, medkit census, Mega state/health/position/route, population ownership, and sampled bot choices and inputs.

| Seed 2 stage | Main player HP / Mega position | Failed candidate player HP / Mega position |
| --- | --- | --- |
| Hangar | 99.74 / (2613.14, −11.32), 3000 HP | 78.26 / (2606.93, −13.01), 3000 HP |
| Hold begins | 100 / (3475.26, 94.34), 3000 HP | 84.44 / (3269.60, −5.16), 3000 HP |
| Final observation | 100 / dead at (4003.41, −30.69) | 100 / still 3000 HP at (3313.90, −7.36) |

Both have one resident medkit near the hangar snapshot and none at the final snapshot; medkits are automatic world pickups, not a carried stock. The snapshots are a resident census, not a cumulative consumption count. All expected weapon finds are carried by finale entry, and rifle/rocket ammunition remains bottomless. At the stalled stage the only reservations are `L10.assault` and `L10.finale-entry`; the successful main run also uses those reservations. No ammo pickups were added because ammunition is not the limiting resource.


**Frozen WIP seed 4 remount stall.** The player stops at (3385.98, 74.07), 1.740 m from the motorbike; the interaction reach remains 1.700 m. The bot keeps trying a direct recovery walk. Population cap 70 has 63 free places, zero reservations, and no living farm cohort. Enabling the existing shared Walker corpse-aware player grid gets it back to the bike. The same planner fixes the known L8 seed5 APC approach: 710.17 → 382.15 seconds, zero deaths, 26/26 survivors, zero collision failures. This is the separately committed bot change; no combat or interaction rules changed.

**Mega collision on streamed handoff.** The repaired seed 4 reaches credits but initially still records one overlap at 535.17 s. At (2402.27, −32.81), a hidden nonresident Mega enters a chunk containing a newly resident prop. The existing walk-out runs after exposing the solid body, causing a 1.118 m overlap receipt. Keeping it hidden during that existing walk-out avoids the overlap; it becomes solid once clear. Together with the fallback and bot repairs, seed4 produces a passing full report. Both pursuit regressions fail on the original code and pass with the provisional repair.

## Checks and acceptance text

Typecheck passed; changed-file ESLint has zero errors and three existing function-length warnings in `world-systems.test.ts`. Targeted L10 encounter, engine/save, seed-anchor and shared-walker tests pass (36 tests); two additional provisional pursuit regression tests pass and both fail against the original pursuit code. Canonical full-level validation passes 5/5 in the isolated checkout. Final lane validation remains pending pursuit approval.

The requested PO sentence is added to L10-04 in `docs/qa/level-acceptance.md`. The automated `tools/qa/acceptance/levels/L10/rows.ts` row still allows a 120-second whole-route gap. It does not enforce the PO's 20-second farm rule and was left unchanged as instructed.

## Browser QA needed

No browser was run. Manually review the new groups' source places and off-road entrances, approach variety and breathers:

- x720–830, about40–80s: farm yard and first dog arrival.
- x1090–1205, about130–170s: paddock, orchard and shed overlap.
- x1355–1535, about195–245s: lateral service yard and workshop/nail-gun approach.
- x1625–1810, about260–315s: broken fence, field edge and final verge.

Also review the motorbike remount by the sinkhole rim around x3386/z74, and the repaired offscreen pursuit handoff around x2402/z−33. These numeric checks do not prove the fights' visual feel.

The uninstalled, regression-tested pursuit changes are available as [an applicable review patch](pursuit-repair.patch).
