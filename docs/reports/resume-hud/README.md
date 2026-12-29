# resume-hud: L4 HUD hidden (and input dead) after a checkpoint resume, 2026-11-30

Repro (probe `tools/playtest/probe-resume-hud.ts`, fixture = retry record loaded through campaign.restore + loadLevel{resume}, the Continue path): L4 `line-1`, HIGH and LOW, phase playing, l4.phase war, l4.seated false, but `world.storyLock` true, so `body.full-ui.cinematic-ui` and `.hud` display none.
Cause: a fresh L4 load runs `board()` (seats her on the bus, sets world.storyLock). storyLock is world state, not in the mission snapshot, and `LevelFourWar.restore` never re-derived it, so the lock survived a resume that put her off the bus. Besides the HUD, SimWorld ignores her input while storyLock is set (the playtest segments and a real Continue at line-1 were uncontrollable). Death retries in the same session were fine (lock already cleared).
Fix: `LevelFourWar.restore` sets `world.storyLock = s.seated ? {...} : null` (same rule as LevelTwoRescue). Test: existing `save-progression` L10 cold-resume case gets an L4 cold-resume assertion (fails without the fix, passes with).
Frames: `before/{high,low}.png` (no HUD), `after/{high,low}.png` (player panel, corgi, minimap, tracker, weapon bar). L3 segment-2, L5 survivor-2, L4 turn: HUD shown and storyLock false at both tiers before any change (no bug there).
Not run: a manual menu Continue mid-L4 (the fixture path is the same `loadResume` code).
