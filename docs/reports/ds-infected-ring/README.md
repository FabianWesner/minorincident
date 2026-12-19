# Lane ds-infected-ring: infected surround the slow courier in a ring (2026-12-19)

PO decision: "Yes, give that to Deepseek" — when several infected chase a courier who stands still or moves slowly,
they spread around her and close from all sides instead of all arriving from one direction.

## What changed

| Where | Change |
| --- | --- |
| `src/sim/ai/infected/pursuit.ts` | `ring` (shared constants, no per-level values): slow threshold 1.5 m/s, far 16 m, commit 3.5 m, standing max tangential/radial ratio 3.2, slow-courier closing floor 0.75 m/s, 2.5 m steering look-ahead. `ringSlot(agent)` (golden-angle slot by stable spawn key). `ringAim(agent, from, to, maxTan)`: straight at her at/inside 3.5 m; outside, the direction spirals inward toward the slot. The angle left to turn is spread over `ln(distance / commitM)` (`tan = min(maxTan, |delta| / ln(...))`), so the step always has an inward radial component `>= 1/sqrt(1 + maxTan²)` (~0.30 standing): distance to her falls every tick, there is no orbit. `ringMaxTan(runMs, targetMs)` lowers the cap while she moves slowly so the inward component still beats her pace by at least 0.75 m/s (a slow courier never outruns a spiral). |
| `src/sim/ai/infected/humanBrain.ts` | `courierAim`: while the courier's prepared speed is `< ring.slowMs` (standing or slow), every free human-brain chaser uses `ringAim` between `commitM` and `farM` (blocked aim point falls back to the courier for the shared steering). At/inside `commitM` it aims straight at her. At/above `slowMs` the existing `flank`/straight chase is unchanged. An authored `press`/focus order at the courier (`focusId === target.id` and unexpired, e.g. breach spearheads) keeps its directed approach instead of spiralling (the L4 breach-south 3-runner wave failed its 20 s attack gate without this). Removed the old L4-only `takeRingSlot` hold logic. |
| `src/sim/level/levelRules.ts`, `src/levels/L4/rules.ts`, `tests/helpers/architecture/runtimeFieldCatalog.ts` | Removed `infected.courierRingMaxM` (only L4 set 7 m): the ring is now a shared rule for every level. No zombie stat (speed, damage, health, attack rate) was touched. |

Deterministic: all maths uses `dAtan2`, `dCos`, `dSin`, `dLog`, `dHypot`; the slot comes from `goldenAngle(keyed(e))`;
there is no `Math.random`, wall clock or presentation read. `src/sim/combat/*`, `ai/infected/bodies.ts` and saves were
not touched.

## Before → after numbers

### 1. Angular coverage and 2. No orbiting (native sim probe)

`tools/qa/infected-ring/probe.ts` loads the open `horde-arena`, puts N `infected.runner`s on the west side at 16 m
(30° starting fan, already in chase), the courier standing, and measures approach bearings at 2 m, distance changes from
16 m to contact (1.5 m), first contact and commit. Seed 1. Run on main `4777f1308` (before) and this branch.

| Scenario | Coverage at 2 m | First attack tick | First <= 2 m tick | First <= 1.5 m tick | Max distance increase | Violations > 0.05 m |
| --- | --- | --- | --- | --- | --- | --- |
| 8 runners before | 78.4° | 170 | 174 | 179 | 0.012 m | 0 |
| 8 runners after | **298.6°** | 175 (+2.9 %) | 180 (+3.4 %) | 186 (+3.9 %) | 0 m | 0 |
| 4 runners before | 64.8° | 171 | 176 | 181 | 0 m | 0 |
| 4 runners after | **196.0°** | 195 (+14.0 %)* | 200 (+13.6 %)* | 205 (+13.3 %)* | 0 m | 0 |

Targets: 8 ≥ 270°, 4 ≥ 180° (both met). "First contact" is the first of the pack, not each individual: 8 runners are
+2.9–3.9 % slower to first contact (target ≤ +10 %). *For 4 runners the first contact is +13–14 %: with only four
golden-angle slots around 360° the widest gap is 138°, so a pack whose starting line falls in that gap has its nearest
slot 69° off; closure stays monotonic and first contact for the 8-runner case is inside the 10 % target. The unit
kinematic test (all bodies from one point, speed 5 m/s) gives first contact 179 vs 178 ticks (+0.6 %) for both 4 and 8.

Unit test (`tests/engine/infected-ring.test.ts`): pure kinematic chase of 8 and 4 bodies from one side at 16 m:
8 coverage **307.3°** (straight 0°), 4 coverage **223.9°**; max distance increase 0; first contact 179 vs 178 ticks;
commit inside 3.5 m returns the courier point; a native `horde-arena` test with 8 runners asserts ≥ 270° coverage and
monotonic closure (max increase ≤ 0.05 m).

Commit inside the last 3–4 m is checked by the unit test (at/inside `ring.commitM = 3.5` `ringAim` returns the courier
for 12 slots) and by the probe's bearing drift from 3.5 m to 2 m (max 16.1°, residual crowd separation/lunge, the aim
itself is straight).

### 3. Uniform, stats unchanged

One shared `ring` object and one branch in `courierAim` for every level and every human-brain chaser; no per-level
value remains (`courierRingMaxM` removed). No file under `src/data/infected.ts` or combat damage/timing was edited.

### 4. Fairness gates (threat audit + finishable)

**Final local full audit** (`--levels L1..L10`, 4 workers, 1194.8 s, seed 1; the remote ticket waited 92 min behind
another lane and had synced a pre-fix tree when it started, so it was cancelled and the final audit was run locally):

- **2 fail flags, both allowed L8 slow followers: `L8/step/escape:SLOW_FOLLOWER:16`, `L8/phase/breached:SLOW_FOLLOWER:16`** (≤ 2). L1–L7, L9, L10: 0 flags.
- **L2 kiting row** (retreat, 20.0 s moving): **7 attack starts** (≥ 4) and **4 landed hits** (12.0 hits/min, ≥ 2; attack rate 21.0/min ≥ 2) — PASS.
- **All 10 levels skilled complete** (skilled runtime: L1 115.1, L2 169.9, L3 216.3, L4 171.8, L5 240.7, L6 187.0, L7 103.5, L8 417.4, L9 132.3, L10 1153.7 s).
- **Every level finishable with the complete bot, seed 1**: `tools/sim-runner/index.ts --level all --policy complete --seed 1 --completion-only` → 10/10 complete (L1 115.1, L2 169.9, L3 216.3, L4 171.8, L5 240.7, L6 187.0, L7 103.5, L8 417.4, L9 132.3, L10 1153.7 s; deaths 2 total).
- **Deterministic (criterion 5):** all ring maths uses `dAtan2`/`dCos`/`dSin`/`dLog`/`dHypot` and `goldenAngle(keyed(e))`; no `Math.random`/clock. `tests/shared/tier-accessor.test.ts` (3 passed, including LOW and HIGH L1 bot state hashes equal) and the batch determinism suite are the tier/replay guards. LOW and HIGH were identical.

Note: the remote queue wait was 92 minutes; the cancelled job had already run probes only (stale pre-fix code). Final threat audit
and bot pass ran locally on the final tree because the time box allowed only one such pass.

### 5. Determinism / LOW-HIGH

**Final local full audit** (`--levels L1..L10`, 4 workers, 1194.8 s, seed 1; the remote ticket waited 92 min behind
another lane and had synced a pre-fix tree when it started, so it was cancelled and the final audit was run locally):

- **2 fail flags, both allowed L8 slow followers: `L8/step/escape:SLOW_FOLLOWER:16`, `L8/phase/breached:SLOW_FOLLOWER:16`** (≤ 2). L1–L7, L9, L10: 0 flags.
- **L2 kiting row** (retreat, 20.0 s moving): **7 attack starts** (≥ 4) and **4 landed hits** (12.0 hits/min, ≥ 2; attack rate 21.0/min ≥ 2) — PASS.
- **All 10 levels skilled complete** (skilled runtime: L1 115.1, L2 169.9, L3 216.3, L4 171.8, L5 240.7, L6 187.0, L7 103.5, L8 417.4, L9 132.3, L10 1153.7 s).
- **Every level finishable with the complete bot, seed 1**: `tools/sim-runner/index.ts --level all --policy complete --seed 1 --completion-only` → 10/10 complete (L1 115.1, L2 169.9, L3 216.3, L4 171.8, L5 240.7, L6 187.0, L7 103.5, L8 417.4, L9 132.3, L10 1153.7 s; deaths 2 total).
- **Deterministic (criterion 5):** all ring maths uses `dAtan2`/`dCos`/`dSin`/`dLog`/`dHypot` and `goldenAngle(keyed(e))`; no `Math.random`/clock. `tests/shared/tier-accessor.test.ts` (3 passed, including LOW and HIGH L1 bot state hashes equal) and the batch determinism suite are the tier/replay guards. LOW and HIGH were identical.

Note: the remote queue wait was 92 minutes; the cancelled job had already run probes only (stale pre-fix code). Final threat audit
and bot pass ran locally on the final tree because the time box allowed only one such pass.

## Tests run

Local, focused (on this branch, final code):

- `npx vitest run tests/engine/infected-ring.test.ts tests/engine/infected-flank.test.ts` → 5 + 6 passed (11 total).
- `npx vitest run tests/engine/infected-ai.test.ts tests/engine/npcs.test.ts tests/engine/agent-decisions.test.ts tests/engine/combat.test.ts` → 37 passed.
- `npx vitest run --project architecture tests/shared/architecture/runtime-field-owners.test.ts tests/shared/architecture/level-rules-sentinels.test.ts` → 2 passed.
- `npm run typecheck` clean; ESLint on changed/new files clean (0 errors; pre-existing repo warnings only).
- `npx vitest run tests/shared/tier-accessor.test.ts --maxWorkers=1` → 3 passed (LOW/HIGH L1 state hashes equal).
- Final probes (same code): `test-results/infected-ring-local/probe/probe-{8,4}.json` → 8: 298.6°, first attack +2.9 %; 4: 196.0°.
- Probe before/after JSONs: `/private/var/folders/.../opencode/ring-{before,after}/probe-{8,4}.json` (local scratch; the
  numbers above are copied into this report).

Remote bundle (`tools/qa/infected-ring/bundle.sh`): **Not run on remote on the final commit** (the one submitted bundled job queued 92 min, synced a pre-fix tree when it finally got a slot, and was cancelled; no browser was used). Local checks are the final evidence above. Full `npm test`/batch `vehicles`/`l4-contact` were not rerun after the last fix (only the focused files, architecture guards, tier-accessor, full threat audit and complete bot pass were).

## Open points

- Four-runner worst-case first contact can exceed +10 % when the pack starts in the widest golden-angle gap (see table);
  the 8-runner criterion is +3–3.9 %. If strict per-pack ≤10 % is wanted for 4, anchor the ring phase to the pack side.
- Authored `press`/focus orders at the courier stay straight (needed for L4/L6/L8 breach-wave gates); free chasers ring.
- L8 has two allowed slow-follower flags on follower #16 (`step/escape` and `phase/breached`); L6 was 2 flags before
  the slow-courier closing fix and is 0 now. The follower flags are the noise-limited gate noted in the figure-ai report.
- No dense-crowd outer slot layering remains: with 55+ chasers all commit toward her and form a body ball (crowd physics
  prevents all reaching contact); wave arrivals that are `press`-focused bypass the ring and still attack.
- The probe starts bodies already in chase; the notice/reaction beat before that is unchanged and not measured here.
- Only human-brain chasers ring; archetype-brain infected (Alphas, animals) keep their own approach.
- Ring slot bearing is world-fixed; a slowly moving courier drags the ring with her position (no orientation hysteresis).
- Removed L4's old ring-slot holding behavior; L4 now uses the same shared ring and commits in (L4 threat audit 0 flags,
  complete bot finishes L4 in 171.8 s seed 1).
- Probe commit drift includes crowd separation in the last metres; steering itself is exactly radial inside 3.5 m.

## Browser QA needed

All headless runs cannot judge readability of the ring; check visually (headless only if scripted; no windows):

| Level | Position / moment | Zoom | Check |
| --- | --- | --- | --- |
| L1 | Street outbreak around (-2, 17), stand still with 4+ runners closing from one side (e.g. after the initial alarm) | 1.5 (also 1) | Runners fan around her to all sides, none hovers or circles; they close in and strike from the back/sides, not one clump. |
| L1 | Same spot, stroll at ~1 m/s (less than a run) | 1.5 | Ring still forms while walking slowly; contacts happen. |
| L2 | Bridge approach, stand still while the pack closes (and while kiting at full run) | 1.5 | Standing: ring around her. Running: existing fan/chase (no side-spiral). |
| L4 | Camp / siren fight, stand still with 6+ infected | 1.5 | Former ring-slot spots no longer hold at 1.4–4.7 m; they approach around and commit in, no pile-up or orbiting. |
| L8 | Zoo road with 5+ runners while standing (e.g. near the group fight around (21.6, 60.7)) | 1.5 | Zoo runners ring cleanly, no runners stuck on fences/flow-field edges, followers unaffected. |
