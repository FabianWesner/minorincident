# Astra visual review · batch 248

20 December 2026 · main `f8e264393` · seed 1 · **NO-GO for PROD**

The four QA248 fall spots and the courier guard passed. One P1 remains. In the L6 tunnel, death cuts to the outside of the roof for nearly two seconds. It also reproduces on batch247. Retry works and the unarmed level is finishable. This decision applies the requested courier criterion to existing defects too.

## Glitches

All four findings reproduced on WebGPU at HIGH and LOW with zoom 1 and 1.5. Coordinates are world (x, z) in metres. The sheets use game views except where a closer inspection is noted.

| Severity | Where and how to reproduce | What to look for | Capture |
|---|---|---|---|
| **P1** | L6 retreat, (40.80, 13.01). Die to the pursuing pack just inside the tunnel. Also reproducible from `abandon` with lethal damage at the same spot. | The camera leaves first person and looks down on a nearly black roof. Only the outlined courier and dog show through in the live death. HIGH frames 8755–8861 show no floor or attackers. Play resumes by 8870. The staged shot can hide even the body. | [Tunnel](tunnel.jpg) · Live before/dead at 1.5, HIGH then LOW. Bottom row is the staged death at 1, batch247 left and 248 right. |
| P2 | L3 first street (−152.29, −0.60) and L4 plaza (−16.40, −0.32). Full gore, machete cuts, left leg on L3 and right on L4. | During the first bounce the leg briefly clips the paving. Lowest sampled vertices at +35 ticks were 17.6 and 17.0 cm below support. Both legs are flush by +50. Arms and legs stay grounded at rest. | [Bounce](bounce.jpg) · Inspection at +26, +35, +70. L3 HIGH above L4 LOW. |
| P2 | L4 arrival, courier (−13.84, 4.28), looking across the bus toward the plaza. Trigger the alarm after the quartermaster. | Several running people and their gear turn solid black in daylight. Faces disappear while adjacent figures remain lit. Reproduces in batch247. | [Plaza](plaza.jpg) · Tick 602 at zoom 1. Batch247 left and 248 right, HIGH above LOW. |
| P2 | L10 cure console (4000.22, −30.66). Charge the console, kill Mega and let the pose settle. | The two boot soles stack upright like a block at the end of the prone body. The torso is recognizable and the corpse has no health bar. Q-124 still needs work. | [Mega](mega.jpg) · Zoom 1 crop and inspection, HIGH above LOW. |

No source change. In `src/levels/L6/views/PlatformView.ts`, death explicitly releases the eye camera so the full fallen model returns. Keeping the first-person lens would lose that shot. A fix needs a view under the tunnel ceiling or an occlusion change that preserves the gate geometry, the fallen model and the transition to retry. I did not treat that as a trivial local edit.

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
| L3 | P2 leg bounce. | **Yes overall.** Both ramp joins look continuous. The army ring survives the pullback, though it competes with the crowd. |
| L4 | P2 black figures and leg bounce. | **No.** The tank clears the barrier on entry and at rest. The alarm queue drains and civilians scatter, but the knot near the bus needs better separation and lighting. |
| L5 | None confirmed. | **Nearly.** Searching by sound adds tension. The long walk back could use more pressure. I used the newer Q-302 first-rescue guidance over the older Q-140 ring request. |
| L6 | P1 death camera. | **No.** The pack is dangerous. The unarmed opening becomes repetitive and the column can fill the sightline. The night exit frames the street and the result shows 26 saved plus 3 lost of 29. |
| L7 | None seen. | **Yes.** Lit truck, visible bus occupants, blood and a clean top edge. A clearer view of boarding would help. |
| L8 | None seen. | **Nearly.** Six arenas and APC departure worked. The route through the crowd gets hard to see under sustained fire. No forced return for a lone follower. |
| L9 | None seen. | **Yes.** Clear cab, no dog protrusion or giant arrow. The whole APC falls with wheels attached. Give the rail stop a stronger advance cue. |
| L10 | P2 Mega boots. | **Nearly.** The ground slam reads clearly and the fight has weight. Separate the feet at rest and improve contrast between suits in the densest night packs. |

No persistent harmless pack or compulsory babysitting on the routes I watched. L1 and L5 have the quietest stretches. In L4 the column briefly compresses at the bus. The [separate simulation review](../ds-final-b248/README.md) records all ten armed finishes and zero threat flags, including an attack on the north breach at 7.42 s.

### L6 unarmed difficulty

The standard fighting, evasion and local avoidance policies all timed out at 900 simulated seconds on each tier with 39, 33 and 30 deaths respectively. The same local avoidance route on batch247 finished in 440.42 s with 12 deaths. This is a material difficulty signal. The normal armed run is much less punishing.

I verified completion on both tiers with ordinary movement and fists only. Starting with `tools/qa/acceptance/levels/L6/fists-route.ts`, once in retreat past x = 18, move directly toward the tunnel before returning to local avoidance at the x = 60 checkpoint. Use the entrance at (6, 15) if still north of z = 11 and west of x = 22, otherwise aim down the tunnel toward (245, 14.1). Both runs finished in 693.35 s, 19 deaths, zero rescued. Only fists and kick were offered, only fists used. No health overrides, objective skips or extra equipment. The rescue count is unrestricted for this check.

## Evidence and limits

- I used local QA builds of the candidate and batch247 (`f80a4a37c`), with matched seed and progressed saves for the visual comparisons. The A/B sample covers L1–L4 and L10 scenes plus the L6 death replay. I used checkpoints, scripted hits and invulnerability to isolate visual tests. The guard window, L6 deaths and unarmed runs used a mortal courier. The Mega test applied direct explosive damage after the console charge.
- Median L1 click to Begin in three trials per build was 2,203 vs 2,266 ms HIGH and 2,289 vs 2,311 ms LOW, candidate first. Worst observed frame intervals in milliseconds, HIGH / LOW, were 76.5 / 49.2 on L1 delivery and 40.6 / 53.9 on L2 ride start with keyboard and mouse. The sampled Mega fight and death peaked at 32.0 / 24.1. No interval above 200 ms in those windows. Shared-machine samples give limited evidence about performance.
- L5's live Metro sequence showed separate followers through shutter closure on both tiers. An earlier fast-stepped HIGH capture omitted followers, so I checked it again at game speed. L6’s lamp distance changed from 2 to 9 m then hid beyond reach. It equipped at (5, −0.65) and the beam followed the view during a mouse turn while moving sideways.
- I ran 158 focused tests across 32 files, all passing. The [PO checklist](../../qa/po-checklist.md) review sampled the affected scenes at both requested zooms where the camera allowed. Story shots can lock zoom. I did not establish every replay/loadout permutation, every male gear tier, every fence dismount and off-road approach, or a one-to-one passenger count in every evacuation bus. I did not rerun the full build verification suite for this report.
- L7 at (205, 15), a runner 3 m away produced a confirmed rocket dud at tick 381 on HIGH and LOW. The surrounding street stayed visible. No full-frame white flash.

**NO-GO for PROD** pending a readable L6 tunnel death and retry shot.
