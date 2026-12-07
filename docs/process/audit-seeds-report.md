# Audit seeds lane report — 2026-12-07

## sim-core 4.10 — seed-sensitive acceptance verdicts

**Status: partially addressed; remaining coverage is explicitly left open.** I consolidated the two-of-three counting rule in `tools/qa/seedVote.ts` and routed ordinary row votes and follower pace votes through it. Synthetic votes cover 3/3, 2/3, 1/3, and a missing seed; the follower pace option preserves its existing “two failures to fail” rule.

**Row explanation (two lines):** The shared voter is done, but extending seed evidence to every bot-course verdict is not complete: non-L5/L3 rows still consume only seed 1 for combat rate, reach, deaths, and wave timing. Those rows remain single-seed; implementing them requires per-level receipt and threat-stage wiring, so no broader multi-seed pass is claimed here.

## Row classes

Fixed-fact rows remain one-run checks: authored counts and identities, caps, fixed coordinates, fixture checks, exact ledger facts, and other census or authored-data clauses. Bot-course rows require multi-seed voting: combat rate, bounded reach, death/survival outcomes, follower pace, route density/pace, and wave announcement/attack timing. Existing inconclusive-by-design clauses remain inconclusive.

| Acceptance family | Class | Current coverage |
|---|---|---|
| Shared G-13 follower pace and L7-09 follower pace | Bot course | Two-of-three; shared voter now owns vote counting |
| L3-06 army survival and L3-11 attack rate | Bot course | Existing L3 seed receipts and two-of-three verdicts; shared voter owns vote counting |
| L5-05 combat, L5-09 route density, and L5-08 follower formation/rescue clauses | Bot course | Existing L5 three-seed acceptance receipts |
| Other shared combat targets (attack rate, first attack, bounded reach), G-22 cohort timing, and per-level death, route, follower, and wave-course clauses | Bot course | **Left on one seed** |
| Authored counts, caps, fixed marker/coordinate checks, identity censuses, fixtures, and exact authored-data assertions | Fixed fact | One run |
| Clauses whose contract is explicitly inconclusive when their required window/sample is absent | Inconclusive by design | Unchanged |

The row-family inventory above marks each clause family by class; only the named existing multi-seed families currently receive multi-seed verdicts. The remaining bot-course family is the incomplete part of this row.

## Simulation cost

For a fresh `qa:accept --level all --skip-browser`, seed-2/3 route invocations fall from **34 before / 24 after**, excluding data-dependent L3 survival fallbacks (unchanged). These counts include stationary/passive routes because they still invoke the complete bot runner. No new simulations are added.

| Extra seed source | Before | After |
|---|---:|---:|
| L5 full acceptance receipts (two tiers × two policies × two seeds) | 8 | 8 |
| L5 nested follower replays (low full extras: 4; high full base/extras: 6) | 10 | 0 |
| L5 threat follower stages (skilled and passive) | 4 | 4 |
| L7 threat follower stages plus high acceptance followers | 6 | 6 |
| L3 threat skilled seeds plus low/high acceptance army extras | 6 | 6 |
| **Total** | **34** | **24** |

L5 pace now reads the already observed full extra receipts; nested extra receipts do not start their own follower pairs. The fixed thresholds and per-follower/per-phase vote stay unchanged. Four synthetic receipt tests cover 3/3, 2/3, 1/3 and missing evidence. The overall run-doubling limit for broader coverage remains unproven until the remaining stage wiring is implemented.

## Checks

- `node --import tsx/esm tools/qa/lint-ratchet.ts` — passed (2,001 files, 0 errors; 118 warnings).
- `npm run -s typecheck` — passed (both TypeScript configurations).
- `npm run -s lint` — passed (0 errors, 118 warnings).
- `npx vitest run tests/tools/gate-tools.test.ts --maxWorkers=1 --configLoader runner --reporter=default` — passed (8 tests).
- `npx vitest run tests/shared/architecture --maxWorkers=1 --configLoader runner --reporter=default` — passed (13 files, 109 tests).
- `npx vitest run tests/tools/seed-receipts.test.ts --maxWorkers=1 --configLoader runner` — passed (4 tests; full receipt reuse and missing evidence).
- No full local suite, browser run, or fingerprint run was started.

Continuation: L5 receipt reuse is implemented; broad bot-course voting and the exhaustive row inventory remain open. No inability to implement those requirements has been established.
