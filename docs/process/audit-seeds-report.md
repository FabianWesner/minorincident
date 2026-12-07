# Audit seeds lane report — 2026-12-07

## sim-core 4.10 — seed-sensitive acceptance rows

Implemented native course votes, full receipt reuse and course-fixture votes with the existing `seedVoteVerdict` helper. L3 army-line, L3/L5 votes and per-follower/per-phase pace now share that counting implementation. Pace retains its existing two-failures-to-fail policy; ordinary clauses require two passing measured seeds. Targets are unchanged. Missing evidence remains unmeasured, and intentionally inconclusive cases stay inconclusive.

Full seeds 2–3 are observed once per level/tier/policy and reused for shared combat rates, windups, reach, first attack, follower pace/waiting, wave timing, and selected per-level route/timing/pressure clauses. Existing L5 receipts replace ten redundant follower runs. Fixed counts, caps, authored data, fixed marker positions and controlled mechanic invariants retain seed 1.

G-22 cohort admissions are separated from attack timing. L2 bridge population/group/single counts are separated from chase share, so a majority cannot mask a fixed-count failure. L3 reuses complete runs for squad survival, formation, density, S1 damage/survival and handgun timing; idle fallback uses its own policy seeds. L1 spread/safety, L2 idle/aggressive/camping/side/alarm policy outcomes, and L6 first-breach floor arrivals also vote three seeds. L6 compares observed runs with their matching canonical receipt, without new control simulations.

Imported L7 corridor and L8 outbreak proofs now carry seed IDs and compare against matching canonical receipts. Crossing/contact/start-window observations vote; fixed initial cohorts, staff, same-ID turn mechanics and fixed marker facts do not. Missing seed proofs cannot be counted as another copy of seed 1.

## Explained exceptions (two lines each)

**L6-11:** its declared controlled-fixture requirement `ordinary complete and evade-only rescue outcome` has no matching producer in the current tools tree, so there is no existing one-seed verdict to convert.
The requirement remains NOT CHECKED; adding a new survival/evade producer is outside converting existing verdicts, and no acceptance pass is claimed.

**L6-13:** current mortal fists-only policies time out and deliberately report inconclusive rather than gameplay failure.
That contract is preserved; no timeout is turned into a failing vote or a pass.

**Visual, browser, performance and review clauses:** these are not verdicts derived from a native chaotic bot course; controlled fixed-fact fixtures likewise retain their existing contract.
They remain under their existing evidence gates; this lane does not create missing native measurements for review-only clauses.

## Simulation cost

A fresh `qa:accept --level all --skip-browser` has **42 extra seed simulations before / 144 after**. Counts include stationary/passive complete-runner invocations. The original 42 comprise 34 native/threat/follower extras plus 8 existing L3 battery complete/newbie seed extras.

| Change | Extra simulations |
|---|---:|
| Reuse L5 full receipts for followers | −10 |
| Full extra receipts for other nine levels: 9 × 2 tiers × 2 policies × 2 seeds | +72 |
| L1 spread | +4 |
| L2 seven-policy battery | +28 |
| L6 breach trajectories, canonical controls reused | +4 |
| L3 idle fallback | +4 |
| **Net increase** | **102** |

A conservative original total is **116**: 40 base acceptance routes + 20 threat routes − 10 shared routes + 34 native/threat seed extras + 2 L1 spread + 14 L2 policies + 2 L6 trajectories + 14 L3 battery routes. New total is **218**, below twice 116 (**232**). Other unchanged fixtures, controls, kiting and data-dependent fallback routes increase the denominator further. No complete game run was executed locally to measure elapsed cost.

Standalone imported-proof generation is outside `qa:accept`: L7 corridor grows from 2 to 6 observed runs; L8 outbreak from 4 to 12, reusing existing canonical controls. Including both generators gives a conservative **122 before / 236 after**, still below **244**. No rows were left on one seed due to the cost ceiling.

## Validation and pending gates

Required local checks: both TypeScript configs, `npm run -s lint` (0 errors), `node --import tsx tools/qa/lint-ratchet.ts`, both architecture projects, and touched tool tests. Synthetic receipts cover 3/3, 2/3, 1/3 and missing seeds; fixed cap/count clause objects remain unchanged. Current final check results are recorded below after the run finishes.

No src/specs/reference/fixture baseline files were changed, no full local suite or fingerprint was run, and no browser or dev server was started. Changes are committed per audit row, with explicit paths, without push.

Remote acceptance was submitted at `8ed24064`, launcher session `8790`, log `/tmp/audit-seeds-remote-accept.log`: **pending (orchestrator gate)**, not polled per brief. It predates the final producers and cannot qualify final fixture wiring. The orchestrator must run the final tree, regenerate L7/L8 standalone proofs from final canonical receipts, then reevaluate with `--reuse`; no second remote job was launched while the first was pending. Commands:

```sh
npm run qa:accept -- --level all --skip-browser --maxWorkers 1
node --import tsx tools/qa/acceptance/levels/L7/corridor.ts
node --import tsx tools/qa/acceptance/levels/L8/contact-observer.ts
npm run qa:accept -- --level all --skip-browser --maxWorkers 1 --reuse
```

## Source-row classification

All 180 numbered rows from `docs/qa/level-acceptance.md` are listed. “Mixed” means vote the course clauses and keep fixed facts on one run. A source row can include visual/review requirements with no existing native verdict; those remain under their existing evidence gate.

| Row | Class |
|---|---|
| G-01 | Browser / visual / performance / review |
| G-02 | Browser / visual / performance / review |
| G-03 | Browser / visual / performance / review |
| G-04 | Browser / visual / performance / review |
| G-05 | Fixed facts / controlled fixture |
| G-06 | Browser / visual / performance / review |
| G-07 | Browser / visual / performance / review |
| G-08 | Fixed facts / controlled fixture |
| G-09 | Browser / visual / performance / review |
| G-10 | Fixed facts / controlled fixture |
| G-11 | Fixed facts / controlled fixture |
| G-12 | Browser / visual / performance / review |
| G-13 | Bot course |
| G-14 | Fixed facts / controlled fixture |
| G-15 | Fixed facts / controlled fixture |
| G-16 | Fixed facts / controlled fixture |
| G-17 | Browser / visual / performance / review |
| G-18 | Bot course |
| G-19 | Bot course |
| G-20 | Fixed facts / controlled fixture |
| G-21 | Fixed facts / controlled fixture |
| G-22 | Bot course |
| G-23 | Browser / visual / performance / review |
| G-24 | Browser / visual / performance / review |
| G-25 | Browser / visual / performance / review |
| G-26 | Browser / visual / performance / review |
| G-27 | Browser / visual / performance / review |
| G-28 | Fixed facts / controlled fixture |
| G-29 | Fixed facts / controlled fixture |
| L1-01 | Mixed: fixed facts + bot course |
| L1-02 | Mixed: fixed facts + bot course |
| L1-03 | Browser / visual / performance / review |
| L1-04 | Browser / visual / performance / review |
| L1-05 | Mixed: fixed facts + bot course |
| L1-06 | Fixed facts / controlled fixture |
| L1-07 | Bot course |
| L1-08 | Bot course |
| L1-09 | Fixed facts / controlled fixture |
| L1-10 | Bot course |
| L1-11 | Fixed facts / controlled fixture |
| L1-12 | Browser / visual / performance / review |
| L1-13 | Fixed facts / controlled fixture |
| L1-14 | Mixed: fixed facts + bot course |
| L1-15 | Fixed facts / controlled fixture |
| L1-16 | Bot course |
| L1-17 | Browser / visual / performance / review |
| L2-01 | Mixed: fixed facts + bot course |
| L2-02 | Mixed: fixed facts + bot course |
| L2-03 | Mixed: fixed facts + bot course |
| L2-04 | Mixed: fixed facts + bot course |
| L2-05 | Mixed: fixed facts + bot course |
| L2-06 | Mixed: fixed facts + bot course |
| L2-07 | Bot course |
| L2-08 | Bot course |
| L2-09 | Bot course |
| L2-10 | Fixed facts / controlled fixture |
| L2-11 | Mixed: fixed facts + bot course |
| L2-12 | Bot course |
| L2-13 | Bot course |
| L2-14 | Mixed: fixed facts + bot course |
| L2-15 | Mixed: fixed facts + bot course |
| L2-16 | Browser / visual / performance / review |
| L3-01 | Mixed: fixed facts + bot course |
| L3-02 | Mixed: fixed facts + bot course |
| L3-03 | Bot course |
| L3-04 | Bot course |
| L3-05 | Browser / visual / performance / review |
| L3-06 | Bot course |
| L3-07 | Bot course |
| L3-08 | Mixed: fixed facts + bot course |
| L3-09 | Fixed facts / controlled fixture |
| L3-10 | Bot course |
| L3-11 | Bot course |
| L3-12 | Browser / visual / performance / review |
| L3-13 | Browser / visual / performance / review |
| L3-14 | Mixed: fixed facts + bot course |
| L3-15 | Browser / visual / performance / review |
| L3-16 | Browser / visual / performance / review |
| L4-01 | Mixed: fixed facts + bot course |
| L4-02 | Fixed facts / controlled fixture |
| L4-03 | Fixed facts / controlled fixture |
| L4-04 | Mixed: fixed facts + bot course |
| L4-05 | Bot course |
| L4-06 | Bot course |
| L4-07 | Bot course |
| L4-08 | Mixed: fixed facts + bot course |
| L4-09 | Mixed: fixed facts + bot course |
| L4-10 | Mixed: fixed facts + bot course |
| L4-11 | Fixed facts / controlled fixture |
| L4-12 | Fixed facts / controlled fixture |
| L4-13 | Bot course |
| L4-14 | Mixed: fixed facts + bot course |
| L4-15 | Browser / visual / performance / review |
| L4-16 | Fixed facts / controlled fixture |
| L4-17 | Browser / visual / performance / review |
| L4-18 | Browser / visual / performance / review |
| L5-01 | Fixed facts / controlled fixture |
| L5-02 | Mixed: fixed facts + bot course |
| L5-03 | Fixed facts / controlled fixture |
| L5-04 | Mixed: fixed facts + bot course |
| L5-05 | Bot course |
| L5-06 | Browser / visual / performance / review |
| L5-07 | Bot course |
| L5-08 | Bot course |
| L5-09 | Bot course |
| L5-10 | Fixed facts / controlled fixture |
| L5-11 | Browser / visual / performance / review |
| L5-12 | Mixed: fixed facts + bot course |
| L5-13 | Fixed facts / controlled fixture |
| L5-14 | Browser / visual / performance / review |
| L6-01 | Mixed: fixed facts + bot course |
| L6-02 | Fixed facts / controlled fixture |
| L6-03 | Mixed: fixed facts + bot course |
| L6-04 | Mixed: fixed facts + bot course |
| L6-05 | Bot course |
| L6-06 | Mixed: fixed facts + bot course |
| L6-07 | Bot course |
| L6-08 | Bot course |
| L6-09 | Mixed: fixed facts + bot course |
| L6-10 | Browser / visual / performance / review |
| L6-11 | Bot course |
| L6-12 | Fixed facts / controlled fixture |
| L6-13 | Bot course |
| L6-14 | Browser / visual / performance / review |
| L7-01 | Fixed facts / controlled fixture |
| L7-02 | Fixed facts / controlled fixture |
| L7-03 | Fixed facts / controlled fixture |
| L7-04 | Mixed: fixed facts + bot course |
| L7-05 | Bot course |
| L7-06 | Browser / visual / performance / review |
| L7-07 | Browser / visual / performance / review |
| L7-08 | Mixed: fixed facts + bot course |
| L7-09 | Bot course |
| L7-10 | Bot course |
| L7-11 | Browser / visual / performance / review |
| L7-12 | Browser / visual / performance / review |
| L8-01 | Fixed facts / controlled fixture |
| L8-02 | Browser / visual / performance / review |
| L8-03 | Mixed: fixed facts + bot course |
| L8-04 | Mixed: fixed facts + bot course |
| L8-05 | Bot course |
| L8-06 | Bot course |
| L8-07 | Mixed: fixed facts + bot course |
| L8-08 | Browser / visual / performance / review |
| L8-09 | Bot course |
| L8-10 | Browser / visual / performance / review |
| L8-11 | Browser / visual / performance / review |
| L9-01 | Browser / visual / performance / review |
| L9-02 | Fixed facts / controlled fixture |
| L9-03 | Bot course |
| L9-04 | Fixed facts / controlled fixture |
| L9-05 | Fixed facts / controlled fixture |
| L9-06 | Bot course |
| L9-07 | Fixed facts / controlled fixture |
| L9-08 | Fixed facts / controlled fixture |
| L9-09 | Browser / visual / performance / review |
| L9-10 | Mixed: fixed facts + bot course |
| L9-11 | Fixed facts / controlled fixture |
| L9-12 | Fixed facts / controlled fixture |
| L9-13 | Mixed: fixed facts + bot course |
| L9-14 | Bot course |
| L9-15 | Bot course |
| L9-16 | Mixed: fixed facts + bot course |
| L9-17 | Fixed facts / controlled fixture |
| L9-18 | Fixed facts / controlled fixture |
| L10-01 | Fixed facts / controlled fixture |
| L10-02 | Bot course |
| L10-03 | Bot course |
| L10-04 | Bot course |
| L10-05 | Fixed facts / controlled fixture |
| L10-06 | Fixed facts / controlled fixture |
| L10-07 | Bot course |
| L10-08 | Browser / visual / performance / review |
| L10-09 | Mixed: fixed facts + bot course |
| L10-10 | Fixed facts / controlled fixture |
| L10-11 | Bot course |
| L10-12 | Fixed facts / controlled fixture |
| L10-13 | Fixed facts / controlled fixture |
| L10-14 | Fixed facts / controlled fixture |
| L10-15 | Fixed facts / controlled fixture |

## Final local check results

- `npm run -s typecheck` — passed; both `tsconfig.json` and `tsconfig.sim.json`.
- `npm run -s lint` — passed; 0 errors, 118 existing warnings.
- `node --import tsx tools/qa/lint-ratchet.ts` — passed; 2,002 files, baseline unchanged.
- `npx vitest run tests/tools/seed-receipts.test.ts tests/tools/gate-tools.test.ts --maxWorkers=1 --configLoader runner` — passed; 20 tests.
- `npx vitest run tests/shared/architecture --maxWorkers=1 --configLoader runner` — passed; both architecture projects, 13 files, 109 tests.
- `git diff --check` — passed. Source-row inventory matches all 180 IDs exactly.

Lane sim-core 4.10 is implemented with the explained exceptions above. Runtime acceptance and standalone proof regeneration remain the explicitly pending orchestrator gates; this report does not claim that all game acceptance criteria pass.
