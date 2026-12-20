# Astra visual review · batch 248

20 December 2026 · main `f8e264393` plus fixes through `b0c6a0aea` on `lane/astra-visual-b248` · seed 1 · **GO for PROD**

Both L6 release blockers are fixed. The death camera stays below the roof, and a defender who dies after a breach now retries in the aisle. The same unarmed policy now finishes in **423.22 s with 9 deaths** on HIGH and LOW. The four QA248 fall spots and the courier guard passed. One P2 remains open.

## Open finding

World positions are (x, z) in metres. The L4 finding reproduced on WebGPU at HIGH and LOW, zoom 1 and 1.5.

| Severity | Where and how to reproduce | What to look for | Capture |
|---|---|---|---|
| P2 | L4 arrival, courier (−13.84, 4.28), looking across the bus toward the plaza. Trigger the alarm after the quartermaster. | Several running people and their gear turn solid black in daylight. Faces disappear while adjacent figures remain lit. Reproduces in batch247. | [Plaza](plaza.jpg) · Tick 602 at zoom 1. Batch247 left and 248 right, HIGH above LOW. |

## Fixes and verification

### P1 · L6 covered death camera

At (40.80, 13.01) the first-person camera released on death. The follow camera then looked through the tunnel roof for almost two seconds. The live replay on main lost the attackers and floor from tick 8755 to 8861. Staging a lethal hit could hide the body entirely. I reproduced the roof shot on batch247 too.

The shared death camera (`402942fc5`, `b0c6a0aea`) checks the vertical and diagonal sightlines against rendered solids and keeps first-person handoffs close. It tries four angles at decreasing heights, checks clearance against level geometry and cuts directly to the chosen lens. Retry releases it. The simulation camera keeps its ordinary framing. The logic has no level or quality switch.

- **16/16** tunnel deaths across WebGPU and WebGL2, HIGH then LOW, zoom 1 and 1.5. At each setting I used a staged fatal blow in a stepped run and let a pack attack the mortal courier in real time. At +10, +43, +86 and +111 ticks the shot stayed under the roof with courier and pack visible. At +135 the courier was back in first person with 100 HP. Another 18 staged deaths on HIGH across both renderers tested the station, mouth, walls and gates. All 18 had a clear line to the body, including beside the beam at (4, 5) and the lintel at (89, 14.9).
- **Open air** · L3 (−155.5, 1.6) retained the normal street composition at both zooms. The recorded zoom 1.5 camera position, target and 25° field of view matched the original.
- [Tunnel comparison](tunnel.jpg) · Before left, after right. Live HIGH WebGPU at 1.5, staged LOW WebGL2 at 1, then L3 HIGH WebGPU at 1. Full samples in `test-results/astra248/pass-under-{high,low}-{webgpu,webgl2}/` and `pass-sight-*` locally.

### P1 · L6 unarmed retries

The fighting, evasion and local avoidance policies originally timed out at 900 s with 39, 33 and 30 deaths respectively. The release comparison uses the unchanged **local avoidance** policy in `tools/qa/acceptance/levels/L6/fists-route.ts`. I used the mortal seed-1 campaign on both tiers with only fists and kick available. Only fists were used. No route changes, health overrides or skips.

| Source | Time (s) | Deaths | Result |
|---|---:|---:|---|
| Batch247 `f80a4a37c` | 440.42 | 12 | Complete |
| Figure AI `4777f1308` | 895.83 | 26 | Complete |
| Combat `2177defb4` | 900 | 29 | Timeout |
| Whole-body contact and guard `d7296049a` | 900 | 30 | Timeout |
| Main incl. companion catch-up `f8e264393` | 900 | 30 | Timeout |
| Figure AI with only batch247 `humanBrain.ts` restored | 440.42 | 12 | Complete |
| Main with only batch247 `humanBrain.ts` restored | 561.40 | 11 | Complete |
| Main with earlier follower behaviour restored | 900 | 30 | Timeout |
| Final retry placement · HIGH and LOW | **423.22** | **9** | **Complete** |

The intermediate comparisons used HIGH and isolated source snapshots. The first large change was the infected flank aim in `humanBrain.ts`. Combat pushed the route past the time limit. Reverting just the chase change on the first merge reproduced batch247 exactly. The companion change came after the timeout already reproduced. I found no evidence of a guard failure.

The second breach saved the defender's position near the west corner (−13.87, −16.15), roughly 24 m from the leader at (6, −2). Every one of the 30 deaths returned to `abandon`. The furthest sampled x was 56.09, short of the pressure checkpoint at 60. The new flankers can close both paths out of the corner. A checkpoint that repeatedly puts the courier there makes this a level design problem.

The fix in `waves.ts` (`7bab04df8`, corrected in `83554ad56`) changes the saved retry only for a defender still in either rear corner. It puts the courier 4 m forward of the same breach and 1.5 m toward the centre at (±8.5, −14). That clears the west kiosk and east stairs. A first placement at (−10, −12) intersected the drawn kiosk and was discarded. The live player, central defenders and players already ahead keep their positions. The first assault, spawn schedule, stats, pursuit, guard, recovery timings and audit thresholds are unchanged.

The final run took 3.9% less time and had 25% fewer deaths than batch247. Six deaths still restored `abandon` versus five on batch247. The courier took 929.77 damage across all lives, fell 21 times and saved two people. HIGH and LOW matched on all movement samples, events and results. At tick 5040 the courier was at (−7.84, −13.69), near batch247’s (−7.84, −14.25). I did not repeat the separate fighting and evasion policies after the fix. The regular armed complete bot finished in **189.72 s with zero deaths**. The requested L6 threat audit completed with **zero fail flags and zero passive flags**.

[Retry comparison](retry.jpg) · HIGH WebGPU before left and after right, +2 ticks at zoom 1.5 and +62 ticks at zoom 1 after the first restore. Browser replay illustrates the position change. The table uses native simulation runs. Logs and samples are local under `test-results/astra248/` in `verified-{high,low,complete}.*`, `threat2.log` and `final-retry-*`.

### P2 · L3 and L4 loose limbs

At L3 (−152.29, −0.60) and L4 (−16.40, −0.32), a machete cut with full gore put the left and right leg 17.6 and 17.0 cm below paving at +35 ticks. Before `aff8a7df0` the renderer used the final horizontal thickness during rotation. It now lifts by the rotating vertices and checks support across curbs. At +35 both legs touched the ground. Across 15 sampled times per level and tier, +23 through +70, no arm or leg vertex fell more than 1 cm through support. [Bounce comparison](bounce.jpg) shows inspection views at +35, L3 HIGH above L4 LOW, before left and after right. WebGPU, zoom 1 and 1.5.

### P2 · L10 Mega boots

The prone Mega at (4000.22, −30.66) by the cure console had both boots stacked upright. The Alpha pose in `3c6212b03` now spreads and rolls the legs as units at the hips. The taller boot's highest vertex fell from 87 to 64 cm on the detailed base Mega, and the feet lie apart. The pose is shared with the other humanoid Alphas. [Mega comparison](mega.jpg) shows the settled pose at inspection distance, HIGH above LOW, before left and after right. WebGPU, zoom 1 and 1.5.

## Fall and recovery checks

Headless Chromium, 1600 × 900, DPR 1, pooled Metal GPU. HIGH first, then LOW. For each tier on WebGPU and WebGL2 I forced the [FIX248](../combat-body/FIX248.md) shotgun hit from 2.5 m at the specified heading and ±30°. All **48/48** produced wall contact and rebound. I checked the drawn joints against the gameplay solids for 96 ticks per fall, including ticks 60–96 at rest, and took both zooms of each landing. No head, limb or torso ended inside a solid. Distances below are minimum sampled joint clearances, not margins for every mesh vertex.

| Spot | Spawn | Straight push | Clearance at rest |
|---|---|---|---|
| L4 supply counter | −23.95, 0.20 | −x | 30.5 cm |
| L4 generator | −21.40, 7.82 | −z | 33.0 cm |
| L10 rail | 528.80, −5.45 | −z | 28.8 cm |
| L10 end wall | 526.05, 2.695 | −x | 21.3 cm |

The 96 local rest captures are under `test-results/astra248/clear-{high,low}-{webgpu,webgl2}/{counter,generator,rail,endwall}_{0,-30,30}_{1,1.5}.jpg`. Only issue sheets are tracked.

On L4 (−19.7, 1) and L10 (531, −1), I triggered a fall with a brute or Mega 1.6 m away. Across eight live runs, the attacker backed out to 3.83 or 4.35 m. The courier braced, rose through the knees and stood without snapping or restarting. Get-up began at +87 and standing at +251. The 2.73 s rise is **inside** the 4.18 s fall cycle. No hold or second hit landed before +311. Separate forced grab, pounce and slam attempts failed at +45, +251, +281 and +310. Eligible moves could start at +311. Mega could prepare an object throw during protection without grabbing the courier.

## Motion, sound and faces

- **L2** · Four live rides, boarding to dismount, ticks 1687–3144 for the drive. The truck turns continuously, slows to a stop and keeps its roof, ladder, wheels and beacons. Largest sampled movement normalized per tick was 0.150 m and 0.53° yaw. The Web Audio context ran, sampled output had no silent windows, diesel load and idle shifted with speed, the siren carried through the drive and the air brake fired at arrival. This checks signal continuity and transitions. I did not audition the balance on speakers.
- **L3 and L4** · Staged runner groups by (−155.5, 1.6) and (−19.7, 1). Forced severing hits and a flamethrower burn. Flames tracked the moving target, followed by a charred body. Both L3 runners rose at 60 HP still missing the right arm or left leg. L4’s missing left arm persisted into the next attack. The L4 leg owner was dead at the later sample. At +165 ticks all four loose parts touched support, with no sampled vertices more than 1 cm under it.
- **L10** · Bridge (531, −1). The shotgun stays full size on both couriers, with the butt tucked at the shoulder and the forward hand on the fore-end. Checked carry, action and recovery for fists, bat, machete, fire axe, pistol, nail gun, hunting and assault rifles, army MG, launcher and flamethrower. Molotov, grenade and pipe bomb separate from the hand into visible flight. The next held item appears after release.
- **L4** · Courier gaze swept roughly ±14°, eyelids closed and reopened, civilian blink exceeded 0.9 and runner face codes changed at both zooms. In the zoom 1 sample, 371 HIGH and 120 LOW off-screen human candidates got zero face updates. No frozen expression in the visible samples. The alarm silhouettes above lose all facial detail.

## PO checks and play feel

| Level | Glitches | Stunning? What would improve it? |
|---|---|---|
| L1 | None seen. | **Nearly.** Depot return, lab handover, bicycle dismount by the rack, hats, benches and signs read cleanly. The delivery stretch could use one more moving street encounter. |
| L2 | None seen. | **Yes.** The engine, lights and occupied cab sell the ride. More distinct roadside reactions would help on the straights. |
| L3 | Leg bounce fixed. | **Yes overall.** Both ramp joins look continuous. The army ring survives the pullback, though it competes with the crowd. |
| L4 | P2 black figures. Leg bounce fixed. | **No.** The tank clears the barrier on entry and at rest. The alarm queue drains and civilians scatter, but the knot near the bus needs better separation and lighting. |
| L5 | None confirmed. | **Nearly.** Searching by sound adds tension. The long walk back could use more pressure. I used the newer Q-302 first-rescue guidance over the older Q-140 ring request. |
| L6 | Death camera and unarmed retry loop fixed. | **Nearly.** The pack still closes hard and the column can fill the sightline. The armed run gives a better sense of the rescue. The night exit frames the street and the result shows 26 saved plus 3 lost of 29. |
| L7 | None seen. | **Yes.** Lit truck, visible bus occupants, blood and a clean top edge. A clearer view of boarding would help. |
| L8 | None seen. | **Nearly.** Six arenas and APC departure worked. The route through the crowd gets hard to see under sustained fire. No forced return for a lone follower. |
| L9 | None seen. | **Yes.** Clear cab, no dog protrusion or giant arrow. The whole APC falls with wheels attached. Give the rail stop a stronger advance cue. |
| L10 | Mega boots fixed. | **Nearly.** The ground slam reads clearly and the fight has weight. Improve contrast between suits in the densest night packs. |

I found no persistent harmless pack or compulsory babysitting on the routes I watched. L1 and L5 have the quietest stretches. In L4 the column briefly compresses at the bus. The [separate simulation review](../ds-final-b248/README.md) records all ten armed finishes and zero threat flags, including an attack on the north breach at 7.42 s.

## Evidence and limits

- I used local QA builds of the candidate and batch247 (`f80a4a37c`), with matched seed and progressed saves for the visual comparisons. The A/B sample covers L1–L4 and L10 scenes plus staged L6 deaths. I repeated the archived browser comparisons after correcting Vite’s output directory and verifying the served bundle identifiers. I used checkpoints, scripted hits and invulnerability to isolate visual tests. The guard window, L6 deaths and unarmed runs used a mortal courier. The Mega test applied direct explosive damage after the console charge.
- Median L1 click to Begin in three trials per build was 2,203 vs 2,339 ms HIGH and 2,289 vs 2,347 ms LOW, candidate first. Worst observed frame intervals in milliseconds, HIGH / LOW, were 76.5 / 49.2 on L1 delivery and 40.6 / 53.9 on L2 ride start with keyboard and mouse. The sampled Mega fight and death peaked at 32.0 / 24.1. No interval above 200 ms in those windows. Shared-machine samples give limited evidence about performance.
- L5's live Metro sequence showed separate followers through shutter closure on both tiers. An earlier fast-stepped HIGH capture omitted followers, so I checked it again at game speed. L6’s lamp distance changed from 2 to 9 m then hid beyond reach. It equipped at (5, −0.65) and the beam followed the view during a mouse turn while moving sideways.
- During the initial review I ran 158 focused tests across 32 files, all passing. The [PO checklist](../../qa/po-checklist.md) review sampled the affected scenes at both requested zooms where the camera allowed. Story shots can lock zoom. I did not establish every replay/loadout permutation, every male gear tier, every fence dismount and off-road approach, or a one-to-one passenger count in every evacuation bus. I did not rerun the full build verification suite for this report.
- L7 at (205, 15), a runner 3 m away produced a confirmed rocket dud at tick 381 on HIGH and LOW. The surrounding street stayed visible. No full-frame white flash.

## Release checks

- All 102 focused tests across 11 files passed. `npm run typecheck` passed both TypeScript projects, and ESLint passed on all changed TypeScript files. Repository-wide lint still reports three errors on unchanged main files. They are the length of `CourierPresenter.present`, the Mega ID branch in `courierYield.ts` and the file size of `SolidRegistry.ts`.
- The remote Linux x64 runner recorded all 30 HIGH fingerprints with Node v26.0.0 and two jobs. The raw JSON was byte-identical to main, so there is no fixture diff. Recording began before the final kiosk clearance correction. Neither armed input exercises a breach-side retry. Both save `abandon` at (0.53, 3.89), and empty input ends before that checkpoint. The dedicated retry test and unarmed runs cover the changed branch.
- The remote comparison on the final source returned **30/30 cases identical**, with no full-state differences reported. Recording took 1,413 s and comparison took 1,164 s. These are bounded replay comparisons. The separate complete bot run establishes the L6 finish.

**GO for PROD.** Both blockers passed their release checks. The L4 alarm lighting issue remains P2.
