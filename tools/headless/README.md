# Headless game (render-free, fully playable)

`npm run play:headless -- <mode> [options]` runs Minor Incident in plain Node: no browser, no WebGL/WebGPU, no
renderer, no DOM, no audio. It is the browser's per-tick loop (`Game.simTick`) without the view: the same
`SimWorld`, level assembly (`assembleLevel` through `tools/sim-runner/load.ts`), missions, checkpoints, campaign
carry-over (`completeCampaignLevel`), saves (`decodeSave`/`encodeSave`), QA bots and the spawn camera frustum the
browser sets every tick (`tools/qa/acceptance/frustum.ts`). There is no forked gameplay code here: the folder only
maps the player's controls to `InputFrame`s, reads observations, and presses the menu buttons a person would press
(Begin, Retry, Continue).

| File                | Role                                                                                                                                                                                                                                                                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `controls.ts`       | The player's control vocabulary → `InputFrame` (WASD + mouse scheme, button edges as `src/input/Buttons.ts`). Pure.                                                                                                                                                                                             |
| `observation.ts`    | One compact JSON observation per step (objective line from `src/presentation/objectiveView.ts`, player, nearby actors, prompt, events).                                                                                                                                                                         |
| `session.ts`        | `HeadlessGame`: load (level, seed, checkpoint, save), step, bot, retry, continue, next, snapshot/restore, speed.                                                                                                                                                                                                |
| `protocol.ts`       | JSON request → JSON response; used by every mode.                                                                                                                                                                                                                                                               |
| `text.ts`           | Typed commands → requests; observations → readable lines. Pure.                                                                                                                                                                                                                                                 |
| `run.ts` / `cli.ts` | Scripted runs (bot, TS policy, command script) and the four modes.                                                                                                                                                                                                                                              |
| `qa/`               | Gameplay probe (`qa/probe.ts`, metrics in `qa/metrics.ts`): bot/runner runs measured per objective section (damage, threats, stuck, quiet, followers, hazards) with boring/harmless/stuck flags. `npx tsx tools/headless/qa/probe.ts --levels L4 --seeds 1,2 --policies bot,runner --saves default,progressed`. |
| `examples/`         | `objective-runner.ts` (observation-only, level-agnostic policy; finishes L1, L2, L3, L9), `l1-opening.txt` (command script).                                                                                                                                                                                    |

## Modes

```sh
npm run play:headless                                   # REPL (typed commands, readable output); --json for raw JSON
npm run play:headless -- repl --level L3 --seed 2       # start loaded
npm run play:headless -- stdio < requests.jsonl         # one JSON request (or typed command) per line → one JSON line each
npm run play:headless -- serve --port 8787 --level L1   # HTTP on 127.0.0.1: POST / with a JSON request (or a typed command)
npm run play:headless -- run --levels all               # each level's QA bot plays it to the end, as fast as the CPU allows
npm run play:headless -- run --level L1 --policy tools/headless/examples/objective-runner.ts
npm run play:headless -- run --level L1 --script tools/headless/examples/l1-opening.txt --verbose
npm run play:headless -- run --levels L1-L10 --campaign # one campaign: each level starts from the previous level's save
npm run play:headless -- run --levels all --jobs 4      # levels side by side, one process each (the sim is single-threaded)
```

Shared options: `--level L3` / `--levels L1-L10|L2,L5|all`, `--seed N` (deterministic: same seed + same inputs = same
run), `--checkpoint <id>` (authored checkpoint, the game's checkpoint restore), `--save <file>` (a campaign save: the
browser's stored text from localStorage `minor-incident.campaign`, or plain `CampaignSave` JSON), `--character female|male`,
`--difficulty simple|hard`, `--gear 0-4` (cosmetic outfit tier, reported only), `--no-frustum` (use the native QA
runner's fallback spawn envelope instead of the follow camera), `--zoom 1.5` (spawn frustum at the PO's close zoom).
Run options: `--policy bot|<file.ts>`, `--bot-policy complete|newbie|...`, `--script <file>`, `--max-seconds N`
(game seconds per level, default 1800), `--out report.json`, `--verbose`.

Without a save a level starts from its default preset (what level select uses); L1 starts a new campaign.

## How an agent plays

Load a level, then repeat: read the observation, send a `step` with controls held for N ticks (60 ticks = 1 s).

```jsonc
> {"cmd":"load","level":"L2","seed":1}
< {"ok":true,"tick":1,"time":0,"level":"L2","phase":"playing",
   "objective":{"step":"...","text":"Reach the ...","target":{"x":12.3,"z":-40},"distance":55,"dir":"NE","bearing":32},
   "optional":[],"checkpoint":null,"failure":null,"story":null,"prompt":null,
   "player":{"x":-66.4,"z":9,"y":0,"yaw":0,"hp":100,"max":100,"dead":false,"vehicle":null,
             "weapon":{"id":"weapon.bat","key":2,"side":"LEFT","category":"melee","selected":true},"weapons":[...],
             "character":"female","gearTier":1},
   "actors":[{"id":40,"role":"enemy","type":"infected.walker","x":2,"z":0,"d":2,"dir":"E","bearing":90,"hp":30,"max":30,"state":"chase"}, ...],
   "counts":{"enemies":3,"allies":5},"stats":{"kills":0,"deaths":0,"damage":0},"events":[],"done":null}
> {"cmd":"step","controls":{"routeTo":{"x":12.3,"z":-40}},"ticks":600,"until":["arrive","player.damaged"]}
> {"cmd":"step","controls":{"aim":{"x":2,"z":0},"attack":true},"ticks":20}
> {"cmd":"step","controls":{"interact":true},"ticks":2}
```

Every response is `{"ok":true, ...}` or `{"ok":false,"error":"..."}` (bad input never crashes the session).

### Controls (`step.controls`)

Continuous fields are held for every tick of the step; one-shot fields act on the step's first tick.

| Control                             | Keyboard/mouse           | Meaning                                                                                                                                                                |
| ----------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `move: "N"…"NW" \| {x,z} \| "stop"` | stick                    | Run in a world direction (N = -z, E = +x); vector length < 1 = partial deflection.                                                                                     |
| `keys: "WD"`                        | W A S D                  | Exactly the keyboard: screen-relative on foot (W = north-west on the fixed camera), vehicle-relative when driving or riding.                                           |
| `moveTo: {x,z}`                     |                          | Straight line to a point (stops within 0.5 m; in a car it steers toward it).                                                                                           |
| `routeTo: {x,z}`                    | (navigation assist)      | Follow the street network to a point with the QA bots' route planner (`src/sim/bot/Walker.ts`). Stands in for the map a player sees; the browser has no click-to-move. |
| `walk: true`                        | C / Alt                  | Walk instead of run.                                                                                                                                                   |
| `aim: {x,z}` + `attack: true`       | mouse + LMB held         | Fire/swing the selected weapon at the cursor point (cursor is kept between steps).                                                                                     |
| `assist: true`                      | Space held               | Attack with aim assist (the game picks the target).                                                                                                                    |
| `weapon: 1..10`                     | number keys (10 = 0)     | Select a weapon by its fixed key (`player.weapons[].key`).                                                                                                             |
| `swap` / `cycle`                    | Q / Shift+Q              | Last weapon / next weapon.                                                                                                                                             |
| `interact: true`                    | E tap                    | Use, talk, pick up, mount or dismount a car or the bike.                                                                                                               |
| `holdInteract: true`                | E held                   | Hold interactions (cranks); standing still in an objective ring also completes it.                                                                                     |
| `lure: true`                        | G                        | Corgi lure.                                                                                                                                                            |
| `drive: {throttle, steer}`          | W/S, A/D in a vehicle    | throttle +1 gas, -1 brake then reverse; steer +1 = the vehicle's left.                                                                                                 |
| `handbrake` / `boost`               | Space / LMB in a vehicle |                                                                                                                                                                        |

`until` stops a long step early: any observed event type (`player.damaged`, `objective.completed`, `combat.kill`,
`checkpoint.set`, `mission.failed`, ...), `phase` (mission phase changed), `death`, `arrive` (within 1 m of
`moveTo`/`routeTo`). The response carries `ran` (ticks simulated) and `stoppedBy`.

### Other requests

| Request                                                       | Effect                                                                                                                        |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `observe`                                                     | Observation without stepping.                                                                                                 |
| `bot` (`ticks`, `policy`, `until`)                            | The level's QA bot (the driver the browser's `?bot=` installs) plays; `release` gives control back. Useful to skip to a part. |
| `retry`                                                       | The Retry button after a failed mission (`phase: "retry"`): back to the last checkpoint. A death respawns by itself.          |
| `continue` / `next`                                           | Result screen Continue; `next` loads the next level with the carried campaign save.                                           |
| `checkpoints`                                                 | Authored checkpoint ids and the current one (load one with `load ... checkpoint`).                                            |
| `snapshot` / `restore`                                        | The game's mid-level Resume record plus the campaign (branch and retry from any moment).                                      |
| `save`                                                        | The campaign save as the browser stores it.                                                                                   |
| `speed`                                                       | Ticks simulated, wall seconds, ticks/s and the multiple of real time.                                                         |
| `config` (`radius`, `maxActors`, `filter`, `frustum`, `zoom`) | Observation radius (default 40 m), actor count (24), visibility filter (`screen`, `sight`, `all`), spawn camera and zoom.     |
| `quit`                                                        |                                                                                                                               |

### Observation

`phase`: `playing`, `cinematic` (any input after 0.5 s skips it), `retry` (failed: send `retry`), `result` /
`progression` (level done; `done: "complete"`). `objective` is the HUD tracker: the active step, its text, the
marker `target`, `distance`, compass `dir` and `bearing` (degrees clockwise from north), and `ring.progress` while
standing in an objective ring. `cues` are the HUD's survivor and alarm cues (found count, a heard sign of life, the person to find or rejoin, an alarm callout such as "Survivor under attack! Turn back!", each with a world point, distance and direction). `open` gives, per compass direction, the metres the courier can run before a wall, fence, obstacle or the level edge (max 20): the walls a player sees. `prompt` is the interaction prompt; `story` is a scripted beat on screen (`lockInput`: the script holds the controls, a press asks to skip; `caption`). `actors` are the live actors within the
radius that the player would see (default filter `screen`: inside the follow camera's view; `sight`: also no wall between; `all`: everything in the radius), nearest first, with `role` (`enemy`, `civilian`, `ally`, `companion`, `pet`, `vehicle`, `bicycle`, `pickup`,
`device`, `hazard`, ...), type, position, distance/direction from the courier, health and state (AI state, escort
state, vehicle damage). `events` lists what happened since the previous observation: damage taken, hits and kills by
the courier, objectives started/completed, checkpoints, deaths/respawns, mission failed, level completed, dialogue
lines (with text), cinematics, vehicles entered/exited, pickups, interactions.

### Typed commands (REPL, stdio, scripts)

`load L3 seed=2 checkpoint=gate save=@save.txt`, `move NE 60`, `keys WD 30`, `goto x z`, `route x z`, `attack x z 20`,
`assist 30`, `e`, `hold 120`, `weapon 2`, `swap`, `cycle`, `lure`, `drive 1 -0.5 60`, `handbrake`, `wait 60`, `look`,
`bot 600`, `release`, `retry`, `continue`, `next`, `checkpoints`, `speed`, `save`, `snapshot file.json`,
`restore file.json`, `json {...}`, `help`. Every step command accepts `ticks=N`, `until=a,b` and `walk`.

### TypeScript policies

```ts
// my-policy.ts — npm run play:headless -- run --level L2 --policy my-policy.ts
import type { Observation } from './tools/headless/observation';
import type { Decision } from './tools/headless/run';
export const decisionTicks = 6; // decide every 0.1 s
export default function policy(o: Observation): Decision {
  const threat = o.actors.find(a => a.role === 'enemy' && a.d < 3);
  if (threat) return { aim: threat, attack: true };
  return o.objective?.target ? { routeTo: o.objective.target } : {};
}
```

A decision is `Controls` or `{ controls, ticks, until }`. The runner presses Retry after a failed mission and stops at
level completion or `--max-seconds`.

## Determinism and speed

The sim is deterministic: the same level, seed, save and input sequence give the same run (the session adds no
randomness; `followFrustum` is a pure function of the courier position). Speed depends on the level's population;
measured numbers per level are in `docs/reports/g-headless-game/README.md`.

## Limits

- Actors are filtered to the camera view (and optionally line of sight), but walls come only as `open` distances per
  direction, not as a map; the HUD's sign-of-life ping is shown for its simulated duration (the browser also ends it
  with the audio voice).
- `routeTo` is an assist (the bots' planner), not something the browser offers; pure `move`/`keys`/`moveTo` play is
  the strict player vocabulary.
- Graphics-only settings (quality tier, gore, bloom) do not exist here; they never change gameplay (PO 11-30).
