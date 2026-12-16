# l2-fire-engine — L2 fire engine held by a bench; firefighters "inside" the shop

PO (2026-12-16, PROD L2): "L2 is hanging here" / "there is a bank stopping the car" / "Indeed, I restarted the level and
ended there. I move it away so I can play the level." Second finding: "L2 some firefighters appear "inside" the shop".

## 1. Fire engine held by a bench — root cause

Not the collision rebake, the bench clearance pass or the vehicle sizes. Native L2 from a fresh preset is fine (complete bot
seed 1: the truck leaves at t=1680 and drives the whole route; no prop on the route at load or after 20 s, HIGH and LOW).

The bench was a **carried L1 prop**. L1 captures every pushable the player moved (`captureL1Aftermath`, unfiltered) and L2
restores them at assembly. `PropSystem.install` has the guard for that ("Level assembly rejects displaced furniture on
roads", plus the L2 set-piece exclusions `l2ScriptClearance`: station, truck route, market, bridge), but `SimWorld` called
it with `preserveDisplaced = !!aftermath`, i.e. **exactly when there is an aftermath the guard was skipped** (since the
12-02 refactors 495b3320/725175276; before that the same flag combination also skipped it). Every L2 start from a campaign
whose L1 run moved the Elm Street bench `D-GROVE/prop.bench:1302` near the station restored it on the apron in front of the
cab; the truck brakes for physics props in its footprint, so the rescue never left. A restart replays the same save record,
which is why it came back.

Reproduced natively (new test, without the fix): `D-GROVE/prop.bench:1302 at -66.22,32.61 (route s 0.6, apron)`.

Second gap found while measuring: the exclusion tested only the prop's centre against a 3 m corridor around the route
centreline; at the junction arcs the truck's outer body sweeps ~1.7 m outside the centreline, so a bench centre 3.0-3.5 m
off it still reached the footprint (42 restorable blocking poses found on a 0.5 m grid, all at the Elm/Juniper and
Juniper/Main Row corners).

## Fix

- `src/sim/root/SimWorld.ts`: fresh assembly passes `preserveDisplaced = false`; only rebuilds (tier switch, checkpoint) keep
  gameplay poses. Carried props on a road reset to their placement; inside a set-piece exclusion they are cleared.
- `src/sim/interact/PropSystem.ts`: the exclusion margin adds the prop's own footprint radius.
- Robustness (PO suggestion): `L2TruckDrive` no longer waits forever for a loose prop. When the stopped truck has stood
  1 s with only loose props in front (people, vehicles, walls and heavy/fixed/braced props still hold it), it slides them
  sideways off its path with the walking shove impulse (`PropSystem.shoveAside`), first to the side the prop leans to, then
  alternating every 3 s. The counter is driver-local (not saved state).

## Tests

`tests/levels/L2/carried-props-truck-route.test.ts`
1. authored L2 pushables stay off the truck route; a carried L1 aftermath with props on the PO's apron spot and the junction
   kerbs restores none of them into the truck footprint (fails on main with the bench at route s 0.6).
2. a bench dropped across the lane 20 m down the route mid-level: the truck stops for it, then passes (negative control with
   the shove disabled: truck held at s 14.7 for 34 s, test fails).

`tests/qa/invariants/contract.test.ts` (nightly, "L4 vehicles" case): the L2 truck route check now covers every static
non-walkable solid (street furniture included), not only buildings/fences/barriers.

Other scripted routes: the same invariant already checks the L4 convoy/tank against registered solids and the L7 bus
(buildings/fences/barriers plus the full static sweep `l7BusStaticHits`). Carried props only exist for L1 -> L2 (no other
level reads a props aftermath), so the carried-prop gap is L2-only. Not covered by a route check yet: L5 convoy, L9 APC
(they use their own vehicle-motion check); left for a follow-up.

## 2. Firefighters "inside" the shop

Native sim: complete bot seed 1 from arrival to 90 s after doors-open, sampled every 0.5 s: no firefighter (alive or turned,
appearance `npc.firefighter-alive` / infected firefighter) ever stands inside the market footprint
(x -60.5..-52.1, z -46.7..-37.7). The authored crew door spots are 0.8-1.05 m outside the drawn walls (local x 5.05 / z 5.35
vs the 4.2 / 4.5 half extents; collision walls of `bld.supermarket.hollow` at ±3.6 / ±4.4). The trapped civilians use only
civilian models (`pedestrianLooks.models`), never the firefighter one.

So the sim places nobody in a firefighter costume inside the shop. What the PO saw is most likely on the render side:
trapped civilians behind the glass drawn with the firefighter look (helmet with a portrait number "23" is the firefighter
helmet trait) — candidates are today's figure merges (fal-integration shared ref-counted figure albedos, astra-variety
per-instance identity/helmet digits, stale texture bindings). Not changed in this lane (no render code touched; Astra owns
figures/GPU). No invariant added for this one, because the sim anchors are already outside.

## Checks run (remote, focused)

- `npx vitest run tests/levels/L2/carried-props-truck-route.test.ts`: 2/2 pass (test 1 fails on main; test 2 fails with the
  shove disabled: truck held at s 14.7 for 34 s).
- `npx vitest run --project nightly tests/qa/invariants/contract.test.ts -t "L4 vehicles"` (holds the widened L2 route check):
  pass.
- eslint on the changed files: clean (step() was split: the body filter moved unchanged into `nearbyBodies`).
- `npx tsc --noEmit -p .`: clean.
- Native probes (not committed): preset L2 complete bot seed 1 leaves the station at t=1680 and drives the route; L1 vs L2
  pushables near the station; restorable-blocking-pose grid search (42 junction leaks before the footprint margin).

## For the TEST phase

- Sim change: yes (L2 assembly with a carried L1 aftermath; L2 truck only when held by a loose prop). **Fingerprints
  pending**: expect L2 rows from carried saves to change only if their L1 record has props on roads/set pieces; preset L2
  rows should stay identical. Nightly determinism trace for L2 if fingerprints move.
- Acceptance: L2 ride rows.

## Browser QA needed

- L2 from a campaign save whose L1 run pushed the Elm Street bench to the station (or the PO's save): HIGH, zoom 1: the
  bench is gone from the apron, the truck leaves the bay and turns onto Elm without stopping.
- L2 doors phase, zoom 1 and 1.5, HIGH then LOW: look at the trapped people behind the market glass — does any of them wear
  the firefighter helmet/coat? If yes, the trapped civilian's crowd draw uses the firefighter skin (render/figure lane).
