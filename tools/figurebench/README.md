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
