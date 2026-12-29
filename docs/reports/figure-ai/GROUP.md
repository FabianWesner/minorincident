# Lane figure-ai-2: groups that walk with the courier (2026-12-19)

PO request: "also improve swarm behaviour (in those levels where I walk with a group of survivors or police)."

Branch `lane/figure-ai-2`, on top of `lane/figure-ai` (flight watchdog, facing). Base for every "before" number here is
`lane/figure-ai` at `1fad26810`.

**Short version.** Three shared rules ship and the threat audit is clean with them (0 fail flags on L1–L10; main has 4
slow-follower flags on L8). The measured gain is modest: the band keeps more room between people (L5 nearest neighbour
0.78 m → 0.97 m), L8 stop-go behind a running courier falls by a third on seed 1, and a group that waits while she
moves around shuffles far less (L8 without fights: 37 → 10 episodes). **The metric I was asked to cut, back-and-forth
episodes in the ordinary L8 bot run, did not move (15 → 15 on seed 1, 9 → 9 on seed 2).** Its main cause sits in the
L8 level plan, not in shared code (see "What is still wrong").

## What ships

| Rule                           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Where                                                    |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **Slot exchange**              | Every 0.5 s two walking followers trade their slot indices when that shortens their two walks together by more than 1.5 m. After a corner, a U-turn or a fight the people next to her take the near places; nobody walks through the group (or against the column) to a place at its far end. Formation followers trade among themselves, band followers among themselves; authored places, held people, people in cover or on an arena wait are never traded. | `src/sim/followers/slotSwap.ts`, `Followers.tradePlaces` |
| **Target commitment**          | A formation place that jumps more than 4 m in one tick (the formation is re-laid: trail to rows when she stops, a regroup slot) is walked to only once it has held for 20 ticks. A place that flips back sooner is never chased.                                                                                                                                                                                                                               | `controller.ts` (`committedTarget`)                      |
| **Personal space in the band** | Walking rows of the shared band are 1.0 m apart (was 0.7 m) and the rear row stands 0.8 m off the centre line (was 0.6 m): nearest neighbour 1.08 m instead of 0.92 m, both rows still inside the 2–5 m band (2.7 m and 3.7 m back). At rest a follower with a groupmate closer than 1 m takes a slow step away, staying 2–4.7 m from her; nothing pulls it back, so the group settles as a loose cluster.                                                     | `band.ts` (`bandRows`), `personalSpace.ts`               |

Shared code only, no level names, deterministic (stable order by entity id, no chance). No stat touched. The transient
controller state (`commits`, `walking`) is cleared on a checkpoint restore like the trail.

## Tried and removed

| Rule                                                                                                      | Why removed                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Slot riding: near a moving slot the follower matches the slot's velocity instead of arriving and stopping | In the passive L7 run (no player attacks) the whole group of 24 was caught and turned; base finished in 153 s. In bot runs it raised "in her lane" (L8 49 → 90 samples). |
| Target commitment for every place, 2 m / 30 ticks                                                         | `qa:threat` L7 + L8: 9 flags alone, 13 together with the exchange (main: 4).                                                                                             |
| Target commitment 4 m / 45 ticks                                                                          | 9 flags.                                                                                                                                                                 |
| Commitment also for authored places (a plan's own slot)                                                   | New flag `L4/wave/breach-south:WAVE_FIRST_ATTACK_OVER_20_SECONDS`.                                                                                                       |

The L8 slow-follower count is very sensitive: it compares each follower's median walking speed with the group's, and
with 24 followers any change moves somebody across the line. Counts seen in this lane for L8: main 4, base 2, exchange
alone 4, exchange + commitment (2 m / 30) 10, (4 m / 45) 8, (4 m / 20) 2, shipped set 0. The shipped parameters pass,
but a different seed set could flag one follower again; treat 0 as "inside the noise", not as a fix of L8 pace.

## Numbers before → after

`tools/qa/figure-ai/probe.ts` (new `group` section; `--passive` plays the native route without player attacks and
without incoming damage, which removes the bot's fights as a noise source). Followers on a deliberate arena wait are
left out. One run per cell.

| Level, run                      | Followers (person-s) | Back-and-forth episodes | Stop-go        | Jams   | In her lane (samples) | Lag behind her, median / p95 (m) | Nearest groupmate, min / median (m) | Regroup after a fight, median / max (s) |
| ------------------------------- | -------------------- | ----------------------- | -------------- | ------ | --------------------- | -------------------------------- | ----------------------------------- | --------------------------------------- |
| L3 squad, seed 1                | 523                  | 0 → 0                   | 3 → 3          | 0 → 0  | 6 → 6                 | 4.63 / 9.55 (same)               | 0.68 / 0.81 (same)                  | 0 / 0                                   |
| L3 squad, seed 2                | 740                  | 0 → 0                   | 11 → 11        | 0 → 0  | 0 → 0                 | 4.55 / 7.95 (same)               | 0.68 / 0.76 (same)                  | 0 / 2.2                                 |
| L5, seed 1                      | 559 → 570            | 0 → 0                   | 0 → 0          | 0 → 0  | 8 → 15                | 2.30 / 3.81 → 2.35 / 3.79        | 0.69 / 0.78 → 0.69 / **0.97**       | 0 / 0                                   |
| L5, seed 2                      | 727 → 778            | 0 → 0                   | 5 → 1          | 0 → 0  | 13 → 15               | 2.34 / 4.05 → 2.35 / 3.92        | 0.68 / 0.73 → 0.68 / **0.88**       | 0 / 0                                   |
| L6, seed 1 and 2                | 4245, 4338           | 0 → 0                   | 20 → 20, 2 → 2 | 0 → 0  | 855, 896 (same)       | same                             | same                                | same                                    |
| L7, seed 1                      | 3732 → 2803          | 0 → 0                   | 82 → **52**    | 5 → 6  | 12 → 7                | 6.01 / 12.43 → 5.85 / 11.10      | 0.68 / 0.79 → 0.68 / 0.77           | 2.2 / 2.2 → 2.1 / 5.8                   |
| L7, seed 2                      | 3840 → 3440          | 0 → 1                   | 87 → **119**   | 14 → 7 | 0 → 5                 | 5.99 / 11.35 → 6.48 / 14.38      | 0.68 / 0.78 → 0.68 / 0.79           | 3.1 / 7.4 → 4.2 / 6.7                   |
| L8, seed 1                      | 4469 → 4250          | **15 → 15**             | 204 → **137**  | 4 → 2  | 49 → 52               | 7.09 / 21.82 → 6.84 / 21.08      | 0.68 / 0.80 → 0.68 / 0.75           | 0 / 8.8 → 0 / 9.5                       |
| L8, seed 2                      | 4664 → 4665          | **9 → 9**               | 154 → 145      | 10 → 5 | 13 → 11               | 7.50 / 20.36 → 7.77 / 26.27      | 0.68 / 0.74 → 0.68 / 0.72           | 1.4 / 13.2 → 2.5 / 6.6                  |
| L8, passive (20 min, no fights) | 4884 → 9836          | 37 → **10**             | 21 → 15        | 0 → 0  | 6 → 0                 | 5.94 / 9.27 → 2.86 / 6.31        | 0.68 / 0.85 → 0.68 / 0.71           | 0 / 0.4 → 0 / 0.1                       |

- Back-and-forth: four or more travel reversals within 3 s. Stop-go: a walking follower stops dead while she runs on
  and it is more than 3.5 m behind. Jam: a follower more than 8 m behind a running courier nets under 0.3 m in 2 s.
  In her lane: a follower 0.3–2 m straight ahead of a running courier.
- L3, L6 are bit-identical runs: the squad and the L6 column use their own plans (no formation followers, no band).
  L4 squad Bravo, L9 and L10 allies do not follow on foot through the shared follower plans; the probe sees no
  follower there. **Police/soldier groups are unchanged by this lane.**
- L1, L2, L3, L4, L6, L9, L10 bot runs are identical to base. L5 finishes 9 s (seed 1) and 22 s (seed 2) later.
  L7 seed 1: 142 → 108 s, deaths 1 → 0. L8 seed 1: 461 → 427 s, deaths 3 → 1; seed 2: 413 → 436 s, deaths 1 → 2.
  Every level finishes on seed 1.
- L6 "in her lane" (855 samples) is the level's design: in the retreat the survivors walk ahead of her.

### What is still wrong, and where it comes from

- **L8 back-and-forth (15 and 9 episodes per run).** Traced on base, survivor #4 at (−40.4, −33.4), ticks 6300–6400:
  its goal flips between (−43.2, −33.2) and (−37.0, −33.2), 6 m apart, each time the fighting courier stops or starts,
  and it runs at 5–6 m/s to whichever is current. The two points come from the L8 plan: the trail formation is active
  only while her speed is above 0.8 m/s, the rows formation otherwise, and a far follower gets a far-route waypoint in
  between. The shared commitment rule catches this only when it is strict enough (2 m / 30 ticks cut the episodes from
  15 to 8), and that setting fails the threat audit. The clean fix is in the L8 plan: decide "she travels" with a
  hysteresis (e.g. on for 0.5 s above 1.5 m/s, off after 1 s below 0.5 m/s) instead of the instantaneous 0.8 m/s.
  That is level code and needs its own L8 audit.
- **Stop-go (L8 137–145, L7 52–119 per run).** About half are blocked bodies at corners and gates (the "blocked"
  share in the probe), the other half the follower's own stops. Not solved.
- **The band is still a tight group to the eye.** One metre between people is what fits a 2–5 m band with five
  followers (L5-08). In the capture the five still read as one cluster. Real personal space (1.5–2 m) needs the band
  widened to about 2–7 m: a PO decision on L5-08 and L3-06.
- **Threat response and re-forming** were reviewed, not changed: unarmed followers already step to her far side from an
  infected in reach, armed ones hold and fight, the band cowers briefly and regroups; regroup after a fight takes
  0–2.5 s at the median, up to 13 s at worst in L8 (main and lane alike).
- **Passive L7 is fragile:** without player attacks the group of 24 is caught and turned on 1 of 3 seeds on base
  (seed 3) and on 2 of 3 with this lane (seeds 1 and 3). The threat audit has no flag for it and the bot runs finish
  with fewer deaths, but it is the one sign that the group may be a little easier to catch.

## Verification

- **Threat audit L1–L10 (local, 4 workers), final code: 0 fail flags.** L8: 0 slow-follower flags (main 4, base 2).
  L7 follower pace: 0. L2 kiting unchanged.
- Unit tests, `tests/engine/group-walk.test.ts`: 10 passed. Slot exchange (a reversed column trades places and every
  walk becomes zero; small gains are not traded; no flip-flop on a second pass; slots without a place stay), target
  commitment (smooth motion followed at once; a 20-tick flip-flop never chased; a held place taken after the settle
  time; fresh after a pause), personal space (step away at the shoulder; a clump of five settles and then stands
  still; band rows keep 1.05 m and stay inside the band).
- Remote bundle (`tools/qa/figure-ai/bundle.sh`, `SKIP_THREAT=1 SKIP_SIMS=1`): one job on the commit before the two fixes below.
  | Step | Result |
  | ---- | ------ |
  | `tests/levels` | 56 files, 171 tests passed |
  | batch project (`determinism`, `tick-fields`, `vehicles`, `l4-contact`) | 67 tests passed |
  | architecture project | 105 of 106 passed; 1 failed and was fixed after the run |
  | focused files | 176 of 179 passed; 3 failed |

  The failures, and what was done:

  - `runtime-field-owners` (architecture): the slot exchange read `SurvivorState.arenaWait`, a field only L8 writes,
    from shared code. The read was redundant (a follower on an arena wait has a hold plan and is not in the exchange)
    and is removed. Re-run locally: passed.
  - `npcs.test.ts` "followers: catch up … then walk in the slot": the test placed a follower on the old rear-row
    place (3.4 m back, 0.6 m to the side). It now reads the place from `bandRows`; the assertions are unchanged.
    Re-run locally: 22 of 22 passed. This is a test edit that follows an intended geometry change.
  - `render-contracts` flamingo test (model file missing in the `--no-assets` worktree) and `save-progression`
    (30 s timeout on the loaded runner; passes locally in 13.6 s): as in the first lane, not from this change.
    **The remote bundle was not repeated after these two fixes.** The L5, L7 and L8 bot runs were repeated after the
    removal and are identical in every probe number (time, deaths, every group metric).

- Complete bot, seed 1: 10 of 10 levels finish (table above).
- Fingerprints (local, tier high): against main's `base.json` the same 21 of 30 cases differ as on `lane/figure-ai` (L1–L9; L10 identical). Compared with `lane/figure-ai`, this lane changes only levels with a band or formation followers: L5, L7, L8 (the L1, L2, L3, L4, L6, L9, L10 bot runs are identical tick for tick).
- Step time: no measurable cost. L5 bot run, alternating base / lane twice, median tick 1.27–1.41 ms → 1.17–1.23 ms, p95 1.97–4.30 → 1.58–1.95 ms. The Mac was at load 20–30 during these runs (other agents), so this only says the exchange (every 30 ticks) and the room steps are not expensive. **Perf pending** for a quiet window (L8 after the breach, 24 followers).

## Capture

`group-sheet.jpg` (Scene Lab `specs/scenes/figure-ai-group-turn.json`, WebGL, high, zoom 1.5; top row base, bottom row
lane; frames 240 / 400 / 620 / 880): the courier runs east with five survivors, turns round, runs back through them,
turns again.

- Frame 240 (running straight): no visible difference. The five run as one tight cluster behind her in both rows.
- Frame 400 (just after the first turn): base, the group is bunched beside her; lane, one survivor has stepped out and
  the rest are slightly looser.
- Frame 620 and 880: the lane's group is a little more open; nobody stands in her lane in either row.
- Plainly: the change is small on screen. This scene shows the band of five; it does not show a door, an attack or a
  re-forming after a fight, and no capture of L8's column exists. Those are in "Browser QA needed".

## Browser QA needed

| Level | Where / when                                                              | Quality, zoom     | Check                                                                                                                                                    |
| ----- | ------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L5    | walking Harbor Street with 4–5 survivors, stop, turn back                 | high and low, 1.5 | People keep about a metre apart while walking; at a stop they shuffle apart once and then stand; nobody steps into her path; still 2–5 m behind (L5-08). |
| L5    | Metro shutter (Q-145)                                                     | high, 1.5         | Survivors do not merge at the shutter; the room steps do not push anybody into the shutter line.                                                         |
| L8    | after the breach, corner at (21.7, 61), ticks 3380–3470                   | high, 1.5         | The column rounds the corner without people running back against it; who is next to her takes the front places.                                          |
| L8    | courier fighting 10–14 m from the group, e.g. (−51, −29), ticks 6300–6400 | high, 1.5         | Rear followers still run to and fro between two spots (known, see above).                                                                                |
| L8    | pen gate queue at (0, −13.5)                                              | high, 1.5         | Unchanged by this lane: they wait facing the gate and shuffle.                                                                                           |
| L7    | corridor with the 24 survivors and the squad                              | high, 1.5         | Group keeps up (median lag about 6 m), nobody is left standing in the corridor.                                                                          |

## Tools

- `node --import tsx/esm tools/qa/figure-ai/probe.ts --levels L5,L7,L8 [--seed 2] [--passive]`: the `group` section of
  each level report holds the metrics above and up to ten findings per kind (id, tick, position, lag).
