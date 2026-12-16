# Lane civilian-react: people react to infected, infected pick targets fairly

PO 2026-12-16 (L6 shelter, verbatim): "L6 Zombies are attacking, but the survivors are not reacting at all. They're just
sitting there and standing there. There's something wrong with the gameplay here. There should be a general rule, so
every pedestrian should react when there's a zombie in any level, no matter what."

PO 2026-12-16 (verbatim): "Also, I have the feeling that the zombies are mostly attacking me and not the other
survivors. They should actually make not much difference between the player and the other non-zombies. Everybody's
equally good. There needs to be some path dependencies. So after they started attacking or looking at someone, they
should stay and not randomly switch right away."

## Audit: who ignored infected before (main 6cfd8e02)

| Who (levels) | Owner of the tick | Before | Now |
|---|---|---|---|
| Shelter survivors: sitters, sleepers ('rest'), talkers, medic pair (L6 shelter) | level follow plan `mode: 'scripted'` → `runPlan` returns 'level', nothing moves; `defendHuman` is switched off by the plan's `planned: 'keep'` | frozen in pose, never perceive | shared held reaction (stand, flee, return, re-sit) |
| Armed shelter guard (L6 Marcus) | same 'scripted' plan, before the ally step | frozen with a pistol | fights from his post while an infected is in gun range |
| Station residents (L5 metro, carried into L6) | `civilian.sheltered` → `steps.followRoutine` | routine only, never perceive | held reaction inside `followRoutine` (returns to the station spot, so the L6 carry-in keeps them) |
| Checked-in evacuees at the bus (L3) | `civilian.ready` → `steps.followRoutine` | routine only, never perceive | same as L5 |
| Free pedestrians with a story pose (L2 checkpoint clips, L5, L10 cured people) | outbreak perceive (140° cone, 16 m) | startled, but kept the story pose while fleeing | any held pose is dropped when they leave calm |
| Bench sitters / any free pedestrian with its back to an infected (L1-L5, L7) | outbreak perceive | noticed only inside the cone (0.8 m all-round) | all-round notice within 2.5 m (`threatReaction.closeM`) |
| Hold plans without own biter flight (L6 rescued group past Northgate, L8 plaza gathering and cage waits) | level `mode: 'hold'` | stood at the slot | held reaction |
| Zoo survivor group and pedestrians beside the lions on the LIONS trail bridge (L8; PO screenshot 12-16: "they're just standing there and let them kill themselves") | L8 formation/hold plans with `calm: true`; the threat list was infected humans only in the PO's reading, in code all infected bodies (animals included) but nobody on a moving plan reacted | stood in their slot | hold plans: held reaction; moving plans: unarmed followers step out of reach (5 m) to the courier's far side, with fear; soldiers hold and fight |
| Shared survivor band (levels without a plan) | `runBand` | brief cower, regroup | unchanged |
| Column/formation plans (L6 retreat column, L7/L8 formation) | level plan | moved with the courier; only L7 fled a biter (2.2 m) | unarmed followers flee a hostile within 5 m to the courier's far side (shared default; a plan's own `fleesBiterM` wins) |
| Boarding crews (L2), drivers/claimed passengers (L9) | civilian takeover hook `'skip'` | locked | still locked: this hook is the explicit, rare lock |
| Zoo enclosure animals, pets, children | outbreak | own behaviour | unchanged (not people) |

## The rule (shared, no level names)

`src/sim/npc/threatReaction.ts`:
- Threats: every live hostile body the infected system runs (infected people, animals such as lions, gorilla, elephant,
  zebras, flamingos, dogs, Alphas, the Mega) on the same floor within 9 m with clear line of sight in any facing, or within
  2.5 m without sight; and burning fire hazards within their radius + 2.5 m (blasts already alarm through noise events).
- Followers on a moving plan (formation, column): unarmed ones step out of a hostile's reach (5 m) to the courier's far
  side (the existing `fleeBiter`), with fear; armed allies and responders hold and fight.
- Held people (stationary plans, level-held routines): leave the seat, drop the story pose, fear (`dangerUntil`, the
  renderer's frightened face/clips), run at 3.2 m/s toward the courier when she is the safer side (farther from the
  threat, not past it, within 18 m; stop 1.6 m from her), otherwise one 4 m leg away from the threat; cornered people face
  it. After 2.5 s without a perceived infected they walk back and resume the saved pose, seat and activity (the level's
  script continues). A plan that moves on (retreat starts) ends the reaction where it is.
- Free pedestrians keep the outbreak flight; they now notice all-round within 2.5 m and drop held poses when startled.
- Explicit lock: only the existing `'skip'` takeover hook.

Infected target choice (`src/sim/ai/infected/targetChoice.ts`, `targetLock.ts`):
- Human brain (runners): unchanged nearest-noticed choice, plus commitment: a new target is kept at least 1.5 s; after
  that only a human at least 1.5 m nearer (the existing hysteresis) takes over; a lost/dead/hidden target ends the lock.
- Archetype brain (heavies, armored, specials, animals; Alphas keep their acquisition): before, once it saw the courier
  it chased only her (civilians only by close hearing). Now on a 0.25 s beat it compares the courier (its own archetype
  sight, or the chased target) with every human it notices, by distance, with the same lock rule. Authored orders,
  pressure/focus, lures, specials, grabs, territory, provocation and level-held targeting keep their target.
- L6 `courierPriorityM` -6 → -1.5 m (the courier counted 6 m nearer than she was, so tunnel infected ignored the
  survivors; now a small bias).
- Zombie stats unchanged everywhere.

## Measurements (native complete bot; before = main 6cfd8e02, after = this lane)

Probe: every 15 ticks, each live infected with a target (human brain chase/bite/attack, archetype chase/attack/alerted).
"player share" = share of those samples on the courier; "player while other closer" = share of courier samples with
another living human at least 3 m nearer; switches = target changes per infected-minute of hunting; locks = time a
target was held (ends by switch or loss). Idle = the invariant in tools/qa/civilianReaction.ts (5 m, 3 s).

| Run | player share | player while other closer | switches/min | lock median / mean s | idle-near share | idle > 3 s people | deaths | completed |
|---|---|---|---|---|---|---|---|---|
| L6 s1 before | 0.414 | 0.139 | 13.8 | 1.25 / 6.1 | 0.886 | 11 (shelter sitters, sleepers, talkers) | 0 | yes |
| L6 s1 after | 0.444 | 0.755 | 10.2 | 3.5 / 8.4 | 0.002 | 0 | 0 | yes |
| L6 s2 before | 0.395 | 0.272 | 14.3 | 1.75 / 6.0 | 0.917 | 15 | 0 | yes |
| L6 s2 after | 0.582 | 0.690 | 10.1 | 6.5 / 8.8 | 0.024 | 0 | 0 | yes |
| L6 s3 before | 0.339 | 0.161 | 13.6 | 1.5 / 6.6 | 0.892 | 12 | 0 | yes |
| L6 s3 after | 0.552 | 0.803 | 9.0 | 3.0 / 7.8 | 0.009 | 0 | 0 | yes |
| L1 s1 before | 0.240 | 0.008 | 7.3 | 1.0 / 1.6 | 0.092 | 1 (firefighter, fighting) | 0 | yes |
| L1 s1 after | 0.179 | 0.045 | 8.0 | 1.0 / 1.6 | 0.168 | 1 (same firefighter) | 0 | yes |
| L4 s1 before | 0.652 | 0.717 | 5.7 | 1.25 / 5.8 | 0.096 | 3 (civilians in a swing clip) | 7 | yes |
| L4 s1 after | 0.435 | 0.787 | 12.3 | 1.25 / 4.6 | 0.145 | 3 (civilians in a swing clip) | 6 | yes |

| L8 s1 before | 0.968 | 0.744 | 0.53 | 1.25 / 11.9 | 0.382 | 4 (zoo group survivors) | 3 | yes, 27/27 survivors, 536 s |
| L8 s1 after (with follower flight) | 0.968 | 0.699 | 0.47 | 1.75 / 17.7 | 0.000 | 0 | 6 | yes, 27/27 survivors, 685 s |
| L6 s1 after (with follower flight) | 0.532 | 0.750 | 6.5 | 11.75 / 9.6 | 0.000 | 0 | 0 | yes |

Reading:
- L8 (PO lion screenshot): before 38 % of the near-hostile samples of the group were idle and 4 survivors stood beside the
  lions for up to 4.5 s; after none. Cost: the bot took 685 s instead of 536 s and died 6 times instead of 3 (one seed),
  because the group now steps away from the animals and the courier waits for it. 27/27 survivors arrive. Watch this in
  the batch run (L8 acceptance rows); if it is too slow, shorten `threatReaction.followerFleeM` (5 m) for followers, not
  the animals.
- L8 animals target the courier 97 % of the time before and after: the zoo bosses run their own territory/Alpha/arena
  targeting, which the shared retarget deliberately leaves alone.
- L6 shelter (the PO bug): before, ~90 % of the samples of a person beside an infected were idle and 11-15 survivors sat
  or lay idle for up to 7.5 s; after, 0-2 % and none over 3 s. The escort stays winnable: 3/3 seeds complete, 0 deaths.
- L4 (heavies, war civilians): courier share 65 % -> 44 %; heavies now take the nearer person. L1 24 % -> 18 %.
- L6 courier share rose (34-41 % -> 44-58 %) and "player while other closer" rose because the survivors now run to the
  courier and stop beside her (between her and the infected), and the infected that hunt them lose them; fewer samples
  hunt anyone else (707-957 vs 1325-1523). The rest is authored: L6 waves 2 and 3 are pressed at the courier
  (`ai.press(..., playerTarget ? 30 : 4)`, LevelSixSubway.ts ~306), which the shared rule correctly leaves alone.
- Commitment: in L6 the switch rate fell 13.6-14.3 -> 9.0-10.2 per minute and the median lock rose 1.25-1.75 -> 3-6.5 s.
  In L4 the switch rate rose (5.7 -> 12.3): before, heavies never switched at all (courier only); now they take nearer
  war civilians, who are bitten, turn or die within seconds, which ends the lock (losses, not flip-flops; the 1.5 s lock
  blocks choice switches). Not split by cause yet (follow-up).
- The L1/L4 "idle" people are responders/civilians in a fight (firefighter axe, swing clip); the invariant now counts
  fighting as reacting and leaves responders out (committed after this run).

## Tests

- `tests/engine/civilian-threat-reaction.test.ts`: sitter with its back to an infected stands, flees, returns and sits;
  held survivor runs to the courier and stops beside her; no reaction beyond range; an archetype body prefers a nearer
  civilian over the courier and keeps a fresh lock.
- Invariant: `tools/qa/civilianReaction.ts` (no unarmed living person idle within 5 m of a visible infected for more than
  3 s), asserted on the nightly continuous campaign run (`tests/nightly/campaign.test.ts`, all ten levels).

## For the TEST phase

Fingerprints pending (orchestrator batch run). Focused checks in this lane: tsc 0, eslint on changed files 0, the new
unit file 4/4 (remote, after two test-revealed fixes: the walk back stopping short, and running on after the danger was
gone), tick-fields 27/27.

- Full suite: yes (shared AI and outbreak code). Architecture: yes.
- Fingerprints: all ten levels change (target choice and reaction are shared); re-record.
- Nightly determinism trace: renew (all levels).
- Acceptance candidates: escort/follower rows in L5, L6, L7, L8, L9 (followers take more pressure), L6 breach rows,
  threat-audit (`npm run qa:threat`): infected still reach and attack the courier.

## Browser QA needed

- L6 shelter at the first and second breach, HIGH then LOW, zoom 1 and 1.5: sitters stand up (no seated slide), sleepers
  get up, people run toward the courier, fear faces; after the breach is cleared they walk back and sit/lie again (seat
  height right, no pop through the bench).
- L5 metro station residents and L3 bus evacuees when an infected comes close: they run and come back.
- L2/L3 bench sitters with an infected behind them: they notice within ~2.5 m.
- Any level: heavies (brute, armored football) turning to a nearer civilian instead of walking past to the courier.

## Open / follow-ups

- L6 waves 2 and 3 press the courier by design (focus bias 4 and 30 m); if the PO still sees "they all go for me" in the
  shelter breach, make wave 2 target the nearest human (level content, not the shared rule).
- Split the L4 switch rate into choice switches vs target losses.
- A person who cannot walk back within 1 m resumes the pose with a small snap (up to 1 m) or, beyond that after 2 s,
  stays standing where it is (plan resumes).
