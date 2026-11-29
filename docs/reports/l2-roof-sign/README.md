# l2-roof-sign: L2 fire engine "convertible" (P1) and Fire Station 3 sign/roof flip

PO on PROD batch210, verbatim: "L2. Firestatation has a roof now, but behaves strange Why is there a big label on that?",
"The car is still convertible.", "No roof. There is something that you should catch yourself with QA. Not me".

## Causes
1. **Fire engine open top**: not an asset gap. `veh.fire-engine` has a closed cab roof at every LOD (opaque hit 0.95-1.04 m
   above every seat). `VehicleView.updateReveal` switched the truck's reveal into mode 2, a world-space roof-off cutaway
   (vqa-1 P2, r6-truck trim), whenever the L2 crew sat aboard (ride, and arrival with crew still aboard). The PO saw that
   cut: an open box with the crew and courier, plus the dark trim posts ("only an upright frame stands where the
   windscreen/roof should be"). Earlier lanes (s238 boarding, r6 cut box) worked on boarding/the cut box, never removed the cut.
2. **Sign flip**: `DistrictBuild.buildFacadeSigns` laid a dark "Fire Station 3" atlas board over the station's own cream
   "SUNSET GROVE / FIRE DEPT" board. `DistrictView.updateSigns` hides an atlas board while its building is a see-through
   occluder, so the two signs alternated as the courier/camera moved (PO screenshots 48 vs 49).
3. **Roof "behaves strange"**: in L2 the station had no keep-whole/keep-roof rule (L1 has one within 24 m of the bay), so the
   see-through cut and the inside-roof lift toggled the station roof/upper facade as the courier walked the apron/bay.

## Fixes (commit see git log, lane branch)
- `src/render/VehicleView.ts`: crew cutaway removed (mode 2, `crewCutaway`, `crewRoof` trim, prewarm/dispose of the trim);
  reveal is 0/1 only, the ridden truck is never its own occluder. `src/data/vehicles.ts` `crewRoofs` and
  `src/render/SeeThrough.ts` `seeThroughKeepCutaway` removed (no other users).
- `src/render/district/DistrictBuild.ts`: `bld.fire-station` joins the assets with authored signs (no atlas board).
  LOD2 of the station has no lettering by design (far tier only).
- `src/render/GameView.ts`: the L1 rule (keep the station whole with its roof within 24 m) also applies in L2, around
  `l2Station`.
- Asset budgets unchanged (no asset edits). Draw calls: one trim mesh per fire engine fewer.

## Guards (red on old code, green on new)
- `tests/shared/render-contracts.test.ts` (checkSeatedBodyFrame): drives `VehicleView.updateReveal` with an occupied fire engine
  in `ride` and `arrived`. Old code: `AssertionError: ride: occupied fire engine keeps its roof: expected 2 to be +0`. New: pass.
- `tests/shared/asset-contract.test.ts`: replaces the r6 cut-box check; every rideable vehicle asset in `vehicles`
  (sedan-red, military-apc, pickup-red, suv-dark, police-sedan, ambulance, school-bus, fire-engine) x LOD0/1/2 has an
  opaque triangle 0.5-1.6 m above every seat anchor (glazing excluded). Passes on all (the defect was runtime only); the same
  probe reports NONE for `veh.jeep-red` (open jeep, not rideable) and the bikes, so it bites on an open top.
- `docs/qa/po-checklist.md`: "Vehicles with riders: closed roof ..." and "one sign per facade, nothing flips".

Other ridden vehicles checked: L4 tank has no seats (courier hidden), L7/L9 buses and military truck have an opaque roof
over every seat; the L9 APC roof is the opaque runtime armour panel (`transportModel.ts`, unchanged).

## Captures (tools/qa/l2-roof-sign-capture.ts, real L2 load, follow camera, paused fixed ticks)
`test-results/l2-roof-sign/<backend>-<tier>/` (git-ignored), receipts `receipt-*.json`; sheet `sheet.jpg` here.
Station walk (apron south/mid/north, inside the bay, street) at zoom 1 and 1.5, WebGL2+WebGPU, HIGH+LOW: the station shows
only "SUNSET GROVE / FIRE DEPT" with the crest; receipts: `roofHidden=false, occluder=false` at every spot, no "Fire Station"
string in the sign list. Truck: ride (early/late) and arrival, both zooms, both tiers/backends: closed red cab roof, crew
visible only through the windscreen/side windows, 7 seated occupants during the ride, 5 at arrival.

## Open / trade-offs
- Standing deep inside the bay (1.5 m behind the facade) the courier is mostly hidden by the kept facade (same as L1); the L2
  axe rack and benches are on the apron, so play does not require going inside.
- The seated crew are no longer visible from above during the ride by design (PO: riders under a closed roof).
