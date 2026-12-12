# g-vqa-1212: visual QA of main dac8092b against PROD 4e9ff0a2

I compared main `dac8092b` with PROD `4e9ff0a2` (batch223), which I built in a temporary worktree under the scratchpad and removed at the end. Both builds ran as Vite dev servers on private ports (4391 for main, 4392 for PROD), with one headless Metal browser at a time through `tools/e2e-lock.sh`.

- **Levels:** L8 and L7 ran as full missions with seed 1 and the complete bot. L1 ran the same way, but it only covers walkers: it had no corpses.
- **Camera:** I used the game-camera offset (10.87, 11.17, 10.87)/scale at scale 1 and 1.5. For corpses I also used scale 3.
- **Quality and backend:** HIGH first, then LOW, all on WebGL2. I added one WebGPU pass in Scene Lab.
- **Captures:** I looked at every capture named below. Raw captures stay in `test-results/vqa1212/` and are not committed.

Session: 2026-12-12, 16:25–17:30 CET.

## Verdict: GO for a PROD deploy of main dac8092b

- **No regression against PROD** in any area I checked, at HIGH or LOW.
- **No new defect on the player, the companion or the APC.**
- **One area is visibly better:** the L8 zebra corpses. PROD shows folded, crossing leg panels and a white-shard flank. Main shows a whole, side-lying zebra with four separate legs, at HIGH, at LOW and on WebGPU.
- **The other two changes make no visible difference from the game camera:**
  - **Vehicle foot slip:** infected-2 is hidden behind the hull from the authored camera.
  - **L8 evacuation:** that lane added diagnostics only, so the sim is identical.
- **Leftover findings are all P3.** Most are inherited and the same on PROD.

## Findings

| Sev | Area | Finding | Evidence (`test-results/vqa1212/`) |
|---|---|---|---|
| P3 (new look, accepted) | L8 zebra corpses (ids 48, 49, 66, 67), HIGH and LOW, scale 1 and 1.5 | **The fixed zebra legs are stiff, straight and parallel, like a hand or a comb.** All four legs point the same way with even spacing. At scale 1 from the game camera it reads clearly as a dead zebra and is far better than PROD. At scale 1.5 the comb look is noticeable. This is polish, not a blocker: a little leg-bend spread in the corpse clip would make it natural. | `l8-main-high/corpse-other-id48-z1.5.png`, `id66-z1.5.png`; committed sheet `01-l8-corpses-main-vs-prod.jpg` |
| P3 (inherited, same on PROD) | L8 paddock, zebra 48 at (57.9, 18.8), from t11067 | **The corpse head and neck lie across the glowing fence footing.** This is a corner overlap, also reported by the zebra lane. | `zebra-paddock-z15.png` |
| P3 (inherited) | L8 zebras 49/67 and 66 at (52–56, 31–33) | **Zebra corpses overlap each other.** One body lies across another's legs. The same happens on PROD. | `corpse-other-id49-z1.5.png` |
| P3 (inherited) | L8 gorilla corpse 46 at (65.5, -35.1) | **The gorilla corpse reads as a dark blob with jagged white rim edges.** At scale 1.5 and 3 the black fur has almost no shading, so it does not read clearly as a gorilla. It is pixel-identical to PROD. | `corpse-gorilla-a-id46-z1.5.png` |
| P3 (inherited) | L8 flamingo corpse 50 at (10.3, -33.2) | **The flamingo corpse lies on a hose reel prop.** It looks propped up rather than lying on the ground. Identical on PROD. | `corpse-flamingo-a-id50-z1.5.png` |
| P3 (inherited, text) | L8 evac, t≈22025–22475 | **The banner "The APC engine roars as the survivors pull away." appears about 6 s before the departure tick (22384).** During that time the last survivors are still walking to the hull. Identical on PROD. It is probably the designed driver-seat wait, but the text runs ahead of what is on screen. | `l8-main-high/evac/22050–22350.jpg` |
| P3 (inherited, catalog) | Scene Lab `inf-ped-near` | **The catalog gate fails with `firstBiteFrameMax 215 > 180`.** The same value fails on PROD 4e9ff0a2. This is sim/AI timing, not render, so it is not caused by this batch. | `catalog-main/inf-ped-near/metrics.json`, `catalog-prod/` |
| P3 (not reproduced) | L7 t4224–4246, LOW, scale 1.5 | **Lying figures were missing in one run.** In one main LOW 2-tick strip, two lying figures at the left frame edge did not draw while PROD drew them. They are not sim corpses (0 sim corpses within 12 m). A focused re-run at the same tick drew them in main at both LOW and HIGH, so this looks like a streaming or timing artifact of that capture. It is a watch item only. | `l7low-ab.jpg`, `cc-main/L7-low-t4240.png` |
| Tool note | L8 seed-1 bot in inspection | **`__SS__.step()` does not return when stepping past tick ≈22480**, around the departure and level end. Captures therefore stop at t22475. Scene Lab `makeSheet` also hung once on a 37-cell sheet. Neither affects the game. | `l8-main-high.log` |

I found no P1 or P2.

## Per-area answers

### 1. Vehicle foot slip (GroundContacts touchdown heading)

**Glitches:** none found.

- **L9 APC surrounded, frames 177–200, HIGH and LOW, authored camera (game, zoom 1.5):**
  - Infected-2 is hidden behind the hull for the whole window; only its head shows from frame 192 on. The defect the lane fixed cannot be seen by a player from this camera.
  - I also used a close camera (radius 4.5, azimuth 225) aimed at infected-2. There, main and PROD are byte-identical, because the close camera takes the full foot solver and not the cheap one.
  - With the authored camera, the per-pixel diff shows small pose changes only on the occluded infected (around f193).
- **Clinging boarding (f60–280) and reach-recovery (f130–199), HIGH and LOW:** nothing new. The APC and the riders look the same as on PROD (diff ≤ 7 px above threshold).
- **Ordinary walkers:**
  - **Scene Lab catalog** (`ped-walk-all`, `ped-flee`, `ped-newchars-walk-0..3`, `ped-newchars-run`, `courier-turns`, `animal-zoo-healthy`): every foot-slide, skate and yaw-drift metric is identical to PROD.
  - **L1** (t900–946, t2400–2446) and **L7** (t1800–1846, t4200–4246), 2-tick strips around the courier at scale 1.5, HIGH and LOW: L1 is pixel-identical apart from one frame, and that frame differs only in timing. L7 shows only tiny diffs. I saw no turning on the spot and no skating.

**Stunning?** This change makes no difference to the look. **Vs PROD:** equal.

### 2. Zebra corpse and the shared corpse-clip path

**Glitches:** none new; the P3 notes are in the table above.

- **Seed-1 L8 corpses at t21500:**
  - Main and PROD produce the same 23 corpses: 4 zebras, 2 lions (the `pin` special), 1 elephant, 1 gorilla, 7 monkeys and 8 flamingos.
  - I captured each one at scale 1 and 1.5, and some at 3, at HIGH and LOW.
- **Zebra:** clearly better in every view.
- **Every other species is unchanged:**
  - Lion, elephant, gorilla, monkey and flamingo show the same silhouette on main and PROD.
  - Gorilla and monkey are pixel-identical. Lion and elephant differ by a few hundred pixels at most.
  - The lion/elephant LOD0/LOD2 death-matrix mismatch the lane reported does not show from the game camera.
- **Crowded groups:** the 8-flamingo bed and the 7-monkey group look identical to PROD.
- **Human corpses:** the shared clip change also touches human infected corpses. The four L7 corpse piles nearest the courier (ids 245, 402, 418, 442) are pixel-identical to PROD at scale 1.5 and 3, and they read as bodies.
- **WebGPU** (Scene Lab `tests/scenes/r27/animal-corpses.json`, HIGH, backend webgpu confirmed in metrics): the zebra is whole and side-lying with separate legs; on PROD it is folded and crossed. The other six species are identical. See `02-webgpu-animal-corpses-main-vs-prod.jpg`.

**Is the zebra "hand" acceptable?** Yes for this deploy. From the game camera at scale 1 it reads as a dead zebra lying on its side. At 1.5 the even, parallel legs look rigid (P3 polish).

**Stunning?** Not yet. Corpses read well but plainly. The gorilla is a dark blob and the zebra legs are stiff. **Vs PROD:** better.

### 3. L8 evacuation (elephant corpse and APC approach)

Seed 1, t21600–22475, every 25 ticks, camera at (91.5, 68.5), HIGH and LOW.

**Glitches:** none new.

- **Queue and boarding:**
  - The queue moves past the elephant corpse to the APC. The aboard counter rises (4/27 at t21600 HIGH, 6/27 at t21600 and 18/27 at t21800 LOW).
  - Survivors walk steadily. I saw no jam at the corpse and no one stuck at x 87–96, z 66–71.
  - The 25-tick strips cannot judge sub-second smoothness, but no queue-head pause was visible across 875 ticks.
- **Elephant corpse:** a whole grey body with rounded legs, lying over the fence line. Bullet sparks flash on the fence.
- **Main vs PROD:** identical in sim (same positions and aboard counts). HIGH frames differ only in crowd foot poses during the first 75 ticks.
- **LOW run-to-run variation:** LOW frames differ from PROD by about 16k pixels per frame. A second main LOW run differs from the first by the same amount: x-ray see-through fading near the APC hull depends on real time. The sim state is the same, so this is not a regression.

**Zebra carrier during the paddock engagement** (t11400–12600, every 40 ticks, (58, 19), HIGH):

- Infected zebras charge into the paddock at t12160–12320, with readable gallop and HP bars.
- I saw no stalled carrier, matching the lane's "carrier path no longer reached".
- Zebra 48 lies dead at the fence from t11067.

**Stunning?** The night zoo with fence light strips, the lamp-lit APC and the herd charge has strong moments. What is missing: the evac frame is busy with sparks on the fence (many four-point glints), and the departure banner arrives early. **Vs PROD:** equal.

## Not checked (no time or not feasible)

- **WebGPU in the running levels:** inspection forces WebGL2. WebGPU was covered only by the isolated Scene Lab animal-corpse scene.
- **Other death headings beyond what seed 1 produced:** only seed 1 ran. The isolated r27 scene gives one more heading per species.
- **Remaining L9/L4 vehicle-slip campaign rows:** the L9 hatch actor 214 (frames 5903–7102) and the L4 tank frames 854/961 were not checked visually. The slip lane says they are unchanged against its pre-fix baseline.
- **A real-input playthrough:** I used the bot and the courier did not die. I did not do a progressed-save gear-tier sweep, because this batch touches no gear or player rendering.
- **Departure itself (t > 22475):** the paused stepping hung past that tick (see the tool note).

## Method and reproduction

The scripts are in `test-results/vqa1212/` (git-ignored). Each runs through `sh tools/e2e-lock.sh` with `E2E_UNITS=1`, using `SCENE_PORT=4391` for main and `4392` for the PROD worktree:

- **`vslip.ts`:** L9 APC fixtures, HIGH and LOW. `CLOSE=1` switches to the close camera on infected-2.
- **`npm run scene:catalog -- --filter 'ped-walk-all,ped-flee,inf-ped-near,ped-newchars-walk-*,ped-newchars-run,courier-turns,animal-zoo-healthy'`:** walker metrics, compared field by field between main and PROD.
- **`l8.ts`:** L8 with the complete bot and inspection camera. `PHASE=corpse` runs the paddock strip, the corpse census and the per-species captures; `PHASE=evac` runs the evac strip. Each phase stays under the 10-minute reservation.
- **`crowd.ts`:** L1 and L7 2-tick strips around the courier, plus the nearest corpses.
- **`corpsecount.ts`:** sim corpses against drawn figures at a given tick.
- **`npm run scene -- tests/scenes/r27/animal-corpses.json --backend webgpu --tier high`:** the WebGPU pass.

I compared frames with PIL difference counts (pixels > 40 grey levels) and then looked at the frames side by side.
