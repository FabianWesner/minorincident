# Alpha injuries

Compared with batch265 (`6ecae19f7`). The brute, thrower, leaper, armoured Alpha, screamer and Mega use the existing humanoid cuts, wounds, loose parts and corpse records. The same simulation runs on HIGH and LOW.

![Matched shots on HIGH and LOW. A lethal hit separates the head, an arm loss weakens the rake, and a leg loss slows the chase.](sheet.jpg)

## What changes in a fight

| Loss | Consequence |
| --- | --- |
| Head | A lethal hit or a finishing hit on a downed Alpha sets recovery to −1. The loose head uses the existing flight, bounce and kick response. The body stays down. |
| One hand, forearm or arm | The ordinary rake drops from 25 to 15 base damage. Lifts, human grabs, slams, shield bashes, throws and pinning pounces stop. It can still charge on two legs. |
| Both hands | The bite still deals 5 base damage. |
| One shin or leg | The Alpha limps at 60% gait speed. It cannot charge, leap or start a vault. |
| Both legs | The existing crawl starts after the fall, at 30% gait speed. |

A cut can interrupt a windup or an active move and release a held target. A screamer can still roar. The crossing's throwers abandon a reserved obstacle. A leaper already in the air lands without attaching to the APC. A boarder losing its grip falls from the rail without ejecting its neighbours.

### Damage and story rules

A fresh part needs the existing share of maximum HP after mitigation. The thresholds are 24% for blades, 30% for rifles, 35% for axes and other heavy edges, 40% for shotgun shells and 55% for close blasts. A 192-damage shell clears the 120 HP threshold on a 300 HP brute and the 180 HP threshold on a 450 HP L7 Alpha. A single 24-damage pellet clears neither. Passing the threshold still requires the existing range, hit location and seeded cut roll.

A direct rocket deals at most 10% of the Mega's 3,000 HP. To let repeated attacks break a part, Alphas also use the existing wound counts. For a smaller hit, both the HP currently missing and the current hit's damage times the matching wound count must reach the threshold. Cuts and bullets count wounds of their own kind on that side and zone. An explosion counts blunt wounds across the body. The shell registers once before pellet selection. This is an estimate for mixed-strength hits, since the wound record stores counts and locations without a damage history. It adds no save fields or random draws to intact actors.

The staged L9 Mega and the pre-cure pursuit keep their parts through the crash and overpass throw. The existing pre-cure health floor and regeneration still apply. Once the cure is installed, lost limbs persist across the three phases, including the armour window. Only a lethal phase-three hit can remove the head. The existing death signal, console hold and cure release still control progression.

## Reading the sheet

The paired Scene Lab captures use WebGPU, the game camera at 1.5×, 1120 × 720, midday and seed 25. Each row uses the same full-shell contact on the same brute in both builds. The lab selects a repeatable pattern against a reference humanoid, then applies the shot to the Alpha through the combat system. The head target starts at 100 HP, the limb targets at 300. Special cooldowns isolate the ordinary rake. These are selected examples and do not estimate the chance of a cut in a campaign.

The face-down landing hides most of the neck. The impact frame and loose head are clearer than the final outline. The empty sleeve side is clear during the rake. The surviving boot and forward lean show the leg loss, though a still image makes the limp harder to read than the speed change. At 0.90 s, the same chase measured 3.58 m/s before and 2.20 m/s after on both tiers. The motor was still accelerating.

The original Alpha head joint also drives the upper jacket. The head mask now cuts below the eyes on each fitted model, leaving the shoulders in the live skin and the frozen corpse. The same mask supplies the loose head. The head and other loose parts use the donor's standing scale.

Use `SCENE_PORT=3765 sh tools/e2e-lock.sh npx tsx tools/qa/alpha-dismember/gallery.ts after high` and repeat with `low`. The before run used the same tool on the base build. Captures and tick data stay under `test-results/alpha`.

## Replay comparison

I recorded untouched batch265 in this worktree and compared the revised build with the stock fingerprint runner using `--jobs 2 --strict-full --tiers-equal`. The checked-in baseline was left alone. There were 30 simulations with two tier labels each. **48 of 60 labelled cases matched exactly.** In a separate diagnostic replay I logged the tick of each Alpha cut from the resolved contact. Every first difference in the stock run falls at the first 120-tick sample after such a cut. No other full-state differences or outcome changes appeared.

| Input on both tiers | First Alpha cut | First changed sample | Source |
| --- | ---: | ---: | --- |
| L4 complete | 10,305 | 10,320 | Tank shell |
| L5 retry | 10,787 | 10,800 | Shotgun |
| L6 complete and retry | 6,814 | 6,840 | Army MG |
| L7 complete and retry | 372 | 480 | Rocket |

L7 retry completed with 51 samples instead of 52. The short fingerprint run has a 240-second limit. L5 retry reached that limit in both builds. The L10 sample ends before the boss fight, so the five full runs below check the actual finale.

## L10 complete policy

The [five-seed measure](../astra-l10-shorter/measure.mts) passed. Every seed started the scripted overpass throw, completed the hold and released the cure. The mean was **363.61 s** against the 480 s ceiling.

| Seed | Seconds to release | Deaths | Damage taken |
| ---: | ---: | ---: | ---: |
| 1 | 363.03 | 0 | 110 |
| 2 | 364.03 | 0 | 110 |
| 3 | 361.12 | 0 | 130 |
| 4 | 363.13 | 0 | 140 |
| 5 | 366.73 | 0 | 90 |

The focused console test separately exercises the pre-cure floor, repeated rocket identity, phase-two armour, an arm loss that persists into phase three, and a final lethal head roll. It checks the death flag without automatically releasing the cure.

## Verification

- **Threat audit** — All 64 stages across L1–L10 ran in two shards of three workers. All ten skilled runs completed. Both policies recorded **zero flags**. L7 completed in 122.87 s skilled and 110.33 s passive. The L10 skilled run completed in 426.02 s. Its passive run reached the tick budget during the hold.
- **Regression tests** — 585 tests across 121 files passed, including the engine suite, L9 and L10 injury scenarios, all eight Alpha models at three detail levels, Mega navigation and console respawn. The four new files also passed separately with 22 tests. The old blanket exclusion assertion now requires Alpha eligibility and checks the damage boundary at 300, 450 and 3,000 HP. The exclusions for animals, bats and fire remain.
- **Static checks** — Both typecheck projects passed. ESLint on all 29 changed TypeScript files reported zero errors. The two function-length warnings in `combat-body.test.ts` also occur on batch265.
- **Architecture** — The single-worker run with a 7 GB heap passed 107 of 109 tests. Two checks caught stale L10-only ownership declarations for the admission hook and adjusted hit. Both declarations now require exactly L9 and L10. All 10 tests in the two affected files passed on rerun. No architecture tests or targets changed.
