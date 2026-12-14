# Vehicle campaign motion: all 8 windows pass

`qa:vehicle-campaign-motion` now passes **8/8 windows** (was 4/8), one runtime hash, HIGH and LOW. Three causes fixed: a shared sim fix (barricade vault), an L9-only sim fix (shake-off fall) and a render fix (authored soles that cannot roll). No gate, sample set, classification, limit or zombie stat changed.

## L4 tank collisionM/198 and /282: a barricade vault that the tick undid

Per-tick trace on main `dac8092b` (instrumented copy of the campaign tool, slots 2.001 → 6.001 → 6.7501, not committed). Both actors are wire-vaulting the `l4-wall-*` rail next to the parked tank:

- Phase 2 `Barricades.vault` writes the authored arc: e.g. butcher 198 at tick 5165 `(-12.716, 22.275, y 2.152)`, frailer 282 at 5265 `(-12.767, 21.62, y 2.12)`.
- Phase 5.5 `brakeIdle` applies the body's old steering velocity on top (the vault does not go through `moveAgent`): z 21.62 → 21.648.
- Phase 6 cleanup separation spaces the body like a walker and `groundOffPass` puts it on the floor: **y 2.12 → 0.75**.
- Phase 6.75 the contact commit sees a grounded body inside the wire and rolls it back to the last committed pose. From the moment the arc reaches the near face this repeats every tick (282: ticks 5267–5281, committed z stays 21.779 while the brain's z runs 21.83 → 23.30). The figure stands at the wire while the brain thinks it is in the air.
- At the landing the rejected proposal is finally projected to the nearest clear pose: 198 at tick 5175 `(-12.631, 21.679) → (-13.126, 23.738)`, 282 at 5282 `(-12.731, 21.779) → (-13.116, 23.841)`: **2.1 m in one tick = the 127.1 / 125.9 m/s samples, collisionM 0.82 / 0.60 m**. The following collisionM samples of 282 (0.61–0.67 m per tick) are the same rollback of the still-running arc.

Fix (`src/sim/ai/CharacterSeparation.ts`, `src/sim/locomotion/AgentMotion.ts`): a vaulting infected (`infected.vault` set) is handled like an active special move. Separation treats it as a fixed body (others still keep their distance from it) and neither moves nor grounds it, and AgentMotion treats it as forced (no brake, response reset on exit). The commit then validates the real airborne pose. Barrier boxes are height-aware (`StaticSolids.solids`, bottom = y − 0.6), so the arc clears the 1.12 m wire and lands on its authored `to`.

Regression test `tests/engine/vault-commit.test.ts` (L4 `l4-wall-7`, butcher, full `world.update()` ticks): **fails on main** (largest single-tick step 1.64 m), passes with the fix (step < 0.2 m, committed peak > 1.7 m, lands within 0.3 m of `to`).

## L9 hatch/hull-ground/214: two causes, both fixed

Trace of leaper Alpha 214 (L9 window, seed 1, HIGH; LOW identical), instrumented copies only (not committed).

### Floating shamble after the get-up (the gate failure): authored sole box that cannot roll

After the get-up the leaper stands in its crouch, both detailed footwork contacts locked at ankle y 0.274 (soles on the floor). When it starts to shamble (6033–6045, 0.2–1.2 m/s) the drawn hip rose 1.04 → 1.43 m and both soles lifted 0.15 → 0.45 m, so the track had no grounded contact and stayed `unproven`. Sim y is 0.70 throughout.

Probes, frame by frame, 6030–6046:
- `CourierGroundContacts`: hip after `settlePelvis` 1.03–1.06 m, after `solveLegs` the same (IK ends on their targets within 2 cm), after `liftSunkSoles` the same. **The `liftSunkSoles` suspect is rejected**: it never lifts here.
- `CrowdLocomotion.ground` (runs after the contact solve and lifts the hip by the deepest authored sole point below the floor): deficit **0.12 → 0.39 m**, always from the two front corners of the **right** sole box, while the right foot is the locked stance foot in its heel-off roll (pitch −0.125 → −0.415 rad = the 24° heel-off maximum).
- The model is `inf.alpha-suit`. Its declared `soleBounds` (foot-local x): left −0.511…0.207, **right 0.305…1.052**. The right box does not contain its own ankle: it starts 0.3 m ahead and reaches 1.05 m ahead. The contact solver rolls the heel off about a generic toe 8.5 cm ahead of the ankle, so this box's front edge sinks by ~0.9 m × sin(roll) and `ground` lifts the whole figure off its plants.
- Over all 55 skinned lod0 GLBs with authored soles, the boxes that do not span their ankle are: the four `inf.alpha*` bodies, the three `inf.mega-alpha*` (right foot), `inf.alpha-worker` (both feet), `inf.suburban-mom` (left) and `amb.flamingo` (an animal, not on this path). The Mega already plants flat (`footRoll = 0` in its heavy gait), which is why it never showed this.

Fix (`src/render/characters/CrowdLocomotion.ts`): a figure whose authored sole box does not span its ankle has no toe edge the heel-to-toe roll can pivot on, so its detailed footwork plants flat (`footRoll: 0`, the existing Mega mechanism). Result for 214: soles 0.00–0.04 m at frames 6040–6044 (were 0.24–0.45), track `grounded` with contacts, slide max 0.0–0.1 cm. The underlying asset data (right-foot skin ownership of the shared Alpha body) is still odd and is listed as an asset follow-up; the runtime rule does not depend on it being fixed.

### Shake-off pop (the P3 queue note): the knockdown now starts on the rail and falls

The pounce lands on the APC at tick 5910 and clings at the side rail (y 1.80). At tick 5911 the APC throws its boarders: `Vehicles.release` stepped 0.9 m outward, L9 `releasedBoarder` snapped y to the ground and applied a 0.5 m one-tick knockback, so the body was **on the floor 1.5 m away in the next tick** (84 m/s sample).

Fix (L9 only, `src/levels/L9/durability.ts`): a boarder released from above the floor starts its knockdown on the rail (heavy reaction at release, knockback 0), is put back on the rail pose and falls under gravity (9.81 m/s², from 1.8 m ≈ 0.47 s) while travelling the same 0.9 + 0.5 m outward. During the fall `thrownBy` holds the brain, spacing and hull contact exactly like the scripted leaper flight; the fall state lives in the APC's vehicle state (`shakenFalls`, velocities only, no tick fields) and is integrated in the policy's `beforePhysics`. Boarders released at floor height keep the old knockback. In the campaign run 214 now falls from y 1.80 at 5910 to the floor at 5938 in its knockdown clip, with per-frame steps of ~5 cm (frames 5919–5926 add a separate 8-tick hit knockback slide, which also existed before).

Regression test `tests/engine/l9-shake-fall.test.ts` (L9, a runner clung at the rail exactly like `leaperLand`, then `Vehicles.release`): fails on main (y 0.7 in the throw tick), passes with the fix (no step > 0.15 m, no drop > 0.35 m per tick, lands in 16–45 ticks, > 1 m outward, heavy reaction from the rail).

## Numbers

Campaign windows (`campaign-summary.json`; after = this branch at the render + L9 commits, one runtime hash `253a8fc9…`, sourceStable true, original frame counts and samples):

| Window | Before HIGH / LOW | After HIGH p95 / max cm | After LOW p95 / max cm | Result |
| --- | --- | --- | --- | --- |
| L9 | FAIL / FAIL (hatch/214) | 1.4 / 2.1 | 1.4 / 2.1 | **PASS** (was 2.3 / 5.9) |
| L7 bus | PASS / PASS | 0.4 / 0.8 | 0.2 / 0.8 | PASS, unchanged |
| L4 parked | PASS / PASS | 0.7 / 0.9 | 0.5 / 1.4 | PASS, unchanged |
| L4 tank | FAIL / FAIL (collisionM/198, /282) | 0.8 / 11.5 | 0.7 / 11.5 | **PASS** |

L9 actor 214 now: `hatch/hull-ground/214` grounded (1 contact, slide 0.0 cm), `hatch/attached/214` airborne-attachment, `driving/hull-ground/214` matched-unplanted. The L4 tank max of 11.5 cm (limit 15; before 2.2) belongs to staged riot 315 at frame 867: a soldier hit shoves it 0.6 m in one tick (light reaction, 36 m/s) while one shoe is planted. That event exists only because the run diverges after the vault change (198 now lands and lives on); it is ordinary hit knockback, not a vault or collision correction. Tank p95 improved 1.4 → 0.8 / 1.2 → 0.7.

Contact fixtures (`contact-summary.json`, re-run after all three fixes): **16/16 pass**. All 68 walker checks compared with g-vehicle-slip's fixed values: every p95 identical (max delta 0.0 cm, allowed 0.3), highest p95 1.1 cm.

Local focused tests (one process): `vault-commit` and `l9-shake-fall` pass and each fails on main; `tests/shared/render-contracts` 45/45; `vehicles.test.ts -t "APC|L9"` 11/11; typecheck and eslint on the touched files clean.

## Captures (looked at)

Targeted runs of the campaign tool (`CAMPAIGN_CAPTURE_FROM`, six consecutive frames, the tool's fixed crop at the game camera, zoom 1.5):

- L9 HIGH frames 5909–5914 and LOW (JPGs are git-ignored under docs/reports; kept at `/private/tmp/claude-501/s/703325048040/scratchpad/L9-high-5909.jpg`, `L9-low-5909.jpg`, `L9-high-6037.jpg`): 5909 the leaper clings at the rear-left rail of the APC; 5910–5914 it is in its knockdown pose beside the hull, still at rail height and drifting outward and down a few centimetres per frame. No frame on the floor 1.5 m away. LOW is the same.
- L9 HIGH frames 6037–6042: the leaper is at the top edge of the crop (partly cut off), standing; its feet and the shadow/blood under them are on the road, with no visible gap. The crop does not show it fully; the numbers above (soles 0.00–0.04 m) are the evidence.

## Fingerprints and native acceptance (one bundled remote job, 20:16-21:34)

`sh tools/qa/batch-check.sh L4,L9 --fingerprints L4,L9 --shared` on the branch head 771ef8d6 (main already merged); summary in `batch-check-summary.json`. I added L9 to the acceptance list because the shake-off fall changes L9's sim. Exit 1, step by step:

- **unit: 450/451 pass, 1 FAIL**: `tests/engine/navigation.test.ts` "chasers path through a maze and an offset district…" **timed out at 30 s** (33.2 s, no assertion failed). It ran with 3 workers on the shared runner. I could not re-run it alone (no local node runs tonight), so I can't say whether my separation change slows it or the runner was simply loaded. **Open: run it alone once.**
- **architecture: 109/109 pass.**
- **fingerprints: 4/12 identical, 8 diverged, all expected**: L4 complete and retry from tick 2040 (both tier labels), where the first wire vault happens; L9 complete and retry from tick 1800 (both tiers), from the shake-off fall. The L4 and L9 empty-input cases are identical. **Not re-recorded** (the batch tool only compares, and no local runs tonight). Re-record exactly these 8 cases in `tests/fixtures/sim-fingerprint/base.json`, and renew the L4/L9 nightly determinism trace (`tests/nightly/sim-determinism.baseline.json`; see lessons 12-11).
- **acceptance (native, --skip-browser): L4 0 fresh failing rows (14 incomplete = browser/PO review rows); L9 0 fresh failing rows (17 incomplete)**; all L4 checkpoint fixtures PASS. The threat audit reports **1 passive flag on L4** (passive route hit its tick budget at "hide"). I have not compared that flag with main; check whether it is new before merging.

## Browser QA needed

- L4 (tank fixture or the natural turn), the `l4-wall-*` wire line beside the tank post around (-12.7, 21.6 → 23.4), HIGH then LOW, zoom 1.5: a butcher or frailer vaulting the wire rises, crosses on its arc and lands on the far side, with no stand-still at the wire and no 2 m jump.
- L9 ticks 5905–5940 near (375, -223), zoom 1.5: the leaper thrown off the APC rail falls beside the hull in its knockdown (about half a second) and gets up later. Ticks 6033–6046 near (372.4, -223.9): its shamble stays on the road.
- Any level, close zoom: Alpha bodies (`inf.alpha*`, `inf.alpha-worker`) and `inf.suburban-mom` walking slowly now plant flat instead of rolling heel to toe; check that this reads fine and that no foot pokes through the floor.

## Open items

- Re-record the 8 diverged L4/L9 fingerprint cases and the L4/L9 nightly determinism trace (intended changes, listed above).
- `navigation.test.ts` maze test timed out (30 s) in the shared batch: re-run alone.
- L4 threat audit: 1 passive flag, not yet compared with main.

- Asset: the shared Alpha body (and mega/worker variants, suburban-mom left foot) declares sole boxes that do not contain the ankle. The runtime rule plants them flat; a skin rebuild with sane foot ownership would let them roll again.
- Separate from these findings: the 8-tick hit knockback slide on 214 at 5919–5926 (also before) and the 0.6 m one-tick hit knockback on riot 315 in the tank window are ordinary combat knockback.
