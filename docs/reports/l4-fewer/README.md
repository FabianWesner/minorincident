# l4-fewer — PO 2026-11-30: fewer L4 camp-fight infected (−33 %) and fewer butchers

PO (PROD, L4 camp fight): "L4 initial fight, Reduce nr of Zombies by 33%. Also let's not have so many chefs (the white Zombies)".
Zombie stats unchanged; corpses persist. Round 2 follows the orchestrator decisions (living-only cap on HIGH, butcher = chef).

## What changed

| Knob | main | now |
|---|---|---|
| `war.caps.downedExcluded.high` | false (HIGH cap also held ~80 recoverable downed bodies) | true (as LOW): caps count living infected |
| living infected caps high / low | 160 / 80 (peak living 82 / 80) | 64 / 56 |
| character caps | 230 / 120 | 156 / 96 |
| street-quota reservation before the collapse | LOW only skipped it | every living-only tier skips it (it ate ~20 of the 64 HIGH slots) |
| alarm infected | 36 / 36 | 32 / 32 |
| waveScale | 2.5 | 1.67 (waveSize[0] 6 → 9: opening wave keeps 8 per edge) |
| perimeter group / bodyField | [14,16] / 40, 8, 115 | [9,11] / 27, 5, 77 |
| push, frontWave, refugees, cutOff, tank swarm feed | 20/5, 30/15, 5/3, 6/3, 6/3 | 13/3, 20/10, 3/2, 4/2, 4/2 |
| Alphas | 8 / 6 | 5 / 4 (nw, sw, ne entries removed) |
| heavy rotation | brute/armored/butcher | brute, armored, brute, armored, butcher; the every-third second heavy is never a butcher |
| street encounters | butcher every draw | butcher every third draw (`l4EncounterDraw`) |
| opening spearhead (HIGH) | 3 alarm runners, no grace | 3 alarm runners + first 3 courier-bound opening-wave bodies get the breach spearhead grace (allies engage only at contact) |
| stuck vault approach | body stands at the rail for good | re-picks a landing clear for its own radius, else drops the approach (from parked lane l4-door-killzone) |

## Numbers (seed 1)

| | HIGH main | HIGH now | LOW main | LOW now |
|---|---|---|---|---|
| peak living in the war (census) | 82 | 64 (−22 %) | 80 | 56 (−30 %) |
| butchers among war identities | 12 / 151 (7.9 %) | 10 / 203 (4.9 %) | 10 / 181 (5.5 %) | 6 / 156 (3.8 %) |
| butcher share of heavies | 0.39 | 0.23 | 0.30 | 0.21 |
| hold-fair deaths total (war) | 7 (6) | 14 (5) | 9 (8) | 8 (8) |

HIGH hold-fair: 9 of the 14 deaths are a native-bot loop in the collapse, dying to `hazard.fire` every ~6.6 s at (−7.6, 44.7) on the escape street.

qa:accept L4 --skip-browser (final code):

| clause | HIGH main | HIGH | LOW |
|---|---|---|---|
| L4-04 caps | PASS | PASS 64 ≤ 64 | PASS 56 ≤ 56 |
| L4-06 first breach (≥ 40) | 64 | 52 | 41 |
| L4-06 plaza floor (≥ 27) | 47 | 41 | 31 |
| L4-07 stationary first attack (≤ 10 s) | 7.88 | 9.32 | 8.30 |
| L4-07 stationary reach (≥ 90 %) | 90.4 | 92.6 | 92.9 |
| L4-07 complete reach (known FAIL) | 78.9 | 64.2 | 83.6 (main 80.5) |
| G-22 opening wave stationary | PASS 7.9 s | PASS | PASS 8.1 s |
| L4-08 Alphas | 8 | 5 | 4 |

qa:threat --levels L4: 0 L4 flags; HIGH first breach 52 / peak 64 / plaza min 41; LOW 41 / 56 / 31; first attack 8.30 s, reach 100 %.
tests/engine/l4-contact.test.ts (remote): PASS.
Vehicle fixtures: l4-parked PASS (max 3.4 cm); l4-tank FAIL once (hull-ground 276, max 38.6 cm), rerun PASS (max 4.7 cm).
Nightly waves: waves.test.ts L4 alarm high/low PASS; war-waves L4 low PASS; **war-waves L4 high FAIL** (main PASS):
war-3 authored 72, reached 71: id 322 stands at (−14.26, −22.75), alerted, scripted (−13.89, −18), nearest guard 7.5 m.
Same result with the stuck-vault rule disabled, so it comes from the new wave sizes / cap timing, not that rule.

## Open
- war-waves L4 high war-3 straggler (above).
- HIGH peak living 64 is −22 %, not −33 %: cap 58 met the floors only at the edge (45 / 28) and had a 10.4 s first attack before the
  opening spearhead grace existed; 58 with the grace is untested.
- L4-07 complete-bot reach is noisy (HIGH 52–80 % across variants).
- Bot fire loop in the HIGH collapse at (−7.6, 44.7).

## Round 3 (orchestrator: one gameplay for both tiers, PO 2026-11-30 "Low and high should not make any difference to the gameplay")

- `LevelFourWar.low` is now always false: L4 plays the former high-tier war path on both tiers. One set of numbers: living cap 55,
  characters 145, alarm 32, Alphas 5, residents 40 / evacuees 24 / soldiers 20, push 13, frontWave 20, refugees 3, cutOff 4.
  Other systems still read `director.tier` (InfectedSystem/SpawnDirector budgets, Outbreak), so the two tiers are close but not identical.
- Evaluator L4-04/L4-08 and the war-waves expectation use the single numbers.
- Cars within 4 m of the escape route never burn (`burnCars`). The car at (-6, 43.3) burned 2 m from the route corner (-4, 43); its fire
  is where the native bot died every ~6.6 s at (-7.6, 44.7) — a fire on the way out, not a bot detour. The authored fire (8, 42) is the
  6th spot and unused (`fires: 4`).

Single cap sweep (qa:threat stationary hold, first breach / plaza floor / first attack):

| cap | HIGH | LOW | passive first attack |
|---|---|---|---|
| 55 | 44 / 29 / 9.7 s | 43 / 26 / 9.7 s | 9.33 s PASS |
| 56 | 44 / 30 / 9.7 s | 45 / 21 / 10.7 s | 10.33 s FAIL |
| 57 | 45 / 31 / 18.1 s | 47 / 32 / 10.7 s | 10.33 s FAIL |

qa:accept at cap 55: HIGH L4-04/06/08 PASS (44 / 29), L4-07 standing 9.33 s / 95 %, complete reach 52.4 (known FAIL); G-22 PASS.
LOW L4-06 plaza floor **26 (FAIL by 1)**, first breach 43; L4-07 standing 9.33 s / 94.1 %, complete reach 76.1; G-22 PASS.
Hold-fair deaths (cap 55): HIGH 6 (all war, no collapse fire loop), LOW 7.

Open: war-waves L4 (both tiers now identical) war-3: armored id 322 stands at (-14.26, -22.75), breachApproach 'wire', scripted
(-13.89, -18) straight behind a 2 x 1.5 m blocked block at x -15..-13, z -20..-19 (nav path around exists; native seek does not take it).
A wire-point slide to a visible spot made it far worse (bodies stacked at the NW corner (-39.2, -18) in every wave) and was reverted.
Frame (HIGH, line-1, ~46 s): courier at 1/100 HP in a tight crowd with ~4 standing butchers around her — the slow 900 HP butchers
outlive the rest, so the standing crowd still skews to chefs even with 1 in 20 offers.
