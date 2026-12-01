# Level packages

Everything level-specific lives in `src/levels/LN/`: the package (`index.ts`: mission graph, layout preparation, world
installation, campaign policy and the `LevelController` adapter that `Mission` calls), the controller classes, the level's
data (`data.ts` or `data/`), its mission state type (`state.ts`, augmenting `MissionState` through `LevelStates`) and
temporary compatibility accessors (`compat.ts`: `missions.lN`, `world.l7Encounters`, ...). Shared systems read a level's values from
`rules.ts` (`LevelRules`, only the fields that differ from `defaultLevelRules` in `src/sim/missions/levelRules.ts`) and
call its behaviour through `hooks.ts` (`LevelSimHooks` in `src/sim/missions/level.ts`, the scenario-bound decisions) or the
level's `LevelController` (the mission-bound decisions: `drivesActor`, `civilianStep`, the `vehicles` policy, ...); campaign
policy is the package's `campaign` (`LevelCampaign`: reserved ids, save normalization, what a completion records, how the racks
are handed over (`directHandover`, `exactRacks`, `handedOver`), the level's own save records (`saveRecord`: the L1 aftermath,
the L9 crash) and the resume codec); src/sim/progression never imports a level (lint). They
never branch on a level id.
ESLint (`no-restricted-syntax`, counted by the lint ratchet) flags level ids, `missions.lN`/`state.lN` reads and level
imports in src/sim, src/core, src/physics, src/render, src/ui and src/audio. The contract is
`src/sim/missions/level.ts`; shared code finds a package only through `levelPackage(id)` (`levelRegistry.ts`), which the
composition roots fill by importing `src/levels/install.ts`. Campaign-wide data that several levels share lives in
`src/data` (`campaignTuning.ts`, `survivorRoster.ts`, `allyRoster.ts`).

Shared views (src/render, src/ui, src/audio) ask a level only through `presentation.ts` (`LevelPresentation` in
`src/sim/missions/levelPresentation.ts`: headless questions such as `say`, `alarm`, `cameraPose`, `occlusion`,
`objectiveText`, `markerAnchor`, `survivorPanel`, plus the static `view` switches of `LevelViewConfig`), looked up for the
loaded scenario and mission by `presented()`/`levelViewConfig()`. The HUD, mission tracker and objective ring share one
`objectiveView(mission, player)`. Render pieces of one level (set-piece props, perimeters, the level's camera behaviour,
the L10 ending and overview, the L1 sound arc) live in `views/` (`LevelViews` in `src/render/levelView.ts`); the
composition root hands the `src/levels/views.ts` registry to GameView, DistrictView and AudioService.

# Level 1 v2: Special Delivery

`resolveCampaignMission('L1', world.districts)` (`L1/mission.ts`, through the L1 package) builds the L1 v2 graph on the D-GROVE anchors:
`pickup` (depot counter, 1.0 s) → `deliver` (Medical Annex door) → _4 to 6 s calm and the accident, no objective_ →
`escape` (get 30 m from the facility) → `weapon` (bat in the Henderson garage) → `firestation` (bay trigger; the
shutter gate closes, caption "Delivery complete. Outbreak: not contained.", result). `compositions.L1` is D-GROVE alone;
the retired M1 map (diner, hardware store) stays reachable as `compositions['L1-M1']` for its geometry regression suites.

`src/levels/L1/LevelOneOutbreak.ts` is the story controller (`def.l1`), scripted only up to the infected exit:

- the lab technician is a civilian-component entity driven by the script: he walks out, takes the box, walks back in
  (`delivered`, toast "Delivered ✓"); the calm length (4 to 6 s) and the exit delay (8 to 10 s) come from the seeded `l1-story` stream;
- accident events `l1.flicker`, `l1.blast`, `l1.ringing`, `l1.smoke`, `l1.screams`, `l1.infectedExit` are emitted at the
  `l1v2.accident.eventAtS` offsets (lane H renders and voices them); `mission.signal l1.corgi-warn` precedes the flicker;
- at the exit five infected leave through the front door (the technician turned in place by `outbreak.turnNow`, same id and look), the side door and the window on headings 125/55/350/180/235 degrees, sent out with `ai.rush`; the `accident` checkpoint is captured at that moment, `bat` at the pickup;
- from there the outbreak is systemic (lanes C and D); the controller only counts pedestrians turned and escaped for the result.

Checkpoints snapshot `state.l1`, all entities, the outbreak layer (`snapshot()`/`load()`) and optional duck-typed seams (`src/sim/missions/checkpointSeams.ts`) for `loadCheckpoint` (tests/debug); a death in L1 restores nothing (PO rule 2026-10-07): `LevelOneOutbreak.respawn` only places the courier at a safe point near the last checkpoint. After the lab exits the only unbitten infected are the ten residents of one house near the garage, who come out one by one when the courier leaves the garage with the bat; the bicycle is never moved by scripts.

Tests: `tests/levels/L1.test.ts` (graph, bots `complete`/`newbie`/`idle`/`evade-only` and the duel harness from
`tools/sim-runner/l1Bots.ts`, accident order, checkpoints), `tests/e2e/levels/L1.spec.ts` (real-input playthrough, photo spots),
`tests/perf/l1-transitions.spec.ts` (frame budget at each transition). Run a bot: `npm run sim -- --scenario l1-complete --seed 3`.
