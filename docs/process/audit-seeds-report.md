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

For `qa:accept --level all --skip-browser`, the existing additional complete simulations are 24: L5 seed receipts and their nested follower samples (16 total), L7 follower seed extras across low/high complete (4), and L3 army seed extras across low/high complete (4). This change adds **0** complete simulations, so the count is **24 before / 24 after**. Full coverage would need shared seed runs attached to each level’s existing route/stage receipts; no estimate is presented as completed work because that wiring was not implemented.

## Checks

- `node --import tsx/esm tools/qa/lint-ratchet.ts` — passed (2,000 files, 0 errors; 118 warnings).
- `npm run -s typecheck` — passed (both TypeScript configurations).
- `npm run -s lint` — passed (0 errors, 118 warnings).
- `npx vitest run tests/tools/gate-tools.test.ts --maxWorkers=1 --configLoader runner --reporter=default` — passed (8 tests).
- `npx vitest run tests/shared/architecture --maxWorkers=1 --configLoader runner --reporter=default` — passed (13 files, 109 tests).
- No full local suite, browser run, or fingerprint run was started.
