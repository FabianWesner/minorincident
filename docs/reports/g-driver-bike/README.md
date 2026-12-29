# g-driver-bike: the playtest driver rides bikes (Opus lane, test tooling)

## Finding (pre-deploy QA 3, verbatim)
"the run you asked for from cure-complex never left the start. That checkpoint puts the courier on the cargo bike, and the playtest driver steers with walking keys, so it sat stuck at 'Install the cure · 315 m' for the whole session. A player would just ride on, so I rate it P2 for the test tool, not the game. The previous round's runs from this checkpoint didn't move either. The driver needs to get off or ride the bike before this walk can be checked."

## Cause
While mounted on the courier bicycle or the L10 motorbike, keyboard input reaches the bike as local vehicle controls (`InputSystem.sampleDriving` always sets `frame.drive`; `Bicycle.pedal` then reads W/S as throttle and A/D as steer, and the click-to-move target is replaced by the bike heading). The driver only recognised cars (`eyes.driving` = a `vehicle` entity with `driver === 1`), so on a bike it ran the on-foot navigation: camera-relative `KeyD+KeyS` (brake/reverse + steer right) and ground clicks. The bike rocked about 3 m around (3695, -25) for the whole 420 s segment (89 × `keys:[KeyD,KeyS]` in the QA log). Not a game bug: a player presses W.

## Change (tools only, no game code)
- `tools/playtest/eyes.ts`: `mount` (ridden bicycle/motorbike: id, kind, position, heading, speed) and `parkedMount` (nearest unmounted bike within 15 m that is visible on screen, while on foot).
- `tools/playtest/mount-policy.ts` (pure, `MountRider`):
  - mounted: **ride** toward the objective; **get off** (E) within 8 m of the ring (the on-foot interaction approach range takes over), when the objective's E prompt shows, when the stopped bike has an infected within 6 m for 1.5 s (fight on foot; the bicycle cannot attack), after 15 s without 3 m of headway (blocked route), or after 4 s with no objective marker (the on-foot search looks for it).
  - on foot: **walk back and get on** a visible parked bike when the objective is ≥ 40 m away, no infected within 10 m, and the detour is small (≤ min(25 m, 30 % of the distance)), after a crowd dismount, a knock-off/crash, or for a new objective. After getting off at the goal, for a prompt, or after a stall, the same objective is finished on foot. A bike it cannot reach in 20 s is given up for that objective.
- `tools/playtest/mount-input.ts`: executes those steps with real keys. Riding reuses the car steering (`createVehicleDriver`: W throttle, A/D steer with the learned sign, S+A/D reverse recovery when stationary) on its own instance with the ordinary navigation policy, aimed at the next point of the player's street route (the same nav-grid map-sense stand-in as on-foot `nav-follow`, logged once per objective as assist `mount-route`). The car branch (level `vehicle-route` policy, e.g. the L9 APC) moved here unchanged from `session.ts`.
- `tools/playtest/session.ts`: the mounted step runs right after the stuck ladder (before group cover, interaction approach and weapon switching, which all assume walking); the car/remount step replaces the old car block (after combat). File back to 992 lines.
- `tools/playtest/README.md`: section on bikes.

Generic: nothing names a level. Any rideable with the `bicycle` component (L1 courier bicycle, L10 motorbike) goes through it; drivable cars keep their existing path.

## Tests
- `tests/tools/playtest-mount.test.ts` (13): ride far objectives; dismount near the goal / for the prompt / on stall / blocking crowd / no marker; new objective resets the stall clock; remount after a crowd and after a knock-off; no remount for short stretches, big detours, nearby infected, unreachable bikes; prompt filter; the executor at cure-complex presses `KeyW` (never `KeyS`) and steers with A/D, taps E near the ring, and leaves on-foot movement to the walking driver.
- `npm run test:changed`: 3 files, 25 tests passed (incl. `qa-drivers`, `playtest-marker-ring`).
- `npx tsc --noEmit -p .`: clean. eslint on changed files: 0 errors (2 pre-existing `max-lines-per-function` warnings on `look` and `runSession`, unchanged count). Prettier clean.

## Browser run (L10 `--checkpoint cure-complex --level-minutes 21 --session-seconds 420`, high)
Run 1 (commit 49455c82, learned steer sign), WebGL, high, zoom 1.5, browser lock 1 unit, port 4791; evidence copied to `/private/tmp/claude-501/s/703325048040/scratchpad/driver-bike/run1/` (raw captures not in git):
- **Reached the install point.** Tick 47390 "Install the cure · 312 m" (mounted on the motorbike at (3695, -25)) → tick 54469 "Install the cure · Hold still or press E" (118 s sim) → "Activate the dispersal console" → console charge 0→60 s with the existing interaction approach → "Kill the Mega Alpha · 31 m" when the 420 s segment ended. Before: no movement in 420 s (QA 3 and the round before).
- Rode 3695 → 3900 (205 m), then got off for `threat` (stopped bike, infected within 6 m) at (3899.6, -13.9) and walked the last 93 m on the existing `nav-follow` route.
- Issue found in the run and fixed in 6447ba09: the learned A/D sign flipped 32 times (every ~1.5 s, the flip cooldown), so the motorbike weaved across the road (z swinging between -21 and +6) and the 205 m took 89 s instead of ~25 s. Bikes now steer with the fixed, game-defined sign (D turns the heading toward +atan2) from the bike's own heading; unit test added.

Run 2 (commit 6447ba09, fixed steer sign, `--session-seconds 180`, same settings), evidence `/private/tmp/claude-501/s/703325048040/scratchpad/driver-bike/run2/`:
- **0 `steerSign` flips, straight line on the road**: x 3695 → 3999 with z between -21 and -38 (the road's own bend toward the ring at z -39), 312 m in 2,100 ticks (35 s sim, ~8.9 m/s mean).
- `dismount: near-goal` at (3998.6, -38.0), 8 m from the ring; walked in; "Install the cure · Hold still or press E" at tick 49617 (37.1 s after the restore, vs 118 s in run 1 and never before). Then "Activate the dispersal console" → charge 30/60 s when the 180 s segment ended. No issues besides the segment cap.

- Run 1 session issues: 6 × P2 `hitch` frames (0.6-2.4 s) during the Mega phase at ticks 68325-70553, after the bike part (not this lane; noted for the orchestrator). `finished: false` = the 420 s segment cap.

## For the TEST phase (from `npm run test:changed -- --plan`)
- Vitest deferred: none
- Full suite needed: no
- Architecture guards: yes (new imports in tools/playtest)
- Fingerprint levels: none (no sim change)
- Acceptance: none

## Browser QA needed
- Done here: L10 `cure-complex` (runs 1 and 2 above). Not done: WebGPU and LOW for the same segment (driver logic is renderer-independent).
- Optional: one L1 segment where the courier mounts the cargo bicycle, to see the generic rider on the bicycle (stand-to-mount, park points, knock-offs).
