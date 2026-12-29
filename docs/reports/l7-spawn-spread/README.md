# l7-spawn-spread

PO 2026-12-16: "L7 The amount of zombies is right, but they're coming in bulks, which is very easy to kill them with a
rocket launcher. I think you should let them come from all directions and with low density."

## Change
- Street packs 702-705 and 712-714 no longer stand as rows/lanes. When a pack is requested (same thresholds), it becomes
  a trickle: small groups of 2, 3, 4, 2, ... members, one group every 20 ticks, each on a golden-angle bearing
  (every direction in turn) 20-34 m round the pack's junction, members 3 m apart. Each member is snapped to a clear nav
  cell (toward the junction, then the courier) and road-connected to the junction, and admitted by the director
  (offscreen, >= 18 m). Every street-pack arrival is pressed toward the courier, so groups come one after another.
- Counts, alphas, thresholds, zombie stats, the opening residents (701) and the final horde (700) are unchanged.
  Deterministic (d-trig), tier-free. Trickle state is in the encounter state (checkpoint seam, `next` rebased as a tick).
- Rocket duds (impact within 5 m arming) emit `combat.dud`: grey puff + sparks and `impact.body.metal`; no blast/damage.

## Numbers (native complete bot, `npx tsx docs/reports/l7-spawn-spread/l7-rocket-density.ts <seed>`)
| | base s1 | new s1 | base s2 | new s2 |
|---|---|---|---|---|
| level time (s) | 143.7 | 140.5 | 142.4 | 140.1 |
| deaths | 1 | 1 | 1 | 1 |
| rockets fired | 55 | 70 | 59 | 75 |
| kills per rocket, all (avg / max) | 6.53 / 31 | 4.80 / 28 | 6.56 / 31 | 4.67 / 34 |
| kills per rocket, street fights x > -20 (avg / max) | 6.34 / 31 | 4.02 / 28 | 6.04 / 30 | 3.77 / 18 |
| same-pack neighbours within 6 m at admission (avg / max) | 6.17 / 18 | 2.38 / 10 | 6.00 / 15 | 2.58 / 13 |
| infected reaching 6 m of the courier: front / left / right / back | 107/46/55/8 | 85/39/40/21 | 104/61/44/5 | 69/35/29/14 |
| releases (offscreen recycling) | 220 | 221 | 209 | 200 |

Direction = relative to the courier's travel over the last second, at the first tick an infected is within 6 m.
The overall avg stays above 4 because the final horde (700, unchanged by brief) is where most big rocket hits land.

Churn trace (first WIP): 1514 arrival records / 333 s / 4 deaths came from four deaths at the 4th junction (35, 46),
each checkpoint retry re-requesting the scattered pack 704 round the courier; plus scattered points falling back to the
courier position (road-connect to the courier instead of the junction). Both gone in this version.

## Tests
wave census L7 high/low pass (driver now runs until all trickles are requested; goal area 40 m round the junction);
L7 navigation (7), missions + contact damage (8), tick fields (27), combat (8) pass. The census still fails on
`L8/region-leg-32-gate-2` - it also fails on main (different count), not touched here. Fingerprints pending (L7 sim changed).

## Browser QA needed
L7 from the rocket pickup through the 4th junction (x 260 -> 30), HIGH and LOW, zoom 1 and 1.5: groups of 2-4 arrive
from front, flanks and some from behind, none pop in on screen, none stand in yards/buildings; a rocket hit takes a
group, not a block. Fire a rocket at an infected within 5 m of the courier: puff + clunk at the strike point.
