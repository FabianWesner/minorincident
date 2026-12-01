# Review round 2 (Opus, read-only, main 4fe25f01, 2026-12-01)

Verdict: 13 major findings outside the planned wave 3/4 work. Round 1: M1, M3 (sim), M4, M6, M8 fixed; M2/M3 fixed in sim
but reappeared on the view side; M5 partly (content/assets/Game.ts outside lint); M7 fixed in sim with bug B1.

| # | Finding | Lane |
|---|---|---|
| N1 | src/Game.ts is a level orchestrator outside the lint (imports L4/L5/L7/L8/L9 internals, ~20 `id === 'LN'` branches, 3 fade mechanisms, L7 hand-over, L9 input, checkpoint saves duplicating LevelCampaign.liveSave, L4 warm-up/L8 prefetch) | Y composition root |
| N2 | content ↔ levels cycle (compositions import level photo spots, D-CURE/D-CROSSING import level data); assets/prefetchAssets branches on levels | Y |
| N3 | L10 story-state names ('cure-released', 'cure-installed', 'cure-carried', 'arena-equipped', 'gate-spent', 'mega-reveal-active', 'cure-disperse-ready') steer shared sim/render/audio (~25 sites); second home progression.infectionCleared | Z world-state flags |
| N4 | MegaPursuit (1187 lines) is L10-only in shared AI and reads L10 state names | Z (+ B for steering) |
| N5 | Level render code in shared render (levelFrame cure/metro, DistrictView cure/metro/zoo, CureVignetteDecals, FairhavenDressing, l7LakeWall, zooExitGate, CureDust, Lighting cure, DistrictBuild district branches, Blasts cureAmbient, GameView metroShutter) | I3 |
| N6 | LevelPresentation (89 members, 75 single-implementer, feature-named) + LevelViewConfig (138 fields) = view-side hook soup; three lookups beside world.level; view config lives in src/sim | I3 |
| N7 | Music has four homes (data/musicBeats storyMusic branches on levels + state bags, StreamedMusic level tables, AudioService, presentation/audio config); src/data lint only catches prefixed ids | X2 |
| N8 | Civilian panic layer named after L1 (CivilianState.l1, 66 reads; l1Pedestrians, l1SpeedTier/l1TierSpeed/l1ReactionS; Search.ts L1Mode) | U2 rename |
| N9 | Lint-invisible level identity: 'D-*' district branches in sim (Population, Companion), 'farm-header-', SimPhase l7/l10 names, data/alphaTypes levelMix, MissionDef.l1…l9 booleans, L1Seams, timeOfDay L1–L6 keys | X2 |
| N10 | Archetype/weapon behaviour as id switches (244 in src/sim; damage numbers in code) instead of InfectedDef/ActionDef data | archetype data (after wave 3) |
| N11 | God functions/files: 201 functions >100 lines; CrowdView 857/574, buildDistrict 591, CivilianCrowd 567, L10 Encounters 513, AudioEventMapper 489, SolidRegistry 395, Damage 380, Population 348; files GameView 2454, CrowdView 2276, LevelFourWar 2960, Vfx 2031 … | split |
| N12 | ~70 unreferenced one-off tools/qa scripts; two sim observers (accept, threat) | A2 tooling |
| B1 | Render gait read `infected.l1?.tier` after the human rename (cast hid it) | fixed 461aacf3 |

Minor: duplicate level titles (GameUI, LevelTransition); dead 'defend.convoy' branch + Traffic.convoy; L1Seams bicycle/toys always
undefined; 14 value-import cycles between src/sim packages (keep world a leaf); render↔ui, sim→input Vec2, data→sim rulesOf;
staticCollision name clash; QA branches left in GameView; 54 test casts into privates; LevelRules 111 single-level fields;
per-level bots in src/debug; ticks() ×3 and isLiveInfected adoption (round-1 minors, unplanned); EntityStore.replace epoch.
Plan gap: per-level ordinary-zombie senses in LevelRules (L5 hearingM 6, L7 shotHearingM 35, L10 pounceRangeM 8,
L4 contactBiteOnMove) vs PO 11-09 "zombies same everywhere" → decide at the wave-3 re-baseline.
