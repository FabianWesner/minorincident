# l4-hitch: L4 "Game is hanging" (PO 12-17)

PO debug: L4 seed 1, tick 11436, D-FAIR, WebGPU HIGH, worst frame 467 ms, sim 5.6 ms/frame, downed 140, build 0dacdd823.

## Cause
L4's siege rig (`src/levels/L4/views/siegeLight.ts`) raises the practical field of `clear-afternoon` to night strength
(0.28 + 0.12 ash + 0.1 fire = 0.5 after the line break; 0.58 in the cellar). From then on `Lighting.setHeroLight` promotes
fires/lamps as the hero shadow light. `clear-afternoon` had no `stableShadows`, so each sun -> spot -> sun handoff swapped
the scene's light list (DirectionalLight vs SpotLight visible). three's `LightsNode` cache key covers the light list, so
every render object refreshed and 50-107 material graphs were rebuilt in one frame (CPU profile: 300-370 ms in
`NodeManager.getForRender -> build`, inside `PostFx.render`). Not GC, not corpses/downed batches, not FX compiles.

## Fix
`stableShadows: true` for `clear-afternoon` (and `night`), plus a Lighting fallback: after the first promotion on any other
preset the list stays stable until the next preset. Test: tests/shared/render-contracts.test.ts "promoted practicals never
change the light list".

## Numbers (PO replay 872ab0a2 on its own build 0dacdd823, live play from sample 10300 for 40 s, 1920x850, DPR 1, this Mac)
Replay stepped to sample 10300, then the real clock ran on the recorded input (full UI, audio on); rAF frame deltas.

| backend / tier | before: worst / >33 / >50 / >100 ms | after: worst / >33 / >50 / >100 ms |
| --- | --- | --- |
| WebGPU high (22 s from 10900, before) | 383-450 / 23-35 / 11-13 / 5-7 | 33.4 / 3 of 2399 (0.13 %) / 0 / 0 |
| WebGPU low | 733 / 28 / 14 / 7 | 33.4 / 3 of 2398 / 0 / 0 |
| WebGL2 high | 1817 / 33 / 14 / 8 | 150 / 24 of 2367 (1.0 %) / 1 / 1 |
| WebGL2 low | not measured | 33.4 / 9 of 2392 / 0 / 0 |

Hitch ticks before: 11451, 11514, 11636, 11999, 12211 (each a light-list change logged by a temporary hook). After: no
light-list changes and no material rebuilds in the window. The single WebGL2-high 150 ms frame had 46 ms of script and no
node builds (GPU-side/external). One later WebGL2 rerun and one main-branch rerun showed sustained non-script stalls
(LoAF script 40-60 ms, frames 100-2300 ms) while other GPU work ran on the Mac: external, per the 12-15 lesson.

Replays on main diverge from the PO run (54 commits later), so the faithful measurement is on 0dacdd823 with the patch applied.

## Downed 140
Expected by design: downed infected are recoverable bodies (`infectedRecovery.downS` 10-20 s) that wait for a living slot
(`recover` retries every 30 ticks while the living cap is full), so they pile up during the L4 war. They are drawn by the
crowd like other figures; the profile shows no per-frame batch rebuild for them. Gameplay count is not a render concern.

## Browser QA needed
- L4, from the line break (tick ~11000+) through the walk to the cellar, WebGPU and WebGL2, high and low, zoom 1 and 1.5:
  fire/lamp hero shadows still appear and fade as before (look unchanged), no frame hitches when walking in/out of fire pools.
- L4 cellar entry (bulb promotion): same.
- Perf pending: L4 load time (view ms) with the extra spot shadow graph, in a quiet window (noisy here: 3.4-11 s both ways).
