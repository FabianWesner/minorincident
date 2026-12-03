# Mission integration

`MissionDef` is validated before a level attaches it. Objectives form a graph through
`start` triggers (`start`, or all/any completed objective IDs). Completion/failure
triggers are `volume` edges, `interact` holds, named `state`/`count` conditions, `event`
counts (optionally filtered by a named entity in `state.actors`) and `all` of these; an
objective may carry a fail `timer`. A choice group cancels its alternative paths. Cheats
complete exactly one active objective. Levels drive everything else from their controller.

The controller runs in `SimPhase.missions` after combat. Gameplay ticks pause during
briefings, retry/results/progression screens and cinematics. A cinematic counts
presentation ticks separately; any action input can skip after 30 ticks. Watching
and skipping apply the same final actions exactly once, without advancing physics,
weapon timers or mission timers. `level.completed` carries the result snapshot.

Script actions toggle gate colliders, grant items, apply arsenal transactions, set
checkpoints and markers, set states, and display radio lines and cinematics. A level
moves the objective marker with `mission.setMarker(anchor | null)` and places runtime
anchors with `mission.placeAnchor(name, anchor)`; it never writes `state.marker` or
`def.anchors` directly (L8 Zoo still does until its boarding lane merges).

Shared level mechanics live in `kit/`: `props` (medkits, dressing corpses, gunfire
distraction events), `blockers` (wall colliders and blocker events), `placement`
(clear-point snaps, player relocation), `emergence`, `relief` and `setPiece`.

A checkpoint snapshots graph state and serialized entities/racks. Restore retains
run totals, restores full player HP, escorts and charges, and shifts remaining timer
deadlines to the current tick. Reached snapshots are
in-memory. `loadLevel(id, {checkpoint})` prefers a reached snapshot in the current
level; on a fresh load it reconstructs an authored checkpoint through the structural
graph walk. That test control is not a gameplay completion/balance playthrough.
Death restores automatically on the E04 respawn event. Other failures show Retry.
Result Continue publishes `progression.requested`; E13 owns upgrade/loadout choices.

The additive test API is version 1.5. `missions` exposes copied `state()`, `begin()`,
`retry()`, `continue()`, `signal()`, `collect()`, `setState()`, `count()`, `checkpoint()`
and `restore()`. `missions.load(def)` is restricted to `mission-sandbox`. Headless tests
use the same `missionControls(world)` factory as the browser, including teleport and
named-entity damage through the normal combat damage service. The existing root
`cheats.completeObjective(id?)` delegates to the controller and errors without a mission.

`src/ui/MissionUI.ts` consumes live sim state for tracker distance, minimap pins,
clamped direction arrows, subtitles, briefing/retry/results and progression handoff.
`ObjectiveMarker` renders the actual world anchor. Camera blending reuses E02's
Bruno View adaptation. World/player visuals continue through the asset registry;
scenario actors retain existing code placeholders until their gameplay view owner
integrates them. No assets or dependencies are required for subtitles or mission UI.

Headless real-input checks: `npm run sim -- --level L2 --policy newbie --seeds 20`.
`--level all` runs L1–L6; `--seed` selects the first seed, `--ticks` caps each run,
and `--out` selects the JSON report. Reports include completed, time, deaths,
failures by reason, objective timeline, active objectives and stalled positions.
The CLI delegates L1 to its existing story bot and reuses its navigation Walker
for later levels. The later policies follow objectives, stand at interaction rings,
leave vehicles and attack threats.
`newbie` makes decisions every 250 ms and skips 15% of attack decisions.
`npm run test:levels` runs three seeds per level and returns nonzero if any fail;
it asserts completion only, without padding times to match acceptance bands.
This is a foundation check: missing routes/encounters and finale content still
need the subsequent content lanes. A graph completion does not prove every epic.

## L5 "Aftermath" (E23)

`levelFiveMission` (`src/levels/L5/mission.ts`) is a three-step graph, `emerge` (stand at the cellar brace 1.0 s) -> `look` (state `accounted`: all five
survivors found) -> `metro` (state `sheltered`), with checkpoints `outside` and `survivor-1..5`; no timer, no fail on a death. `LevelFiveAftermath`
(`LevelFiveAftermath.ts`) owns everything else in `state.l5`: the courier starts in the walled cellar yard (L4 end loadout), steps out at `l5-out`, ten
silent seconds later the objective appears, each survivor (`src/levels/L5/data.ts`, `l5Survivors`) is a hidden pedestrian (not a human target) until the courier
stands within 1.7 m of its ring for 1.0 s (or presses E there); a sign of life (`l5.cue`: position + subtitle, every 7 s, only within 25 m) is the only guide.
Found survivors follow (`src/sim/followers/survivor.ts`: slots behind the courier, 3.8 m/s, "Wait!" at 10 m, crouch within 8 m of an infected) and are
ordinary biteable humans: lane C's grab/bite/turn lifecycle decides their fate; `losses()` records dead and turned ones. The shutter (`l5.shutter`) closes
when the courier is at the Metro foot and every living follower is within 15 m, or 10 s later; followers within 15 m are `sheltered`, `level.completed`
carries their keys in `result.survivors`, and `CampaignUI` stores them in `campaign.survivors` for L6. `gloom` (1 -> 0.5 of the preset sun, monotone) is read
by `GameView`. Bots: `tools/qa/acceptance/levels/L5/bot.ts` (`complete` tours the five rings by the cheapest permutation and waits for the group), runner
the level-owned QA runner, probes `tools/l5/*` (`map.ts` walkability, `bot.ts`, `trace.ts`, `batch.ts` for short tuning runs, never a gate).
