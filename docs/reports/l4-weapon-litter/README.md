# l4-weapon-litter: guns piling up on the L4 plaza after a checkpoint restore (P1), 2026-11-30

Base: main dc701c5d. Status: **fixed** (68616d75). Tooling 9a5fe6b3.

## Which mesh
- Pixel-owner bisection (`PLAYTEST_MESH_BISECT=1`: with the clock paused, each scene subtree is detached in turn and the changed pixels are counted)
  at the L4 line-1 restore, HIGH, zoom 1.5, t3066: the litter belongs to `npcs/…/morning-props` (**RoutineProps**, the crowd hand-prop batches):
  `wpn.assault-rifle` count **677** (capacity grown 128 → 1024), `wpn.pistol` **235**, `wpn.machine-gun` **188**, `wpn.hunting-rifle` 84.
  Hiding `wpn.assault-rifle` removes every red rifle fan (frame `cp-1-line-1-L4-t3066-hide_12_0_0_13.png`, opened). Not VFX, gibs or decals.
- The CPU instance matrices do lie at the litter (36 rifles in one 1 m cell; pistols 4 m from the courier). The l4-hold-fair 10 m audit missed them.

## Why
1. In-place checkpoint restore (`Game.loadLevel` with `checkpoint` on the same level = the player's death retry, and the playtest `--checkpoints`)
   rebuilds the entity store, and ids move to other entities. On HIGH, ids 126-144 became `l4-wall` barricade slots, but `InteractionView`
   still held the objects it had built for the earlier owners of those ids (asset `static-body` objects, no `slot-ghost`).
2. `InteractionView.update` then threw `Cannot set properties of undefined (setting 'visible')` on `getObjectByName('slot-ghost')!` **every
   frame** (logged once: "Render update"). GameView's Q-197 catch still renders the frame, but everything after `interactions.update` was
   skipped: `npcs.update` (so `RoutineProps.begin()` never ran), `accessories.finish`, `vfx.refreshFlameJet`, and the rest of the frame tail.
3. `CivilianCrowd.shotMuzzle` solves each firing soldier's pose and calls `RoutineProps.held()` outside begin()..finish(). With no begin(),
   every shot appended the shooter's gun for good: fans around soldiers turning to new targets, rows along walking officers, growing all hold.
- Census (1.5 s of live frames, `<capture>.census.json`): before: `begins 0`, 23-48 shots, 19 foreign barricade objects. After: `begins 89`,
  at most 25 placements per frame, 0 foreign objects, no console error.
- Same frame also lost the plaza dressing at HIGH (tent, registration tables, light towers, sandbag pallets missing in the before frames;
  present after).

## Which commit
- Not batch209 (a24ac221) or c6eef353. Reproduced on **1f665b32 (batch204)**, **67174978 (batch211)** and main (sources checked out in this
  worktree, rebuilt, same run): each shows `stale 19`, `begins 0` and the litter. Both lines involved (`InteractionView` id-keyed object cache
  with `getObjectByName('slot-ghost')!`, and the in-place checkpoint branch in `Game.loadLevel`) date from the squashed snapshot 2cc5adb2
  (before 2026-11-05); no later commit introduced it. It depends on the id layout: LOW does not reproduce it at this restore (before LOW zoom 1
  WebGPU: `begins 89`, `stale 0`, no litter).

## Fix (68616d75)
- `src/render/InteractionView.ts`: each object records the entity it was built for (`interactionOwner`: archetype, barricade group, pickup
  kind/item); `ensure()` drops and rebuilds an object whose id now belongs to another entity (l4-wall slots get none, as designed). Barricade
  parts are looked up null-safely, so a missing part can never abort the frame again.
- `src/render/npc/RoutineProps.ts` + `CivilianCrowd.shotMuzzle`: the muzzle solve restores the drawn counts after it ran (`counts()`/`restore()`),
  so a solve outside the frame never draws, even if a later subsystem throws again.
- Guard (no new test()): `tests/shared/render-contracts.test.ts`, "a held cane reaches the floor…": 300 out-of-frame placements leave 1 drawn
  instance; a medkit and an l4-wall slot never share an interaction owner. Suite 14/14.

## Frames (line-1 restore, 60 s, ~t3066-3072; opened; sheets are git-ignored, copies in the orchestrator scratchpad `l4-weapon-litter/`)
| Config | Before | After |
| --- | --- | --- |
| HIGH, zoom 1.5, WebGL2 (`high-z15-webgl2.jpg`) | red rifle fans bottom-left and right, black pistol rows by the bus, no tent/tables | no weapons on the floor, tent, tables, light tower and generator drawn |
| HIGH, zoom 1, WebGPU (`high-z1-webgpu.jpg`) | rifle fans right, pistols upright around the crowd | clean floor, registration tables drawn |
| LOW, zoom 1 (`low-z1-webgpu-before_low-z1-webgl2-after.jpg`) | WebGPU: clean (LOW not affected) | WebGL2: clean, same scene |
| LOW, zoom 1.5, WebGPU (`low-z15-webgpu-after.jpg`) | – | clean plaza, guns only in soldiers' hands |

## Tools
- `tools/playtest/mesh-bisect.ts` (`PLAYTEST_MESH_BISECT=1`, `_MIN_TICK`, `_WALK=0` for census only): pixel-owner bisection per capture,
  `wpn.*` instance positions projected to screen, RoutineProps begin/place/shot census, foreign barricade objects.

## Open
- Other views that key objects by entity id across an in-place restore were not audited (InteractionView was the one that threw).
- `CivilianCrowd.update(…, shotId)` also writes slot 0 of the civilian batch, the accessories and `corpses.begin()` during a shot solve; harmless
  while the frame update runs, not changed here.
