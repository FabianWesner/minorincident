# The Crossing and companion combat

## [Burning train](train.jpg)

The original cab clipped the entire train past 100 m. Beyond 63 m the view projects the cars inside the painted horizon, preserving angular size and hiding their projected shadows. The far cab view shows a faint moving silhouette through the valley haze. Fire and smoke retain the normal effects distance limits. The close views show the split cab, chipped paint, radiator fans, exhausts, open vents, broken glass, couplers and scorched trucks. Larger sparks originate at actual axles. Moving flames start at their supplied surface height, without the parked car lift.

Captured the running mission in headless WebGL2 on Metal, with the APC staged at the crossing and 300 m away. Exterior rows use the inspection camera. The distant rows are crops. No driving, collision, train timing or camera changes.

## [Fuel station](fuel.jpg)

The station faced the road with its blank back. The level now dresses the existing set piece with a brick shopfront, stocked windows on both sides, canopy trim, pump meters and hoses, and signs. Cleared the forecourt planting and kept the existing footprint and visibility cutoff. The station model and its colliders remain shared and unchanged.

Metal WebGL2 mission captures show the roadside comparison, pumps and cab. Verified LOD0 on HIGH, LOD1 on LOW and forced LOD2 in both distant shots. The existing fire effect is visible on the LOW forecourt.

## [Companion fight](dog.jpg)

In a staged L8 encounter an infected dog pushed the corgi backwards. Its movement heading turned the bite away from the target. The companion now faces the opponent through its usual turn limit and lunges across the gap. Tracking used to damp the shake, so the head now shakes after tracking with the same yaw cap. The growl lowers the brows, retracts the tongue and bares the teeth. No changes to bite range, damage, movement or timings in the simulation.

The four strips are game camera crops at zoom 1 and 1.5 in HIGH and LOW. The lunge and shake frames are 5, 8 and 13 ticks after the bite. The last row uses the inspection camera. The regression test samples both sides of the shake, a repeated paused sample and the release.

## Checks

Typecheck and ESLint on all changed TypeScript passed. All 40 tests in the train, driver, corgi combat, actor skin and resident motion suites passed. After rebasing onto local main e6078601e, all 109 architecture and fixture tests passed. The five original failures were resolved upstream. The sheets were captured before the rebase. Git range-diff confirmed all three patches replayed unchanged.
