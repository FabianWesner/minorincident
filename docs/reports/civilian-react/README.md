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
| Shared survivor band (levels without a plan) | `runBand` | brief cower, regroup | unchanged |
| Column/formation plans (L6 retreat column, L7/L8 formation, L7 rocket hold with `fleesBiterM`) | level plan | move with the courier; L7/L8 flee a biter | unchanged (they already follow the courier); see open items |
| Boarding crews (L2), drivers/claimed passengers (L9) | civilian takeover hook `'skip'` | locked | still locked: this hook is the explicit, rare lock |
| Zoo enclosure animals, pets, children | outbreak | own behaviour | unchanged (not people) |

## The rule (shared, no level names)

`src/sim/npc/threatReaction.ts`:
- Perception: nearest live infected on the same floor within 9 m with clear line of sight in any facing, or within 2.5 m
  without sight.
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

## Numbers

See the "Measurements" section below (complete bot, seed 1, before = main 6cfd8e02, after = this lane).

## Tests

- `tests/engine/civilian-threat-reaction.test.ts`: sitter with its back to an infected stands, flees, returns and sits;
  held survivor runs to the courier and stops beside her; no reaction beyond range; an archetype body prefers a nearer
  civilian over the courier and keeps a fresh lock.
- Invariant: `tools/qa/civilianReaction.ts` (no unarmed living person idle within 5 m of a visible infected for more than
  3 s), asserted on the nightly continuous campaign run (`tests/nightly/campaign.test.ts`, all ten levels).

## For the TEST phase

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
