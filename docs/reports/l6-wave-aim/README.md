# Lane l6-wave-aim (follow-up of civilian-react)

Decision (orchestrator, PO 12-16 "Everybody's equally good"): L6 breach two (wave 2) and the recurring retreat pressure
(wave 3) press the nearest living human, the courier or a survivor, with the shared 1.5 m target hysteresis
(`targetChoice.switchM`), instead of the courier (focus bias 30 m / 4 m before). Wave 4 keeps its nearest-survivor
target, waves 1 and 5 the courier.

Native complete bot (seed-matched, same tree with and without the change):

| L6 seed | courier share before | after | switches/min before | after | median lock s before | after | deaths before / after | idle-near-threat |
|---|---|---|---|---|---|---|---|---|
| 1 | 0.426 | 0.478 | 8.7 | 7.5 | 7.0 | 10.75 | 0 / 0 | 0 / 0 |
| 2 | 0.478 | 0.556 | 14.2 | 9.5 | 2.5 | 12.25 | 0 / 0 | 0 / 0 |
| 3 | 0.555 | 0.576 | 11.4 | 11.4 | 7.0 | 7.0 | 0 / 0 | 0 / 0 |

All six runs complete. "Nearest human" raises the courier share slightly: she covers the column, so she is usually the
closest human to the arrivals; before, part of wave 3 was pressed at the nearest survivor behind her. Fair by distance,
not "fewer on the courier".

L8 follower step-away (`threatReaction.followerFleeM`), seed 1, on main a00fbf18 (with l8-arenas-2):

| step-away | completed | time s | deaths | survivors | idle-near share | idle > 3 s |
|---|---|---|---|---|---|---|
| 5 m (kept) | yes | 497 | 5 | 12/28 | 0.000 | 0 |
| 3 m | yes | 416 | 1 | 8/28 | 0.007 | 0 |

With l8-arenas-2 the 5 m step-away is already within the pre-lane time (536 s), so it stays at 5 m. On the tree before
l8-arenas-2, 3 m left L8 unfinished (1200 s budget, 12 deaths). Survivors arriving fell from 27/27 (before l8-arenas-2)
to 8-12/28 on both settings: that comes with the l8-arenas-2 merge, not with the step-away; check it in the batch.

Focused checks: tsc 0, eslint (changed files) 0, tests/engine/civilian-threat-reaction.test.ts 4/4. Fingerprints pending
(L6 changes).

Browser QA needed: L6 breach two and the retreat pressure (zoom 1, HIGH): arrivals go for whoever is closest, survivors
included, and keep that target instead of flicking between people.
