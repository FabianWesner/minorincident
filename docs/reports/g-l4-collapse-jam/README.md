# g-l4-collapse-jam: the L4 collapse jam after "Fall back!" (QA batch226)

Round 2 (lying-human route blockers, measurements, fingerprints): round2.md.
Round 3 (L4 bot timeout after the main merge, full-state digest, L7 reachability flag) and round 4 (no blocker
beside a target; flag gone): round3.md.

Result: **pre-existing, not a regression** from lane g-threat-l4. No fix is merged-ready: the obvious fix for the
soldier gap moves the jam onto a second defect (downed soldiers who never rise). Both causes are below, with the evidence
and a scoped plan for a follow-up lane.

## 1. Strict native A/B (main be902d85 vs PROD f187e028)
Same start frame for both trees: the line-break checkpoint fixture made by the native complete bot on main (seed 1,
"L4 checkpoint line-break set at tick 13371"; courier at (-9.4, -16.4), the QA spot), loaded with `Mission.loadResume`
in each worktree. The courier takes no damage. 40 s from "Fall back!".
Probes (outside git): `/private/tmp/claude-501/s/703325048040/scratchpad/l4jam/` (probe.mts, trace.mts, stalls.py,
jit.py, fixture L4-line-break.json.gz).

| metric (40 s) | stand: PROD | stand: main | move: PROD | move: main |
|---|---|---|---|---|
| heading reversals, 1 s steps within 15 m | 196/599 = 32.7% | 196/599 = 32.7% | 8/67 = 11.9% | 8/67 = 11.9% |
| heading reversals, all bodies | 37.3% | 37.3% | 23.2% | 24.6% |
| stall body-s within 15 m (no windup, not in her 1.8 m ring, not biting) | 412 | 412 (446 old metric) | 14 | 20 |
| jitter windows (3 s: path > 2.5 m, net < 0.4 m) / bodies | 246 / 39 | 248 / 39 | 177 / 32 | 223 / 39 |
| windups on courier / on soldiers | 86 / 26 | 86 / 26 | 10 / 42 | 10 / 59 |

The stand runs are identical except two jitter windows; the moving variant (courier walks the escape street east then
south along x = -4) differs slightly both ways. The QA's 28% vs 14% came from runs that started at different courier
positions; from one frame there is no difference. The jam is on PROD as well.

## 2. Causes (traced actor by actor)
**A. Chasers held behind a calm soldier (the #79 gap).** e.g. #193 (hazmat, archetype brain, chasing the courier 3.3 m
away) stands 0.97-0.99 m behind soldier #79. Its steer goes straight at her and moveAgent steps it +0.036 m per tick;
the cleanup-phase CharacterSeparation pass then pushes it back from #79 by the same amount (three nav.move calls from
CharacterSeparation.ts:417). The SolidRegistry never rejects it, so no stall window fires. The archetype brain only
strikes its victim (the courier, out of reach) and `nativeCivilianContact` only grabs a civilian that is the target, so
the body walks in place (shamble clip, ~0.3 m/s commanded, 0 m moved) and #79 is never attacked.

**B. Bodies pressed into a downed soldier who never rises.** In the collapse, bitten soldiers go `down` and stay down for
30 s+ (Civilians.ts: rising needs `population.riseRoom` and the turn-chain limit; the collapse is at its cap).
A downed human is solid in the SolidRegistry but no grid knows him, and `SolidRegistry.pinned` counts only dead bodies.
- Direct-view chasers press into him for good (#201: 14 s at 0.70 m from #84, step rolled back every tick).
- g-threat-l4's `downedStall` (authored army approaches only) walks the body out and re-plans; where the downed soldier
  lies in a gap of the wire (#351: west leg through a gap at (-11.35, -16.21), both side points fail `nav.clear`), the
  re-plan takes the same gap and the body goes back and forth every ~2 s. That is the visible jitter.
- `SolidPlacement.clearLeg` treats every living body as "makes room", so an Unstick walk-out leg can pass through a
  downed human (#424's escape point lies across #89) and is then rolled back.

## 3. What was tried (not committed)
- **Fix A** (patch: `/private/tmp/claude-501/s/703325048040/scratchpad/l4jam/fixA-native-blocker-grab.patch`):
  `nativeBlockerContact` in melee.ts. A body of the level's `nativeContactArchetypes` (L4 only, so other levels stay
  bit-identical) that chases a target beyond strike range grabs the standing civilian in its way (within strike range,
  nearer than the target, within 60 degrees of its heading) through the existing `nativeCivilianContact`.
  Stand: stalls in `chase` 1 m from a calm soldier 37 -> 7 body-s (non-queued stalls 297 -> 243, queued behind her ring 122 -> 443), jitter 246 -> 112 windows (39 -> 24 bodies), soldier windups 26 -> 31,
  courier windups 86 -> 141 (the soldier wall no longer shields her).
  Move: worse. Stalls within 2 m of a human 70 -> 192 body-s, nearly all `chase` at 0.7-0.8 m from a *downed* soldier,
  jitter 177 -> 236. More grabs mean more soldiers lying down who never rise, so A only moves the jam onto cause B.
- **B attempts** (`downedStall` for native contact bodies, `clearLeg` counting downed humans, a `downedDetour` side
  point like `courierDetour`): no measurable gain (non-queued stalls 243 -> 250 -> 201, jitter 112 -> 120 -> 146 windows),
  because the worst spots are gaps in the wire where no side point exists. Reverted.

## 4. Proposed follow-up (one lane, Opus, judgement needed)
B first, then A on top:
1. Decide what a downed human who cannot rise is for steering. The simplest consistent rule: while he is `down` with no
   rise room, he is a solid body like a large corpse. `pinned()` counts him, `clearLeg` counts him, and a gap he blocks
   is closed for route planning, so bodies route to another opening instead of oscillating. The other option is to let
   infected step over a lying human (pairExempt for infected vs `down` civilians). That is a shared change, so it needs
   all-level fingerprints, and visually it is a design call.
2. Then apply fix A (patch above) and re-measure both variants with the same probes. Target: no `chase` stall >= 5 s at
   <= 1 m from any human (calm or down), jitter windows below PROD in both variants, and l4-contact, l4-opening-flush and
   l4-collapse-stalls green.

## For the TEST phase
No code change on this branch: nothing to run. Fingerprints, qa:threat and accept were not run (no diff).

## Browser QA needed
None yet (no fix). The QA's own frames (`qa-batch226-l4/collapse-jam-main-t50.jpg`) show the jam; the PROD A/B above
says the same picture exists on PROD f187e028.
