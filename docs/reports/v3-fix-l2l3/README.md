# v3-fix-l2l3 - D3, L2-12, L3-06, D1

Merged main fe527451 (bite-turn) before the final numbers.

- D3 (L2 checkpoint): crossing needed radioAt (street-census gated radio) plus a narrow zone; a courier on the ring before the radio hovered. Fix: ring (l2-gate-inside, r 3) or gate opening registers the crossing; standing there fires the radio at once. Unit: tests/qa/invariants/escape-waves.test.ts (high, low). Captures (high+low crossed frames) opened: crossing registers, "Over here! ... closing the gate!" bark, gate closes 0.6 s later.
- L2-12: high attack rate 31.38 -> 15.15/min (pre-merge), 23.40/min (post-merge main); low 13.68 -> 15.60. Cause: 41 of the windups came from the two Elm-end groups of 2 plus the west street groups; the two far groups of 2 ([4,48],[48,48]) became singles (L2-11 still PASS: 31 escape-area, 4 groups of 4).
- L3-06: NOT fixed. Low following distance maxima 6.51/6.30 (unchanged on merged main). maxFollowM 5.2 and 5.6 both regressed (5.2: L3-11 high 1/3, army seed1 0; 5.6: L3-06 high army 1/3, low maxima 6.68); reverted to 6. The overshoot is regroup lag (Allies.ts, regroup only when leader moving and > maxM), not the band.
- D1 (L3-16): alley plume size .6 -> 1.1 (src/data/l3.ts). Probe tools/qa/v3-l3-alley-probe.ts; x -15 frames high/low show >= 3 / >= 2 columns (before: <= 1 faint).
