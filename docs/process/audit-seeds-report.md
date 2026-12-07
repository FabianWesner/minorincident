# Audit seeds lane report — 2026-12-07

## sim-core 4.10 — seed-sensitive acceptance verdicts

**Status: partially addressed; remaining coverage is explicitly left open.** I consolidated the two-of-three counting rule in `tools/qa/seedVote.ts` and routed ordinary row votes and follower pace votes through it. Synthetic votes cover 3/3, 2/3, 1/3, and a missing seed; the follower pace option preserves its existing “two failures to fail” rule.

**Row explanation (two lines):** The shared voter and shared course clauses are implemented; extending every level-specific bot-course verdict is not complete: shared combat, reach, follower pace/waiting and announcement timing now consume full seeds 1–3; level-specific death, route and wave clauses still need wiring. Those rows remain single-seed; implementing them requires per-level receipt and threat-stage wiring, so no broader multi-seed pass is claimed here.

## Row classes

Fixed-fact rows remain one-run checks: authored counts and identities, caps, fixed coordinates, fixture checks, exact ledger facts, and other census or authored-data clauses. Bot-course rows require multi-seed voting: combat rate, bounded reach, death/survival outcomes, follower pace, route density/pace, and wave announcement/attack timing. Existing inconclusive-by-design clauses remain inconclusive.

| Acceptance family | Class | Current coverage |
|---|---|---|
| Shared G-13 follower pace, L5 G-13 waiting bound and L7-09 follower pace | Bot course | Two-of-three; shared voter now owns vote counting |
| L3-06 army survival and L3-11 attack rate | Bot course | Existing L3 seed receipts and two-of-three verdicts; shared voter owns vote counting |
| L5-05 combat, L5-09 route density, and L5-08 follower formation/rescue clauses | Bot course | Existing L5 three-seed acceptance receipts |
| Other shared combat targets (attack rate, first attack, bounded reach), G-22 cohort timing, and per-level death, route, follower, and wave-course clauses | Bot course | Shared clauses voted; level-specific clauses remain open |
| Authored counts, caps, fixed marker/coordinate checks, identity censuses, fixtures, and exact authored-data assertions | Fixed fact | One run |
| Clauses whose contract is explicitly inconclusive when their required window/sample is absent | Inconclusive by design | Unchanged |

The row-family inventory above marks each clause family by class; only the named existing multi-seed families currently receive multi-seed verdicts. The remaining bot-course family is the incomplete part of this row.

## Simulation cost

For a fresh `qa:accept --level all --skip-browser`, the original seed extras were 34 route invocations. L5 receipt reuse saves ten, then full extra receipts for the remaining nine levels add 72 (9 levels × 2 tiers × 2 policies × 2 seeds): **34 before / 96 after** extra simulations. Full seed receipts supply all shared clauses, rather than replaying per row.

The baseline has at least 84 complete-runner invocations: 40 seed-1 acceptance routes + 20 threat routes − 10 shared low/complete routes + 34 seed extras. The new count is 146, below twice 84 (168). Unchanged kiting, controlled fixtures, checkpoints and data-dependent L3 survival fallbacks only increase that denominator; no local full run was used to measure elapsed cost. Stationary/passive routes count because they invoke the complete bot runner.

The shared native rows now vote combat windups/rates, bounded reach, first attack, follower waiting, per-follower/per-phase pace, and opening-wave attack timing. G-22 admission counts remain seed-1 fixed facts. L3 army-line voting now also calls the shared voter. Existing L5 row votes are retained without voting an already aggregated clause a second time.

## Checks

- `node --import tsx/esm tools/qa/lint-ratchet.ts` — passed (2,002 files, 0 errors; 118 warnings).
- `npm run -s typecheck` — passed (both TypeScript configurations).
- `npm run -s lint` — passed (0 errors, 118 warnings).
- `npx vitest run tests/tools/gate-tools.test.ts --maxWorkers=1 --configLoader runner --reporter=default` — passed (8 tests).
- `npx vitest run tests/shared/architecture --maxWorkers=1 --configLoader runner --reporter=default` — passed (13 files, 109 tests).
- `npx vitest run tests/tools/seed-receipts.test.ts --maxWorkers=1 --configLoader runner` — passed (12 tests; full receipt reuse, shared combat votes, waiting bounds and missing evidence).
- No full local suite, browser run, or fingerprint run was started.

Continuation: L5 receipt reuse is implemented; broad bot-course voting remains open; the 180-row source inventory is now explicit. No inability to implement those requirements has been established.

## Explicit source-row inventory

Every numbered row of `docs/qa/level-acceptance.md` is listed below. Mixed rows must vote only their bot-course clauses; counts, caps, fixtures and authored data remain single-run checks. Browser/visual/performance/review evidence keeps its own contract and is not qualified by native seed votes.

| Row | Class | Seed disposition |
|---|---|---|
| G-01 | Browser / visual / performance / review | One run; outside seed voting |
| G-02 | Browser / visual / performance / review | One run; outside seed voting |
| G-03 | Browser / visual / performance / review | One run; outside seed voting |
| G-04 | Browser / visual / performance / review | One run; outside seed voting |
| G-05 | Fixed facts / controlled fixture | One run; outside seed voting |
| G-06 | Browser / visual / performance / review | One run; outside seed voting |
| G-07 | Browser / visual / performance / review | One run; outside seed voting |
| G-08 | Fixed facts / controlled fixture | One run; outside seed voting |
| G-09 | Browser / visual / performance / review | One run; outside seed voting |
| G-10 | Fixed facts / controlled fixture | One run; outside seed voting |
| G-11 | Fixed facts / controlled fixture | One run; outside seed voting |
| G-12 | Browser / visual / performance / review | One run; outside seed voting |
| G-13 | Bot course | Full-receipt pace and waiting votes; existing L5/L7 votes reused |
| G-14 | Fixed facts / controlled fixture | One run; outside seed voting |
| G-15 | Fixed facts / controlled fixture | One run; outside seed voting |
| G-16 | Fixed facts / controlled fixture | One run; outside seed voting |
| G-17 | Browser / visual / performance / review | One run; outside seed voting |
| G-18 | Bot course | One seed; bot-course clauses open |
| G-19 | Bot course | One seed; bot-course clauses open |
| G-20 | Fixed facts / controlled fixture | One run; outside seed voting |
| G-21 | Fixed facts / controlled fixture | One run; outside seed voting |
| G-22 | Bot course | Attack timing voted; admission counts remain seed 1 |
| G-23 | Browser / visual / performance / review | One run; outside seed voting |
| G-24 | Browser / visual / performance / review | One run; outside seed voting |
| G-25 | Browser / visual / performance / review | One run; outside seed voting |
| G-26 | Browser / visual / performance / review | One run; outside seed voting |
| G-27 | Browser / visual / performance / review | One run; outside seed voting |
| G-28 | Fixed facts / controlled fixture | One run; outside seed voting |
| G-29 | Fixed facts / controlled fixture | One run; outside seed voting |
| L1-01 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L1-02 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L1-03 | Browser / visual / performance / review | One run; outside seed voting |
| L1-04 | Browser / visual / performance / review | One run; outside seed voting |
| L1-05 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L1-06 | Fixed facts / controlled fixture | One run; outside seed voting |
| L1-07 | Bot course | Spread growth and observer mortality voted; initial five and provenance fixed |
| L1-08 | Bot course | One seed; bot-course clauses open |
| L1-09 | Fixed facts / controlled fixture | One run; outside seed voting |
| L1-10 | Bot course | One seed; bot-course clauses open |
| L1-11 | Fixed facts / controlled fixture | One run; outside seed voting |
| L1-12 | Browser / visual / performance / review | One run; outside seed voting |
| L1-13 | Fixed facts / controlled fixture | One run; outside seed voting |
| L1-14 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L1-15 | Fixed facts / controlled fixture | One run; outside seed voting |
| L1-16 | Bot course | One seed; bot-course clauses open |
| L1-17 | Browser / visual / performance / review | One run; outside seed voting |
| L2-01 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L2-02 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L2-03 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L2-04 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L2-05 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L2-06 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L2-07 | Bot course | One seed; bot-course clauses open |
| L2-08 | Bot course | Snowball and firefighter combat/turns voted; story-immunity invariant fixed |
| L2-09 | Bot course | Mortal death and camping pressure voted; protected counts cannot prove death |
| L2-10 | Fixed facts / controlled fixture | One run; outside seed voting |
| L2-11 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L2-12 | Bot course | Native rate and route density voted |
| L2-13 | Bot course | One seed; bot-course clauses open |
| L2-14 | Mixed: fixed facts + bot course | Side/alarm course outcomes voted; authored cluster counts fixed |
| L2-15 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L2-16 | Browser / visual / performance / review | One run; outside seed voting |
| L3-01 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L3-02 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L3-03 | Bot course | One seed; bot-course clauses open |
| L3-04 | Bot course | One seed; bot-course clauses open |
| L3-05 | Browser / visual / performance / review | One run; outside seed voting |
| L3-06 | Bot course | Existing multi-seed clauses; remainder open |
| L3-07 | Bot course | Existing three-seed controlled survival votes |
| L3-08 | Mixed: fixed facts + bot course | Existing three-seed controlled density votes; authored counts stay single-run |
| L3-09 | Fixed facts / controlled fixture | One run; outside seed voting |
| L3-10 | Bot course | One seed; bot-course clauses open |
| L3-11 | Bot course | Existing multi-seed clauses; remainder open |
| L3-12 | Browser / visual / performance / review | One run; outside seed voting |
| L3-13 | Browser / visual / performance / review | One run; outside seed voting |
| L3-14 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L3-15 | Browser / visual / performance / review | One run; outside seed voting |
| L3-16 | Browser / visual / performance / review | One run; outside seed voting |
| L4-01 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L4-02 | Fixed facts / controlled fixture | One run; outside seed voting |
| L4-03 | Fixed facts / controlled fixture | One run; outside seed voting |
| L4-04 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L4-05 | Bot course | One seed; bot-course clauses open |
| L4-06 | Bot course | Native breach timing and sustained pressure voted |
| L4-07 | Bot course | One seed; bot-course clauses open |
| L4-08 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L4-09 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L4-10 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L4-11 | Fixed facts / controlled fixture | One run; outside seed voting |
| L4-12 | Fixed facts / controlled fixture | One run; outside seed voting |
| L4-13 | Bot course | One seed; bot-course clauses open |
| L4-14 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L4-15 | Browser / visual / performance / review | One run; outside seed voting |
| L4-16 | Fixed facts / controlled fixture | One run; outside seed voting |
| L4-17 | Browser / visual / performance / review | One run; outside seed voting |
| L4-18 | Browser / visual / performance / review | One run; outside seed voting |
| L5-01 | Fixed facts / controlled fixture | One run; outside seed voting |
| L5-02 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L5-03 | Fixed facts / controlled fixture | One run; outside seed voting |
| L5-04 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L5-05 | Bot course | Existing multi-seed clauses; remainder open |
| L5-06 | Browser / visual / performance / review | One run; outside seed voting |
| L5-07 | Bot course | One seed; bot-course clauses open |
| L5-08 | Bot course | Existing multi-seed clauses; remainder open |
| L5-09 | Bot course | Existing multi-seed clauses; remainder open |
| L5-10 | Fixed facts / controlled fixture | One run; outside seed voting |
| L5-11 | Browser / visual / performance / review | One run; outside seed voting |
| L5-12 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L5-13 | Fixed facts / controlled fixture | One run; outside seed voting |
| L5-14 | Browser / visual / performance / review | One run; outside seed voting |
| L6-01 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L6-02 | Fixed facts / controlled fixture | One run; outside seed voting |
| L6-03 | Mixed: fixed facts + bot course | Breach timing and floor-arrival course voted; authored body count fixed |
| L6-04 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L6-05 | Bot course | One seed; bot-course clauses open |
| L6-06 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L6-07 | Bot course | One seed; bot-course clauses open |
| L6-08 | Bot course | One seed; bot-course clauses open |
| L6-09 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L6-10 | Browser / visual / performance / review | One run; outside seed voting |
| L6-11 | Bot course | One seed; bot-course clauses open |
| L6-12 | Fixed facts / controlled fixture | One run; outside seed voting |
| L6-13 | Bot course | One seed; bot-course clauses open |
| L6-14 | Browser / visual / performance / review | One run; outside seed voting |
| L7-01 | Fixed facts / controlled fixture | One run; outside seed voting |
| L7-02 | Fixed facts / controlled fixture | One run; outside seed voting |
| L7-03 | Fixed facts / controlled fixture | One run; outside seed voting |
| L7-04 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L7-05 | Bot course | One seed; bot-course clauses open |
| L7-06 | Browser / visual / performance / review | One run; outside seed voting |
| L7-07 | Browser / visual / performance / review | One run; outside seed voting |
| L7-08 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L7-09 | Bot course | Existing multi-seed clauses; remainder open |
| L7-10 | Bot course | One seed; bot-course clauses open |
| L7-11 | Browser / visual / performance / review | One run; outside seed voting |
| L7-12 | Browser / visual / performance / review | One run; outside seed voting |
| L8-01 | Fixed facts / controlled fixture | One run; outside seed voting |
| L8-02 | Browser / visual / performance / review | One run; outside seed voting |
| L8-03 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L8-04 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L8-05 | Bot course | One seed; bot-course clauses open |
| L8-06 | Bot course | One seed; bot-course clauses open |
| L8-07 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L8-08 | Browser / visual / performance / review | One run; outside seed voting |
| L8-09 | Bot course | One seed; bot-course clauses open |
| L8-10 | Browser / visual / performance / review | One run; outside seed voting |
| L8-11 | Browser / visual / performance / review | One run; outside seed voting |
| L9-01 | Browser / visual / performance / review | One run; outside seed voting |
| L9-02 | Fixed facts / controlled fixture | One run; outside seed voting |
| L9-03 | Bot course | One seed; bot-course clauses open |
| L9-04 | Fixed facts / controlled fixture | One run; outside seed voting |
| L9-05 | Fixed facts / controlled fixture | One run; outside seed voting |
| L9-06 | Bot course | One seed; bot-course clauses open |
| L9-07 | Fixed facts / controlled fixture | One run; outside seed voting |
| L9-08 | Fixed facts / controlled fixture | One run; outside seed voting |
| L9-09 | Browser / visual / performance / review | One run; outside seed voting |
| L9-10 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L9-11 | Fixed facts / controlled fixture | One run; outside seed voting |
| L9-12 | Fixed facts / controlled fixture | One run; outside seed voting |
| L9-13 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L9-14 | Bot course | One seed; bot-course clauses open |
| L9-15 | Bot course | One seed; bot-course clauses open |
| L9-16 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L9-17 | Fixed facts / controlled fixture | One run; outside seed voting |
| L9-18 | Fixed facts / controlled fixture | One run; outside seed voting |
| L10-01 | Fixed facts / controlled fixture | One run; outside seed voting |
| L10-02 | Bot course | One seed; bot-course clauses open |
| L10-03 | Bot course | Native completion and route duration voted |
| L10-04 | Bot course | One seed; bot-course clauses open |
| L10-05 | Fixed facts / controlled fixture | One run; outside seed voting |
| L10-06 | Fixed facts / controlled fixture | One run; outside seed voting |
| L10-07 | Bot course | One seed; bot-course clauses open |
| L10-08 | Browser / visual / performance / review | One run; outside seed voting |
| L10-09 | Mixed: fixed facts + bot course | One seed; bot-course clauses open |
| L10-10 | Fixed facts / controlled fixture | One run; outside seed voting |
| L10-11 | Bot course | One seed; bot-course clauses open |
| L10-12 | Fixed facts / controlled fixture | One run; outside seed voting |
| L10-13 | Fixed facts / controlled fixture | One run; outside seed voting |
| L10-14 | Fixed facts / controlled fixture | One run; outside seed voting |
| L10-15 | Fixed facts / controlled fixture | One run; outside seed voting |

Shared-clause continuation: full seed receipts and shared-course voting are implemented. Level-specific bot-course clauses remain open; the inventory above still labels those rows conservatively until each clause is wired.

Validation for shared voting: both TypeScript configs and the two focused tool files pass (19 tests). Extra seed receipts are collected serially per base receipt; full acceptance execution is reserved for the orchestrator gate.

Remote acceptance gate submitted at commit `8ed24064`: `sh tools/remote/run.sh "$PWD" -- npm run qa:accept -- --level all --skip-browser --maxWorkers 1`. Status: **pending (orchestrator gate)**; local launcher session `8790`, log `/tmp/audit-seeds-remote-accept.log`. Not polled, per lane instructions. Local final checks passed: both TypeScript configs, lint (0 errors), lint ratchet, 19 focused tests and 109 architecture tests.

## Native per-level continuation

L2 door-contact first-attack/rate, bridge route density, alarm/ride/release/gate timing; L4 hold breach timing and sustained plaza pressure, convoy and line beats; and L10 credits/route duration now use the same full seed receipts and shared voter. These additions cost zero simulations beyond the 96 extra runs already reported. Fixed authored identity counts and caps retain their original clause objects and targets.

The remote gate was submitted before this clause-selection extension. Its raw native seed receipts remain reusable (only the evaluator and tests changed here); the orchestrator must evaluate them with the final evaluator. No second remote job was started and the long run was not polled.

Remaining audit: controlled fixtures that exercise an ordinary bot course (not arranged fixed mechanics) and externally loaded proof receipts. L6-11 is declared in nativeRows as a controlled-fixture requirement, but a repository search finds no producer for its exact clause `ordinary complete and evade-only rescue outcome`; no existing one-seed verdict can be converted without adding the missing producer. This lane does not claim that criterion passes. L6 fists-only mortal attempts remain inconclusive by design.

Producer audit: `L3/batteries.ts` already reuses its three complete runs for squad survival, S1 survival/damage and density votes (`measurementRuns`, `seedVoteVerdict`); no extra L3 battery simulations are required for those verdicts.

## Course fixture votes

L1 remote idle spread now runs seeds 1–3 once each: +120/+240 live growth and observer mortality vote through `seedVoteVerdict`; missing time samples are unmeasured. The authored initial-five count and bite provenance remain single-run facts. L2's seven-policy battery now supplies three seed receipts for no-axe completion, release delay, idle snowball/turns, mortal axe deaths, camping pressure and side/alarm approach outcomes. Bench/source counts and fixed mechanic clauses keep seed 1. L6 first-breach floor arrivals now vote three observed runs, each compared with the existing matching canonical native receipt; no duplicate control run is added.

This adds **36** route invocations: L1 4, L2 28 (7 policies × 2 extra seeds × 2 tiers), L6 4. Extra simulations are therefore **34 original / 132 final**. A conservative original total is at least **102** (the earlier 84 minimum plus L1's 2, L2's 14 and L6's 2 original fixtures); the new total is **182**, below twice 102 (204). Other unchanged fixtures and controls increase the denominator further.

The earlier remote gate predates these producer changes and cannot qualify the final fixture wiring. It remains pending for the orchestrator; no duplicate job was launched. The final gate must run with final producer hashes. Still to audit: mixed L2 population/chase clauses and imported proof receipts; no full closure is claimed yet.

Local course-fixture validation: both TypeScript configs, 20 focused tool tests, lint (0 errors), lint ratchet and 109 architecture tests passed for this change. Full fixture simulations are delegated to the final orchestrator gate.
