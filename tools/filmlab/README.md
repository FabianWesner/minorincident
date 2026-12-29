# Film lab

A standalone page (three.js r186, WebGPU with TSL, also on the WebGL2 fallback) that shows a figure with film-like materials and light, and scripts that photograph it.

    npx tsx tools/filmlab/shots.mts FIGURE.glb OUTDIR      # all standard pictures + OUTDIR/<name>-sheet.jpg, some seconds
      --rig studio,day,night   --only face,eyes   --pose bind|relax|<clip>@0.4   --morph smile:1,blinkL:0.5
      --backend webgl   --look film|game|crowd   --albedo colour.webp   --scale 0.5
    npx tsx tools/filmlab/serve.ts [4410]                  # prints the address of the interactive page (?figure=/file/ABSOLUTE.glb)

One GPU browser at a time on this Mac, first come, first served (gpu.ts). `browser()` in serve.ts waits for its turn and gives the GPU back when the browser closes, so every script does. A waiting script says who holds the GPU and since when.

    npx tsx tools/filmlab/gpu.ts                           # who holds it, who waits
    GPU=short npx tsx ...   GPU=long npx tsx ...           # a job under two minutes goes before others, a long sweep after them; ten minutes of waiting lift a job by one rank
    GPU_NAME="hair pictures" npx tsx ...                   # the name the others read
    npx tsx tools/filmlab/gpu.ts run blender -b ...        # any other program that needs the GPU
    node --import tsx tools/filmlab/gpu-check.mts          # tries the queue without a browser, about a minute

A script that was killed loses the GPU after two seconds. Never make or remove `mi-pixar/gpu.lock` by hand: scripts with older code know only that folder, it keeps them out.

Cameras: `front34 front side back portrait face eyes hands feet gameclose game`. The last two are cut from a 1920x1080 screen of the game (zoom 1.5 and 1), so a pixel is a game pixel.

What the lab reads from a GLB (metres, Y up, facing +Z, material names by class):
- Class from the material name: `skin hair cloth denim leather rubber metal teeth eye cornea emissive`, any suffix after `_`. Unknown names become cloth.
- baseColor, normal (OpenGL +Y), ORM; COLOR_0 multiplies the colour. Every map may be missing.
- Eyes: the shader paints iris, cornea and highlights itself from a plain ball, one mesh per eye or both in one (left at +X). A `cornea` mesh is hidden when there is an `eye`. Set in the material's extras (Blender custom properties): `irisColor` ("#7a4a22"), `iris` (iris radius / ball radius, 0.5), `pupil` (0.42 of the iris). `glow` lights the iris from inside; `highlight: "round"` gives the painter's soft round light instead of the lamps' window shape (`--eyes round` tries it on any figure). The shadow of the upper lid is measured from the skin on the ball.
- Glow follows the rig's `ember`: weak by day, strong by night, more with distance, and by night it falls on the lids.
- Cloth: `weaves` in the material's extras (or `--weaves`) lays threads over the baked maps: `"terry:#6a3f8a,twill:#7a7a3a,jersey"` = weave by painted colour, a bare name covers the rest. Weaves: jersey, denim, twill, terry, canvas. Coarse knitting is its own thing: `knit` in the material's extras, the width of a stitch in metres. They fade before they flicker. Off by default.
- Roughness without an ORM picture: the material's own value counts when it is below 1. Skin only gets an oily highlight below 0.45.
- Hair: the direction of a lock is measured from the shape (smallest curvature); a vertex attribute `_FLOW` (vec3, geometry space) overrides it.
- Skin next to an eyeball becomes the wet lid line by itself.

Motion (experiment 4), the game's own movement on a new figure:

    npx tsx tools/filmlab/motion/record.ts [clip]                 # plays today's courier with the game's code in node: idle walk run bat pistol hurt fall -> mi-pixar/lab/motion/*.json
    npx tsx tools/filmlab/motion/check.ts [FIGURE.glb]            # retarget without a browser: slide, sink and grip numbers, finished motions as JSON
    npx tsx tools/filmlab/motion.mts FIGURE.glb OUTDIR            # strip of eight moments and a looping webm per clip
      --clip walk,run  --rig day  --no video  --at 0.1,0.3  --azimuth 1.1  --tall 0.6 --centre 0,0.9,0.2  --tag -hands
      --cut armL,head  --part 1                                   # limb off as in the game (also in shots.mts); --part 1 shows what flies off

The figure needs the game's joint names, no rest rotations, feet at y 0. The bars on the floor pass with the game's speed: a sliding foot shows.
`cut.ts` reports every open rim (`closed`, width, raggedness) in the figure's report.

Experiments:

    npx tsx tools/filmlab/exp1.mts [courier civilian bathrobe alpha]   # today's figures, game look against film look -> mi-pixar/shots/exp1-<figure>.jpg
    npx tsx tools/filmlab/cost.mts [40] [FIGURE.glb]                   # ms per frame at 1920x1080, three rounds -> mi-pixar/lab/cost.json and pictures
    npx tsx tools/filmlab/cost.mts 40 NEAR.glb LOD1.glb                # the same with a stand-in crowd, and memory per figure
    npx tsx tools/filmlab/swatch.mts [flat|studio|day] [webgpu|webgl]  # colour check: what comes back for eight known colours
    npx tsx tools/filmlab/console.mts "figure=/file/X.glb&backend=webgl"  # everything the page says

A held morph needs a trick in three r186, see `paint` in main.ts; the game will need it too.
A shader error ends `shots.mts` with exit code 1. In the cost test compare the rounds and the `best` column: another program on the GPU doubles times.
