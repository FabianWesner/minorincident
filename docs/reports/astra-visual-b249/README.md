# Astra visual review · batch249

20 December 2026 · `lane/astra-visual-b249` · seed 1 · PROD comparison `f9a47ef5b` (batch248)

**Visual GO with `d49218922`. NO-GO for `22f4a0145` alone.** The market crate blocks and moves, the larger packs surround the courier, and the evacuation routes finish. In L10, streaming the industrial yard threw parts of its barricade into the air even with the courier standing still.

## Findings

Coordinates are (x, z) in metres. The gameplay views below were checked on HIGH and LOW WebGPU, zoom 1 and 1.5.

### P1 fixed · L10 industrial yard (1517, −1)

[Before and after](yard.jpg) · HIGH 1.5, original build on top and fixed build below, +2 and +49 ticks left to right. Stand at (1511, −1). The dumpster drawn by `decay.makeshift-barricade:113` rose from y −0.033 to 1.508 and stayed up. Adjacent stacked crates separated. The continuous wall already owned the space occupied by the new physics bodies.

`d49218922` marks the embedded decorations inside `r3-blocked-yard-continuous` fixed in `src/levels/L10/layout.ts`. On repeated approaches at z −20, 0, 20, 40, 60 and −20, all 21 bodies stayed fixed within 0.1 mm of their authored positions. The courier stopped near x 1515. The separate dumpster at (1462, −47.4) still blocks, and loose crates still move. WebGL2 also held the line on both tiers.

### P2 open · L6 debug shortcut (240, 17.3)

[Looking back down the tunnel](shortcut.jpg) · LOW inspection camera, ticks 0, 120 and 600. Loading `exit-platform` directly starts 29 followers at x 225.9–238.5 with their leader still at (6, −2). Stand still and the front follower retreats from x 238.5 to 193.54 in ten seconds. Same on batch248 HIGH. This makes the direct shortcut unreliable for exit QA. In a separate control setting only the initial leader coordinates to (240, 15), 29/29 got out in 15.93 s. The shortcut remains unchanged. Earned checkpoint results are below.

### P2 open · L10 roadblock (3010, 95)

[Closed and manually released](gantry.jpg) · HIGH 1.5. On foot the courier stops at x 3009.446 on what looks like clear asphalt. The small blue panel gives little indication of the road-wide barrier. With only the encounter gate unblocked, the courier crosses from x 3007.51 to 3013.10 at z 95. The posts at z 91 and 99 and the figure at 93.25 still deflect her. Batch248 HIGH stopped at the same coordinates. The encounter requires a mounted approach and dismount. This probe isolated the geometry and did not play through that sequence.

### P2 intermittent · L10 drum stack (1367, −65)

[Runner at rest](drums.jpg) · HIGH and LOW 1.5, then a lit HIGH repeat. In the multi-level fall pass the entire body rendered solid black beside the drums, from the impact sample through +96 ticks. The courier remained lit. Repeating the spot separately produced a lit body with the same clear landing. Seen during stepped QA. Live frequency and first affected build are unknown.

### P3 · L7 front wall (17.7, 8.6)

[Normal view and reverse inspection](facade.jpg) · HIGH 1.5. The wall masks the fallen runner almost completely from the ordinary follow camera. A reverse view confirms the body is on the pavement, centred at (16.31, 8.61), clear of the wall. The courier remains outlined.

## Contact and movement

- **L2 market** · `D-GROVE/prop.crates:1315` (−46.32, −44.54). From three reset approaches the crate moved 3.47 m east, 1.80 m west toward the stall and 2.97 m north toward the cart. The courier could back out each time without passing through the crate. Saved the displaced pose, restored the earlier checkpoint, then reloaded the displaced checkpoint. Position error was zero and quaternion error below 0.000001. The stall and vending machine blocked at their edges.
- **68 approaches per WebGPU tier** · 27 light-prop samples, 17 heavy, 18 static, six flat. The light samples included chairs, bins, carts, wheelbarrows, cones, coolers, crates, a hose reel, bags, gnome, flamingo and BBQ. All loose examples moved. LOW also selected the authored fixed hospital cooler at (3531, 55), which held. No sustained jitter, visible sinking, tunnelling or trapped courier in these approaches. The worst brief signed overlap was 19 mm on the L1 BBQ. The broken chair dropped 55 mm at a curb. This was a spot check, with no exhaustive stair sweep. The largest sampled prop snapshot was about 24 kB of JSON. Many short retry probes barely disturbed the saved pose, so the market reset above is the stronger persistence check.
- **L10 two-crate push** · Staged two resident crates in line at (1509, −8) and (1510.35, −8). They moved together to x 1513.55 and 1514.76 against the yard wall. Reversing for 65 ticks freed the courier from x 1512.60 to 1508.28. Both settled on the ground.
- **Heavy and static** · Benches, road and furniture barricades, dumpster, crowd fence, light tower, wreck, generator and stacked drums showed at most 1 mm horizontal drift under walking pressure. The hedge, lamp, jersey barrier, tree, tent, rubble, facades, scarecrows and grave blocked or guided the courier around the visible edge. No other broad invisible wall found. L2 carpet, pallet, belongings and glass `:1317`, L9 pallet and L10 body bag all allowed continuous travel across the centre.
- **Falls** · Staged shotgun knockback into the L2 stall, vending machine, bench and barricade, L4 flower box, L5 facade, L7 facade, rubble and furniture barricade, L8 crowd fence and L10 dumpster, generator and drums. All 13 per tier registered wall contact and a 0.35 m rebound. At +96 ticks all roots were clear. Minimum estimated clearance across 12 body samples was 0.148 m HIGH and 0.102 m LOW. The clearance measurement covers the sampled footprint only.

## Does the ring read?

**Yes in open ground.** Four runners pinch from the flanks, often leaving an open side. Eight read as a surround. The first runner commits while others are still crossing the road. No sustained orbit, uniform rotation or repeated pause at a fixed radius. At L3 three of four attacked within nine ticks of one another, but the first attacked over two seconds earlier. The shadowed road in L7 makes the late arrivals easiest to see at zoom 1.

I started each pack in a 30° fan 16 m away, cleared background infected, gave the stationary courier invulnerability and followed the runners for 440 ticks. Every runner entered attack on both tiers. The angles below are the shortest arc containing each runner's bearing when it first came within 2 m. This measures the directions of arrival over time. It does not imply a simultaneous circle or a landed hit.

| Open spot | 4 runners HIGH / LOW | 8 runners HIGH / LOW | First to last attack start, 8 runners HIGH / LOW (ticks) |
|---|---:|---:|---:|
| L3 (−55, 0) | 194° / 194° | 284° / 284° | 170–405 / 170–405 |
| L5 (−26, 3) | 197° / 204° | 294° / 288° | 203–399 / 203–399 |
| L7 (162, 13) | 180° / 180° | 290° / 290° | 184–428 / 184–427 |

Six-runner repeats beside the L5 and L7 collapsed fronts produced six attackers each on clear approaches. No sampled centre entered either test hull or the L2 bench. Starting behind an opaque wall can break sight and trigger search. At the L2 bench five attacked. On the bridge approach (54, 31) all six attacked the stationary courier, while a full run covered 30.46 m without a strike starting. At the zoo (21.6, 60.7) five attacked and one chased another target.

The supplemental L1 and L4 scenes were less conclusive. L1 (−2, 17) is against fences. On the nearby path (−2.25, 15.25) five of six engaged both stationary and walking, mostly from one side. At L4 (−3.5, 24.8) gunfire and competing targets broke up the pack. Three attacked from a 5 m start, none from 7 m. Neither constrained location demonstrated a full six-way surround.

## Routes

- **L5** · From the cellar, all five survivors reached shelter in 276.33 s on each tier with zero courier deaths. A separate HIGH shortcut run from `outside` was stopped after sustained combat near (48.69, 41.84). No reproducible geometry lock on the full run. Large paused steps across the opening left a black backdrop in the harness. Playing the opening live and resuming between samples showed the street, rescue, approach and Metro normally on both tiers.
- **L6** · Played from the start, earned `exit-platform` and explicitly restored it. HIGH 199.62 s and LOW 201.22 s, zero deaths. All 26 surviving followers counted out, three had turned. The gate closed at x 258, courier near (272.3, 15), with the moon and Northgate sign visible. **Some were still walking into position at the cut.** The out group spanned x 266.00–271.20 HIGH and 266.04–272.22 LOW. The completion rule in `subway/phases.ts` checks x ≥ 266 for everyone out. It does not wait for every final slot at x 270–275, z 12–18.
- **L7** · From `rocket` through the corridor and boarding to departure in 100.12 s HIGH and 100.20 s LOW with zero courier deaths. The front at (18.5, 8.6), alley wall at (−73.6, 13.9) and L5 front at (18.5, −25.9) stopped a direct walk. No active rescue objective was trapped behind them.
- **D-FAIR** · Flower box `:606` at (88, −13.97) and mailbox `:602` at (88.2, −17.11) have about 2.19 m between hulls along z. Walked through from x 85 to 89.13 near z −15.6. Both deflect a direct approach.
- **Refuges and yard** · All five L5 `edge-in-*` refuges were clear and reachable from the street on both tiers. The overlapping legacy door anchors are unused. L7 has no active refuge doors. The exit, rocket, corridor ends and bus were on the same connected navigation grid. The fenced yard begins at (30.25, −33.75) and runs to z 39.75. Its 257 m² were isolated with no objective or active infected in the sample. The rubble is at the far end, (30, 35). Its raised stones deflected the courier from x 30.36 to 31.05, leaving room along the fence.

## Frame time against PROD

Live WebGPU, milliseconds per frame, mean / p95. Compared local QA builds of batch248 and batch249 with the yard fix. Headless Metal at 1440 × 810, DPR 1, serial browser runs. For each zoom I allowed 35 warm-up frames and measured 180 consecutive animation-frame intervals using the wall clock. Each window advanced 180 rendered frames. Zoom 1.5 continued the same fight.

| Tier | Fight | Zoom | PROD 248 | Fixed 249 |
|---|---|---:|---:|---:|
| HIGH | L2 | 1 | 16.655 / 20.2 | 16.650 / 20.6 |
| HIGH | L2 | 1.5 | 16.633 / 20.5 | 16.661 / 18.5 |
| HIGH | L10 | 1 | 16.642 / 19.2 | 16.668 / 19.8 |
| HIGH | L10 | 1.5 | 16.665 / 18.9 | 16.656 / 18.2 |
| LOW | L2 | 1 | 16.647 / 21.7 | 16.633 / 22.1 |
| LOW | L2 | 1.5 | 16.651 / 20.2 | 16.642 / 21.2 |
| LOW | L10 | 1 | 16.667 / 18.4 | 16.666 / 18.6 |
| LOW | L10 | 1.5 | 16.659 / 18.5 | 16.659 / 18.7 |

The L2 market fight (−46.5, −38) had 38–48 live infected. The L10 dispersal fight (4002, −27) had ten during the active charge. Same spawn recipe with clearance checks and an invulnerable courier. Individual placements and fight progression can vary. The means differ by under 0.03 ms at the 60 Hz cap. Worst p95 increase was 1.0 ms in LOW L2 at 1.5. Peak interval was 26.6 ms on the candidate and 28.5 ms on PROD. These short samples do not measure uncapped headroom or rare hitches.

## Stunning?

| Level | Verdict at HIGH / LOW | What stood out |
|---|---|---|
| L1 | Yes / Yes | Warm gardens and small lawn ornaments sell the scale. Narrow passages constrain the pack. |
| L2 | Yes / Yes | Fruit, striped stalls and moving crates make the market interaction clear even at zoom 1. |
| L3 | Yes / Yes | The lit crossing makes the split between the first runner and both flanks easy to follow. |
| L4 | Mixed / Mixed | Strong camp silhouettes, but some daylight figures still lose detail against the bright paving. See the [batch248 plaza finding](../astra-visual-b248/README.md). |
| L5 | Yes / Yes | Warm light on broken brick gives way to haze and the bright Metro entrance. |
| L6 | Yes / Yes | The group emerges under the moon and the illuminated Northgate sign stays in frame. |
| L7 | Mixed / Mixed | Blue road light and the bus pickup work well. Near walls can hide an entire fall. |
| L8 | Yes / Yes | The green fence and foliage define the zoo lanes without obscuring the road fight. |
| L9 | Mixed / Mixed | Roadside objects read clearly on foot, though the isolated stretches look sparse. |
| L10 | Mixed / Mixed | Strong dusk lighting and a stable yard after the fix. The roadblock cue and intermittent black body hold it back. |

## Scope and release call

Headless Chromium in the repository browser pool. HIGH first, then LOW, zoom 1 and 1.5 on WebGPU. WebGL2 spot checks on both tiers covered the market push and reload, glass, bench, two L2 falls, L5 eight-runner approach and L10 yard, gantry opening, drum stack, body bag and crate. Gameplay zoom requests used the level's own lens, including first person in L6. Contact probes used targeted placements, stepped movement and checkpoints. L9 used a staged APC dismount. Route runs used the mortal complete bot. Coverage was limited to the sampled placements and routes.

Local captures, traces and timing samples are in `test-results/astra249/` by tier and backend. Local file suffixes 248, 249 and 250 denote PROD, the incoming merge and the fixed candidate respectively. Only issue sheets accompany this report.

Typecheck, ESLint on the changed source and 15 targeted tests across four files passed. No fingerprint or full-suite rerun. The separate simulation bundle for the incoming merge predates the yard fix.

**GO for browser visuals with `d49218922` included. NO-GO without it.**
