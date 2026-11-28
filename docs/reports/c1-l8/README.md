# c1-l8: L8-06 reachability, G-22 breach cohorts, G-13 escort pace

Branch `worktree-agent-acfb550795c2521b3`. Main merged in at `d69080f9`. The final code is `3b54b598`.
Acceptance: `npm run qa:accept -- --level L8 --skip-browser --tier high|low`, run on `3b54b598`. The generated `fix51-verify` receipts are not committed.
Threat audit: `node --import tsx/esm tools/qa/threat-audit.ts --levels L8`, run on the same code, reports **0 L8 flags**. The only flag is `PARTIAL_LEVEL_SELECTION`.

| Row | Before (main, low / high) | After, low | After, high | Cause | Files |
|---|---|---|---|---|---|
| L8-06 bounded reach ≥ 90 % (complete and stationary) | 0 % / 0 % | **100 % / 100 %** PASS | **100 % / 100 %** PASS | See "L8-06 cause" below: infected stranded outside the courier's gated cell, plus the elephant sealed in its own cage | `LevelEightZoo.ts`, `observer.ts`, `l8Bosses.ts`, `layout.ts` |
| L8-06 windups/min and stationary first attack | pass | 15.4 complete, 79.9 stationary, first attack 8 s: PASS | 17.5 complete, 119.6 stationary, first attack 8 s: PASS | unchanged | — |
| G-22 (L8 part) | low cohorts at 1920/2640/7103/18508 admitted 2 each | every cohort admits ≥ 3: breach 13, then 4/3/3/3/3. Stationary windups 9.65 s (breach) and 9.28 s. PASS | breach 25, every reinforcement 4. Stationary windups 10.8 / 10.3 / 9.2 s. PASS | LOW plaza bursts released 1+1 runners and LOW leg waves released 2. Since the seal, a leg wave had also been spawning in the outer ring, which can never reach the courier | `LevelEightZoo.ts` |
| G-13 (L8, humans, accept) | worst 0.941 (373) / 0.0 (368, stuck) | **worst 0.969 (423)** PASS | **worst 0.9498 (362)**, FAIL by 0.0002 | Followers were left behind gates and jammed. The rigid formation swung its rear rows faster than the courier on bends | `LevelEightZoo.ts`, `Companion.ts` |
| G-13 in the threat audit (corgi included) | 0 flags on main, by chance of trajectory | 0 flags on the final code; corgi 0.962 in the passive run | — | Once the stranded infected were removed, the corgi glided at exactly the courier's pace (0.93×) | `Companion.ts` |

### L8-06 cause

The zoo is a line of gated cells (r33). After the plaza seals, the infected admitted at the breach, and every later perimeter cohort, sit in cells the courier cannot reach. These infected press on the route fences within 30 m of her. Native path probes returned *no path* for every worst sample. The maps in `tools/qa/diag/l8-reach-map.ts` show the courier's reachable region as one small cell of the zoo.

The display elephant waits in its own cage (-82..-38, 10..54) until the yard fight. It was the last blocked actor.

## Changes

- **Stranded sweep** (`LevelEightZoo.recycleStranded`): this follows the L6 `recycleFallenBehind` precedent. After the seal, every 30 ticks, an ordinary unengaged infected that is not in the courier's nav-connected region and is off-screen returns its living slot to the pool. It is never turned into a corpse.
  - The sweep never touches arena animals, carriers, scripted or emerging arrivals, or anything inside a route enclosure.
  - The flamingo interceptor keeps its exemption only while its bird is still an unbitten civilian. Before this, a jobless interceptor stood at the flamingo fence for the whole route (high, id 427).
- **Post-seal cohorts** (`releaseGate` + `sealedEntry`): after the seal, a cohort whose perimeter gate no longer reaches the courier's cell enters at an off-screen clear point 18–26 m from her, inside her own cell. It uses the point nearest that gate whose walk is ≤ 2× the straight line. If there is no such point, nothing spawns; the cohort is not pushed into a dead ring.
  - Counts: LOW plaza bursts are now 2+1 (they were 1+1). LOW leg waves are now 3 (they were 2). HIGH is unchanged.
- **Sealed-enclosure census** (`observer.isSealedInL8Enclosure`): the brief allowed this only with a receipt, and the receipt is `docs/reports/c1-l8/elephant-pen-proof.json` (`tools/qa/diag/l8-elephant-pen-proof.ts`).
  - The rule: an authored *arena animal* is left out only while its whole body-clear nav region lies inside its enclosure footprint and does not contain the courier.
  - The proof floods the static walls plus placed prop footprints, with **no** gate or barrier, so every L8 gate counts as open. It does this at 0.35 m, 0.65 m and the elephant's own radius, on both tiers. The region stays inside (-81.25..-38.75, 12.75..51.25).
  - Negative control: the flamingo pen with its route gates open leaks out of its footprint and is not excluded.
  - Ordinary runners always stay in the census. The footprints moved from `layout.ts` to `l8Bosses.l8EnclosureFootprints`; the values are identical.
- **Escort**:
  - While the courier walks, the breached group takes its slots along her walked trail (`trailSlot`), with the same back/side spacing and forward pull as before.
  - Followers more than 10 m behind path on a 0.4 m survivor-body nav with the long search budget (`followerNav`). Before this, the 0.65 m bake shut the 1.6 m primate door slot, and half the group stood there until the monkey entry sealed, which hung the level at the APC.
  - Such a follower also steps ≤ 1 m along its own nav route after 1.5 s without progress (`unjamEscort`). This handles the twenty-body jam at the east service-lane corner.
  - On the breached escort the corgi trots at the courier's shoulder on her trail. It pauses for 2/3 s every 3 1/3 s while no infected is within 12 m, then catches up at 1.2× her pace.

## Tried and reverted (in this lane)

- Opening the primate door corner panels gave followers a nav path, but the monkeys walked out of the arena and the fight never ended.
- Corgi lead and pace margin only (lead 1.2 s, 1.12× floor): no effect; the corgi stayed at 0.937.
- Trail slots without the forward pull: the threat audit flagged child 386 (0.932) and 371.
- One band cap for every follower: the high run flagged 354, 423, 383 and 393.

## Validation

- `npx tsc --noEmit -p .` clean.
- eslint is clean on all changed files.
- `npx vitest run tests/engine/save-progression.test.ts` passes 7/7.
- `npx vitest run tests/engine/navigation.test.ts tests/engine/npcs.test.ts` passes 7/7.
- The new `isSealedInL8Enclosure` cases in `tools/qa/threat/proof.ts` pass on their own: sealed, leaking, courier inside, and outside every footprint.
- `threat-audit.ts --proof` stops earlier, at the existing main assertion "the flamingo pen is excluded only after its exit closes" (`proof.ts:210`). This is unchanged from main and was not touched here.

## Open

- **G-13 high**: survivor 362 at 0.9498 against the 0.95 target. Its 130 samples run at the 4.8 m/s floor, while the group median is 5.054.
  - The ratio moves by ±0.03 between nearby trajectories. All four variants are documented above, and none of them was robust on both tiers.
  - The next lever is a deterministic group-pace design: one shared speed law for every member, including the formation's forward pull, decided by the orchestrator. More follower tuning by hand will not hold.
- The browser and reviewed-visual rows of L8 are unchanged (`--skip-browser`).

## Diagnostics added

`tools/qa/diag/`:

- `l8-reach-log.ts`: every sub-100 % bounded sample with gate and arena context.
- `l8-reach-map.ts`: nav reachability PNG.
- `l8-stranded-trace.ts`
- `l8-follower-trace.ts`
- `l8-stuck-probe.ts`
- `l8-end-state.ts`
- `l8-corgi-pace.ts`
- `l8-speed-source.ts`
- `l8-door-clearance.ts`
- `l8-elephant-pen-proof.ts`
