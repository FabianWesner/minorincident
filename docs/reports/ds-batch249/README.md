# ds-batch249 — object collision + infected ring on top of batch248

Branch `lane/ds-batch249`, base `f8e264393` (main = batch248: combat package + `lane/ds-test-b248` + `lane/combat-body-2`).
Merged with `--no-ff`:
- `lane/ds-object-collision` (`daf6279a6`), branch point `4777f1308`
- `lane/ds-infected-ring` (`016c55f52`), branch point `4777f1308`

No source, test, audit target, natural timing, courier guard rule, per-level zombie stat, or generated layout source was
loosened or hand-edited. All heavy checks ran on the remote runner (`mi-runner-2`); the local Mac stayed low until 11:00
(only typecheck and focused single test files locally).

## Result table

| Step | Result | Evidence |
|---|---|---|
| Merge `lane/ds-object-collision` (`--no-ff`) | **PASS** | no textual conflicts; `npm run typecheck` clean after merge |
| Merge `lane/ds-infected-ring` (`--no-ff`) | **PASS** | no textual conflicts; `npm run typecheck` clean after merge |
| Focused tests (local) | **PASS** | see list below |
| Semantic interaction probes (local, focused) | **PASS** | falls hit new static solids and heavy furniture; ring look-ahead points inside new solids rejected by `infectedNav.clear` |
| Fingerprint record (remote) | **PASS** | 30 high cases, raw JSON written to `tests/fixtures/sim-fingerprint/base.json` (`platform` node v26.0.0 / linux / **x64**), 678 s remote on commit `cb8aba797` (final source fix), committed as `5b6d7e53b`; an earlier pre-fix record on the merged branches was 722 s |
| Fingerprint compare (remote) | **PASS** | **30/30 cases identical** against the re-recorded baseline, 759 s remote on the same job (`cb8aba797`) |
| L2 kiting re-check (remote, `--levels L2`) | **PASS** | 20.0 s retreat sample, 1200 samples: **6 attack starts** (18/min ≥ 4), **4 landed hits** (12 hits/min ≥ 2), 0 fail flags; same threat job reported 0 flags for L2 |
| Full suite (`default` + `batch`) | **PASS** | **245 files / 1076 passed, 1 skipped (1077 tests)** on final commit: bundle ran `241 files / 1072 passed` with 4 tests timing out at 30–120 s while another lane (`astra-lint-b248`) held the shared runner at load 4.29; the same 4 files, rerun alone on the same commit, passed **4 files / 35 tests** (`infected-ai`, `save-progression`, `truck-drive-smooth`, `arena-awareness`). No test, timeout or assertion was changed. |
| Architecture guards (`--maxWorkers=1`) | **PASS** | **13 files / 109 tests passed**, 307 s remote |
| Threat audit L1–L10 (direct) | **PASS** | **2 fail flags, both allowed L8 slow followers**: `L8/step/escape:SLOW_FOLLOWER:19`, `L8/phase/breached:SLOW_FOLLOWER:19` (≤ 2 allowed); L1–L7, L9, L10 **0 flags**. L5-05 mean **3.547/min** (≥ 3; seeds 2.82, 1.80, 2.91, 5.61, 3.36, 3.19, 6.08, 0.84, 1.83, 7.03). L6 follower 16 **4 samples, median 3.868, group null** (no slow follower); L5 kiting 3 starts/3 hits per min, L6 kiting 8 starts/4 hits per min; 3242 s direct, no 600 s wrapper |
| Complete bot all levels (seed 1) | **PASS** | all 10 levels `completed: true`: L1 115.1 s/0 deaths, L2 153.4/0, L3 210.3/1, L4 175.7/2, L5 251.4/0, L6 189.7/0, L7 106.3/0, L8 447.0/2, L9 131.8/0, L10 1311.1/1; body-path share L3 1.71 %, L4 1.10 %, L10 0.22 % |
| Ring coverage after merge | **PASS** | remote probes on final commit: 8 runners coverage **298.6°** (≥ 270°), first attack tick 175 vs 170 before (+2.9 %), max distance increase **0 m**, 0 violations; 4 runners coverage **196.0°** (≥ 180°), first attack tick 195 vs 171 before, max increase 0 m, 0 violations |
| Final bundle | **PASS** | one remote run on final source commit `5b6d7e53b`: architecture/threat/bots/ring probes/counts exit 0 and criteria pass; full suite 241/245 in-job with the four contention timeouts rerun green alone (see row above); 7431 s remote total (bundle metric verdict `finalFail=1` only for the timeout-contended unit step) |

## Changes

Both branches merged cleanly (merge commits `1c7c42e6c` and `601958c2d`). The first merged bundle exposed failures
that needed fixes; the final source fix is `cb8aba797` (with layout performance fix `655134316`).

### Fixes after the first merged bundle

The first full bundle (`5ef1e135e`) had architecture, bots and ring probes green, and L8's two allowed slow-follower
flags, but:
- `L5/L5-05:mean player/group attack starts per minute:FAIL` (mean **2.34/min**, target ≥3);
- `L6 step/retreat` + `phase/retreat` `SLOW_FOLLOWER:16` (follower 16 median 2.261 vs group median 2.403, ratio 0.941,
  target ≥0.95);
- the unit suite timed out `tests/engine/save-progression.test.ts > L1–L10 starts clamp progressed saves...` at its
  30 s budget on the runner (it passed in 8.2 s alone locally; the object-collision collider growth had pushed layout
  preparation over the remote CPU budget).

Each was fixed at its own source of truth; no target, test, timeout, natural timing, guard rule, zombie stat or generated
layout was changed:

1. **L5 search pressure (`src/levels/L5/data.ts`, `cb8aba797`).** The merged object+ring simulation changed the bot's
   L5 look-phase fight outcomes and dropped `L5-05` from the target ≥3/min to 2.34/min over high-tier seeds 1–10.
   `l5.searchCall` (the authored off-screen search waves after Mia is found) changed `everyS: 30 → 24` and
   `maxSpawned: 15 → 18`; wave size and `busyM` are unchanged, and this is an L5-authored pressure value, not an infected
   stat. Pre-bundle remote re-measurement over seeds 1–10 gave **3.55/min** (seed totals 2.8–7.0), and the L5 kiting
   sample remained **3 attack starts/min, 3 landed hits/min** (targets ≥2).
2. **L6 retreat column catch-up (`src/levels/L6/LevelSixSubway.ts`, `cb8aba797`).** In the merged passive retreat,
   follower 16 was squeezed by infected chasing the courier (trace showed infected at ~1 m beside it, no nearby props;
   the same 0.4 m/s/m catch-up ramp gave it 0.941 of group median pace). During the retreat phase only
   (`s.phase === 'retreat'`) the column's catch-up ramp is `perM: 0.5` (same base 2.2, fromM 1, cap 5.2); earlier phases
   (including the opening stop fight used by kiting) keep the authored 0.4 ramp. Pre-bundle remote L6 passive:
   follower 16 samples 4 median 3.868 (group null), id3 median 2.296 equal to group, no slow follower; ring probes still
   8 = 298.6°, 4 = 196.0°.
3. **Layout preparation performance (`src/content/districts/placementClearance.ts`, `655134316`).** Profiling the
   save-progression timeout showed `solidOverlaps` rebuilding a polygon for every picked-placement × collider pair
   (~15k colliders), and L3's `firstOverlap` rescanning the ~10k building/kit footprint list for all 883 fences.
   `solidOverlaps` now precomputes collider bounds and rejects with exact plane/y comparisons; `firstOverlap` lazily
   reuses `FootprintIndex` (4 m buckets) for obstacle lists >32. Predicates and result order are unchanged (all callers
   only test presence; bounds check is the same <=/> boundary test as `footprintsOverlap`). Local L3 load 608 → 245 ms;
   focused save-progression test 8.23 → 6.63 s local and passes remotely in 28.8 s (was a >30 s timeout). The test file
   was not edited.

**Reverted experiment (for the record):** an intermediate ring fix (`c2f70ba2d`: effective walk speed for the ring
closing floor, `ring.minChasers = 3`, `maxTan 3.2 → 1.8`) made the targeted L5/L6 probes pass, but the full threat
audit then failed L5/L6 kiting and exceeded L8's allowed follower flags. The ring source is therefore restored exactly
to the merged branch state in `cb8aba797`; the restored ring probes are 8 = **298.6°** / 4 = **196.0°**, max distance
increase 0 m, 0 violations — the same numbers as the ring branch README.

### Semantic interactions checked

1. **Falls vs new static colliders.** Object collision turns previously walk-through/non-solid placed props into
   regular placement colliders in `decay.colliders` (world nav walls, combat query walls and Rapier statics). The
   combat fall model (`src/sim/combat/fallModel.ts`) reads those same `world.solids.visitSolids` / `query.walls`
   sources; focused L4/L7 probes knocked infected into the changed `prop.flower-box` and `decay.collapsed-facade`
   colliders and observed wall contact, rebound/landing outside the collider, and `embedded === false`.
2. **Heavy (non-pushable) furniture.** `heavyObjects` in `pushableProps.ts` is now `class: 'heavy', pushable: false`
   and stays a `PropSystem` body (not a static collider). `PropSystem.updateNavigation` registers its footprint as a
   nav blocker (`blocker:<entityId>` visible in `world.solids.visitSolids`), which is what both the fall model and the
   ring's `infectedNav.clear` read. Focused L2 probe: falls into a heavy bench contact the blocker, rebound/land
   clear (`embedded === false`), and `infectedNav.clear` rejects the bench footprint for ring look-ahead points.
3. **Ring look-ahead inside new solids.** `humanBrain.courierAim` checks `sys.infectedNav.clear(aim.x, aim.z, radius)`
   and falls back to the courier point when blocked. A focused L7 sweep over 3,072 ring look-ahead samples around
   the changed solid props found 1,256 samples whose aim point fell inside a new collider; all 1,256 were rejected by
   `infectedNav.clear` (and 8/8 collider centres too).
4. **L2 kiting cover.** The L2 pallet-to-crate-stack cover and the kiting receipt integer-sample seconds fix from the
   object-collision lane remain intact; L2 kiting is re-checked in the remote threat audit below.

### Focused tests run locally before the remote bundle

- `tests/levels/object-collision.test.ts`, `tests/engine/infected-ring.test.ts` — 9 passed
- `tests/engine/infected-ai.test.ts`, `tests/engine/npcs.test.ts`, `tests/engine/agent-decisions.test.ts`,
  `tests/engine/combat.test.ts`, `tests/engine/infected-flank.test.ts` — 43 passed
- `tests/engine/combat-body.test.ts` — 25 passed (includes seeded falls beside sampled walls on L1, L4, L6, L7, L10)
- `tests/engine/world-systems.test.ts`, `tests/engine/navigation.test.ts`,
  `tests/levels/L2/carried-props-truck-route.test.ts`, `tests/levels/L2/truck-drive-smooth.test.ts` — 21 passed
- `tests/levels/L4/siren-ring.test.ts` — 2 passed
- `tests/levels/placement-sweep.test.ts`, `tests/shared/tier-accessor.test.ts`,
  `tests/shared/architecture/runtime-field-owners.test.ts`,
  `tests/shared/architecture/level-rules-sentinels.test.ts` — 7 passed
- after the final fixes: `tests/engine/infected-ring.test.ts`, `tests/engine/infected-ai.test.ts`,
  `tests/engine/infected-flank.test.ts`, `tests/engine/npcs.test.ts`, `tests/engine/agent-decisions.test.ts`,
  `tests/engine/combat.test.ts`, `tests/engine/combat-body.test.ts`, `tests/shared/tier-accessor.test.ts` — 76 passed;
  `tests/engine/infected-ring.test.ts`, `tests/engine/infected-ai.test.ts`, `tests/engine/combat-body.test.ts`,
  `tests/engine/save-progression.test.ts` — 62 passed (save-progression included after the layout performance fix)

## Ring coverage after merge

Remote `tools/qa/infected-ring/probe.ts --count 8` / `--count 4` (seed 1, `horde-arena`, standing courier, 16 m, 30°
west fan) on the merged tree, same run as the final bundle:

| Scenario | Coverage at 2 m | First attack tick | Max distance increase | Violations > 0.05 m |
|---|---:|---:|---:|---:|
| 8 runners, before (`4777f1308`) | 78.4° | 170 | 0.012 m | 0 |
| 8 runners, merged | **298.6°** (≥ 270°) | 175 | 0 m | 0 |
| 4 runners, before (`4777f1308`) | 64.8° | 171 | 0 m | 0 |
| 4 runners, merged | **196.0°** (≥ 180°) | 195 | 0 m | 0 |

First contact for 8 runners is +2.9 % vs the straight-chase baseline, identical to the ring branch's own measurement;
the merge with the object-collision colliders and the batch248 combat package does not change the ring numbers.

## Prop bodies and tick cost

Prop-system bodies and heavy non-pushable bodies measured on the merged tree by `tools/qa/batch249-counts.ts`
(remote, `test-results/batch249-final/prop-counts.json`):

| Level | Prop bodies | Heavy (non-pushable) | Nav walls |
|---|---:|---:|---:|
| L1 | 89 | 21 | 89 |
| L2 | 138 | 26 | 138 |
| L3 | 90 | 12 | 90 |
| L4 | 41 | 20 | 41 |
| L5 | 46 | 14 | 46 |
| L6 | 57 | 6 | 57 |
| L7 | 63 | 18 | 63 |
| L8 | 1012 | 945 | 1012 |
| L9 | 622 | 130 | 622 |
| L10 | 967 | 141 | 967 |

Every installed prop body has a matching nav wall (`blocker:<entityId>`), so heavy furniture is a solid for falls and
ring look-ahead checks.

Tick-cost delta for L2 market / L7 horde / L10 finale: **perf pending** on the merged tree. For context, the
object-collision lane measured on its own branch (median of 3 alternating passes × 3 rounds, 600 measured ticks,
main before PO `4777f1308` vs that lane): L2 market +4.5% wall / +3.8% CPU, L7 horde +1.5% wall / −0.3% CPU,
L10 finale −4.8% wall / −9.9% CPU (all within its +5% budget). Those are not a merged-tree measurement.

## Browser QA needed

No browser was launched (headless-only machine; manual GPU/WebGPU check needed). Check both quality tiers (identical
simulation) and WebGPU + WebGL2 fallback.

### Object collision (from `docs/reports/ds-object-collision/AUDIT.md`)

- **L2 market** — `D-GROVE/prop.crates:1315` at approximately (-46.32, -44.54): walk into it from several sides; it
  must block then slide/push deterministically, not pass through the courier, and stay solid after save/reload. Nearby
  `prop.vending-machine` and solid stall props must block without invisible oversized walls; `decay.broken-glass:1317`
  must remain walk-through with no snag.
- **L1–L10 spot checks** — walk into representative MUST BLOCK solids (street lamp, hedge, mailbox, jersey barrier,
  wreck, tent, tree, rubble, collapsed facade) and heavy furniture (bench, police/road barricade, furniture barricade,
  dumpster, crowd fence, generator/drum stack, light tower, counter) on each level; heavy furniture must block without
  sliding. Walk over flat clutter (`prop.carpet`, `prop.pallet`, `decay.dropped-belongings`) and confirm no snag/collider.
  Push representative light PUSHABLE props (trash bags, cones, crates, chairs/folding chairs, bins, shopping cart,
  wheelbarrow, medical cooler, gnome/flamingo, hose reel, BBQ) and confirm smooth deterministic motion, no fall-through,
  no jitter on slopes/stairs, and saved prop pose restores.
- **L6 night street / Northgate exit** — from the `exit-platform` checkpoint (x 240, z 17.3) retreat to the night exit
  at (273, 3.9, 15) with rescued survivors: verify the group reaches its exit slots (x 270..275, z 12..18), all count as
  out, the Northgate service gate closes at x 258, no survivor or courier is stuck on moved street decor, and the night
  end-shot remains visible.
- **L7 isolated yard** — at (30.25, -33.75) confirm the fenced residential yard is visually enclosed, the rubble pile
  solid visually matches its footprint, and there is no accidental entrance/spawn/objective inside.
- **D-FAIR flower box** — near (88, -13.97) next to `prop.mailbox-blue:602`: confirm the flower box no longer overlaps
  the mailbox and both solids match their meshes.
- **L5/L7 collapsed facades** — verify the collapsed building hulls now block the courier and infected at the formerly
  passable fronts and do not trap any active refuge/spawn/route.
- **Pushable density** — especially L10 (many decor pushables/colliders): check frame time and physics stability in
  busier fights, prop-vs-prop pushing, no save bloat/restore drift, and no courier wedging between pushed props and
  static walls.

### Infected ring (from `docs/reports/ds-infected-ring/README.md`)

All headless runs cannot judge readability of the ring; check visually (headless only if scripted; no windows):

| Level | Position / moment | Zoom | Check |
|---|---|---|---|
| L1 | Street outbreak around (-2, 17), stand still with 4+ runners closing from one side (e.g. after the initial alarm) | 1.5 (also 1) | Runners fan around her to all sides, none hovers or circles; they close in and strike from the back/sides, not one clump. |
| L1 | Same spot, stroll at ~1 m/s (less than a run) | 1.5 | Ring still forms while walking slowly; contacts happen. |
| L2 | Bridge approach, stand still while the pack closes (and while kiting at full run) | 1.5 | Standing: ring around her. Running: existing fan/chase (no side-spiral). |
| L4 | Camp / siren fight, stand still with 6+ infected | 1.5 | Former ring-slot spots no longer hold at 1.4–4.7 m; they approach around and commit in, no pile-up or orbiting. |
| L8 | Zoo road with 5+ runners while standing (e.g. near the group fight around (21.6, 60.7)) | 1.5 | Zoo runners ring cleanly, no runners stuck on fences/flow-field edges, followers unaffected. |

### Fall model vs new solids (merged interaction)

- **New static solids**: in L4 near a `prop.flower-box` / `decay.collapsed-facade`, L7 near the Northgate rubble /
  collapsed facade, and L2 near a solid stall/vending prop: knock an infected into the solid with shotgun/melee; the
  body must contact the surface, rebound/settle beside it and never lie inside the prop mesh.
- **Heavy furniture**: knock an infected into a bench (`prop.bench`), barricade (`prop.barricade` /
  `decay.furniture-barricade`), dumpster, crowd fence, generator/drum stack or light tower in L2/L4/L7/L10; the lying
  body must stop at the furniture hull (not slide through or overlap it) and the furniture itself must not move when the
  courier walks into it.
- **Ring around obstacles**: stand still next to a heavy bench/barricade or a solid new prop (L2 market, L4 flower boxes,
  L7 Northgate). Chasers must not target or hover inside the furniture/solid; their ring look-ahead falls back to the
  courier/steering and they still close in and strike from around the obstacle.
- **Flat clutter still walk-through**: carpets, pallets and dropped belongings must not block falls, ring steering or the
  courier.
