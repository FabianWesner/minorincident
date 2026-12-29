# l8-po-animals: PO playtest 2026-11-30 (L8, HIGH): animal arenas, soldiers, followers, boarding, elephant

Base: main ac914c85 (PROD batch216 + docs). These are the PO's own requests, so the L8 boss animals are allowed to change
(boss-arena design). Ordinary infected stats are unchanged.

## Commits (lane branch worktree-agent-a76d891e36c5d132a)
| Item | Commit | What |
| --- | --- | --- |
| 5 followers | 4cd70ef7 | arena wait spots must be reachable from the gate front; path-less unjamEscort ported from 89f9f108 |
| 4 soldiers | 86d6b136 | the soldier detail is engaged after the breach |
| 8 boarding (P1) | 73986d67 | fast admission, stragglers walk to the APC, a stall guard, HUD names who is missing |
| 1-3 animals | 0c9e8d0d + 22124f74 | HP, flamingo solo dives, lion mate retaliation, hit graces; the survivor raids were removed again in 22124f74 |
| 6-7 elephant | 2e91ddff (WIP title; content) + the final tuning commit | yard pocket, breach from its own position, stomp, trumpet, phase 2, HP |
| gate | 59818204 (= ae7e9225), e5c3c1d5 (= 5675cb4b) | L8-06 roof-climb checker fix; the K9 keeper beat survives engaged soldiers |
| gate | 213f4cfc | L8-02/L8-06 checker misreads after a courier death or inside a sealed pen |

## Causes and numbers
Probes:
- `tools/qa/diag/l8-arena-standshoot.ts`: stand-and-shoot with the MG at 4 m, seed 1808. It now also prints arena pressure.
- `tools/qa/diag/l8-arena-batch.sh`: runs several arenas and tiers in parallel.
- `tools/qa/diag/l8-guard-follow.ts`: soldiers, followers and the boarding timer. Native complete run, seed 1, high.

### 4. Soldiers stand beside infected
- **Cause:** the zoo guards, Hale and Reyes were never set `engaged`. An unengaged ally only notices infected within the 2 m
  ally hearing range.
- **Before:** in 24 of 24 samples a live infected stood within 5 m in line of sight and got no shot for 2 s. One soldier fired
  20 shots in the whole level.
- **After:** 5 of 14 such samples. 8 soldiers fired 145 shots.
- **Follow-up:** the engaged rifles shot the K9 dog before its pond-keeper story beat
  (`tests/helpers/l8Story.ts:112`). The dog now carries the shared L4 spearhead mark until the beat has happened.

### 5. Survivors left outside the primate cage
- **Cause:** the rear roster rows (slots 15+) got primate-gate wait spots at x -29.2. That ground is clear, but it lies
  beyond the corridor fence. Three survivors walked an 880-cell detour through the pond during the fight. At cleared-monkey
  they were 47-69 m behind.
- **Fix:** a wait spot must be clear and in direct reach of the ground in front of the gate.
- **Result:** followers more than 30 m away after the lion and monkey fights went from 3 to 0. Browser cleared-monkey segment
  (frame t2796): the whole group waits together outside the zebra paddock.

### 8. Boarding slow, then a softlock at 21/35
- **Cause:** only the queue head could board, at 0.7 m from the door. The head was the first unseated roster member,
  wherever it stood, so one straggler froze the queue. Stragglers used a short 2400-node route and stood still.
- **Native:** 27 aboard in 52 s before, 10 s after.
- **Browser** (cleared-gorilla segment, high): 28 aboard in 7.5 s; the level finished.

### 1-3. Flamingos, lions, primates
- **HP:** flamingo 36 -> 170 (8 birds), lion and lioness 400 -> 1000, monkey 36 -> 80 (the leader 160).
- **Flamingos:** between volleys, every bird that has landed takes its own telegraphed dive. Dives are staggered 0.9 s apart
  (0.65 s in phase 2).
- **Lions:** shooting one lion sends its mate on a telegraphed flank leap from behind her, announced on screen. The leap does
  40 HP, has no pin and has a 5 s cooldown.
- **Monkeys:** the cycle runs every 5 s (3.5 s in phase 2).
- **Hit graces:** after a landed hit she has 4 s (lion), 1.25 s (bird) or 1 s (monkey) before that arena's next hit.

| Arena (native, MG 4 m, high) | Before | After |
| --- | --- | --- |
| flamingo | cleared in 3 s, 0 deaths | 9-13 s, 0 deaths, 14 hits/min on her (low: 11 s, 0) |
| lion | 12 s, 0 deaths | 31 s, 1 death (low: 24 s, 1) |
| monkey | 24 s, 1 death | 21-32 s, 0-1 deaths (low: 17-37 s, 0-2) |

Browser, real input, high (`po-high`), one segment per checkpoint, 200 s each:
- **Flamingo:** cleared in about 25 s, 120 HP of dive damage, 0 deaths.
- **Lion:** 20-24 s, 0 and 1 deaths. The one death was a pounce (70) followed by the mate's rake.
- **Monkey:** 28-33 s, 0 deaths.

Frames, all opened:
- `cp-1 t61`: the flock comes in, the group waits at the gate.
- `cp-1 t2763`: both lions with their bars, a telegraph ring, the line "A low growl behind the rocks".

**Survivor attacks (open):** a flamingo or monkey that left the cage to attack the waiting group had no path to her. That
failed L8-06 (low 0 %, high 66.7 %), so the raids were removed. A debris lob from inside the cage never reaches the group,
because the thrown prop stops at the 3 m gate barrier and the fence line of sight. This needs a design call: either let thrown
props arc over pen fences, or let survivors wait somewhere animals can reach.

### 6-7. Elephant
- **Visible the whole time:** at the outbreak, while the courier is more than 40 m away, the turned bull moves once from its
  west house to the strip pocket behind the yard's breakable north wall (89, 42). It paces and rams there during the whole
  approach. The native trace (`tools/qa/diag/l8-roof-climb.ts ID=elephant`) has it at (85-90, 42) from tick 2400 to the
  engagement.
- **The fight starts where it stands:** it charges north through the wall at (88, 46) into the open yard. The charge does no
  damage. The breach comes 1.1 s after the engagement.
- **Climax moves:**
  - a charge (60);
  - a trunk swipe (40);
  - the new `elephant.stomp`: 1 s rear-up, a 6 m ring, 25 HP and a short knockdown;
  - the new `elephant.trumpet`: trunk up for 0.8 s; it sends the yard's infected at her and calls 1-2 runners through the
    nearest broken gate.
- **Phase 2 at 50 % HP:** enraged, faster charges (18 m/s instead of 14), cycle 5.5 s instead of 7.5 s.
- **HP and grace:** HP 1200 -> 2400. After any elephant hit she has 8 s before his next move (was 6 s).

| Elephant | Before | After |
| --- | --- | --- |
| native high/low, MG 4 m | cleared in about 8 s, 0 deaths | 20 s, 0 deaths (at HP 3000: 27-28 s, 0-1 deaths) |
| browser, cleared-gorilla segment | (l8-11-gorilla-eyes: down in 18-22 s) | HP 3000: 46 s, 0 deaths, level finished |
| browser, arena-elephant segment | 0 deaths | HP 3000: 5 deaths in 150 s (the fight was in the entry strip); HP 3000 with the yard breach: 4 deaths (v2) |
| browser v3 (final: HP 2400, charge 60, swipe 40, stomp 25, 8 s grace) | - | arena-elephant: cleared in 29 s, 0 deaths, level finished; cleared-gorilla: fight 35 s, 0 deaths (stomp 50 + swipe 40 HP taken), level finished |

Frames (opened):
- `po-el-high/cp-2-arena-elephant t60`: the fight start in the entry strip. This was the v1 problem.
- `po-el-high/cp-1-cleared-gorilla t2765`: the elephant fights with the group waiting outside.
- `po-el-high3/cp-2-cleared-gorilla t2763`: in the yard, the line "The elephant trumpets — the infected are coming!" on screen,
  the boss bar at about 70 %. All raw frames are in the session scratchpad `l8-po-animals/frames/` (captures are git-ignored).

## Rows
- `QA_ACCEPT_ROOT=test-results/accept-lane4 npm run qa:accept -- --level L8 --skip-browser`, both tiers, lane head before the
  elephant retune: 0 fresh failing rows. L8-06 PASS, all other rows NOT CHECKED (same as main).
- **Checker changes, each proven with a receipt:**
  - L8-06: an airborne roof-climb monkey is not a ground sample (tick 7320, #413 and #416 at y 3-5 m).
  - L8-06: while the courier is sealed in a boss pen, a body outside that pen is excluded. This mirrors the existing rule
    (tick 9000, #480).
  - L8-02: the breach tick is read from the marker timeline. One courier death had shifted `breachedAt` from 1200 to 2044.
- **Threat audit** (`node --import tsx/esm tools/qa/threat-audit.ts --levels L8`): 0 passive threat flags. It does flag
  SLOW_FOLLOWER for 354, 356 and 392 at 93-94 % of the median. That is G-13, already a FAIL on main (354 at 88.5 %), and
  PARTIAL_LEVEL_SELECTION.
- **Tests:** `npx tsc --noEmit` clean, eslint clean on changed files. Remote runs passed:
  - `tests/engine/vehicles.test.ts` and `npcs.test.ts`;
  - `tests/nightly/mission-interactions.test.ts` (on the hotfix branch).

## Final rows (lane head a26467e5, after the elephant retune)
- `QA_ACCEPT_ROOT=test-results/accept-final npm run qa:accept -- --level L8 --skip-browser`, both tiers: 0 fresh failing rows,
  10 incomplete. L8-06 PASS, everything else NOT CHECKED (same as main).

## Open
- **Threat SLOW_FOLLOWER 354/356** (orchestrator: new on PROD batch217). Trace with `tools/qa/diag/l8-passive-lag.ts`
  (passive, seed 1, low, no campaign preset):
  - #354 is the corgi. It parks 22-25 m from the courier at the flamingo gate from tick ~6300 on. This is identical on base
    ac914c85, on 4cd70ef7 and on the lane head, so it predates this lane.
  - #356, cashier in slot 1, dies on base. It survives on the lane head, where the engaged soldiers cover the column, and its
    slow samples (1.5 m/s against a group median of 5) then count.
  - Not fixed. Next step: the companion's L8 arena wait (`src/sim/npc/Companion.ts`, `l8ArenaWait`) for a courier standing at
    the flamingo gate, and 356's catch-up pace.
- Primate/flamingo attacks on the waiting survivors (see above).
- G-13: porting the rest of 89f9f108 (separated reach, 1 m trail rows) moved the monkey-fight timing and dropped L8-06 high
  to 0. It was reverted; the patch is in the scratchpad (`g13-port.diff`).
- P2 `stuck-at-ring` (v2, cleared-gorilla): the elephant stood over the courier at the ring with a low bar for 20 s.

## Follow-up (orchestrator decisions, same evening)
- **Monkeys lob at the waiting group (3d5e38f4).** Every other monkey cycle, one monkey lobs debris over the fence at the
  nearest waiting survivor. Before the throw there is a telegraphed landing ring. The arc peaks at about 5 m and clears the
  3 m gate barrier. A lob that lands within 2 m of a survivor does 8 HP and the debris knockdown; against her the damage is
  unchanged at 30. The animal stays in its pen.
  - Native run with the handgun (a longer fight): 3 lobs, 1 hit a survivor for 9 HP.
  - Native run with the MG: unchanged, high 0 deaths, low 1 death.
- **Corgi #354 (4ef92b10).** From where it parked there was no route at all on the 0.65 m infected bake. More than 10 m from
  its lookout it now routes on the 0.4 m follower grid. Threat audit: the SLOW_FOLLOWER:354 flag is gone (102 % of the
  median).
- **#356 (slot 1).** It stays 1–2.5 m behind the courier the whole time. Its slow samples come from settling into its slot,
  not from falling behind, so it was left unchanged (94 %).
- **#392 (94 %)** is a soldier who now stops to shoot (item 4). This is a trade-off of item 4.
- **Rows:** `QA_ACCEPT_ROOT=test-results/accept-fu` qa:accept L8 on both tiers: 0 fresh failing rows, L8-06 PASS.
  threat-audit L8: 0 passive threat flags. Remaining flags: SLOW_FOLLOWER 356 and 392 (G-13) and PARTIAL_LEVEL_SELECTION.
