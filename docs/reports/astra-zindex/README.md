# Courier depth · batch 249

[Before and after](crosswalk.jpg) · Headless Chromium, 1600 × 900, Metal. Each pair shows the same crop from `f7310f8b7` and the fix. Zoom 1.5 crops are enlarged for comparison.

One runner between the camera and the courier activated a near-camera depth override for her body, gear, bat and corgi. Living characters now trigger only the locator pin. Buildings keep their existing cutaway. The vehicle x-ray uses the living-figure stencil to leave visible characters in front.

[Crosswalk fixture](../../../tests/scenes/catalog/courier-crosswalk-depth.json) · D-GROVE, seed 25, frame 1. The runner's hair now covers the courier's legs and lower backpack. The courier ID mask showed 100% of her unobstructed silhouette before the fix in all eight cases.

| Visible after | HIGH 1 | HIGH 1.5 | LOW 1 | LOW 1.5 |
|---|---:|---:|---:|---:|
| WebGPU | 76.3% | 77.3% | 76.5% | 77.5% |
| WebGL2 | 76.3% | 77.3% | 76.6% | 77.7% |

A soldier, civilian and Alpha also occluded the courier correctly. A second runner covered the corgi. A nearby fallen Alpha kept the rim active without lifting the courier over a standing runner. The house cutaway alone left 100% visible on WebGL2 HIGH and WebGPU LOW. With a runner in the opening, 74% and 73% remained visible. A fire engine retained the x-ray. Hiding only the truck model while keeping that effect active confirmed the runner still occluded the courier.

## Survivor follow-up

[Survivor before and after](survivor.jpg) · A following pedestrian in slot 0 triggered the same courier depth override. With the fix the survivor covers the lower backpack and legs. WebGPU silhouette shares at zoom 1 and 1.5 fell from 100% to 75.8% and 76.9% on HIGH, 75.6% and 77.0% on LOW. The WebGL2 repeats measured 75.9% and 76.7% on HIGH, 75.5% and 76.8% on LOW.

## Corgi in the L5 crowd

[Before and after](ring.jpg) · Reconstructed the eight-runner ring on D-FAIR at sunset, seed 1, tick 14080, courier (−42.29, 54.89, 0.83). The PO input history was unavailable, so the ring was staged at the reported location. The companion centre stayed at 0.41 m on the 0.11 m sidewalk in both builds. Its old depth override drew it over the foreground head. The ordinary coat material in the courier fix restores occlusion on HIGH and LOW. A separate 180-tick test checks lateral displacement and constant ground height as eight runners close in.

## Infected skin

[Batches 238, 243, PROD and fix](skin.jpg) · Same three turned residents, seed 25, pose camera, D-GROVE, WebGPU HIGH and LOW. The L1 morning, L5 sunset and L6 city-night presets show the same issue in `2a67436fe` and `f7310f8b7`. Batches 243 and 249 gave identical RGB in the sampled forearm crop in all six runs. No strikes, fire or wounds were needed.

The turned atlas already contains green skin. Commit `b128639ee` lowered the complexion weight from 86% in `6cfd8e02` to 44.28%, retaining more green paint. In a 24 × 63 forearm crop at (326, 547), HIGH morning mean RGB went from (164, 140, 120) in batch 238 to (152, 136, 118) on PROD. The fix gives (164, 138, 119). Batch 238 also predates the night lighting repair in `72619fdc6`, which we kept.

Skin region 82 now takes its infected hue from `infectedSkinTones` and only bounded shading from texture luminance. Native and converted figures use this same path. Living skin, eyes, clothing, lights and source maps are unchanged.

## Severed parts

[Arm and head before and after](parts.jpg) · Full gore, WebGPU HIGH and LOW. Controlled cut records show turned, native, human and charred donors. The detached arm previously used unlit vertex colours with a generic garment tint. That path discarded the body’s atlas, eyes, per-person palette and burn state.

Pieces now share a posed mesh per surface and cut, and copy the donor’s packed portrait and overlay from its actual draw row. The same lit material follows weather and lighting. Cut patches and existing wounds travel with the part. The original ground contact, draw distance and vertex budget remain in force.

## Kicking severed heads

[Before, flight and first bounce](kick.jpg) · Matching WebGPU crosswalk captures on HIGH and LOW. The before frame includes the donor material fix. Previously the initial throw ended at a fixed resting transform. The view now responds to foot contact, resolved swings within reach and arc, and nearby blasts. Heads roll and rebound against solid boxes. Limbs receive 56% of the impulse. At most eight pieces on HIGH and two on LOW move together.

From the same starting point the head travelled 5.21 m after a kick, 3.15 m after a bat swing and 4.75 m after a staged blast. Walking through the head nudged it along the street. Sleeping pieces can be kicked again. Secondary motion never writes to the simulation or save records, so loading a checkpoint reconstructs the original throw.

## Get-up foot skating

[Aftermath before and after](rise.jpg) · D-FAIR, seed 1, sunset, a runner chasing the courier after a kick. On WebGPU HIGH and LOW the runner travelled 1.50 m during the rise on PROD. With the fix it stayed at (−42.850, 55.130) from tick +87 through +250, then moved 0.047 m by +260.

The old gait allowed 30% speed on the knees and 50% while standing up. Steering, crowd spacing and escape from blocked ground now respect the get-up footprint. Guard back-off waits until the attacker stands. The view blends the saved corpse pose on the reserved footprint so a layout correction cannot drag the root. The 2.73 s get-up, stagger, guard and attack deadlines are unchanged.

Two replays caught problems in the first fix.

- **L4 perimeter.** In the integration replay, firefighter 196 recovered at tick 7996. Skipping its AI through tick 8159 missed its four-second wander decision at 8103, leaving it idle until 8343. With the same lead-in and AI running during recovery, it chose to wander while still planted and took its first step at 8160.
- **L9 APC.** Fixing the thrown runners in place during the landing changed the nearby dogs’ approach to the hull. Letting contacts resolve before get-up restored four simultaneous boarders in the isolated spacing check. With AI running too, the straight-ahead replay peaked at five. Boarding and ram rules are unchanged.

Focused tests cover every get-up tick, a pending guard retreat, the firefighter’s wander decision, and the courier, ally and civilian cases.

### Threat and follower replays after batch 251

The first fix kept the brain active but charged the get-up against two 45-tick steering stall windows. On L5 HIGH seed 4, runner 188 was 2.2 m from the courier at tick 4034. It gave up the chase and ignored her for six seconds, even though it could only stand at 4055. Steering now clears the stall sample and waits while the feet are planted. A direct replay with one prior stall strike recorded no steps or stalls over 164 ticks and a step on the first standing tick.

An immovable actor also pushed its neighbours away to standing combat distance. Walkers now leave the recovering body its physical footprint. In the L7 corridor on seed 3, follower 38 still fell and got up, then rejoined the group. With just the steering and spacing fixes its median speed rose from 2.92 to 4.50 m/s.

On L8 seed 1, neither 31 nor 26 was knocked down or within 2 m of a rising actor in the walking trace. The escape timing changed who had to catch up after turns. Follower 31 moved at 4.91 m/s against a 5.19 m/s group median, below the 95% threshold. After the steering and spacing fixes the passive replay showed the same effect on 3 and 29. They kept up at the courier’s 4.5 m/s while others ran to catch up from over 15 m behind. Moving trail formations now use the shared escort pace as each walker approaches its own slot. Anyone more than 4.3 m from their slot keeps the full planned catch-up speed.

The final local audit returned zero failure flags. L5-05 averaged 4.70 attack starts per minute over ten HIGH seeds, up from 2.68 with the original get-up fix. Both follower checks passed on L7 and L8. L7 follower 38 passed the skilled corridor on seeds 1 and 2, with seed 3 still below pace at 3.67 m/s. L8 followers 31 and 26 passed all three skilled seeds. The separate L8 skilled observation `wave/tunnel-breach:WAVE_NO_ATTACK_WITHIN_20_SECONDS` also appears in both comparison builds.

## Cut surfaces

[Before and after on HIGH and LOW](cuts.jpg) · Matching WebGPU crosswalk scenes, with close-ups of the torso and detached arm and a crop of the 1.5× gameplay camera. The same setup also ran on WebGL2 on both tiers.

The solid-colour icosahedrons at missing joints read as flat hexagons. Each section now has an uneven edge, a dark blood rim, flesh and an off-centre bone. On the body it follows the surviving joints. On a loose piece it follows the visible mesh and rotates with the first limb segment. The shared wound draw still uses 20 triangles per mark, with one 64 × 64 texture for all cuts. Amber and Off retain their existing settings.
