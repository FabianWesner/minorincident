# l7-bus-ring (PO 12-17, L7 end)

## Numbers
- Ring at the bus after arriving ahead of the group (tests/levels/L7/bus-ring.test.ts, courier teleported to the bus at the rocket checkpoint): before 59.32 s (ring 42 m east at the corridor mouth), after 0.00 s (ring 1 m, line "Wait for the group: 0/24 here · Waiting for Marcus (352 m away)").
- L7 end card (tests/e2e/l7-end-card.spec.ts, WebGL high, real frames after the departure): before 0/5060 lit Continue pixels (screen all black), after 4694/5060; Continue → phase progression.

## Browser QA needed
- L7, high then low, zoom 1 and 1.5: arrive at the bus through the west alley ahead of the group. The yellow ring stands at the bus door from the first frame; the objective line reads "Wait for the group: n/m here · Waiting for <name> (d m away)". When the group arrives, the step completes and the boarding status appears.
- L7, coming along Lakeshore Drive from the east: before the east mouth the ring is at the mouth; once inside the corridor it moves to the bus.
- L7 end in a campaign save: after the bus shot fades to black, the result card shows over the black; Continue loads L8.
