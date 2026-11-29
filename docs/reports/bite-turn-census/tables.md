
### L1 bot high (seed 1, 115 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:firefighter | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| civilian | 0 | 15 | 31 | 0 | 0 | 0 | 0 | 5 | 8 | 1 | 0 |

### L1 bot low (seed 1, 115 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:firefighter | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| civilian | 0 | 1 | 29 | 0 | 0 | 0 | 0 | 5 | 17 | 1 | 0 |

### L1 passive high (seed 1, 115 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:firefighter | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| civilian | 0 | 15 | 31 | 0 | 0 | 0 | 0 | 5 | 8 | 1 | 0 |

### L1 passive low (seed 1, 115 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:firefighter | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| civilian | 0 | 1 | 29 | 0 | 0 | 0 | 0 | 5 | 17 | 1 | 0 |

### L2 bot high (seed 1, 148 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:firefighter | 0 | 2 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| ally:officer | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 |
| child | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |
| civilian | 7 | 1 | 38 | 4 | 0 | 0 | 0 | 5 | 5 | 0 | 0 |

Failed conversions (ai.spawn threw inside Outbreak.rise, victim killed): t=75s Infected concurrency cap reached at -39,-36 (count 60/cap 60); t=76s Infected concurrency cap reached at -55,-36 (count 60/cap 60); t=76s Infected concurrency cap reached at -54,-37 (count 60/cap 60); t=76s Infected concurrency cap reached at -61,-32 (count 60/cap 60)

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 154 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 76 | -61,-32 | bite by infected.runner |
| 155 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 75 | -39,-36 | bite by infected.runner |
| 167 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 76 | -55,-36 | bite by infected.runner |
| 169 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 76 | -54,-37 | bite by infected.runner |

### L2 bot low (seed 1, 166 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:firefighter | 0 | 1 | 3 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| ally:officer | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 |
| child | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |
| civilian | 7 | 0 | 31 | 3 | 0 | 0 | 0 | 6 | 3 | 0 | 0 |

Failed conversions (ai.spawn threw inside Outbreak.rise, victim killed): t=74s Infected concurrency cap reached at -49,-36 (count 30/cap 30); t=75s Infected concurrency cap reached at -47,-34 (count 30/cap 30); t=76s Infected concurrency cap reached at -40,-36 (count 30/cap 30); t=76s Infected concurrency cap reached at -56,-35 (count 30/cap 30); t=76s Infected concurrency cap reached at -42,-37 (count 30/cap 30)

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 121 | ally:firefighter | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 74 | -49,-36 | bite by infected.runner |
| 126 | ally:firefighter | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 75 | -47,-34 | bite by infected.runner |
| 153 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 76 | -40,-36 | bite by infected.runner |
| 158 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 76 | -42,-37 | bite by infected.runner |
| 161 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 76 | -56,-35 | bite by infected.runner |

### L2 passive high (seed 1, 272 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:firefighter | 0 | 1 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| ally:officer | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 |
| child | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |
| civilian | 7 | 2 | 36 | 9 | 0 | 0 | 0 | 5 | 1 | 0 | 0 |

Failed conversions (ai.spawn threw inside Outbreak.rise, victim killed): t=75s Infected concurrency cap reached at -48,-35 (count 60/cap 60); t=75s Infected concurrency cap reached at -39,-36 (count 60/cap 60); t=75s Infected concurrency cap reached at -55,-35 (count 60/cap 60); t=76s Infected concurrency cap reached at -60,-32 (count 60/cap 60); t=76s Infected concurrency cap reached at -52,-33 (count 60/cap 60); t=76s Infected concurrency cap reached at -36,-36 (count 60/cap 60); t=77s Infected concurrency cap reached at -38,-36 (count 60/cap 60); t=77s Infected concurrency cap reached at -54,-38 (count 60/cap 60); t=77s Infected concurrency cap reached at -39,-35 (count 60/cap 60)

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 151 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 75 | -48,-35 | bite by infected.runner |
| 153 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 75 | -39,-36 | bite by infected.runner |
| 154 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 76 | -60,-32 | bite by infected.runner |
| 155 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 76 | -36,-36 | bite by infected.runner |
| 156 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 77 | -38,-36 | bite by infected.runner |
| 158 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 77 | -39,-35 | bite by infected.runner |
| 163 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 76 | -52,-33 | bite by infected.runner |
| 167 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 75 | -55,-35 | bite by infected.runner |
| 169 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 77 | -54,-38 | bite by infected.runner |

### L2 passive low (seed 1, 171 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:firefighter | 0 | 2 | 3 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| ally:officer | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 |
| child | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |
| civilian | 7 | 1 | 26 | 2 | 0 | 0 | 0 | 10 | 4 | 0 | 0 |

Failed conversions (ai.spawn threw inside Outbreak.rise, victim killed): t=75s Infected concurrency cap reached at -49,-38 (count 30/cap 30); t=75s Infected concurrency cap reached at -39,-36 (count 30/cap 30); t=76s Infected concurrency cap reached at -58,-33 (count 30/cap 30)

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 124 | ally:firefighter | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 75 | -49,-38 | bite by infected.runner |
| 153 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 75 | -39,-36 | bite by infected.runner |
| 161 | civilian | killed-while-turning | no damage attempt; finished via Outbreak.kill (Outbreak.ts:661:50) < Outbreak.rise (Outbreak.ts:712:38) < Outbreak.transform (Outbreak.ts:700:36) | 76 | -58,-33 | bite by infected.runner |

### L3 bot high (seed 1, 238 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:officer | 0 | 5 | 0 | 0 | 1 | 2 | 1 | 0 | 1 | 0 | 0 |
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 |
| civilian | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 30 | ally:officer | died-no-turn | melee infected.runner from #863 (gone) | 195 | 107,-26 | atk:alpha by infected.alpha |

### L3 bot low (seed 1, 187 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:officer | 0 | 4 | 0 | 0 | 1 | 2 | 1 | 0 | 2 | 0 | 0 |
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 |
| civilian | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 30 | ally:officer | died-no-turn | infected-hit atk:lunge | 156 | 129,-4 | atk:lunge by infected.sprinter |

### L3 passive high (seed 1, 600 s sim of cap 600, tick-budget)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:officer | 0 | 9 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 |
| civilian | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 30 | ally:officer | died-no-turn | melee infected.runner from #165 (gone) | 60 | -144,0 | atk:lunge by infected.runner |

### L3 passive low (seed 1, 600 s sim of cap 600, tick-budget)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:officer | 0 | 9 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 |
| civilian | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 30 | ally:officer | died-no-turn | infected-hit atk:lunge | 55 | -139,5 | atk:lunge by infected.runner |

### L4 bot high (seed 1, 306 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 19 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| civilian | 0 | 9 | 19 | 0 | 0 | 0 | 15 | 0 | 21 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 117 | ally:soldier | died-no-turn | melee alpha.charge from #379 (gone) | 230 | 2,26 | atk:alpha.charge by infected.alpha |

### L4 bot low (seed 1, 343 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| civilian | 0 | 6 | 8 | 0 | 0 | 1 | 7 | 0 | 10 | 0 | 0 |

### L4 passive high (seed 1, 311 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 18 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 |
| civilian | 0 | 9 | 19 | 0 | 0 | 0 | 13 | 0 | 23 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 101 | ally:soldier | died-no-turn | melee infected.alpha from #348 (gone) | 85 | -23,-14 | atk:alpha by infected.alpha |
| 118 | ally:soldier | died-no-turn | melee infected.alpha from #390 (gone) | 247 | -3,-36 | atk:alpha by infected.alpha |

### L4 passive low (seed 1, 307 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 4 | 0 | 6 | 0 | 0 | 0 | 0 | 0 | 0 |
| civilian | 0 | 1 | 12 | 0 | 0 | 0 | 7 | 0 | 12 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 68 | ally:soldier | died-no-turn | melee infected.alpha from #366 (gone) | 199 | -14,-15 | atk:alpha by infected.alpha |
| 69 | ally:soldier | died-no-turn | melee infected.alpha from #366 (gone) | 223 | -14,-15 | atk:alpha by infected.alpha |
| 70 | ally:soldier | died-no-turn | melee infected.alpha from #357 (gone) | 174 | -17,4 | atk:alpha by infected.alpha |
| 71 | ally:soldier | died-no-turn | melee infected.alpha from #334 (gone) | 171 | -16,7 | atk:alpha by infected.alpha |
| 72 | ally:soldier | died-no-turn | melee infected.alpha from #366 (gone) | 229 | -15,-15 | atk:alpha by infected.alpha |
| 73 | ally:soldier | died-no-turn | melee infected.alpha from #334 (gone) | 166 | -16,13 | atk:alpha by infected.alpha |

### L5 bot high (seed 1, 238 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| civilian | 37 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 24 | 0 | 1 |
| survivor | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 |

### L5 bot low (seed 1, 214 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| civilian | 37 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 24 | 0 | 0 |
| survivor | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 |

### L5 passive high (seed 1, 600 s sim of cap 600, tick-budget)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| civilian | 37 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 25 | 0 | 0 |
| survivor | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 |

### L5 passive low (seed 1, 600 s sim of cap 600, tick-budget)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| civilian | 37 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 25 | 0 | 0 |
| survivor | 0 | 0 | 3 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |

### L6 bot high (seed 1, 203 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| survivor | 0 | 6 | 0 | 0 | 0 | 0 | 6 | 0 | 17 | 0 | 1 |

### L6 bot low (seed 1, 203 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| survivor | 0 | 6 | 0 | 0 | 0 | 0 | 6 | 0 | 17 | 0 | 1 |

### L6 passive high (seed 1, 181 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| survivor | 0 | 24 | 4 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 1 |

### L6 passive low (seed 1, 181 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| survivor | 0 | 24 | 4 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 1 |

### L7 bot high (seed 1, 148 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 2 | 0 | 0 | 3 | 4 | 6 | 0 | 1 | 0 | 0 |
| survivor | 0 | 0 | 0 | 0 | 0 | 12 | 8 | 0 | 4 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 109 | ally:soldier | died-no-turn | melee infected.alpha from #77 (gone) | 7 | 272,14 | atk:alpha by infected.alpha |
| 115 | ally:soldier | died-no-turn | melee infected.alpha from #597 (gone) | 82 | -62,52 | atk:alpha by infected.alpha |
| 121 | ally:soldier | died-no-turn | melee infected.alpha from #853 (gone) | 145 | -25,52 | atk:alpha by infected.alpha |

### L7 bot low (seed 1, 244 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 2 | 0 | 0 | 5 | 3 | 2 | 0 | 0 | 0 | 0 |
| survivor | 0 | 0 | 0 | 0 | 0 | 10 | 12 | 0 | 2 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 109 | ally:soldier | died-no-turn | explosive weapon.rocket-launcher from #1 (player) | 7 | 272,14 | atk:alpha by infected.alpha |
| 114 | ally:soldier | died-no-turn | melee infected.alpha from #379 (gone) | 94 | -66,41 | atk:alpha by infected.alpha |
| 115 | ally:soldier | died-no-turn | melee infected.alpha from #379 (gone) | 87 | -61,52 | atk:alpha by infected.alpha |
| 116 | ally:soldier | died-no-turn | melee infected.alpha from #378 (gone) | 85 | -56,43 | atk:alpha by infected.alpha |
| 117 | ally:soldier | died-no-turn | melee infected.alpha from #378 (gone) | 96 | -59,52 | atk:alpha by infected.alpha |

### L7 passive high (seed 1, 124 s sim of cap 600, mission-failed)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 2 | 6 | 0 | 2 | 2 | 4 | 0 | 0 | 0 | 0 |
| survivor | 0 | 3 | 6 | 0 | 0 | 10 | 4 | 0 | 1 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 112 | ally:soldier | died-no-turn | melee infected.alpha from #264 (gone) | 44 | 118,16 | atk:alpha by infected.alpha |
| 117 | ally:soldier | died-no-turn | melee infected.alpha from #343 (gone) | 110 | -53,54 | atk:alpha by infected.alpha |

### L7 passive low (seed 1, 105 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 4 | 5 | 0 | 2 | 1 | 0 | 0 | 0 | 0 | 0 |
| survivor | 0 | 0 | 3 | 0 | 0 | 15 | 6 | 0 | 0 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 110 | ally:soldier | died-no-turn | melee infected.alpha from #124 (gone) | 36 | 179,17 | atk:alpha by infected.alpha |
| 113 | ally:soldier | died-no-turn | melee infected.alpha from #265 (gone) | 86 | -38,44 | atk:alpha by infected.alpha |

### L8 bot high (seed 1, 374 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 0 | 6 | 0 | 0 |
| child | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |
| civilian | 1 | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 15 | 0 | 0 |
| survivor | 0 | 2 | 0 | 0 | 0 | 0 | 1 | 0 | 9 | 0 | 0 |
| zoo:elephant | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:flamingo | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:gorilla | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:lion | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:lioness | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:monkey | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:zebra | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 422 | ally:soldier | died-no-turn | no damage attempt; finished via direct state/health write | 311 | 96,34 | none (never attacked by infected) |

### L8 bot low (seed 1, 377 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 0 | 6 | 0 | 0 |
| child | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |
| civilian | 1 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 |
| survivor | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 |
| zoo:elephant | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:flamingo | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:gorilla | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:lion | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:lioness | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:monkey | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:zebra | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

Non-turning deaths:

| id | role | outcome | cause | tick (s) | pos | last attack |
|--:|---|---|---|--:|---|---|
| 422 | ally:soldier | died-no-turn | no damage attempt; finished via direct state/health write | 307 | 96,34 | none (never attacked by infected) |

### L8 passive high (seed 1, 600 s sim of cap 600, tick-budget)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 3 | 0 | 1 |
| child | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |
| civilian | 1 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 |
| survivor | 0 | 8 | 0 | 0 | 0 | 0 | 3 | 0 | 1 | 0 | 0 |
| zoo:elephant | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:flamingo | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:gorilla | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:lion | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:lioness | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:monkey | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:zebra | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

### L8 passive low (seed 1, 600 s sim of cap 600, tick-budget)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 3 | 0 | 2 |
| child | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |
| civilian | 1 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 |
| survivor | 0 | 10 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 |
| zoo:elephant | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:flamingo | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:gorilla | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:lion | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:lioness | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:monkey | 0 | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| zoo:zebra | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

### L9 bot high (seed 1, 184 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 |
| survivor | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 |

### L9 bot low (seed 1, 185 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 |
| survivor | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 |

### L9 passive high (seed 1, 186 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 |
| survivor | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 |

### L9 passive low (seed 1, 186 s sim of cap 600, complete)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 |
| survivor | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 |

### L10 bot high (seed 1, 600 s sim of cap 600, tick-budget)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |
| civilian | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 |

### L10 bot low (seed 1, 600 s sim of cap 600, tick-budget)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 | 0 | 0 |
| civilian | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 3 | 0 | 0 |

### L10 passive high (seed 1, 600 s sim of cap 600, tick-budget)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |
| civilian | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 |

### L10 passive low (seed 1, 600 s sim of cap 600, tick-budget)

| role | pre-placed-corpse | turned | killed-at-cap | killed-while-turning | died-no-turn | alive-wounded | alive-attacked | removed | alive-untouched | scripted-turns | attacked-only-while-protected |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| ally:soldier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 | 0 | 0 |
| civilian | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 3 | 0 | 0 |
