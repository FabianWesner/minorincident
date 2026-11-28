# PO-approved acceptance updates — 2026-11-28

## Changes and before → after evidence

Values below show the old acceptance target and the current low/high receipts. For the bar change, before means the old rendering rule (pursuing Mega always eligible); after reports the new eligibility predicate. Paired headless WebGL2 captures were inspected at both quality tiers; details are below.

| Target | Before → after | Low tier | High tier |
|---|---|---|---|
| L10-06 dog run | 1.1× → 1.65× nominal player run | 1.65×; PASS | 1.65×; PASS |
| L10-05 story weapon finds | six incl. checkpoint flashbang → five, no flashbang | 5 expected / 5 found / 5 retained; route reaches credits; PASS | 5 expected / 5 found / 5 retained; route reaches credits; PASS |
| L3-09 regular infected speed | ≤4.0 m/s clause → removed; sprinters remain ≤5% | 60 / 1,207 = 4.971%; PASS | 53 / 1,069 = 4.958%; PASS |
| L5-05 passive first attack | clock from look-phase start → clock starts when Mia is found | old phase-clock measurement: no first attack / null; new clock: NOT CHECKED because Mia remains hidden (foundAt=0) in native stationary receipt | old phase-clock measurement: no first attack / null; new clock: NOT CHECKED because Mia remains hidden (foundAt=0) in native stationary receipt |
| G-24 / L10-02 / L10-12 Mega bar | pursuing Mega always shown → hidden until `cure-installed`, shown afterward | predicate before/after: false → true; PASS | predicate before/after: false → true; PASS |

The L5 proof boundary now checks the 20-second limit after Mia is found; the added proof case passed. The native stationary runs do not find Mia, so their first-attack clock is correctly not started. Other L5-05 clauses remain measured as usual and the row remains failing on existing reach/attack-rate metrics.

The L10-05 complete route receipt lists exactly `machete`, `hunting-rifle`, `molotov`, `nail-gun`, and `assault-rifle`; there is no flashbang. Some separate L10 acceptance clauses remain failing, including the machete pickup walkability subcheck and the old immunity fixture’s unrelated damage result. L10-02 hidden-bar and L10-12 shown-bar checks both pass in controlled fixtures. The G-24 fixture also verifies shielded riot, ordinary Alpha, and engaged arena-boss bars stay eligible.

## Cause found

The Mega uses the `infected.alpha` archetype, whose always-visible Alpha bar rule bypassed the pursuit rule. The renderer now accepts L10 cure state when deciding Mega eligibility, while ordinary Alpha, shielded riot, and engaged arena boss bars retain their existing behavior. Dog run tuning already matched the approved 1.65× value; the checker target was stale. The weapon route already authored five finds; its row and checker still expected six and named a checkpoint flashbang. L3-09 imposed a regular-infected speed cap contrary to the shared-zombie-speed decision. The L5 clock used the look phase instead of the first-rescue survivor event.

## Files changed

- `docs/qa/level-acceptance.md` — approved row wording and citations.
- `src/render/HealthBars.ts`, `tests/engine/l4-contact.test.ts` — cure-gated Mega overhead bar and regression coverage.
- `tools/qa/accept/fixtures.ts`, `battery-fixtures.ts`, `edge-fixtures.ts`, `evaluate.ts`, `fault-proof.ts`, `proof.ts`; `tools/qa/threat/observer.ts` — matching fixture, checker, and proof changes.
- `tools/qa/accept/l10-mega-bar-captures.ts` — reproducible paired capture runner.
- `docs/qa/acceptance-status.md`, `docs/reports/fix51-verify/` — reindexed all ten levels with `--skip-browser --reuse` after the checker hash changed.

## Validation and open items

Typecheck and lint pass; focused `tests/engine/l4-contact.test.ts` passes. All ten acceptance reindex commands completed and refreshed the tracker/receipts, but the reports retain their unrelated existing failures. The aggregate acceptance proof reaches and passes the new L5 boundary, then fails at the pre-existing L8 breach-clock known-good boundary. The L10 threat audit completed in 257.4 s. No L10 threat-criterion flags were reported. The CLI returned exit 1 solely because selecting one of ten levels adds the meta-flag `PARTIAL_LEVEL_SELECTION:diagnostic run, not a complete gate`; no other flags appear in `audit.json`.

The paired HIGH/LOW captures were opened and inspected. In both before-cure frames the Mega is visible on the road without an overhead bar; in both after-cure frames a full red bar with a light border appears above it. The renderer snapshot records 0 → 1 Mega world bars in each tier. The captures use an introduced pursuing Mega eight metres from the player and toggle the cure state in the same scene; camera framing shifts between frames. They are controlled renderer captures, not an end-to-end cure-install playthrough. Files and SHA-256 hashes are recorded in `test-results/f12-porows/mega-bar/manifest.json` (local test artifacts).
