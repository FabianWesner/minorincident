# Film figure QA

Drives the built play page, writes labelled contact sheets and measurements, never changes a figure.

    node --import tsx tools/filmqa/sweep.mts --figure heroine,resident,zombie,alpha --only checks
    node --import tsx tools/filmqa/sweep.mts --figure alpha --only hits/corpse --build DIR --out DIR
    node --import tsx tools/filmqa/sweep.mts --backend webgl --tag webgl --only look/portrait
    node --import tsx tools/filmqa/session.mts --build DIR [--backend webgl]
    node tools/filmqa/findings.mjs

- Groups: look, eyes, faces, body, actions, hits, cuts, pairs, checks, perf. `--only group/sheet` takes one sheet. Each group takes the shared GPU lock once and releases it.
- `node tools/filmqa/one.mts` prints the whole sweep as short commands.
- Output: `<out>/<figure>/<group>-<sheet>.jpg`, `measures.json`, and `findings.json` (all measurements over the limits in `findings.mjs`).
- `checks` are the permanent rules: every blow x opponent x distance connects; corpses lie flat with closed eyes; the face shows from the game camera; expressions run in the page.
- Measurements do not replace looking: open the sheets at full size beside the painted target.
- `inpage.js` runs in the page (`window.qa`), `sections.js` holds the sheets, `probe.mts` runs one piece of JavaScript in the page.
- Test a frozen copy, never a folder others write to: `cp -Rc <page build> /Users/wesner/Workspace/mi-pixar/qa/roundN`, then `--build` that folder (default: `round5`).
The `contact` check compares nine parts of the opponent with their own calm movement, so a shot in the arm counts too. Expression sheets wait for the end of a blink.

Part of every round, not optional:
- `session.mts`: one visit of three minutes without a reload, every button on every figure. Portraits, bodies, pupils, memory and frame time at the start and at the end, on the same spot, in `<out>/session`. Compare the picture pairs by eye. It holds the GPU lock for up to 5 minutes.
- `chaos.mts --build DIR --visits 700 --seed 1 [--backend webgl]`: random visits, mostly quick cuts; every joint is checked at every step, and the figure must be in the picture. `--only 200062` repeats one visit.
- `live.js`: random clicks on the page's own buttons for 2.5 minutes while it runs live: `node --import tsx tools/filmqa/probe.mts "$(cat tools/filmqa/live.js)" DIR [webgl]`. The build of 16:21 fails both: use it as the control.
- `start.mts --build DIR [--backend webgl]`: real mouse clicks from the moment the buttons are there; `--calm` touches nothing and measures the stutter after opening.
- `camera.js`: the page's own camera on walks and fights at the wall: `JPG=strip.jpg node --import tsx tools/filmqa/probe.mts "$(cat tools/filmqa/camera.js)" DIR`. No jump in any single picture, the figure always visible.
- `eyes/pupils-stay`: a figure chosen eight times keeps its pupils. The other sheets start fresh or reset the figure, so they do not show what adds up over a visit.

## The kid

The kid is never killed, cut, shot or wounded, and no picture shows that. The tools keep to it by themselves for every child, never by name (`children.ts`, `qa.young`): `unharmed` in the recipe, its traits or the sheet; without it a child's body or motion in the recipe, also through `from`; and for anybody unknown a body under 1.33 m. One reason is enough and nothing unlocks. Then the sweep leaves out hits, cuts, pairs, checks and actions, any other sheet that tries stops with `NEVER ON THE KID` before it draws, an opponent cannot strike, `chaos.mts` only pushes him and lets him run. `live.js`, `start.mts` and `session.mts` click on four named adults only: do not add him there before `kid/unhurt` says 0.
- `kid.js`, `--only kid`: scared, run, hide, stumble, pushed-over (and up again). `hide` fails with `NO MOVE` as long as there is none.
- `kid/unhurt` draws nothing: 78 ways to wound him (buttons, cuts, shots in every part, blast, blows and pistol of the others, him as figure and as opponent). It must say `0 of 78 ways wound him`.

`hits/dead-face`: the face from 0.1 to 8 s after death, three falls, then from twelve sides. From about one second on brow and mouth are relaxed and the lids shut from every side.

`cuts/crawl-low`: crawling straight on, from the side at the height of the ground, without shin, leg, leg and hand. Read its numbers in `measures.json` as well, the shadow deceives: `lowerHand` = mm between the lower hand and the ground in each picture (should touch in most of them), `heldPercent` = share of the time in which a bearing hand stays where it is, `lowest` = the part that lies lowest.

## Reference and blind comparison (step 1b)

`qa/reference` is frozen: the page of 27 Dec 16:21 (94da552ae), pictures, motion numbers, scores. Never write into it. If a sheet in `sections.js` changes, both sides must be taken again with the same tool.

For a rebuilt figure, `DIR` = a build of the play page with the rebuilt model in it, `NAME` = a name that says nothing about old or new:

    node --import tsx tools/filmqa/sweep.mts --build DIR --out qa/rebuilt --figure resident --only reference
    node --import tsx tools/filmqa/motion.mts --build DIR --out qa/rebuilt/motion.json --figure resident
    node --import tsx tools/filmqa/motion.mts --compare qa/reference/motion.json qa/rebuilt/motion.json
    node --import tsx tools/filmqa/blind.mts make --name NAME --new qa/rebuilt --figure resident
    node --import tsx tools/filmqa/blind.mts decode --name NAME

`sweep.mts --figure resident-a --as resident` photographs another figure under that name. `blind.mts make --kind look` or `--kind movement` makes a set of one kind.

Between `make` and `decode` a judge fills in `qa/blind/NAME/answers.json`; `JUDGE.md` beside it tells him how. He has not made the set, has not built the figure and does not open `qa/blind-key`.

Passed (fixed before the first rebuilt figure existed): the mean score is not lower, for look and for movement; no single sheet is 5 points or more worse; no new defect the PO would stop at. Two cases per figure show the same build twice. If the judge finds differences there, or scores them far apart, his other small differences mean little either.
The camera follows the joints and the height of the figure, so a rebuilt figure of another size looks the same size in the pictures: `motion.mts --compare` prints both heights.

Reading `motion.mts --compare`: identical hashes need an identical skeleton. The Alpha of 15:45 was 1 cm taller than the one of 16:21: his walk, run and blows stayed within about 1 to 8 cm, but falls ended up to 1.4 m apart, because a fall grows every small difference. So for a rebuilt figure with other joint positions, compare walk, run and blows by numbers and judge falls by the pictures.

`crawl.js`: crawling after eleven cuts as numbers, no pictures, all four figures, flat and over the high edge of the stairs: `node --import tsx tools/filmqa/probe.mts "$(cat tools/filmqa/crawl.js)" BUILD`. play-b7: 46 to 55 cm/s on the flat with every cut; limbs up to 40 cm inside the stairs at the edge. It also tells how high face and chest are held; compare every build with the live page per figure and cut: play-b8 passed by eye although 24 of 44 runs got stuck at the edge and every face pointed at the ground.

`edge.js`: how deep limbs are inside the stairs while crawling over the high edge, four starting points per cut: `held` = deepest for at least 0.2 s, `peak` = deepest at any moment, mm. A single run says nothing (it varied by 20 cm), compare mean and worst of the four, then look at `cuts/crawl-edge`. `globalThis.whos = ['alpha']; ` in front takes one figure.
`hover.js` with `hits/lie-level`: does somebody pushed over on the platform lie on it, or hover? Same on flat ground for comparison. 28 Dec: they lie on it, only the dark shadow under the body was missing.
Compare with play-b7, but also ask of every sheet whether the PO would stop at it: a fault that is on both builds is still a fault. The missing shadow and the face between the legs at the wall were passed over that way.
A fault that depends on the exact moment (how somebody tips over at the wall, how deep a hand goes) is called new only after several moments on both versions, never from one sheet.

`crawl-head.js`: largest turn of the head per tick and per 0.1 s while a legless figure crawls; a jerk shows as a single high tick. Sheet `checks/dead-hand`: 72 deaths, counts hands that rest inside a leg. Sheet `look/tail-belly`: the ponytail after a hard fall on the belly, from behind, the front and above.

A dead figure is judged on the way down too, not only at rest: read the height of the hands every 0.1 s. Shadows on steps and walls are looked at with limbs cut off and hanging over the edge, where a spot can sit on a wall with nothing in front of it.

`deaths.js` (through `probe.mts`): highest hand at 0.7, 1.5 and 3 s after four ways of dying, ten moments each, all four figures.

`tail-whip.js`: the ponytail in 64 falls, as the head sees it. The degrees decide: above 45 in one tick is a pop (known faulty play-b13: 29 of 64, play-b7: 5 of 64). The centimetres do not separate the two, a loose tail swings as far as a broken one pops.

A new check counts only after it has failed on a build with the known fault. Its first version passed play-b13: other starting moments, no tip, and the shove itself was the highest value.

`limb-jump.js`: hands, feet and head tick by tick in 128 falls (32 per figure). `jumps` = ticks that go more than 6 cm further than both neighbours (play-b7: 78, play-b13: 22). A jump spread over two ticks does not count there, so read `furthest` too and look at the ticks in pictures.

`qa.press` is async: the page holds back the first blow, shot or cut of a figure until its pieces and the blood are ready (`#wait`), so every call needs an `await`; after 60 s it stops with an error. After a blow or a shot the row must show it: a hand, the head or the hip goes at least 20 cm, and a blow has to be the action the figure plays, or the sheet stops with `NO MOTION`. Proven on trial-zombie, freshly loaded, Claw without the wait: 7 cm, nothing played. Shoot, pushes, cuts, faces and all sheets without a press are not judged.

Blind sets: `make` gives both files of a pair the same length and date, because one build's files were larger on every sheet. The measuring column `inside?` of the wound sheet shows the new man's clothes in another colour: paint it over on both sides before `make`. Keep `blind-key` away from the judge's folder and put it back for `decode`.

Sheets `hits/rise-ticks` and `hits/rise-ticks-2`: getting up after a push from the front and back, left and right, every 0.05 s, each from both sides: a hand must neither jump nor go through thigh, shin, boot or ground. The first version had one direction in small cells and hid the Alpha's fist in his boot.

`native.ts`: early warning without browser and graphics card, 20 s for all four: deaths, dead hands, jumps, hands into shins and feet while getting up. Round shapes only, too thick for the Alpha's hands: compare versions, never read its depth as what one sees.

Its last lines play the same 15 actions (pushes, death, arm or leg off, crawling, walking, turning, blows) at 0, 0 and at -20, -22, with the same and with another heading. Different at another place = fault: something is pulled towards the middle of the world (play-b7, play-b14c: the free hand while getting up, up to 1.4 m, because a key without a hand target counts as 0, 0, 0). Different with another heading = look at pictures of both.

A picture counts only for the place and heading it was taken at. Sheet `checks/near-far` shows pushes, death, a blow, walking and crawling at both places from the same side, with the largest difference per action. `sweep.mts --place X,Z,HEADING` runs other sheets elsewhere: only those on open ground whose cameras and goals go by the figure (`hits/push-*`, `hits/rise-*`, `hits/lie-level`, `hits/blast-die-fall-rise`, `cuts/crawl-low`, `cuts/crawl-face`, `actions/act-*`).

`native-moves.ts`: 28 actions tick by tick at two places, two headings and three moments, without graphics card, 1 to 2 minutes per figure: to compare two versions after a change to the motion core.

`native-wrist.ts`: bend and roll of the hand against the forearm in 48 pushes and 6 deaths, no graphics card. Known faulty: 945eabe23 (the Alpha's hand rolls up to 180 degrees in 36 of 48 pushes while getting up; play-b7: 12, up to 144).

`attack-now.js` (through `probe.mts`): ticks from the click on an attack until the figure starts it.

`mixed.mts`: for a new figure without a film-level predecessor (woman, kid, stout man, policewoman, infected resident). The judge scores single sheets of the new figure and of a standard that has passed, in random order under the names figure-1 and figure-2; two sheets come twice, the second time from a camera 7 degrees further round and 3 higher (`sweep --turn 7` into `figure-N-again/`; the very same picture was recognised at once). If the judge says in `why` that he recognised one, decode reports it: the small gap then proves nothing. `--part look|movement` judges one half as its own set. The rule stands at the top of the file and was fixed before the first round. Draw by lot who is which before taking the pictures (`sweep.mts --as figure-1`). `--child` refuses every sheet with hits, cuts, blows or deaths.

Nobody harms a child: `locked()` (children.ts) puts the lock into the page's own classes. die, a dead fall, cut, blast, wound, shot and lab.lose throw "NEVER HARMED" for every figure with `unharmed`, a child's body or a child's size, however it was chosen and also after a reset. Every script that opens a page calls it first: `await page.evaluate(locked())` once `lab.me` is there. It throws if one of these functions has another name one day. Must-fail case: `lock.js` through `probe.mts` on a page with the kid (24 cases; 14 of them fail with the lock off). start.mts, session.mts and live.js only click the four adults they name.
