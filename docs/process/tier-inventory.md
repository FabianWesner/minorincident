# Tier inventory (lane D-s, P1 scaffolding for flip F3)

Line numbers: lane tree after merging main 0aa432cb. Design: docs/process/core-systems-design.md §6. Decision D0 (orchestrator, design §0 item 3): HIGH gameplay numbers
everywhere; LOW only renders less.

## The accessor

`src/sim/ai/SpawnDirector.ts`:

- `gameplayTierOf(quality)` is the single flip point. Today it returns `quality` unchanged; **F3 makes it return
  `'high'`**.
- `gameplayTier(world)` = `gameplayTierOf(world.infected?.director.tier ?? 'high')`.

`SpawnDirector.tier` stays as the stored quality input (written by Game/UI/Npcs/Outbreak/chunks/fixtures). Reading it
raw is allowed only for input plumbing and views; `tests/shared/tier-accessor.test.ts` pins the raw occurrences per file,
so a new raw read fails the unit suite.

P1 is behaviour-neutral: fingerprint `--strict-full` identical (see the end of this file).

## 1. Sim reads routed through the accessor (what they change today → the value F3 gives them)

"F3 value" = what the site computes on both tiers after the flip (today's HIGH branch).

### Shared sim

| Site | Today: LOW vs HIGH | F3 value |
|---|---|---|
| `src/sim/population/PopulationBudget.ts:44` `cap` | LOW cap `rules.director.lowTierCap ?? floor(levelCap/2)`; HIGH `levelCap` | `levelCap`; then delete `lowTierCap` (`levelRules.ts:78`, L3 `rules.ts:20`, L4 `rules.ts:8`) |
| `src/sim/population/PopulationBudget.ts:119` `recoveryRoom` | `characterCaps.low` vs `.high` | `characterCaps.high` (L4 only: `l4.war.caps.characters`) |
| `src/sim/ai/SpawnDirector.ts:231,264`; `src/sim/ai/infected/pool.ts:196` → `admitSpawn(…, tier, stage)` (`src/sim/missions/level.ts:111`) | tier passed to the level hook (only L10 `hooks.ts:97-112` uses it, via `cureAlphaCap`) | `'high'`; then drop the parameter |
| `src/sim/ai/infected/humanBrain.ts:285` contact bite on move | only HIGH (with `rules.infected.contactBiteOnMove`) | on wherever the rule is set |
| `src/sim/ai/infected/humanBrain.ts:331` → `retreatLunge(world, tier)` (`level.ts:198`; L3 `hooks.ts:26`) | L3: HIGH always lunges, LOW from segment 1 | always (HIGH rule); then `retreatLunge(world)` |
| `src/sim/ai/infected/reactions.ts:113` breach shortcut | a fired-upon breach cohort keeps its scripted leg: LOW for every approach, HIGH except `'outside'` (that leg takes the heard shortcut) | HIGH rule (outside legs take the shortcut) |
| `src/sim/ai/MegaPursuit.ts:626-629` `farSpeed` | final approach 1.20 LOW / 1.24 HIGH; else 1.15 LOW / 1.11 HIGH | 1.24 / 1.11 |
| `src/sim/world/ChunkResidency.ts:118,484` → `selectTerrainChunks(…, tier)` (`TerrainChunks.ts:29`) | residency radius 1 (LOW) vs 2 (HIGH): which colliders and sleeping infected are live | radius 2; then `ChunkResidency.tier` and `ChunkSnapshot.tier` go, visual prefetch stays in `TerrainView` |
| `src/sim/world/ChunkResidency.ts:476` checkpoint restore | resident set reused only when saved tier == current tier | always equal → always reused |
| `src/sim/world/ChunkResidency.ts:503` `sleepingInfectedNear` reach | 2 (LOW) vs 3 (HIGH) chunks | 3 |
| `src/sim/npc/Npcs.ts:173` `configure` default count; `:279` `setQuality` ambient target | ambient civilians `density × 0.6` on LOW | `density`; then `setQuality` deletes, density from the table |
| `src/sim/outbreak/install.ts:29` grove civilians | 50 LOW / 57 HIGH | 57 |

### Levels

| Site | Today: LOW vs HIGH | F3 value |
|---|---|---|
| L2 `LevelTwoRescue.ts:150` escape `levelCap` | `caps.low × 2` (budget halves it) vs `caps.high` | `caps.high` |
| L2 `LevelTwoRescue.ts:211` trapped civilians | `rescue.trapped.low` vs `.high` | `.high` |
| L2 `LevelTwoRescue.ts:729,822` escape pressure scale | `escape.lowScale` vs 1 | 1; then delete `lowScale` (`L2/data.ts`) |
| L2 `LevelTwoRescue.ts:839` formation size | `max(4, size)` vs `size` | `size` |
| L3 `LevelThreeCollapse.ts:409` attack scale | `attack.lowScale` vs 1 | 1 |
| L3 `LevelThreeCollapse.ts:415` near-cover spawn | wave 0 only (LOW) vs every wave | every wave |
| L3 `LevelThreeCollapse.ts:519` S1 live budget | `s1LiveBudget.low` vs `.high` | `.high` |
| L3 `LevelThreeCollapse.ts:936` S1 preload | `s1Preload / 2` vs `s1Preload` | `s1Preload` |
| L3 `LevelThreeCollapse.ts:1124` fallback/corridor branch | HIGH only | on |
| L3 `LevelThreeCollapse.ts:1291` fixture count | `count[1]` vs `count[0]` | `count[0]` |
| L5 `LevelFiveAftermath.ts:101` `low` getter (`:275` start count `start.low`/`.high`, `:280` `lowAt` spawn points) | LOW branches | HIGH branches |
| L5 `LevelFiveAftermath.ts:828` `levelCap` | `cap.low × 2` vs `cap.high` | `cap.high` |
| L6 `LevelSixSubway.ts:173` shelter count | `shelter.low` vs `.high` | `.high` |
| L6 `LevelSixSubway.ts:1395` `levelCap` (`concurrentCap` 33/66 row) | `infected.low × 2` vs `infected.high` | `infected.high` |
| L7 `LevelSevenEncounters.ts:190` escort soldiers | 12 vs 16 | 16 |
| L7 `LevelSevenEncounters.ts:313` street-group offset | 8 vs 15 (group +3) | 15 |
| L7 `LevelSevenEncounters.ts:368` `low` local (users below it) | LOW branches | HIGH branches |
| L7 `LevelSevenEncounters.ts:450` finale count | 60 vs 120 non-Alpha | 120 |
| L7 `LevelSevenEncounters.ts:454` queue flush x | 125 vs 80 | 80 |
| L7 `LevelSevenEncounters.ts:644,675` route budget | 200 vs 400 | 400 (C removes these) |
| L8 `LevelEightZoo.ts:983,1009` pen count | 3 vs 6 | 6 |
| L8 `LevelEightZoo.ts:1164` gate 1 release | 1 vs 2 | 2 |
| L8 `LevelEightZoo.ts:1180` later gates | 3 vs 4 | 4 |
| L8 `L8BossArenas.ts:1430` arena carriers | 1 vs 2 | 2 |
| L10 `LevelTenStory.ts:110,117` → `cureEncounterSlots(group, tier)` (`encounters.ts:257-275`) | `atLow`/`regular[1]`/`alphasLow` vs `at`/`regular[0]`/`alphas` | HIGH slot set; then one slot set |
| L10 `LevelTenEncounters.ts:469,660,829,850,1012,1059,1066,1097,1136` → `cureEncounterSlots` | as above | HIGH slot set |
| L10 `LevelTenEncounters.ts:387` assault offsets | 8 lanes (±7) vs 12 lanes (±11) | 12 lanes |
| L10 `LevelTenEncounters.ts:615` `low` local | LOW branches | HIGH branches |
| L10 `LevelTenEncounters.ts:946` horde threshold (L10-11 22/14 row) | 14 vs 22 | 22 |
| L10 `LevelTenEncounters.ts:976,1127`; `LevelTenEpilogue.ts:213` → `cureAlphaCap` (`alphaContracts.ts:14-16`) | dispersal-complex 2 on LOW | HIGH count |
| L10 `LevelTenEpilogue.ts:93,168` `low` locals | LOW branches | HIGH branches |
| L10 `hooks.ts:97-112` `admitSpawn` tier (fed by the director/pool sites above) | `cureAlphaCap(region, tier)` | HIGH; then drop the parameter |

L4 has no tier read left: `LevelFourWar.ts` `low` getter already returns `false` (PO 2026-11-30), and `L4Collapse.ts:76`
`tier()` reads it through `h.low()`. Those collapse to scalars in the F3 follow-up.

### Bots and QA tools (they mirror gameplay, so they follow the accessor)

| Site | Today | F3 value |
|---|---|---|
| `src/debug/bot/LevelTenBot.ts:89` | LOW-only branch | HIGH |
| `tools/qa/threat/waves.ts:234,324` L8 pen minimum | 3 vs 6 | 6 |

## 2. Raw `director.tier` kept (input plumbing; pinned by tests/shared/tier-accessor.test.ts)

These store the quality setting or hand it on unchanged. They are not gameplay reads; F3 leaves them, the F3 follow-up
deletes the store (`SpawnDirector.tier`/`setTier`) once views read the view quality (section 3).

- Store: `Npcs.ts:177` (`configure`), `Npcs.ts:270,275,278` (`setQuality`), `Outbreak.ts:103` (`options.tier ?? 'high'`,
  note: an Outbreak created without `tier` resets the stored tier to HIGH), `ChunkResidency.ts:380-382` (`setQuality`),
  `ChunkResidency.ts:432-434` (restore).
- Outbreak `tier` option: `outbreak/install.ts:26`, `L2:170`, `L3:179`, `L4:434`, `L5:121`, `L6:166`, `L7:113`, `L8:253`,
  `L9:201` (L9 has no other tier read).
- Quality input from the app: `Game.ts:449,552` (`npcs.setQuality('low')` from the campaign setting), `Game.ts:1013-1016`
  `applyQuality` (chunks, npcs, director; `perf-horde-200` pins HIGH), `GameUI.ts:481`, `testApi.ts:326`.
- Warmup and fixtures: `Game.ts:153` → `L4/l4AlarmWarmup.ts:18-26` (warm-up world on the player's tier),
  `debug/scenelab/missionFixtures.ts:28,167`, `SceneLab.ts:841`, `tools/qa/accept/*` fixtures, `tools/sim-runner/levels.ts:127-130`
  (`quality` option), `tools/sim-runner/l{2,3,4,5,6}Bots.ts` (LOW setup).
- QA receipt labels: `tools/qa/accept/observer.ts:893`, `tools/qa/threat/l3SharedSeeds.ts:102`, `tools/qa/threat/l4-hold.ts:129`.
- `SimWorld.ts:362` passes `definition.npcs.tier` into `Npcs.configure` (density goes through the accessor there).

## 3. View reads of the stored tier (render-only; must move to view quality before the store is deleted)

All pure rendering. They read `director.tier` because the view had no other quality source at construction:

- `src/render/npc/CivilianCrowd.ts:222` pose-row capacity / corpse LOD (`viewConfig.crowd`), `:244` skin texture size
  512/1024, `:329` shadow casting.
- `src/levels/L10/views/LevelTenEndingView.ts:328` cure-glow puff count 220/420.

They keep working through F3 (the store keeps the player's quality). Before the F3 follow-up deletes
`SpawnDirector.tier`, pass `GameView`'s quality (`GameView.setQuality`, `src/render/GameView.ts:296`) to them instead.
`LevelPresentation.castRoles(tier)` (L10 `presentation.ts`) is already view-side.

No sim or level site turned out to be a pure render budget: every routed read changes counts, caps, spawns, speeds or
live colliders.

## 4. Out of scope for P1 (behaviour changes, named flip)

- `SimWorld.ts:482` `playerSupportWhenDisabled` → unconditional (design §6 last line; changes L-specific support).
- Deleting `lowTierCap`, `characterCaps.low`, `{high, low}` data, `lowScale`, the hook `tier` parameters and the
  fingerprint tier axis: F3 follow-up.

## 5. Neutrality and `--tiers-equal` (P1 state)

Run locally on the Mac (2026-12-01, four parallel groups L1-L3 / L4-L5 / L6-L7 / L8-L10):
`npx tsx tools/sim-runner/fingerprint.ts --compare tests/fixtures/sim-fingerprint/base.json --strict-full --tiers-equal --levels <group>`

- Compare: 12 + 12 + 18 + 18 = **60/60 cases identical**, no full-state digest difference (`--strict-full`). Re-run after merging main 0aa432cb (B-s steering): 60/60 identical again.
- `--tiers-equal` (expected to fail until F3): **25 of 30 (level, input) cases differ**.

```
TIERS DIFFER L1 empty: first tick 0        TIERS DIFFER L6: none (all three equal)
TIERS DIFFER L1 complete: first tick 120   TIERS DIFFER L7 empty: first tick 0
TIERS DIFFER L1 retry: first tick 120      TIERS DIFFER L7 complete: first tick 120
TIERS DIFFER L2 empty: first tick 0        TIERS DIFFER L7 retry: first tick 120
TIERS DIFFER L2 complete: first tick 120   TIERS DIFFER L8 empty: first tick 1200
TIERS DIFFER L2 retry: first tick 120      TIERS DIFFER L8 complete: first tick 1200
L3 empty: equal                            TIERS DIFFER L8 retry: first tick 1200
TIERS DIFFER L3 complete: first tick 600   TIERS DIFFER L9 empty: first tick 0
TIERS DIFFER L3 retry: first tick 600      TIERS DIFFER L9 complete: first tick 120
L4 empty: equal                            TIERS DIFFER L9 retry: first tick 120
TIERS DIFFER L4 complete: first tick 2280  TIERS DIFFER L10 empty: first tick 0
TIERS DIFFER L4 retry: first tick 2280     TIERS DIFFER L10 complete: first tick 120
TIERS DIFFER L5 empty: first tick 0        TIERS DIFFER L10 retry: first tick 120
TIERS DIFFER L5 complete: first tick 120
TIERS DIFFER L5 retry: first tick 120
```

Tick-0 differences come from load-time reads (ambient density ×0.6, grove civilians 50/57, level caps, chunk radius);
L9 has no level tier read of its own, so its tick-0 difference is the shared sim (chunk residency radius, NPC density).
After F3 every line above must read equal; that is lane J's acceptance (design §9 item 3).

## 6. F3 outcome (2026-12-01)

- Flip: `gameplayTierOf` returned 'high' (commit "F3 gameplayTierOf returns 'high'"); `fingerprint --tiers-equal` on the
  Mac, all 10 levels, empty/complete/retry: **all 30 cases equal**.
- Follow-up (fingerprint identical to the flip, 60/60, all tiers equal): `gameplayTier`/`gameplayTierOf` deleted;
  `director.lowTierCap` deleted, `director.characterCaps` is a number; `admitSpawn` and `retreatLunge` lost their tier
  parameter; every `{ high, low }` gameplay pair collapsed to the HIGH value (L2 trapped/escape cap/`lowScale`, L3
  caps/`s1LiveBudget`/surge/`lowScale`, L4 war caps, L5 start/cap/`lowAt`, L6 shelter/infected, L7 `concurrentCap`, L10
  `regular`/`atLow`/`alphasLow`, `cureAlphaCounts`, `cureEncounterSlots(group)`); the L10 bot and the threat waves have no
  LOW branch. `castRoles` ignores its tier (one slot set).
- Kept (quality plumbing, pinned by tests/shared/tier-accessor.test.ts with no sim reads left): the stored
  `SpawnDirector.tier`/`setTier`, `ChunkResidency.tier`/`ChunkSnapshot.tier`, the Outbreak `tier` option, the fixtures'
  `setTier` and the view reads of section 3. Deleting the store needs the views on `GameView` quality first (neutral
  follow-up). `LevelFourWar`'s constant-false `low` getter, its ~45 dead branches (`LevelFourWar.ts`, `L4Collapse.ts`)
  and the equal L4 `{ high, low }` pairs are gone too (fingerprint L4 identical, `--strict-full`).
  `TerrainChunks.selectTerrainChunks` keeps its tier parameter for `TerrainView` (visual prefetch); the sim passes 'high'.
  `cure.threatDepth[].resident` keeps its authored `{ high, low }` pairs; L10 reads `.high`.
- F2 open item (L8, an extra live infected changed the others one tick after the tunnel wave): the human brain's
  speed-jitter sequence stepped on a shared per-tier spawn count. It now steps by the agent's own ordinal
  (`ordinalOf`), `speedTiers.count` and its checkpoint seam are gone, and `tests/engine/determinism.test.ts` pins it
  (a far live infected with its own identity leaves every other infected identical over 1800 L8 ticks). An extra
  infected that takes an infected spawn ordinal still shifts the later agents' keys and RNG streams: that is the K1
  identity design (keys are per-system spawn ordinals), not a population or director coupling.
- LOW sim cost (Mac, native complete bot, 240 s, ms/tick mean / p95 / p99), before → after:
  L4 LOW 2.09 / 3.25 / 5.68 → 3.01 / 5.91 / 8.44 (HIGH 2.80 / 5.58 / 7.97);
  L8 LOW 2.29 / 7.72 / 11.20 → 2.46 / 8.23 / 16.16 (HIGH 2.40 / 8.01 / 15.63);
  L10 LOW 0.24 / 0.39 / 0.70 → 0.30 / 0.46 / 0.89 (the 240 s window ends before the L10 finale).
  `qualityBudgets.low.simMs` is 6 ms: L4 and L8 LOW p95 on this desktop already sit at 5.9 / 8.2 ms, so a phone at the
  LOW budget is at risk (measure on a device profile; no gameplay difference was reintroduced).

## 7. Store removed (lane S3, 2026-12-01)

- Views read `GameView`'s quality: `CivilianCrowd`/`NpcView` take it in the constructor (pose-row capacity, corpse LOD,
  skin texture size and shadow casting follow the crowd's own `setQuality`); `LevelViewHost.quality()` feeds
  `LevelTenEndingView` (cure-glow and burst counts).
- Deleted: `SpawnDirector.tier`/`setTier`, `ChunkResidency.tier`/`setQuality`, `ChunkSnapshot.tier`, the Outbreak and
  grove-install `tier` options, `Npcs.configure`'s tier argument, `ScenarioDefinition.npcs.tier`, the `warmup` tier
  argument (`warmL4Alarm`), `testApi` `civilians.quality`, the bot loaders' tier argument (`loadL2..loadL6`) and every
  fixture `setTier`. `Npcs.setQuality` became `resetAmbient()` (the ambient-target refresh it always did);
  `Game.applyQuality`, `GameUI` and the sim-runner `quality` hook still call it and `chunks.update()`, so a quality
  change does to the sim exactly what it did before. QA receipt labels take the quality from their caller
  (`ObserverOptions.quality`, `L4HoldCensus(world, tier)`).
- Saves: old campaign saves carry `chunks.state.tier`; `ChunkResidency.load` no longer reads it, so no migration is
  needed (the extra key is ignored). New snapshots lack the key.
- `tests/shared/tier-accessor.test.ts` asserts no sim tier field or write exists anywhere in src/tools/tests.
- Kept: `selectTerrainChunks`' tier parameter (TerrainView prefetch; the sim passes 'high') and the authored
  `cure.threatDepth[].resident` `{ high, low }` pairs (L10 reads `.high`).
- Render-only drift: the perf fixtures `perf-horde-100`/`perf-horde-200`/`perf-l1-foliage-200` used to force the stored
  tier, which only the crowd view still read; their crowd now renders on the page's quality.
- Open: whether a render-quality change should still call `npcs.resetAmbient()` and `chunks.update()` (sim effect of
  a UI setting; removing it is a behaviour change, own decision).
