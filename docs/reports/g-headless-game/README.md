# g-headless-game: a render-free, fully playable game for agents and scripts

PO (verbatim): "Let an agent prepare a version of this game (fully playable) without any graphics, so it can be done
super efficient and also faster and scripted."

Front door: `npm run play:headless` (usage, protocol, controls, observation: `tools/headless/README.md`).

## Design

The headless game is the browser's per-tick loop (`Game.simTick` in `src/game/Game.ts`) without the view. Everything
that decides gameplay is the production code, called the way the browser calls it:

| Browser                                                                                           | Headless                                                                                                                                 |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `loadLayouts` + `assembleLevel` (level, seed, campaign, checkpoint)                               | the one headless loader `tools/sim-runner/load.ts` (same `assembleLevel`); checkpoints through `Mission.loadCheckpoint` as the game does |
| `InputSystem.sample` → `world.applyInput(frame, scheme)`                                          | `tools/headless/controls.ts` maps the player's controls to the same `InputFrame` fields (WASD + mouse scheme, button edges as `Buttons`) |
| QA bot driver (`?bot=`) sampled every tick with the keyboard scheme                               | `startBot` from `src/debug/bot/registry.ts`, sampled every tick the same way                                                             |
| spawn frustum from the render camera every tick                                                   | `followFrustum` (`tools/qa/acceptance/frustum.ts`, three.js math only) at the gameplay camera pose and zoom                              |
| respawn: release held input, `world.controls.reset()`                                             | same                                                                                                                                     |
| Begin / Retry / Continue buttons (`MissionUI.accept`)                                             | `begin` (loader), `retry` → `mission.restore()`, `continue` → `mission.continue()`                                                       |
| `watchCampaign`: `completeCampaignLevel`, weapon finds                                            | same calls; `next` = `completePending` + load the next level with the carried save (`Game.continueCampaign`)                             |
| HUD tracker line (`objectiveView`), prompt (`interactables.activeId`), story beat (`storyShot`)   | the same functions feed the observation                                                                                                  |
| Resume save (`mission.saveResume` / `loadResume`), stored save text (`decodeSave` / `encodeSave`) | `snapshot` / `restore`, `--save <file>`, `save`                                                                                          |

No gameplay was forked, and the first step changed no production file (the later sim-speed step changes production
hot paths, behaviour-identical, see below): the coupling the brief worried about does not exist on the sim
side. The world already runs in Node (the native acceptance and fingerprints use it); the only per-tick render input is
the spawn frustum, which the sim takes as plain numbers (`SpawnDirector.setFrustum`) and which the QA tools already
compute without a renderer. The lane therefore adds a front door, not a seam.

New files: `tools/headless/{controls,observation,session,protocol,text,run,cli}.ts`, `tools/headless/README.md`,
`tools/headless/examples/{objective-runner.ts,l1-opening.txt}`, `tests/tools/headless-{controls,session,levels}.test.ts`,
`package.json` script `play:headless`.

Modes: REPL (typed commands, readable observation), stdio JSON lines, HTTP (`serve`, 127.0.0.1), scripted `run`
(QA bot, a TypeScript policy, or a command script; `--jobs N` runs levels in parallel processes; `--campaign` chains
levels with the carried save). Deterministic by seed (unit test: two sessions with the same seed and inputs give
byte-identical observation traces).

Control vocabulary: `move` (compass/vector stick), `keys` (exact WASD, screen-relative on foot, vehicle-relative in a car
or on the bike), `moveTo`, `routeTo` (navigation assist: the QA bots' route planner `src/sim/bot/Walker.ts`), `walk`,
`aim` + `attack` (LMB at the cursor), `assist` (Space), `weapon 1-10`, `swap` (Q), `cycle` (Shift+Q), `interact` (E),
`holdInteract` (E held), `lure` (G), `drive {throttle, steer}`, `handbrake`, `boost`.

## Coverage per level

Proof runs: one bundled remote job (Hetzner cx33, `run --levels all`), results in this folder (`bots.json`,
`bots-seed2.json`, `campaign.json`, `runner.json`). "Bot" = each level's QA bot (the driver the browser's `?bot=complete`
installs) playing through the headless session with real input frames; "campaign" = one chained campaign L1→L10 with
the carried save (`--campaign`); "runner" = the generic observation-only example policy
(`tools/headless/examples/objective-runner.ts`: fight what is close, use rings/prompts, `routeTo` the objective marker).

| Level                            | Bot seed 1 (game s, deaths) | Bot seed 2         | Campaign chain | Generic runner (600 s cap)       |
| -------------------------------- | --------------------------- | ------------------ | -------------- | -------------------------------- |
| L1                               | complete 115 s, 0           | complete 115 s, 0  | complete       | complete 171 s (1 death)         |
| L2                               | complete 148 s, 0           | complete 186 s, 0  | complete       | complete 271 s (3 deaths)        |
| L3 (vehicle)                     | complete 192 s, 1           | complete 208 s, 0  | complete       | stuck at `checkpoint`, 12 deaths |
| L4                               | complete 312 s, 10          | complete 304 s, 5  | complete       | stuck at `hide`, 30 deaths       |
| L5 (escort)                      | complete 245 s, 0           | complete 247 s, 0  | complete       | stuck at `look`                  |
| L6                               | complete 200 s, 0           | complete 195 s, 0  | complete       | stuck at `retreat`, 39 deaths    |
| L7                               | complete 150 s, 1           | complete 127 s, 1  | complete       | stuck at `corridor`, 18 deaths   |
| L8 (boss arena)                  | complete 381 s, 0           | complete 406 s, 1  | complete       | stuck at `escape`                |
| L9 (APC)                         | complete 177 s, 0           | complete 178 s, 0  | complete       | complete 170 s, 0                |
| L10 (finale, Mega boss, credits) | complete 1361 s, 1          | complete 1328 s, 3 | complete       | stuck at `farmstead`             |

Every level L1–L10 is playable to the end headless, with both seeds and as one chained campaign (30/30 runs). The
generic runner shows what an observation-only agent without level knowledge reaches: L1, L2 and L9 to the end; the
others need level-specific play (hiding, escort pacing, arena moves), which is the agent's job, not the front door's.
Determinism: the seed-1 tick counts are identical on the Mac and the Linux runner (L1 6918, L9 10620 ticks), and a
unit test compares two sessions observation by observation.

## Speed

Ticks per wall second for the whole tick (input or bot, spawn frustum, sim update); real time = 60 ticks/s.

| Level | Mac (M-series, one process) | Hetzner cx33 (two processes side by side) |
| ----- | --------------------------- | ----------------------------------------- |
| L1    | 560–625 tps (9–10x)         | 166 (2.8x)                                |
| L2    | 368–564 (6–9x)              | 123 (2.0x)                                |
| L3    | 445 (7.4x)                  | 99 (1.6x)                                 |
| L4    | 236 (3.9x)                  | 80 (1.3x)                                 |
| L5    | 672 (11x)                   | 191 (3.2x)                                |
| L6    | 1053–1666 (18–28x)          | 337 (5.6x)                                |
| L7    | 123–213 (2–3.6x)            | 63 (1.1x)                                 |
| L8    | 214 (3.6x)                  | 75 (1.3x)                                 |
| L9    | 413–427 (7x)                | 118 (2.0x)                                |
| L10   | 2446 (41x)                  | 582 (9.7x)                                |

Level load: 0.15–0.8 s. Whole campaign bot run on the Mac: about 7 min of compute for about 55 min of game time
(sequential); on the runner the ten levels took 11 min with `--jobs 2`.

A CPU profile of L7 (`node --cpu-prof`, 150 s of game) shows the time is the simulation itself: nav grid (9.6%),
population budget (8.9%), corpse detours (5.7%), spatial hash, character separation, ally defence, prop throws. The
headless layer (observation, control mapping, frustum) does not appear in the top 35. Faster runs need sim
optimisation (crowd AI, nav) or parallel processes (`--jobs N`, one level per core); neither changes gameplay.
Crowd-heavy levels (L4, L7, L8) are the slow ones; the runner is about 3–4x slower per core than the Mac.

## Sim speed (second BUILD step, behaviour-preserving)

Coordinator: make the crowd-heavy levels faster without changing behaviour; proof = identical fingerprints and identical
headless bot ticks. Profiles (`node --cpu-prof`, headless bot) pointed at work the sim repeated although the answer could
not change. Every change only reorders or skips pure reads, or copies less of the same data:

| Commit   | Change                                                                                                                                                                                                                                                                              | Hot spot it removes                                                        |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| e7a04d3b | `SpawnDirector.update` stops the queue pass at the first `admits() === false` (a pure read; nothing in the pass changes the population before a spawn)                                                                                                                              | at a full cap every queued request (44-77 in L7) re-counted the population |
| e7a04d3b | `corpseDetour` collects bodies in one loop instead of spreading every entity into an array                                                                                                                                                                                          | per follower per tick                                                      |
| e7a04d3b | `InfectedSystem.prepareCorpseSolidity` returns undefined without a lifecycle hook; `decide` passes ClaimPoint's `hasListener`                                                                                                                                                       | an event object + claim per entity per corpse scan                         |
| e7a04d3b | `PropThrows.nearestLiving`: the O(active) reservation scan and the targeting claim run only for a candidate close enough to win                                                                                                                                                     | O(active²) per throw search                                                |
| e7a04d3b | `defence.nearestThreat`: distance test before the floor test                                                                                                                                                                                                                        |                                                                            |
| 74c7fe76 | `NavGrid`: an evicted resident A\* frontier is parked incrementally (positions changed since its rehydration + newer cells) instead of recopying its whole explored set; the copy loops moved to `SearchState.ts` (`parkFrontier`/`rehydrateFrontier`), NavGrid.ts 946 -> 934 lines | `park` was 14.6% of L8 (every queued route, every tick)                    |
| 6ab045c3 | `NavGrid` rehydrate: a parked search keeps its own visit stamp (stamps are never reused by a new search; an epoch on wrap), so only the cells another search overwrote are rewritten                                                                                                | rehydrate was ~10% of L3 and L8                                            |
| fd4ec542 | `L8 gates.reachable` fallback skips rows whose z gap alone cannot beat the best distance (same pick)                                                                                                                                                                                | 9-11% of L8 in `NavGrid.x`                                                 |

Equivalence evidence (local, Mac): a scratch harness runs the headless bot for 150 s game time (330 s for one L8 pair)
on a clean baseline worktree (HEAD before the changes) and on the lane, hashing the full state (`stateHash(getState())`)
every 600 ticks. All 10 levels: identical hash traces and tick counts. New unit test `tests/engine/nav-frontier.test.ts`:
an incrementally parked frontier equals a full copy at every eviction, and interleaved searches find the same routes as
solo searches. `tests/engine/navigation.test.ts` 5/5.

Ticks per second, headless bot, 150 s game time, Mac, after all four perf commits (final round; base and lane runs
alternate, one process each; the Mac is shared with other lanes, so single measurements vary by about ±25%):

| Level | Before             | After              | Ratio        | Hash traces |
| ----- | ------------------ | ------------------ | ------------ | ----------- |
| L1    | 512                | 784                | 1.53         | identical   |
| L2    | 422                | 458                | 1.09         | identical   |
| L3    | 373                | 493                | 1.32         | identical   |
| L4    | 293                | 371                | 1.27         | identical   |
| L5    | 886                | 902                | 1.02         | identical   |
| L6    | 1530               | 1852               | 1.21         | identical   |
| L7    | 248                | 339                | 1.37         | identical   |
| L8    | 169                | 286                | 1.69         | identical   |
| L9    | 373 / 461 / 529    | 307 / 583 / 559    | ~1.1 (noisy) | identical   |
| L10   | 1736 / 2365 / 2517 | 1003 / 2377 / 2536 | ~1.0 (noisy) | identical   |

Earlier rounds on single steps (same harness): L8 158 -> 261 after the incremental park, 164 -> 316 after the
stamp-preserving rehydrate (1.9x); L4 169 -> 317 and L7 206 -> 284 after the first commit. A 330 s L8 run
(escape phase included): 209 -> 300.

Same Hetzner runner, same command (`run --levels all --jobs 2`, the browser QA bot playing each level to the end),
morning run before the perf commits (`bots.json`) vs afternoon run after them (`bots-after-perf.json`). Tick counts per
level are identical (L1 6918 … L10 81673); the whole battery went from 1253 to 1033 s of tick time (2.6x -> 3.2x real time):

| Level          | L1   | L2   | L3   | L4   | L5   | L6   | L7   | L8   | L9   | L10  |
| -------------- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| ticks/s before | 166  | 123  | 99   | 80   | 191  | 337  | 63   | 75   | 118  | 582  |
| ticks/s after  | 192  | 150  | 129  | 85   | 203  | 412  | 84   | 116  | 125  | 601  |
| ratio          | 1.16 | 1.22 | 1.30 | 1.06 | 1.06 | 1.22 | 1.33 | 1.55 | 1.06 | 1.03 |

Fingerprints (same remote job): `npx tsx tools/sim-runner/fingerprint.ts --compare tests/fixtures/sim-fingerprint/base.json --jobs 2`
-> **60/60 cases identical** (all levels, both tier labels, empty/complete/retry inputs). No fixture was re-recorded.

Not touched on purpose: `CharacterSeparation` (changed by lane/g-l8-globals in parallel), `SolidRegistry.commit`,
the follower/ally brains. What remains in the profiles is spread thin (no function above ~5% self time in L4/L7); the
largest leftover is A\* frontier rehydration in L8 (~10%, inherent to the fair per-request path queue).

## Player-faithful observation and the generic policy (third step)

- `actors` are filtered to what the player sees: default `screen` (inside the follow camera frame, the pure projection of
  `tools/qa/acceptance/frustum.ts`), `sight` (also a clear line of sight from the courier, the infected perception's
  `lineOfSight`: cover walls and dynamic blockers), `all` (old behaviour). Set with `config {filter}`.
- `open`: metres the courier's body can run in each of 8 compass directions before a wall, fence, obstacle or the level
  edge (nav grid clearance, max 20 m) - the walls a player sees, in eight numbers.
- `cues`: the HUD's survivor and alarm cues from the level presentation (`survivorPanel`, `alarm`): found count, a heard
  sign of life, the person to find or rejoin, alarm callouts ("Survivor under attack! Turn back!").
- Unit test: the filters and wall probes only read the world (identical state hash with `all` and `sight`).
- `tools/headless/examples/objective-runner.ts` (level-agnostic, observation only) now moves while it shoots, switches
  weapons with hysteresis, backs off toward open ground when surrounded and hurt, takes pickups, boards a car or the bike
  for long legs, follows HUD call-backs and sign-of-life cues, searches unvisited ground when there is no marker, and
  rotates through open directions when stuck. Deterministic (no Math.random).

Generic runner, remote battery (`run --levels all --jobs 2 --policy tools/headless/examples/objective-runner.ts
--max-seconds 900`, `runner-2.json`) vs the morning version (`runner.json`, 600 s cap):

| Level | Morning                          | Now (900 s cap)                                                                         |
| ----- | -------------------------------- | --------------------------------------------------------------------------------------- |
| L1    | complete 171 s                   | complete 133 s                                                                          |
| L2    | complete 271 s                   | complete 114 s                                                                          |
| L3    | stuck at `checkpoint`, 12 deaths | **complete 156 s**                                                                      |
| L4    | stuck at `hide`                  | stuck at `hide` (dies running through the horde to the cellar)                          |
| L5    | stuck at `look`                  | stuck at `look` (finds 3-4 of 5 survivors by searching and following sign-of-life cues) |
| L6    | stuck at `retreat`               | stuck at `retreat` (escort: covers and rejoins the group, dies often)                   |
| L7    | stuck at `corridor`              | reaches `departure` (boarding the bus)                                                  |
| L8    | stuck at `escape`                | stuck at `escape` (clears flamingo/lion/monkey arenas, zebras open)                     |
| L9    | complete 170 s                   | complete 179 s                                                                          |
| L10   | stuck at `farmstead`             | reaches `restricted-zone`                                                               |

4 of 10 levels finish with a level-agnostic, observation-only agent (L1, L2, L3, L9; L3 is new). The rest need level
knowledge (hiding from the Mega, escort pacing, arena moves) or better fighting; every level still finishes with the
QA bots, and an agent can hand any section to the bot (`bot` request) and take control back.

## Tests run (BUILD phase, isolated)

- `npx vitest run tests/tools/headless-controls.test.ts --maxWorkers=1`: 12 passed (control mapping, edges, driving,
  validation, bearings, typed-command parsing, observation formatting).
- `npx vitest run tests/tools/headless-session.test.ts --maxWorkers=1`: 7 passed (L1 load/observe, moveTo closes the
  distance, `until=arrive`, snapshot/restore, protocol errors as data, bot hand-over, determinism, L5 checkpoint start
  with save overrides).
- `npx vitest run tests/tools/headless-levels.test.ts --maxWorkers=1`: 10 passed in 7 s (every level loads and answers
  agent input for 120 ticks).
- `npx tsc --noEmit -p .` clean; `npx eslint tools/headless tests/tools/headless-*.test.ts` clean; prettier clean.
- HTTP `serve` checked by hand with curl (step, typed command, GET /speed, quit).
- Remote bundle (one `tools/remote/run.sh` job, 63 min): the four battery runs above plus the three headless test
  files on Linux (29 passed). Its exit code 1 came only from a final `tail -3` on the runner (shell syntax), after all
  runs and the pull.

- Second remote bundle (one `tools/remote/run.sh` job, 50 min run after 2 h 15 min queue): fingerprints 60/60
  identical; QA-bot battery 10/10 complete with identical ticks; generic runner battery above; Vitest
  `nav-frontier, navigation, headless-{controls,session,levels}, world-systems, missions, refuge-ownership,
ally-recovery-data, render-contracts`: 107 passed, 1 failed - `render-contracts` "flamingo keeps its animated feather
  pivots" fails with ENOENT `assets/inf.flamingo/model.skin.glb`: the remote copy of this `--no-assets` worktree has no
  GLB assets; unrelated to this lane (render test, no render file changed).
- Locally: the `test:changed` "run now" set (21 files, 94 tests) passed; `nav-frontier` + `navigation` 13/13 after the
  last NavGrid change.

## Gaps

- Actors are filtered to the camera view and optionally line of sight, but walls come as eight `open` distances, not a
  map; `routeTo` (the bots' route planner) stands in for reading the streets off the screen.
- The spawn frustum follows the gameplay camera pose from `tools/qa/acceptance/frustum.ts` at a given zoom; per-level
  camera presets and story cameras are not reproduced (`--no-frustum` gives the native runner's envelope).
- Speed: 1.0-1.55x faster on the runner (Mac 1.0-1.9x), behaviour-identical. Remaining cost is spread over crowd AI,
  separation and the solid registry; the largest single leftover is A\* frontier work in the fair path queue. Faster
  batches: `--jobs N` (one level per core).
- The generic runner finishes 4/10 levels; L5 search can perch on an obstacle edge (courier not grounded, running into
  it does nothing) before its search moves on. Full playthroughs of every level are the QA bots.
- Not built: replaying browser telemetry recordings headless, a pause/settings menu, audio/visual-only settings.

## For the TEST phase

- Production sim code changed (perf only, behaviour-preserving): `src/sim/ai/SpawnDirector.ts`,
  `src/sim/ai/PropThrows.ts`, `src/sim/ai/infected/InfectedSystem.ts`, `src/sim/npc/defence.ts`,
  `src/sim/steering/corpseDetour.ts`, `src/sim/nav/NavGrid.ts`, `src/sim/nav/SearchState.ts`,
  `src/levels/L8/zoo/gates.ts`. Expected: **all fingerprints unchanged** (checked remotely 60/60 at the lane head
  before the last two policy-only commits) and no acceptance row changes. If any fingerprint differs after merging
  with other lanes, it is the other lane or an interaction; these commits were measured alone.
- `npm run test:changed -- --plan` lists the deferred set: full suite, architecture guards (NavGrid/SearchState imports
  changed; NavGrid.ts got shorter: 946 -> 942 lines), batch (`vehicles`, `l4-contact`, `tick-fields`, `determinism`),
  nightly (`mission-interactions`, invariants waves/war-waves/escape-waves/scripted-scenes), fingerprints all levels.
- Merge note: lane/g-l8-globals edits `src/levels/L8/zoo/gates.ts` (sealedEntry, releaseGate) and
  `CharacterSeparation.ts`; this lane changes only the `reachable()` fallback loop in gates.ts (different hunk) and does
  not touch CharacterSeparation.
- New tests: `tests/engine/nav-frontier.test.ts` (default project, < 1 s) and the headless tests in `tests/tools/`.
- The nightly determinism trace (`tests/nightly/sim-determinism.baseline.json`) should stay identical (no behaviour
  change); renew nothing.

## Browser QA needed

None: render-free tooling only, no visual or gameplay change.
