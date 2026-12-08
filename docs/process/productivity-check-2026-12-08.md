# Productivity check after the cleanup (2026-12-08)

Question (PO): does the cleanup give a measurable productivity uplift?

Method: Sol 6.1, medium effort, same task text, three runs per task on 2ec5b109 (30 November, before the cleanup) and 1c113af1 (7 December, cleanup merged). Exports without git history, alternating order, hidden checks that failed on both starting points.

| Task | Correct | Minutes | Input tokens (k) | Tool calls | Files changed in src |
|---|---|---|---|---|---|
| L5 survivors +25 % health | 3/3 and 3/3 | 1.2 -> 1.3 | 470 -> 476 | 12 -> 12 | 1 -> 1 |
| No attacks for 3 s after a respawn, all levels | 3/3 and 3/3 | 2.1 -> 2.0 | 754 -> 754 | 15 -> 16 | 1.7 -> 4.3 |
| L8 trumpet brings too few infected (find the cause) | 3/3 and 3/3 | 1.9 -> 1.5 | 723 -> 516 | 17 -> 13 | 1 -> 1 |
| All | 9/9 and 9/9 | 1.7 -> 1.6 | 649 -> 582 | 15 -> 14 | 1.2 -> 2.1 |

Result: no general uplift on small tasks. Finding the cause of a level bug was about 20 % faster with about 30 % fewer tokens; every run on the new code was faster than every run on the old code. The shared rule touched more files on the new code.

Limits: three runs per task, small tasks that every run solved, one model. Large changes across levels, review and rework were not measured. Merged lanes needing rework: 50 % before (87 of 172) and 50 % during the cleanup (27 of 54).

Code: 2.33 -> 1.99 million tokens, shared code 2.22 -> 1.41 million, shared files that name a level 97 -> 18, cross-level imports 2 -> 0.
