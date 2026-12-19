# Figure AI review (lane figure-ai, 2026-12-19)

PO request: "have a Fable agent review and optimize the "intelligence" of all figures (peds, police, Zombies, etc), to
make them move more clever, autonomous, and natural."

## How it was reviewed

- Code read: infected human brain and archetype brain (`src/sim/ai/infected/humanBrain.ts`, `archetypeBrain.ts`,
  `routing.ts`), steering core (`src/sim/steering/steer.ts`), pedestrians and panic (`src/sim/outbreak/Outbreak.ts`,
  `ThreatScan.ts`, `npc/threatReaction.ts`), followers (`src/sim/followers/controller.ts`, `band.ts`), facing
  (`src/sim/locomotion/AgentMotion.ts`). Allies (`outbreak/AllyTactics.ts`) and traffic (`npc/Traffic.ts`) were only
  skimmed; animals, the corgi and vehicles were observed through the probe only, not read in depth.
- Measured: `tools/qa/figure-ai/probe.ts` plays each level with the native complete bot (seed 1) and samples every living
  figure 10 times a second: direction reversals (oscillation), facing flips (spins), bodies that should travel but do not
  (stuck), bodies inside each other (stacking), on how many sides chasers stand around the courier (sides), calm people
  beside an infected, and flight towards an infected. `tools/qa/figure-ai/watch.ts` dumps one entity's AI state at given
  ticks. Positions are world metres (x, z); ticks are 60 per second from level start.
- Limits: one seed and one bot per level. The bot fights standing, so it under-samples "chased while running". Counts
  from two runs differ by run divergence alone; only large differences mean something.

## Findings, ranked by how much a player notices them

| #   | Who                | What it looks like                                                                                                                                                                                                                                                                                                          | Evidence (level, position, tick)                                                                                                                                                                                                                                                                                                                                                                | Status                                                                                              |
| --- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 1   | Pedestrians        | A fleeing person runs on the spot against a wall for many seconds. The refuge it chose has no route from where it stands (or its gathering spot is 1 m away behind a body), and the choice never changes.                                                                                                                   | L1 `npc.suburban-mom` #26 at (-2.1, 17.0), ticks 4842–5922 (18 s, refuge-door-24, route retry strikes 7 → 17). L4 #55 at (67.0, 41.5) and #56 at (68.4, 45.1), ticks 2208–2808; #55 stood 0.9 m from its spot. L8 zookeeper #44 and child #34 at (62.5, 61.8), ticks 4896–5514. Stuck-in-flight windows per run: L1 28, L4 217, L8 459.                                                         | Fixed                                                                                               |
| 2   | Survivors, allies  | A follower in a group flips its facing by 180° several times a second, and steps back and forth on the spot. The facing snapped to every tick's displacement, including the push of a neighbour; the stepping comes from (a) a slot that lies behind the follower and moves towards it, (b) a queue pressing into one gate. | (a) L8 survivor #19 at (21.6, 60.7), ticks 3390–3456: yaw +2.0 / −1.9 alternating while the courier walks away; its slot was at (16.5, 63.4) moving +x at 4.4 m/s. (b) L8 gate queue, survivor #10 at (0.0, −13.5), ticks 4720–4790, six more around it (ticks 4776–4914). Facing flips (> 2.4 rad in 0.2 s) per run: survivors L8 2210, L6 185, L7 106, L5 76; allies L4 1468, L3 787, L7 433. | Facing fixed (bounded turn rate, no turn towards a push). The stepping itself is open (Open 8).     |
| 3   | Infected (walkers) | A group chasing the running courier trails behind her in one clump and arrives from one side. Every chaser aims at her current position.                                                                                                                                                                                    | With four or more chasers within 8 m, they left an empty arc of more than 225° in 80 % of the samples in L1, 68 % in L2, 66 % in L8, 82 % in L10 (mean widest gap 278° in L1). Scene Lab, 12 runners behind a courier running a line: one tight clump for 10 s.                                                                                                                                 | Open 1. "Pursuit lines" (cut ahead, flank to a side) were built, measured and removed: see below.   |
| 4   | Pedestrians        | People stand calm with an infected a few steps behind them: they notice only inside a 140° view cone, or a scream within 12 m, or at 2.5 m. People next to a panicking crowd keep their routine (panic spreads only in L2, through a level hook).                                                                           | Calm (not sheltering) person-seconds within 5 m of a living infected: L1 7, L2 43.                                                                                                                                                                                                                                                                                                              | Open 11. Two shared rules were built, measured and removed: see below.                              |
| 5   | Infected (walkers) | Several searchers stand in one clump at the last-known point.                                                                                                                                                                                                                                                               | L7 runners #392, #398, #399, #414, #459, #360 at (175.4, 13.4), y 3.4 (raised deck), ticks 4056–4350; all search origin (174.71, 12.74), up to 15 search episodes each.                                                                                                                                                                                                                         | Open 2                                                                                              |
| 6   | Infected (walkers) | Chasers 3–4 m from the courier step back and forth.                                                                                                                                                                                                                                                                         | L3: 16 events, e.g. #595 at (39.2, −10.2) tick 10938; #579, #547, #571, #453 together at (76, 3–5), ticks 12864–12924.                                                                                                                                                                                                                                                                          | Open 3                                                                                              |
| 7   | Infected           | A body that heard a noise walks to it and then stands motionless there.                                                                                                                                                                                                                                                     | L3 runners #130, #151, #188, #196, #204 at (−156.9, −31.7), ticks 1608–4194. L4 Alpha #204 at (−41.7, 7.1), ticks 2892–3972 (18 s).                                                                                                                                                                                                                                                             | Open 4                                                                                              |
| 8   | Infected (heavies) | Heavies jitter while staggered or idle.                                                                                                                                                                                                                                                                                     | L4 brute #176 at (−23.0, 1.2) tick 2682 (stagger), firefighter #155 at (−18.0, −17.1) tick 4908 (idle), #205 (−21.6, −15.2) tick 5928.                                                                                                                                                                                                                                                          | Open 5                                                                                              |
| 9   | Corgi / survivors  | The corgi stands inside a survivor.                                                                                                                                                                                                                                                                                         | L7: 45 pair-samples (0.5 s each) of corgi + survivor closer than 0.3 m.                                                                                                                                                                                                                                                                                                                         | Open 6 (not reproduced in the final run; needs a look in Scene Lab)                                 |
| 10  | Animals            | An elephant steps back and forth on the spot.                                                                                                                                                                                                                                                                               | L8 `infected.elephant` #47 at (94.2, 41.5), ticks 5988 and 11022.                                                                                                                                                                                                                                                                                                                               | Open 7                                                                                              |
| 11  | Infected (far)     | Bodies in `chase` that do not move, far from the player.                                                                                                                                                                                                                                                                    | L8 runner #75 at (−1.2, −115.2), ticks 1326–1566 (185 m away). L9 Alphas #171, #172 at (−188.6, −322.8), ticks 2334–2574. L10 crawler #9 at (594, −8), ticks 144–864.                                                                                                                                                                                                                           | Not a defect as far as checked: staged encounter actors held until the courier arrives; off screen. |

Not found by the probe: bodies standing inside each other among infected or pedestrians (0 pair-samples in all ten
levels), and whole groups moving in lockstep (speeds, reaction times, cower phases and wander beats are already spread
per entity).

## Reviewed, no change proposed

- Infected perception and search: sight with memory (`seenX/Z`, `seenTick`), last-known-position search with seeded
  probes and a double-back, herd cues from neighbours, noise attraction, six-second ignore after a failed chase. This is
  in place and works; finding 5 is a clump at one spot, not a missing search.
- Allies (police, soldiers, armed civilians): backstep facing the threat, sidestep out of a teammate's line of fire,
  spread from neighbours, reposition every few shots, low cover first, pairs flank to one side, view-bound behaviour,
  callouts. One oscillation event in L3 in ten levels. Not changed.
- Speed tiers and reaction times of infected are spread per entity by a golden-ratio sequence; no change (and no stat
  was touched).

## Open items (not done in this lane)

1. **Chasers that spread, cut off and surround.** Two things are open here.
   - _On the move._ Pursuit lines were tried in this lane: each infected kept a line for life (tail, cut ahead of her,
     flank to its own side), with the offset fading out close to her. In Scene Lab the pack opened into a loose wedge
     with two or three bodies out to the sides. The threat audit rejected it: in the L2 bridge kiting stage the attack
     starts in 20 s fell from 5 to 1 and the landed hits from 2 to 0 (`L2/KITING_LANDED_HITS_BELOW_2`), with 3 s without
     any threat near the courier. A flanker runs at a point beside a courier of its own pace and never closes; a cutter
     runs at a point beyond a retreating courier. Dropping the cut line and keeping two flankers in five failed the same
     stage. A version worth trying: only infected clearly faster than her flank, and only until they are level with her.
     It needs the kiting stages of every level as its test, not a bot that stands and fights.
   - _Standing._ Ring slots (`takeRingSlot`) are active only in L4 (`courierRingMaxM`). Turning them on for all levels
     makes fights visibly smarter but changes how every stand-and-fight plays, including the PO-accepted L1, L3 and L6.
     Needs a PO decision and a threat audit per level.
2. **Search clump (L7 raised deck).** Searchers that find no clear probe around the last-known point should spread along
   the deck or give up sooner.
3. **Chaser back-and-forth at 3–4 m (L3).** Likely the hold-at-arm's-reach rule against a kiting courier; needs a trace.
4. **Standing at a heard noise.** An arrived body should look around / mill within a few metres (the human brain already
   searches around an alarm; the archetype brain idles).
5. **Heavies jitter in stagger/idle (L4).**
6. **Corgi inside survivors (L7).**
7. **Elephant back-and-forth (L8).**
8. **Followers stepping back and forth (L8: 20 events and 733 facing flips per run remain).** Two causes are known: a slot
   behind the follower that is on its way to it, and a queue pressing into one gate. A "wait for the column" rule was
   tried and removed: it fixed the traced case but raised the L8 count from 20 to 31 events (the hold/walk decision
   toggled as the courier turned). The next attempt should give the hold a hysteresis, and make gates a real queue (one
   at a time, the rest a step back).
9. **Trapped pedestrians.** L1 #26 (bus stop bench at (−0.1, 24.0)) and the L8 pair stand in a walk-grid pocket with no
   route to any refuge. They now cower instead of running on the spot, but the pockets are level-layout defects worth
   fixing at the source.
10. **Drivers, vehicles, zoo animals, the corgi:** observed only through the probe. A dedicated pass is still open.
11. **Pedestrians that notice sooner and panic together.** Tried in this lane and removed: (a) an infected in chase or
    attack is heard within 6 m whatever the facing; (b) panic spreads in every level, and the witness flees from what
    the runner flees from. Both worked on their own numbers (calm beside an infected: L1 7 → 1 person-seconds, L2
    43 → 3; L1 spread still 51–54 infected at +120 s against a target of 15). The L8 threat audit rejected them: the
    zoo crowd flees earlier and across the escort's route, and the slow-follower flags rose from 4 on main to 8 with
    the hearing rule alone and 6 with the contagion alone (2 with neither). With all rules on, the L2 bridge
    checkpoint also took 452 s instead of 160 s on seed 1 (each rule alone: 150–168 s). A next attempt has to solve
    the L8 escort pace first (its followers are borderline on main), or keep fleeing people off the escort's lane.
