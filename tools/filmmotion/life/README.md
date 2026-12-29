# Life: hair, cloth, flesh, faces

On top of the moving bodies of `tools/filmmotion`. Plain arrays, fixed tick, seeded; three.js only in `show.ts`.

    const shown = new Shown(model, bones, figure, who)   // model: filmlab figure, bones: skeleton.bones
    figure.tick(dt); shown.tick(dt)                      // right after the body, before its joints are copied
    shown.show(t)                                        // each picture, 0 to 1 between the two last ticks
    shown.express('happy', 1, 2)                         // name, strength 0 to 1.5, seconds (Infinity keeps it); express() lets go

Names: happy curious determined angry effort pain scared surprised sad relieved roar tired.
Blinks, glances, head follow, breath and small moods run by themselves (`life.face.moods = 0` switches the moods off).
Strikes, blows, falls, fear and relief come from the figure (`act`, `feel`, `intent.scared`); it looks at `intent.look`;
`life.threat` (0 to 1) says how dangerous that is, else the distance does.
`posture.ts` puts every feeling into back, shoulders, arms and fists as well; `life.ache` is pain that stays after a blow or a lost limb.
Pupils follow fright where the eye's material has `userData.pupilSize`.
`life.level`: 0 near, 1 mid (long parts without bodies, face at a quarter of the rate), 2 far (nothing).

## Joints

`rig.ts [figure] [IN OUT]` adds joints and weights to a GLB and writes what hangs where into the scene's extras (`life`).
A figure without them still has a face, breath and fingers; its hair and cloth stay stiff. Joints rather than a vertex attribute:
the cloth has to stay out of the legs and lie on the ground, shadows and cut limbs work as they are, and the shader stays untouched.
Where the groom system wrote `_SWAY`, its reach is used for the weights. The head is measured: places on it grow and shrink with it.

Face shapes beyond the eleven of `face.ts`, used where a model has them: `blinkMidL/R` (lids go round the eye, 4w(1-w)) and
`slack` (the dead). The strengths in `personas` were set on the first faces: a new face needs a look at `life-faces`.

`parts.ts` what hangs, `tune.ts` how it swings (no new export needed), `face.ts` personas and expressions.

## Look and check

Time in a scene is tick times `dt`, never a sum of steps: rounding made scenes miss a cut or a crawl.

    node --import tsx tools/filmmotion/life/film.mts life-faces heroine --n 12 --columns 6 --view both --az 0.35
    node --import tsx tools/filmmotion/life/film.mts life-run-stop --video
    node --expose-gc --import tsx tools/filmmotion/life/test.ts [cost]
    node --import tsx tools/filmmotion/life/film.mts life-faces zombie --view face --tag -new --model FILE.glb
    node --import tsx tools/filmmotion/life/shapes.mts FILE.glb OUT.jpg browDown:1 browDown:2,sneer:1
    node --import tsx tools/filmmotion/life/live.mts heroine      # the running page, nothing stepped by hand

## Shapes only the infected have
A model with `press`, `bare` and `frown` gets the table `infected` in `face.ts`: angry shows teeth under low brows, prey in sight turns the sorrow of the dead face into hunger, a bite is fury instead of fright. `Shown` sets `face.rich` when it finds them; older models keep the plain table. Limits: `closed + press + bare + frown` at most 1, no wide jaw while they are up, sneer at most 1.

## Cloth that goes all round

`skirt.ts` moves every chain set whose names differ only in their number (robe1..8, vest1..8): skirts, robes, coats, long shirts.
It needs at least two columns of equal length with `follow` weights; four levels (belt, two between, hem) are good for knee length and longer.
The net has weight and drag, keeps its length, is hinged at the belt (it cannot fold up over it or slide round the body) and is
held against the legs at nine places per cell, always to its own outer side; fast legs are done in two halves of a tick.

- `node --import tsx tools/filmmotion/life/cloth.ts zombie [scenes|all] [FILE.glb]`: cm2 of cloth inside the legs on the drawn triangles, also
  half way between two ticks; seconds in which a part of the hem is up (`bare`: normal over a raised thigh when running). Cloth pressed between a lying leg and the ground is not counted.
- `node --import tsx tools/filmmotion/life/draw.ts zombie run 1 1.6 OUT.ppm`: quick pictures of cloth and legs, without a browser. TOP=1 looks from above.

## Cords

`rig.ts` gives every point of a cord its bed: the cloth under it, what carries that and its way out (`over` in the file). A cord stays above it, also when a breath
lifts it; on cloth that faces up its weight holds it where it was sculpted (`cling` in tune.ts), and on a body that curls up it gathers there. A figure built
before that gets the beds without a new build: `rig.ts --beds IN.glb OUT.glb`. Without beds a cord only knows the round posts and can sink into the cloth.

## Tails

A tail that rises from its band and then falls needs its own middle line: `path` in `parts.ts`, root to tip. Its hair then follows that chain and the
head alone; whatever weights the file brings for it are dropped (a new hairstyle knows nothing of old tail joints: the simulated chain fell, the drawn
hair stood in the air). `rests` in `tune.ts` is how high the middle of the tail lies over the ground: about its drawn radius, or it sinks in.
Check, on the drawn hair: `node --import tsx tools/filmmotion/life/tail.ts [who file.glb]`. Run it after every new hair or motion for the falls.

## A new figure

`rig.ts IN.glb OUT.glb` reads what the file says about itself (scene extras `figure`, SCHEMA.md). The sheet names the persona (tune.ts `persona`): bright,
nervous, ill (whoever was healthy once: one lame lid), drowsy, sour, firm, curious, warm; plus `undead` and `heavy`. `record.ts write` keeps how every scene moves, `record.ts` alone compares. A trunk that is thick for its height gets a `belly` that swings (and `flankL`, `flankR`, `lap` around its thickest place: when the trunk lies they sink by `sag`, so the top flattens; each has two carriers, hip and torso, so nothing changes when he stands)
after the body by itself (rig.ts prints the measure). Breath follows `gait.winded` and the habit `pant`.
