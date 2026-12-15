# g-l8-playtest: L8 real-input playtest stalls (pre-deploy P2-4)

Finding (verbatim): "P2-4 L8: Real-input playtest stalls 120 s twice at the plaza on 'Enter the lion habitat · 59 m' and
'Kill flamingos 7/8 · 1 left · 33 m'; the driver stands at the l8-route anchor (0,0). Same stalls on the PROD build (same
counts: 6 stuck-at-ring, 2 hidden-condition). Same family as the open g-nightly-fix item (last arena animal idles). Not a
regression; still a real '1 left' soft-wait."

Evidence read: `/tmp/predeploy-qa/test-results/playtest/pd-L8/` (log-campaign*.jsonl, issues, captures incl.
`campaign-2-L8-12171-stuck-navigating.jpg` and `campaign-2-L8-21178-hidden-condition.jpg`).

There are two causes: one in the driver and one in the game.

## (a) Every stall at the plaza: the driver read the authored anchor (driver defect)
L8 moves its `l8-route` anchor at runtime (`moveAnchor` → `Mission.placeAnchor`). The ring, minimap pin and HUD distance all
use `markerAnchor()` → `Mission.anchor()`, which reads the runtime placement first. The driver's `markerRing`
(`tools/playtest/navigation-view.ts`) read `mission.def.anchors[key]`, which is the authored plaza (0, 0). Every observation in
the logs has `marker: {x:0, z:0}` while the HUD says 22 / 59 / 70 m. The courier walked to the plaza and waited there. That
explains all 6 stuck-at-ring issues per run ('Protect the group! · 70 m', 'Enter the flamingo pond · 22 m', 'Enter the lion
habitat · 59 m') and the lion hidden-condition.

A real player sees the ring at the live anchor (pen entry node of the next stage), so a person is not stuck here.

Fix: `markerRing` and the minimap-pin fallback in `tools/playtest/navigation.ts` read `m.anchor(...)` (live placement first,
authored second). The existing `markerAliases` (L3) still apply. Test: `tests/tools/playtest-marker-ring.test.ts`.

## (b) 'Kill flamingos 7/8 · 1 left': the last bird dives into a reed clump forever (game defect)
Run campaign-2, ticks 10389–12760: the courier stood inside the pond at (8.9, -20.6), firing. The last bird (id 50, slot 0,
pad (11, -32)) went from 111 to 52 HP in three dives. After that it took no damage for about 30 s while cycling 4 m ↔ 11 m. The
driver then walked back to the (0, 0) anchor (cause a) and the hidden-condition fired.

Native reproduction (`ARENA=flamingo SPOT=8.9,-20.6 node --import tsx/esm tools/qa/acceptance/levels/L8/uat-fight.ts`):
on main the last bird sits at 10 HP for the rest of the 180 s cap. Trace (probe outside git):
- Each phase-2 volley (`beginCycle`, every 300 ticks) starts a dive from the pad toward her.
- The dive stops at (9.5, -24.1), right behind the reed clump `l8-flamingo-reeds-3` at (9.5, -23.5) (combat cover
  0.8 × 1.47 × 0.7 m).
- The bird flies home and recovers, and the next volley comes at once.
- `combat.query.visible(bird, her)` is false both at the pad and at the dive's end. Her shots hit the reeds.
- The volley rule only needed the **first half** of the lane free of bodies. The reeds are 7.8 m along an 11.1 m lane, so the
  rule allowed the dive.
- `control.ts` already has "a bird that cannot see her ... comes round to her", but the volley fired first on every cycle,
  so the bird never walked.

A stationary shooter at that spot (a natural spot inside the gate) is stuck for real, and the HUD's "1 left · 5 m" points
at a bird she cannot hit. That makes this a game fix.

Fix (`src/levels/L8/arenas/tactics.ts`, `beginCycle`): a volley dive also sweeps scenery only (bodies off). It needs that
sweep clear to within the dive's 1.1 m strike radius of her. Otherwise the bird sits the volley out and the existing
`control.ts` branch walks it round to her. No stat, speed or timing change. Test: `tests/levels/L8/flamingo-dive-lane.test.ts`
(open lane dives, scenery within the strike radius dives, reeds at 70 % of the lane sits out).

### A/B, scripted flamingo fight (god mode, courier holds the MG on the nearest bird, cap 180 s)
Cleared after s / telegraphs / animal hits on her / damage:

| spot | seed | main | lane |
|---|---|---|---|
| inside (default) | 1 | 37.7 / 19 / 7 / 210 | identical |
| inside | 2 | 19.1 / 15 / 10 / 300 | identical |
| outside | 1 | 35.8 / 18 / 6 / 180 | 36.9 / 17 / 6 / 180 |
| outside | 2 | 39.1 / 15 / 4 / 120 | 42.9 / 14 / 4 / 120 |
| **8.9,-20.6 (P2-4 spot)** | 1 | **never (51 telegraphs)** | **34.8** / 19 / 7 / 210 |
| **8.9,-20.6** | 2 | **never (46 telegraphs)** | **24.1** / 15 / 4 / 120 |
| -8.9,-20.6 (mirror reeds) | 1 | 11.3 / 7 / 2 / 60 | identical |
| -8.9,-20.6 | 2 | 21.1 / 9 / 1 / 30 | identical |
| 0,-20 | 1 | 14.1 / 12 / 7 / 210 | identical |
| 0,-20 | 2 | 17.0 / 11 / 6 / 180 | identical |

The pressure on her is unchanged (same hits and damage). Only lanes through scenery change.

## Validation
One runner bundle (Linux, mi-runner-2) plus local checks:
- `npx tsc --noEmit -p .`: clean (both the runner and local).
- eslint on every changed file: clean. The only warning is the existing `max-lines-per-function` on `navigate` in
  `tools/playtest/navigation.ts`.
- Vitest: tests/levels/L8 (all), tests/tools/playtest-marker-ring.test.ts and tests/engine/l8-uat-1212.test.ts gave
  14 files and 38 tests passed on the runner. Locally, tests/levels/L8 plus l8-uat-1212 gave 13 files and 36 tests passed.
  New tests: `tests/levels/L8/flamingo-dive-lane.test.ts` (3, case 3 dives on main) and
  `tests/tools/playtest-marker-ring.test.ts` (2).
- Architecture guards (`--project architecture --project architecture-fixtures --maxWorkers=1`): 13 files, 109 tests
  passed.
- **Fingerprint L8** (`--tiers high --jobs 2`) vs `tests/fixtures/sim-fingerprint/base.json`:
  `test-results/g-l8-playtest/fingerprint-L8.json` has **3/3 cases identical** (empty, complete, retry). Main
  (`fingerprint-L8-main.json`) is also 3/3 identical. The bot fights never put a reed clump in the second half of a
  volley lane, so the change is invisible to the fingerprints. base.json was not re-recorded.
- **Threat audit L8** (`tools/qa/threat-audit.ts --levels L8`), lane against main (main's tactics.ts in the same job):
  both give `KITING_LANDED_HITS_BELOW_2:0.00` and `phase/breached:SLOW_FOLLOWER:16`. Same flags, so **no new flag kind**.
  Both are known main flags (see g-l8-campaign). Receipts: `test-results/g-l8-playtest/threat-{lane,main}/`.
- Sim reproduction: the scripted flamingo fight from the P2-4 spot (table above) never cleared on main and clears in
  24–35 s on the lane.
- The driver fix is browser-only. It is covered by the unit test, and the real-input re-run is listed under Browser QA.

## For the TEST phase
From `npm run test:changed -- --plan`:
- Vitest deferred: none (the 14 planned files ran in the runner bundle).
- Full suite: yes (`tactics.ts` is imported by 68 tests). Architecture guards: yes (new test imports).
- Fingerprints: L8. Measured identical to base.json, so no expected change.
- Acceptance: the L8 rows (flamingo arena).
- `tests/nightly/sim-determinism.baseline.json` carries L8. The fingerprints are identical, so no change is expected. If
  the nightly trace still moves, a flamingo volley lane through scenery is the only cause.

## Browser QA needed
- L8 real-input playtest (`tools/playtest`, campaign save, high, zoom 1.5), same as pd-L8. Expect no stuck-at-ring at the
  plaza. The driver should walk to the live ring for 'Protect the group!', 'Enter the flamingo pond' and 'Enter the lion
  habitat', and the flamingo arena should clear without a '1 left' wait.
- L8 flamingo pond, high then low, zoom 1 and 0.5: stand at about (8.9, -20.6) (inside the south-east gate, behind the
  reed clump) until one bird is left. Expect the bird to walk round the reeds to her and not dive into them repeatedly.
  Also check that no bird stands in the reeds.

## Open
- The reeds are bullet cover 1.47 m tall. That is intended as pond dressing, but it hides a 0.7 m bird. Not changed.
- Other driver readers of authored anchors: `tools/playtest/acceptance-ledger.ts` (pickup markers) still reads
  `def.anchors`. That is intentional for authored pickups, so it is unchanged.

## Follow-up: review P3s (after the merge to main 114b46e4)
Measured with the scripted flamingo fight: **mortal courier, dodging telegraphs (`MORTAL=1 DODGE=1`)**, cap 120 s, spots
inside / (8.9, -20.6) / outside, seeds 1–3, so 9 runs per variant.

| variant | deaths | clears |
|---|---|---|
| v1 (main): scenery check in the volley only | **2/9** | 7/9 |
| v2: shared `diveLaneOpen` (scenery + nav.clear walk of the lane) in the volley **and** the per-bird dive (control.ts) | **6/9** | 3/9 |
| v3: shared helper, scenery only, in both places | **5/9** | 4/9 |

- **(1) Per-bird dive scenery check: measured, not applied.** It makes the flock clearly deadlier. With god mode the
  courier took 12–14 hits instead of 7 and the fight lasted 15–20 s instead of 35. Cause: the blocked per-bird dives were
  harmless, and they kept the bird busy. Without them the bird circles closer and its next dives land. That is a
  difficulty change (the PO 'fair chance' rule, l8-11-fair), not a bug fix, so it needs a decision. If it is wanted, it
  must come with a pacing counterweight, for example the same `readyAt` delay as a real dive.
- **(2) nav.clear walk of the lane: measured, not applied.** It is part of v2 above. It had no extra benefit in the stall
  case; v3 already clears that spot.
- **What is applied:** a refactor only. The volley's lane rule is now the shared `diveTarget` / `diveLaneOpen` in
  `src/levels/L8/arenas/tactics.ts`. Behaviour is identical to main: 4 of 4 mortal spot runs reproduce v1's numbers
  exactly. `control.ts` can call the helper once a decision is made.
- **(3) Real-level sim test: added.** `tests/levels/L8/flamingo-reeds-clear.test.ts` stages L8 at the flamingo arena
  (uat-stage), puts the courier at (8.9, -20.6) holding the MG, and asserts the arena clears within 60 s. It fails on the
  pre-fix rule (never clears) and runs in about 15 s.

Checks: eslint clean on changed files. tsc clean. tests/levels/L8 plus l8-uat-1212 locally: 14 files, 37 tests passed.
Runner bundle, Linux: **L8 fingerprint (high) vs base.json: 3/3 cases identical**
(`test-results/g-l8-playtest/fu/fingerprint-L8.json`). **Threat audit L8**: `KITING_LANDED_HITS_BELOW_2:0.00` and
`phase/breached:SLOW_FOLLOWER:16`, the same flags as main, so no new flag kind.
