# Vehicle campaign motion: L4 tank fixed, L9 hatch traced

`qa:vehicle-campaign-motion` now passes **6/8 windows** (was 4/8). The L4 tank windows pass in both tiers; the L9 hatch row is unchanged and its two remaining causes are traced below. One sim change, no gate, sample set, classification, limit or zombie stat changed.

## L4 tank collisionM/198 and /282: a barricade vault that the tick undid

Per-tick trace on main `dac8092b` (instrumented copy of the campaign tool, slots 2.001 → 6.001 → 6.7501, not committed). Both actors are wire-vaulting the `l4-wall-*` rail next to the parked tank:

- Phase 2 `Barricades.vault` writes the authored arc: e.g. butcher 198 at tick 5165 `(-12.716, 22.275, y 2.152)`, frailer 282 at 5265 `(-12.767, 21.62, y 2.12)`.
- Phase 5.5 `brakeIdle` applies the body's old steering velocity on top (the vault does not go through `moveAgent`): z 21.62 → 21.648.
- Phase 6 cleanup separation spaces the body like a walker and `groundOffPass` puts it on the floor: **y 2.12 → 0.75**.
- Phase 6.75 the contact commit sees a grounded body inside the wire and rolls it back to the last committed pose. From the moment the arc reaches the near face this repeats every tick (282: ticks 5267–5281, committed z stays 21.779 while the brain's z runs 21.83 → 23.30). The figure stands at the wire while the brain thinks it is in the air.
- At the landing the rejected proposal is finally projected to the nearest clear pose: 198 at tick 5175 `(-12.631, 21.679) → (-13.126, 23.738)`, 282 at 5282 `(-12.731, 21.779) → (-13.116, 23.841)`: **2.1 m in one tick = the 127.1 / 125.9 m/s samples, collisionM 0.82 / 0.60 m**. The following collisionM samples of 282 (0.61–0.67 m per tick) are the same rollback of the still-running arc.

Fix (`src/sim/ai/CharacterSeparation.ts`, `src/sim/locomotion/AgentMotion.ts`): a vaulting infected (`infected.vault` set) is handled like an active special move. Separation treats it as a fixed body (others still keep their distance from it) and neither moves nor grounds it, and AgentMotion treats it as forced (no brake, response reset on exit). The commit then validates the real airborne pose. Barrier boxes are height-aware (`StaticSolids.solids`, bottom = y − 0.6), so the arc clears the 1.12 m wire and lands on its authored `to`.

Regression test `tests/engine/vault-commit.test.ts` (L4 `l4-wall-7`, butcher, full `world.update()` ticks): **fails on main** (largest single-tick step 1.64 m), passes with the fix (step < 0.2 m, committed peak > 1.7 m, lands within 0.3 m of `to`).

## L9 hatch/hull-ground/214: two causes, neither fixed here

Trace of leaper Alpha 214 (L9 window, seed 1, HIGH; LOW identical):

1. **Shake-off pop (the P3 queue note).** The pounce lands on the APC at tick 5910 and clings at the side rail (`l9.leaper-flight` → slot, y 1.80, `attached` sample, passes as airborne-attachment). At tick 5911 the APC throws its boarders (`ApcContacts` steering/handbrake/contact impulse → `Vehicles.release`): x/z jump 0.9 m sideways, `L9 durability.releasedBoarder` sets y to the ground and applies knockback 0.5 m in one tick. Net: **1.1 m drop plus 1.5 m sideways in one tick** (sample speed 84 m/s), then the knockdown clip on the floor. These frames are matched-unplanted (heavy reaction), so they do not fail the gate, but it is the pop the player sees. The old "lurch 1.1 m above the ground" frame is the one attached frame at the rail.
   Proposed fix (L9-owned, not started): in `releasedBoarder` keep the height and put the body into a short fall (thrownBy/perched freeze like the leaper flight, ~25 ticks under gravity, the 0.9 + 0.5 m outward offset as horizontal velocity, heavy reaction starting at release), then admit on touchdown. Changes L9 fingerprints only.
2. **Gate failure: floating shamble after the crouch (frames 6035–6045).** After the get-up (ends 5990) the leaper stands in its crouch (`alpha-pounce` phase 0.22 with `contactClip = 'idle'`), hip 1.05 m, both detailed footwork contacts locked at ankle y 0.274 (soles at 0). When it starts to shamble (0.2–1.2 m/s, LOD2 but detailed footwork, weight 1) the hip rises 1.04 → 1.43 m over 10 frames and both soles lift 0.15 → 0.45 m while the locked ankle target stays at 0.28: the legs no longer reach their plants, so the track has zero grounded contacts and stays `unproven`. Sim y is 0.70 throughout, so this is render-side. A temporary probe in `CourierGroundContacts.settlePelvis` (reverted, not committed) shows the settled pelvis is **not** the cause: its height stays 1.02–1.06 m (min 0.46–0.99, max 1.05–1.07) for every frame 6028–6046, while the drawn hip reaches 1.43 m. The extra 0.12–0.40 m is added after `settlePelvis`. The only later step in that class that raises the hip is `liftSunkSoles` (crowds with `maxSwing` always run it): it lifts the pelvis by the deepest heel/toe found below the ground after IK, so an IK solution that leaves a shoe well under the floor (the leaper's first shamble frames after the crouch, `lean = -0.24` running layer) would produce exactly this rise. Next step: log `deficit` there for actor 214 at ticks 6035–6045, and the IK end vs target per foot.

## Numbers

Campaign windows (`campaign-summary.json`; after = this branch, one runtime hash `bfff95da…`, sourceStable true, original frame counts/samples):

| Window | Before HIGH / LOW | After HIGH p95 / max cm | After LOW p95 / max cm | Result |
| --- | --- | --- | --- | --- |
| L9 | FAIL / FAIL (hatch/214) | 2.3 / 5.9 | 2.3 / 5.9 | FAIL: same hatch/214 row (cause 2 above) |
| L7 bus | PASS / PASS | 0.4 / 0.8 | 0.2 / 0.8 | PASS, unchanged |
| L4 parked | PASS / PASS | 0.7 / 0.9 | 0.5 / 1.4 | PASS, unchanged |
| L4 tank | FAIL / FAIL (collisionM/198, /282) | 0.8 / 11.5 | 0.7 / 11.5 | **PASS** |

The L4 tank max of 11.5 cm (limit 15; before 2.2) belongs to staged riot 315 at frame 867: a soldier hit shoves it 0.6 m in one tick (light reaction, 36 m/s) while one shoe is planted. That event exists only because the run diverges after the vault change (198 now lands and lives on). It is ordinary hit knockback, not a vault or collision correction. p95 improved 1.4 → 0.8 / 1.2 → 0.7.

Contact fixtures (`contact-summary.json`): **16/16 pass**. All 68 walker checks were compared with g-vehicle-slip's fixed values: every p95 is identical (max delta 0.0 cm, allowed 0.3), highest p95 1.1 cm.

Fingerprints and native acceptance: see "Remote checks" below.

## Remote checks (not run: handed over)

The single `run.sh` job (focused engine tests, `fingerprint.ts --levels L1..L10 --tiers high --compare tests/fixtures/sim-fingerprint/base.json`, `accept.ts --level L4 --skip-browser --maxWorkers 1`) sat in the FIFO for 47 min (mi-runner-2 2/2 slots busy, Mac fallback never admitted it) and was cancelled at the time box. Fingerprints and L4 native acceptance are **not measured**. Expected: L4 changes wherever an infected vaults a wire rail (tank fixture shows it); other levels only if they have vaultable barricades or sandbags. Re-record only the cases that differ, after checking each is a vault actor.

Measured locally (one process): `tests/engine/vault-commit.test.ts` passes with the fix and fails on main (1.64 m step).

## Browser QA needed

- L4 (tank fixture or the natural turn), the `l4-wall-*` wire line beside the tank post around (-12.7, 21.6 → 23.4), HIGH then LOW, zoom 1.5: a butcher/frailer vaulting the wire rises, crosses on its arc and lands on the far side with no stand-still at the wire and no 2 m jump.
- L9, ticks 5905–5915 near (376, -222), zoom 1.5: the leaper clings for one tick and is thrown to the ground (known pop, not fixed). Ticks 6033–6046 near (372.4, -223.9): the leaper's shamble floats 25–45 cm (known, not fixed).

## Open items

- L9 hatch/214 gate row: render pelvis rise after the leaper crouch (cause 2).
- L9 shake-off pop: fall from the rail instead of a one-tick drop (cause 1, proposed design above).
