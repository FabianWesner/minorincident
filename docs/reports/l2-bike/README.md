# l2-bike: the courier's cargo bike is rideable in L2

PO 2026-12-17: "L2 has the bike, let me use it, why not..."

## Rules (decided in the lane)
- The bike is the same L1 toy bicycle (`installToys`, anchor `l2-bike`): same mount prompt ("Stand here or press E to ride"), pedal physics, contacts, `E` dismount, camera, HUD. No LOW/HIGH difference (sim only).
- Where it stands: where L1 left it (`TownAftermath.bike`). Without a record (level select) or when that spot is on an L2 set piece (station apron, truck route, market forecourt, bridge checkpoint), on the pavement across from the station apron (-64, 34; `l2BikeFallback`).
- Optional: no objective needs it. L2 has no parcel stop (no automatic park-and-dismount).
- On foot where the script needs it: the fire-station interior is the existing `fire-nobike-zone` (auto-dismount at its edge, the axe rack is inside); riding into the boarding ring steps her off before boarding (`board()`), the bike stays parked at the station while Engine 3 drives off. The ride and the arrival play on foot as before.
- Infected contact knocks her off as in L1; the checkpoint gate still waits for the corgi; the bike persists where she leaves it (toys snapshot on checkpoints). L3 has no town carry-in, so the bike does not carry further.

## Browser QA needed
- L2, HIGH, zoom 1 and 1.5, fresh save from the level select: walk out of the station, mount the bike across the apron (-64, 34) with stand-to-mount and with E; ride around the station apron (truck parked, not yet driving) and into the boarding ring after the alarm: she steps off cleanly, boards, bike stays parked, no rider pose left on the truck.
- L2, HIGH, zoom 1 and 1.5, after the truck ride: walk back or (with an L1 save whose bike stands in the market streets) ride through the market street / Elm Street: rider contacts, camera, prompt, no clipping with the market dressing; infected contact knocks her off.
- LOW, zoom 1: one pass of the mount/ride/dismount.
