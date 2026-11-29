# l10-g08-pace (G-08, L10-03, L10-04), 2026-11-29

## G-08: measurement fix (4dccbdee)
- What happened: the L10 farmstead and restricted-zone markers show the next uncollected story weapon (`markerAnchor`, `cureWeaponPickups`). The observer stored every sample under the state marker name, so moving from one fixed pickup to the next looked like a moving marker:
  - cure-military: farmhouse-rifle (698,25) -> shed-molotov -> workshop-nailgun -> cure-military (1857,25) = 1159 m.
  - r4-r5-seam: guard-tower-rifle (1960,16) -> r4-r5-seam (2467,-5) = 507.43 m.
- No marker follows the player or the group.
- Fix: when `markerAnchor` returns a different authored anchor object than `def.anchors[state.marker]`, the observer keys the sample as `marker@anchor`. The match is by object identity, never by position. markerChanges gets a `shown` field. Mutated or computed anchors keep their old key, so the existing handoff verdicts do not change (L8 l8-route, L9 crash-approach, L6 l6-next).
- After (native probe, current source): L10 moving markers = [] for low and high, complete and stationary (before: cure-military 1159, r4-r5-seam 507).
- Other levels: the only moving anchors are the designed handoffs l6-next (150 m), l8-route (70–118 m) and crash-approach (38 m). They stay NOT CHECKED until a position-trajectory check exists. l8-route is assigned from the guide position (LevelEightZoo.ts:1143); someone should check that against "marker moves with the group".

## L10-04 (≤15 ordinary concurrent): cause found, fix parked (d1161ab3, reverted)
- Cause (low/complete, peak 43 at x 2249): 30 of the 43 were untracked replacement-pressure sprinters, and 31 were more than 60 m from the courier. Within 60 m the maximum was 15 at low and 21 at high (high peak 68 = 39 pressure + cohorts).
- How it builds up: `pressure()` adds a row of 8 (low) or 12 (high) sprinters every 5 s whenever fewer than 3 hunters are within 60 m. Rows she outruns never count again, so they pile up behind her.
- Fix tried:
  - Pressure tops up only to 10 ordinary infected.
  - Cohort slots defer while 13 are alive, and the pre-charge opening wave shares that budget.
  - Closed-roadblock cohort members are re-pressed with `authoredAssault`.
- Results:
  - HIGH: complete 15, stationary 15 (PASS). L10-03 high 1118 s with 0 deaths (PASS).
  - LOW: complete 16, stationary 16.
  - LOW stationary and the qa:threat passive route stall at the quarantine gate. One hazmat stays in 'chase' at 2987,74 for minutes; the same spawn in isolation reaches the courier in 10 s. The hold is never reached (UNOBSERVED_PASSIVE_CRITERION_STEP:hold). Low complete took 1426 s (4 deaths, Mega 284 s).
  - Reverted to keep the branch safe.
- An outrun release (L7-style offscreen recycle 80 m behind) was tried too. It cut the peaks to 15 but caused the same gate stall on high (29 deaths), so it was dropped.

## L10-03 (600–1200 s): dead time found
- 65 s of `run.time` is the post-release epilogue (low 1219 = epilogue complete; credits are excluded, the epilogue is not).
- Low baseline has 180 s at the field-hospital gate (x 3495): the nurse holds the gate shut. 120 s of that comes after a death.
- The corridor takes 372 s on low against 240 s on high.
- High: the 121 s Mega fight is L10-02's lane.
- Open: the low quarantine/hospital gate stall. The cohort member does not engage although the path is clear. Next step is to look at its brain state in the full run.
- Open: the stale L10-03 composition clause (28–130 alive per region) contradicts L10-04 ≤15 and the PO 11-08 concept.
