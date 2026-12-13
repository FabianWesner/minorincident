# g-l7-escort: L7 escort, measured over 30 seeds (no game change on this branch)

Lane `g-l7-escort` (Opus, gameplay only). Base: `lane/g-headless-qa`. Goal: fewer evacuees lost in L7 and no run near
the 60 % boarding line, with the same zombie stats and no target loosened.

## Result in one paragraph

No candidate is **clearly** better. The escort outcome is chaotic: one horde contact decides a run, and every change
helps some seeds while hurting others. The best candidate, **D: evacuees flee a biter from 3.5 m instead of 2.2 m**
(one L7 data value), loses 28 % fewer evacuees over 58 paired runs and raises mean and minimum boarding. But it is
worse on the default save (lost 33 → 58), it still leaves 4 runs below 60 %, and over seeds 1-15 alone it ties the
baseline. **It is not merged into `lane/g-l7-escort`.** It is committed on its own branch
`lane/g-l7-escort-flee35` for the orchestrator to take or leave. This branch ships only the measurement tool.

The more important finding: **the baseline does not meet the 60 % target on every seed.** The previous lane measured 6
runs, all ≥ 63 %. Over 60 runs (seeds 1-30, default and progressed save), 5 completed runs board fewer than 60 %
(2/24, 6/24, 8/24, 13/24, 13/24 evacuees), all on the progressed save. In 2 more runs (21 and 27 default) the QA bot
cannot finish L7 in 600 s: 10 courier deaths each.

## What changed (this branch)

| Commit                                                                                                                                | What                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `feat(qa): L7 escort measurement ...` (+1 follow-up, then moved into the L7 QA folder: shared tooling may not import a level package) | `tools/qa/acceptance/levels/L7/escortRuns.ts`: plays L7 with its QA bot through the headless game and counts the 24 roster evacuees (not the soldier escort): boarded, dead, turned, each loss with game second, place, distance to the courier and cause (regular, alpha, turned evacuee, soldier, courier); soldiers lost; seconds with an evacuee > 25 m behind; the largest tail distance. One JSON line per run. |
| `docs(g-l7-escort): ...`                                                                                                              | This report, the candidate patches (`candidate-*.patch`), every run (`runs/*.jsonl`), the batch script `l7eval.sh` and the paired comparison `cmp.py`.                                                                                                                                                                                                                                                                |

Usage: `npx tsx tools/qa/acceptance/levels/L7/escortRuns.ts --seeds 1,2 --saves default,progressed` (about 34 s per run on the Mac).
Batch: `sh docs/reports/g-l7-escort/l7eval.sh "$PWD" out.jsonl "1 2 3" 2`, compare:
`python3 docs/reports/g-l7-escort/cmp.py base=a.jsonl B=b.jsonl` (pairs only the runs both sets completed).

## Where evacuees are lost (traces, baseline)

- **Opening fight (x ≈ 185, t 20-30 s)** and **second street (x ≈ 120, t 35-45 s)**: the pressed runners engulf
  the rear of the column (9-20 infected within 3 m of each rear evacuee). Those evacuees stand in `flee`/`grabbed`
  because the bodies around them block every step. The courier runs on at 5 m/s, and the column soldiers follow her
  (they regroup beyond their 9 m leash), so nobody fights where the tail is. Seed 18 progressed: 14 evacuees held at
  x 184-187 for 18 s while the courier got 46-110 m ahead; 18 lost.
- **Junction (x 28-47, z 45-49, t 58-66 s)**: the same thing again, courier 17-60 m away.
- **Final corridor and bus queue (x -36 to -66, t 78-101 s)**: the column runs behind the courier into the 120-strong
  corridor horde; with a biter behind, the old flight point ("2 m beyond the courier") is in front of her, inside the
  horde. Boarding (one per 15 ticks) then queues evacuees while infected grab them.
- Causes: almost all bites by regulars. Turned evacuees biting neighbours: 3 of 147 baseline losses; Alphas: 2.
- Column soldiers: 8-13 of 16 soldiers die per run; the column's 8 are mostly grabbed far behind the courier by the
  corridor.

## Candidates (each measured on the same seeds, QA bot, default + progressed save)

Columns: completed runs both sets finished (paired); mean/median/min boarding of the 24 evacuees; runs below 60 %;
evacuees lost (dead + turned); split by save; courier deaths.

| Candidate                                                                                              | Paired runs              | Mean %   | Median % | Min %  | Runs < 60 % | Lost           | Lost default / progressed | Courier deaths            | Verdict                              |
| ------------------------------------------------------------------------------------------------------ | ------------------------ | -------- | -------- | ------ | ----------- | -------------- | ------------------------- | ------------------------- | ------------------------------------ |
| **Baseline**, seeds 1-30                                                                               | 58                       | 85.8     | 95.8     | 8      | 5           | 198            | 33 / 165                  | 47 (+2 runs not finished) |                                      |
| **D** flee radius 2.2 → 3.5 m (L7 data)                                                                | 58                       | **89.8** | 95.8     | **17** | 4           | **142**        | 58 / 84                   | 41 (finishes all 60)      | best; not clearly better (see below) |
| **R** flee to the least crowded side of the courier (shared reaction, L7-only user)                    | 58                       | 87.7     | 95.8     | 0      | 5           | 171            | 43 / 128                  | 49                        | not shipped                          |
| **A** far-follower flow field anchored on the courier, re-anchored every 3 m (the previous lane's (a)) | 20 (seeds 1-10)          | 84.8     | 95.8     | 46     | 2           | 73 (base 48)   |                           | 29 (base 13)              | worse, reverted                      |
| **A + E** A plus rear guard: column soldiers 4-7 follow the rearmost evacuee > 12 m behind             | 20                       | 75.0     | 83.3     | 12     | 6           | 120 (base 48)  |                           | 17                        | much worse                           |
| **D + R**                                                                                              | 31 (seeds 1-15, stopped) | 82.8     | 91.7     | 33     | 5           | 128 (base 100) |                           | 25                        | worse                                |
| **C** neighbours step away from a turning evacuee                                                      | not run                  |          |          |        |             |                |                           |                           | targets 3 of 147 losses              |

D in detail (paired, per run better / worse / same vs baseline): seeds 1-10 10/5/4 (19 paired), 1-20
20/12/8, 21-30 7/6/5, all 27/18/13. Seeds 1-15 alone: D and baseline both lose 100.

Why A (and the previous lane's similar fix) makes things worse: the far route works (stragglers close at ~6 m/s instead
of ~3), but they bring their pursuers to the courier. With A the courier died 8 times at the junction in seed 3
default (baseline: once, in the corridor), and three default seeds took 370-540 s. A tail that catches up is a horde
that catches up.

Why E made it worse: soldiers sent back to the tail leave the courier's front, get grabbed themselves, and the column
then has no escort at the next street.

### Seed table (evacuees boarded of 24; "bot stuck" = the QA bot did not finish L7 in 600 s)

| seed | save | base          | A   | A+E | R   | D   |
| ---- | ---- | ------------- | --- | --- | --- | --- |
| 1    | defa | 21            | 24  | 21  | 24  | 22  |
| 1    | prog | 19            | 11  | 3   | 23  | 24  |
| 2    | defa | 24            | 13  | 24  | 20  | 24  |
| 2    | prog | 16            | 17  | 13  | 20  | 21  |
| 3    | defa | 15            | 14  | 16  | 24  | 21  |
| 3    | prog | 22            | 17  | 8   | 23  | 23  |
| 4    | defa | 24            | 24  | 20  | 24  | 23  |
| 4    | prog | 22            | 24  | 15  | 24  | 23  |
| 5    | defa | 24            | 24  | 23  | 24  | 24  |
| 5    | prog | 18            | 18  | 14  | 22  | 24  |
| 6    | defa | 24            | 24  | 24  | 24  | 24  |
| 6    | prog | 19            | 23  | 23  | 21  | 24  |
| 7    | defa | 23            | 24  | 24  | 24  | 24  |
| 7    | prog | 20            | 20  | 11  | 17  | 22  |
| 8    | defa | 24            | 24  | 23  | 24  | 24  |
| 8    | prog | 24            | 23  | 15  | 24  | 19  |
| 9    | defa | 24            | 24  | 24  | 24  | 21  |
| 9    | prog | 22            | 22  | 20  | 23  | 21  |
| 10   | defa | 23            | 23  | 18  | 23  | 9   |
| 10   | prog | 24            | 14  | 21  | 13  | 22  |
| 11   | defa | 24            |     |     | 24  | 17  |
| 11   | prog | 22            |     |     | 19  | 10  |
| 12   | defa | 24            |     |     | 15  | 23  |
| 12   | prog | 20            |     |     | 22  | 24  |
| 13   | defa | 23            |     |     | 21  | 23  |
| 13   | prog | 24            |     |     | 24  | 14  |
| 14   | defa | 24            |     |     | 24  | 4   |
| 14   | prog | 17            |     |     | 24  | 21  |
| 15   | defa | 24            |     |     | 18  | 24  |
| 15   | prog | 2             |     |     | 18  | 24  |
| 16   | defa | 24            |     |     | 16  | 24  |
| 16   | prog | 8             |     |     | 24  | 21  |
| 17   | defa | 24            |     |     | 24  | 23  |
| 17   | prog | 13            |     |     | 23  | 16  |
| 18   | defa | 24            |     |     | 24  | 24  |
| 18   | prog | 6             |     |     | 15  | 22  |
| 19   | defa | 18            |     |     | 23  | 24  |
| 19   | prog | 17            |     |     | 0   | 24  |
| 20   | defa | 23            |     |     | 23  | 24  |
| 20   | prog | 20            |     |     | 23  | 23  |
| 21   | defa | 0 (bot stuck) |     |     | 20  | 24  |
| 21   | prog | 23            |     |     | 22  | 20  |
| 22   | defa | 24            |     |     | 24  | 23  |
| 22   | prog | 15            |     |     | 23  | 20  |
| 23   | defa | 24            |     |     | 19  | 23  |
| 23   | prog | 24            |     |     | 13  | 24  |
| 24   | defa | 17            |     |     | 24  | 24  |
| 24   | prog | 24            |     |     | 24  | 18  |
| 25   | defa | 24            |     |     | 20  | 23  |
| 25   | prog | 24            |     |     | 24  | 24  |
| 26   | defa | 21            |     |     | 24  | 24  |
| 26   | prog | 19            |     |     | 24  | 22  |
| 27   | defa | 0 (bot stuck) |     |     | 23  | 24  |
| 27   | prog | 20            |     |     | 15  | 22  |
| 28   | defa | 24            |     |     | 24  | 24  |
| 28   | prog | 13            |     |     | 24  | 23  |
| 29   | defa | 23            |     |     | 23  | 23  |
| 29   | prog | 23            |     |     | 9   | 18  |
| 30   | defa | 24            |     |     | 24  | 24  |
| 30   | prog | 15            |     |     | 12  | 23  |

Runs are deterministic (seed 3 default re-run: identical). All runs on the Mac (darwin); Linux may differ per seed.
"default" is the L7 level-select preset; after one courier death the bot restarts from the start checkpoint, so most
default numbers are a second attempt. "progressed" adds two tiers of health, melee, speed and knockback.

## Decision and what it needs next (orchestrator / PO)

- **D (`lane/g-l7-escort-flee35`, one value)**: take it if fewer evacuees lost on average matters more than the
  default-save regression; it halves progressed-save losses (165 → 84 over 30 seeds) and finishes the two seeds the
  baseline bot cannot. My call was not to merge it under "clearly better".
- The real lever is design, not follower code: **the courier outruns a tail that is engulfed at every street fight**,
  and the escort soldiers go with her. Options that need a PO decision: the "Survivor under attack! Turn back!" warning
  plus a reason to turn back (the bot never does; a player might); fewer pressed runners in the opening pack; a
  boarding queue that is protected. None changes zombie stats.
- The acceptance target (≥ 60 % boarding) should be measured over ≥ 10 seeds of the **progressed** save: it is where
  the misses are.

## Tests run in BUILD

- `tests/engine/follower-flow-anchor.test.ts` (candidate A) and `tests/engine/follower-flee-biter.test.ts` (candidate R)
  passed with their candidate and failed (A) on the baseline; both were removed with their candidates.
- 300 headless L7 runs (baseline 60, D 60, R 60, A 20, A+E 20, D+R 31 partial, plus traces).
- The remote bundle (one job, all candidates) waited 90 min in the runner FIFO behind another lane and was cancelled;
  everything above ran locally, at most 2-3 runs in parallel when `mac-ok.sh heavy` said GO (I overran that once
  with three parallel runs early on).

## For the TEST phase

This branch (from `npm run test:changed -- --plan --base lane/g-headless-qa`):

- Vitest deferred: none
- Full suite needed: no
- Architecture guards: yes (an import line changed: the new tool imports L7 services)
- Fingerprint levels: none
- Acceptance: none
- Note (lessons 2026-12-09): a new file under `tools/qa` may change the acceptance observer hash and empty the status
  sheet; the file is a standalone script that no acceptance run imports.

If `lane/g-l7-escort-flee35` is taken: fingerprints **L7** (expected to change from the first biter within 3.5 m of an
evacuee, ~t 20 s), its nightly determinism trace for L7, deferred tests `tests/qa/invariants/waves.test.ts`,
`tests/shared/architecture/level-owned-reads.test.ts`, `tests/qa/invariants/contract.test.ts`,
`tests/engine/l4-contact.test.ts`, and acceptance L7-05, L7-08, L7-09, L7-10.

## Browser QA needed

None for this branch (tool and docs only). If D is taken: L7, high then low, zoom 1 and 0.5, t 20-30 s (opening fight
east of x 185) and t 78-100 s (corridor and bus queue): evacuees breaking formation earlier when an infected comes
within 3.5 m must read as fleeing toward the courier, not as jitter or running into walls.
