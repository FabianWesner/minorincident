# Figure workbench

`build.ts` packs every figure with the game's own animation code into `dist/`, `check.ts` opens each of them once, `strip.ts`
draws a clip as a row of pictures (`<key>@lod2` for the distant model), `sync.ts` lists what the hosted copy still needs.

The pose passes and their order live only in `src/render/characters/fitFigure.ts`, which the game, its bake worker, the production
build and `surface.ts` here all call. Add or reorder a pass there and the game and the workbench both have it.

## motionCheck.ts: does a movement get worse?

    npx tsx tools/figurebench/build.ts --ui      # after a change to the animation code; without --ui after new meshes
    npx tsx tools/figurebench/motionCheck.ts     # all figures, about a minute, one headless page of the shared browser pool
    npx tsx tools/figurebench/motionCheck.ts --clips '^(crawl|cut)' inf.nurse inf.skater

It plays every clip at 60 Hz, moved over the road the way the game moves it, and measures in centimetres: `sunk` (deepest point
under the road), `float` (trunk of a lying body, or the lowest point of a moving one, over the road), `step` (largest jump of a
joint in one frame) and `slide` (furthest way of a planted foot or hand). The falls are measured on the coarsest detail level too.
It exits with 1 when a value is worse than `motionBaseline.json`; values under the good limits in the script are never reported.

A lower number is not proof of a better movement, so look at it with `strip.ts` as well. If a worse number is right (a hand that
now touches the road can slide on it), run again with `--update` and say why in the commit. `--out a.json` keeps all numbers, to
prove that a refactoring changes none.

## The detail levels lie alike

A coarser level plays the poses of the nearest one (`nearPoses` in `src/render/characters/fitFigure.ts`). `npx tsx tools/figurebench/lodPose.ts`
compares the joints of all levels of all figures and fails above 3 cm at rest and 8 cm in motion; `tests/shared/render/lod-pose.test.ts` guards
five figures. The "lod2" rows of `motionBaseline.json` were measured anew for these poses. A lod2 row may be measured anew only while the figure
sinks or floats at most 5 cm at rest and 8 cm in motion and slides at most 5 cm further than the nearest level. These rows are beyond that. Each
was compared with the nearest level from the game camera at the size at which lod2 is drawn: the same pose, no gap to be seen.
Only a new coarse mesh solves them; moving more of the present vertices tears sleeves, hems and hands. Centimetres:

| Figure | Clip | Measure | Nearest | lod2 | Reason |
| --- | --- | --- | --- | --- | --- |
| amb.elephant | infection-rise | float (moving) | 5.3 | 8.7 | seat, knees or feet that touch the road are missing on the reduced mesh |
| amb.flamingo | infection-rise | float (moving) | 5.0 | 8.6 | seat, knees or feet that touch the road are missing on the reduced mesh |
| amb.gorilla | death-side | float (at rest) | 10.7 | 8.4 | the nearest level lies as high |
| amb.monkey | death-side | float (at rest) | 6.3 | 10.6 | the reduced trunk has no vertex at the lowest place |
| inf.alpha-suit | get-up | sunk (moving) | 0.0 | 9.8 | one corner of the few-triangle trunk dips in while the body turns over |
| inf.alpha-suit | death-side | float (at rest) | 0.3 | 6.7 | the reduced trunk has no vertex at the lowest place |
| inf.bathrobe-neighbor | infection-rise | float (moving) | 1.0 | 10.6 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.bbq-dad | infection-rise | float (moving) | 3.8 | 10.3 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.brute | infection-rise | float (moving) | 5.1 | 8.2 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.butcher | infection-rise | float (moving) | 4.9 | 18.1 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.cashier | knockdown | slide (moving) | 52.7 | 62.3 | a sole of a few triangles touches the road a few frames longer in mid-fall |
| inf.cashier | death-side | slide (moving) | 38.6 | 53.8 | a sole of a few triangles touches the road a few frames longer in mid-fall |
| inf.cashier | death-crumple | slide (moving) | 38.8 | 45.2 | a sole of a few triangles touches the road a few frames longer in mid-fall |
| inf.common-worker | infection-collapse | slide (moving) | 59.6 | 66.1 | a sole of a few triangles touches the road a few frames longer in mid-fall |
| inf.crawler | infection-collapse | float (at rest) | 2.5 | 6.4 | the reduced trunk has no vertex at the lowest place |
| inf.dog | death-back | float (at rest) | 4.1 | 10.8 | the reduced trunk has no vertex at the lowest place |
| inf.dog-k9 | death-back | float (at rest) | 4.1 | 10.8 | the reduced trunk has no vertex at the lowest place |
| inf.dog.black | death-back | float (at rest) | 4.1 | 10.8 | the reduced trunk has no vertex at the lowest place |
| inf.dog.cream | death-back | float (at rest) | 4.1 | 10.8 | the reduced trunk has no vertex at the lowest place |
| inf.elephant | get-up | float (moving) | 2.5 | 17.0 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.elephant | infection-rise | float (moving) | 4.4 | 20.1 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.flamingo | get-up | float (moving) | 2.0 | 10.1 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.jogger | flung | float (at rest) | 1.5 | 5.1 | the reduced trunk has no vertex at the lowest place |
| inf.jogger | infection-collapse | float (at rest) | 1.5 | 5.1 | the reduced trunk has no vertex at the lowest place |
| inf.lion | death-crumple | float (at rest) | 17.3 | 17.7 | the nearest level lies as high |
| inf.lion | infection-collapse | float (at rest) | 17.3 | 20.1 | the reduced trunk has no vertex at the lowest place |
| inf.lion | infection-rise | float (moving) | 2.4 | 16.0 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.lioness | knockdown | float (at rest) | 22.3 | 22.3 | the nearest level lies as high |
| inf.mega-alpha | get-up | float (moving) | 4.7 | 13.0 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.mega-alpha | death-crumple | sunk (moving) | 0.8 | 9.2 | one corner of the few-triangle trunk dips in while the body turns over |
| inf.mega-alpha-ashen | get-up | float (moving) | 4.6 | 13.0 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.mega-alpha-ashen | death-crumple | sunk (moving) | 0.8 | 9.0 | one corner of the few-triangle trunk dips in while the body turns over |
| inf.mega-alpha-ashen | death-crumple | slide (moving) | 78.0 | 123.5 | a sole of a few triangles touches the road a few frames longer in mid-fall |
| inf.mega-alpha-ember | get-up | float (moving) | 4.1 | 11.5 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.mega-alpha-ember | death-crumple | sunk (moving) | 0.7 | 8.9 | one corner of the few-triangle trunk dips in while the body turns over |
| inf.mega-alpha-ember | death-crumple | slide (moving) | 77.3 | 122.8 | a sole of a few triangles touches the road a few frames longer in mid-fall |
| inf.monkey | death-side | float (at rest) | 6.0 | 10.4 | the reduced trunk has no vertex at the lowest place |
| inf.zebra | get-up | float (moving) | 4.7 | 10.6 | seat, knees or feet that touch the road are missing on the reduced mesh |
| inf.zebra | infection-rise | float (moving) | 3.1 | 10.1 | seat, knees or feet that touch the road are missing on the reduced mesh |
| npc.lab-guard | infection-rise | float (moving) | 4.1 | 9.0 | seat, knees or feet that touch the road are missing on the reduced mesh |
