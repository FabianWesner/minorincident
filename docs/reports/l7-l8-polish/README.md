# l7-l8-polish (QA 12-18)

## L7 bus
- Cause of the two distances: the shared tracker adds the distance to the bus anchor, and the survivor panel added "Waiting for X · n m" on top.
  The departure step now has one line per state (`LevelSevenDeparture.objectiveLine`): "Go to the bus to start boarding", "Wait for the group: n/m",
  "Everyone's aboard — get on the bus" (ring moves to the door); the panel keeps only the pin. One distance (to the ring).
- Departure now starts with everyone aboard when she is within `departRadius` 24 m (was the 6 m boarding ring) or aboard.
- Cinematic: sim length was already 9 s (540 ticks, probe); the smoothstep left the bus almost still for the first/last ~2 s, so it read as 4-5 s.
  A gentler ease (half linear) spreads the motion over the 9 s (fade at 8 s unchanged, L7-11 window 6-10 s).
- Test: tests/levels/L7/bus-departure-line.test.ts.

## L8 elephant (HP unchanged, 12 000)
Probe `tools/qa/acceptance/levels/L8/arena-standshoot.ts` (new `NATIVE=1`: the complete bot plays on, deaths and hits counted), high tier.
Measured per hit: stomp 25, swipe 40, charge 60 (charge + swipe within 5 s = 100). A stand-still courier died every ~20 s; on retry she respawns at the
north entry (96, 43), 9 m from the bull at its breach point (87, 42), which replays its harmless breach beat (no damage, 3 s grace) and the first stomp lands ~8.7 s later.
Changes: first lethal blow per attempt leaves her at most 15 HP (never adds HP) with a field kit at her feet and a 5 s hold (`moves.hit`, runtime flag resets each restore);
telegraphs longer (swipe 0.7 -> 0.9 s, stomp 1.0 -> 1.3 s); the "Kill elephant" marker follows the living bull (`zoo/escape.ts`).
Deaths before -> after (high, seed 1 / 2): native bot 3 / 2 -> 1 / 1; stand-still 4 m (seed 1808) 5 -> 2, 9 m 3 -> 2. Low native seed 1: 1. Fight 82-123 s, 5-10 hits on her per minute (>= 3).
Waves unchanged (capped at 20). Gorilla full-HP-on-respawn (arena retry design, 12-15 PO: "both fully reactivated") not changed.

## Browser QA needed
- L7 bus, high+low, zoom 1/1.5: walk off 15 m after boarding starts: single line, shot starts when everyone is aboard; shot reads ~9 s.
- L8 elephant, high+low: stomp/swipe telegraph readable, kit at feet after the first near-death, marker on the live bull after a death.
