# c3-l10time: L10-03 route time

Goal: L10-03 native complete-route time (acceptance `receipt.run.time`: start until the credits phase begins, deaths and retries included) inside 600-1200 s on both tiers, no fight shortened, no infected stat changed.

## Numbers (seed 1, `qa:accept -- --level L10 --skip-browser`)

| Tier | Main (f9b) | Intermediate build (bot console fix + Mega retry gap + ungated straggler walk) | Committed build |
|---|---|---|---|
| high | 1293.02 s, 2 deaths | 1206.25 s, 2 deaths | 1215.67 s, 3 deaths |
| low | 1307.02 s, 1 death | 1156.02 s, 1 death (in band) | 1225.02 s, 1 death |

The route time is dominated by bot deaths and by how the retry goes, so it moves by 50-100 s between builds that differ only in the bot (`L10_PACING_SEED=1` runs of the same code gave 1161-1230 s low, 1211-1221 s high). The committed build is not inside the band on either tier on this seed; the intermediate build was inside it on low and 6 s over on high but is not what is committed (see "Why this build").

## What was cut (padding found with `tools/qa/l10-pacing.ts`)

1. Finale console (bot, `src/debug/bot/LevelTenBot.ts`): the bot kited the assault crowd and only pressed E on the console after the Mega was dead (65-180 s into the hold step); the HUD tells a player to activate it first, and the 60 s charge then runs during the Mega fight. It now walks to the console first while the charge has not started. About 50 s on both tiers; no game change.
2. Finale retry (`src/sim/ai/MegaPursuit.ts` `keepGap`): after a death at the console checkpoint the Mega was restored 500 m+ away (673 m measured, about 130 s of empty waiting). Once the cure is installed the gap is 300 m (first arrival is about 285 m). 500 m stays everywhere else. Retries only.
3. Roadblock stall (bot): on low, after a death at the field hospital, the last cohort member (nurse, 45 HP) hung back 33 m, outside the bot's 30 m scan, and the closed barrier waited about 120 s with the courier at full health. The bot now walks to a visible straggler on its side of the gate after 15 s with nothing within 25 m.

Not touched: hangar dialogue (ten lines, 37 s), corridor wave fight, finale fights, epilogue/title/credits (PO-specified 65 s / 90 s; acceptance time stops when credits begin), route geometry, infected stats.

## Why this build
The first straggler version (no 15 s gate) gave the best times but made the high story checker fail one check ("overpass Mega throws the authored crate during beat 6", 101/102 on high) because the bot's trajectory changed. The 15 s gate keeps the normal gate fight untouched; the build then shifted again by chance (3 high deaths, L10-11 "bounded-path reachable share" 80 vs 90 on low, a bot-trajectory metric).

## Checks on the committed build
- `qa:accept` L10 high and low (`--skip-browser`): 6 failing rows, 9 incomplete (main: 5 / 10). The new failing row is L10-11 on low (bounded-path share 80, needs 90), a bot-position metric; L10-03 route duration still fails (1215.67 / 1225.02); its other L10-03 clauses fail as on main (stale composition receipts).
- L10 story checker: earlier build with console fix + Mega gap passed 102/102; the ungated straggler build 101/102 (high crate throw); the committed build's run had not finished when the time box ended (high tier 1258 s, 3 deaths, completed).
- `threat-audit --levels L10`: 0 L10 flags on the builds before the gated straggler change (skilled complete, passive 0 flags); not rerun on the committed build.
- typecheck clean; eslint clean on the two changed files.

## Open
- The route time is a bot-death lottery. The biggest swing is the corridor retry (about 110 s) because the quarantine-gate checkpoint only comes after the corridor-line fight. A stable fix needs either fewer bot deaths or a corridor checkpoint, both outside "padding only".
- Re-run story, threat and accept once more on this build before merging; one bot-path flake (L10-11 low) needs a look.
