# From the order to the finished figure

A figure is one recipe file and one command. You never model. You choose parts from the library, build, look, correct once. Goal: 45 minutes, and at least 4 of 5 parts from the library.
All commands run from `/Users/wesner/Workspace/minorincident/.claude/worktrees/pixar`. Files named here (`figures/..`, `kit/..`, also in `WITH`) lie in its `tools/filmfig`. Results lie in `/Users/wesner/Workspace/mi-pixar`.

## 1. Read the order (5 minutes)

"A builder, broad, helmet." Write down one line each: **body** (broad man), **face** (who is that? one feature people remember), **hair**, **clothes** from inside to outside, **temper** (warm).
Then open the pictures in `mi-pixar/library/`: one sheet per kind, and under each picture the word for the recipe (`trousers/work`). Choose there, not from the tables.

| Order | Look at | Field in the recipe |
|---|---|---|
| broad, thin, old, child | `body` | `"body": {"base": "man-square", "head": 29, "eye": 7.8}` (head and eye in cm: head 27 to 33, eye 7 to 8.6 for grown people; `woman-slim` 24 to 26 and 6.4 to 7). Broader, thinner: `"shape": {"shoulders": 0.9, "waist": 0.8, "hips": 0.9, "hands": 0.9, "legs": 1.05}`, 1 = as the base |
| face, age, skin | `face skin eyes teeth` | `"face": {"base": "man", "skin": "tan-1", "eyes": "grey-blue", "teeth": "even", "set": {"jaw": 0.8}}` |
| hair, beard | `hair tones beard brows` | `"hair": {"style": "short-under-cap", "tones": "brown-dark", "brows": "thick"}` |
| clothes | `jacket top sweater vest neckwear trousers skirt belt socks shoes bag hat glasses watch` | `"outfit": [["top", {"cut": "workshirt", "color": "#6f7f8c"}], ...]` |
| stuff | `cloth` | `"cloth": "drill"` in the line of the garment |
| temper | – | `"motion": {"persona": "warm", "voice": "man-1"}` |

- A whole head ready to copy: the sheet `people`, its values stand under `people` in `kit/faces.json`.
- `set` changes a face by name, -1 to 1: jaw chin cheeks nose nosewide eyes lids mouth lips brow ears age deep hood furrows ... Tired: `tired` (bags, brows, mouth), never with `lids`: that looks asleep. Wiry: `cheeks` below 0, `age`, `deep`. Three strong ones make a person; ten small ones make nobody.
- Personas: bright nervous drowsy sour firm ill curious warm. Voices: man-1 man-2 woman-1 woman-2 woman-3 child-1. Weight, gait and stance come from the body; only a child names `"sheet": "child"` as well.
- Feet and shoes grow with the body. Do not stretch them on their own (`shoe`): with long feet a figure keeps a foot in the air after a fall.
- A hat needs a hair style made for it: `short-under-cap`, `short-full` (looks like a smooth cap on a bare head), `low-bun` (also works without a hat). The full short head of hair for men is `tousled`.
- Headgear of a calling: `flat-cap fire hard-hat riot football flight` cover the head and need such a hair style too. `headlamp sun-visor goggles nurse-cap gas-mask` are open: they go over any full style (`tousled mop ponytail`), and the band holds the hair down by itself. Visors are pushed up and goggles sit on the forehead on purpose: there is no see-through material, and the eyes must stay in sight. A hat rides higher by itself on a head with high eyes (`"seat"`: how much of the way, usually 0.6; 1 = further up).
- A skirt brings its own short trousers. Below it `socks`: `crew`, `knee` or `stockings`.
- Next to the others he must differ in outline (body, hat, coat) and in his main colour. Look at `mi-pixar/figures/*/sheet.jpg`.

## 2. Write the recipe (10 minutes)

`figures/builder.json`. All fields: `figures/SCHEMA.md`. A wrong word stops the build and lists the right ones.

```json
{ "name": "builder",
  "body": { "base": "man-square", "head": 29, "eye": 7.8 },
  "face": { "base": "man", "skin": "tan-1", "eyes": "grey-blue", "teeth": "even", "set": { "jaw": 0.9, "nose": 0.7, "cheerful": 0.6 } },
  "hair": { "style": "short-under-cap", "tones": "blond", "beard": "full", "brows": "thick" },
  "outfit": [ ["top", { "cut": "workshirt", "color": "#6f7f8c" }], ["vest", { "cut": "hivis" }], ["trousers", { "cut": "work", "color": "#5b5346" }],
              ["belt", { "cut": "leather" }], ["shoes", { "cut": "boot" }], ["hat", { "cut": "helmet", "color": "#e0b030" }] ],
  "wear": { "dirt": 0.4, "worn": 0.4 },
  "motion": { "persona": "warm", "voice": "man-1" } }
```

Somebody much like a finished figure: `"from": "resident-a"` and only the differences; single garments with `"change": {"sweater": {"color": "#456"}, "hat": null}`.
The same person infected, one file: `{ "name": "builder-infected", "from": "builder", "infected": { "amount": 1, "seed": 3 } }`. Another seed gives other tears and mud.

**Every infected figure must read as a grown-up**, in the portrait, from the game camera above and in lod1 and lod2; `grown 1` and the age number do not prove it, the picture does. In any doubt, older. What makes a grown-up seen from above:
- Men: a beard or moustache from `hair` (`"beard": "full"`). `stubble` in the face hardly shows on infected skin.
- Women: lines (`age`, `furrows`, `tired`), some grey in the hair, a hair style of a grown woman. Short dark curls over a smooth narrow face read as a boy.
- Both: trouser legs down below the knee; a cap, short trousers and one bare leg together read as a child. Never the outline of the heroine (high ponytail, shorts).
- `"wear": {"mud_gap": [0.25, 0.35, 0.575, 0.65]}` keeps the mud of the fall off seat and hips (from, to, as shares of the height), where it looks like something else.

Numbers of a garment that you may need, all optional:

| Word | What it does |
|---|---|
| `ease` | width: 1 as drawn, 1.1 wider |
| `hem` | where it ends, as a height: 0.93 hip, 0.78 middle of the thigh, 0.46 below the knee. Smaller = longer |
| `over` | how high it lies on the shoulder: more for the outer garment (cardigan 0.13), less for the one below (blouse 0.02) |
| `color` | one colour, or a list in the order of the parts (bag: strap, then bag) |
| `mats` | a second stuff by its name in the table: `"mats": {"cloth_bootlace": {"color": "#57493a"}}` |
| vest: `vee`, `armhole`, `reach` | the neckline from top to bottom as [height, half width]; the armhole [further out, further down]; how far it goes over the shoulder |
| vest: `inner`, `bind`, `pocket` | room for the shirt below; thickness of the edge; pockets with `at`, `half` (size), `flap` |
| `gloves` | `medical`, `work`, `turnout`, `flight`: the hand of any body in a glove, with its movement; the nails go by themselves |
| `bands` | reflective bands, last in the outfit: `legs`, `medic` (with a white cross on green on sleeves and bag; never red, that sign is protected), `turnout`. They are sewn onto what they lie on and tear with it. `legs`, `arms`, `trunk` = where, `width` |
| `kneepads`, `bandage` | `hard`, `soft`; `forearm`, `upper` with `"side": -1` for the right arm and `"stain": null` for a clean one |
| `shoes` `sandal`, `bare` | a foot that is seen, with or without a sandal; the leg stands lower by itself |
| suits | jacket and trousers of the same name: `sweater` + `trousers` with `turnout` (firefighter), `flight`, `hazmat` (hood on the back) |
| `jacket`: `casual hooded suit labcoat` | worn open over whatever comes after it in the outfit (shirt, tee or hoodie, whose hood comes out over it). `open` = half the gap in radians, `hem` as above, `fall`, `fill` = how straight it hangs from chest, belly and hips; `lapels`, `pockets`, `seams`, `halfbelt` can be switched off with `null` |
| `neckwear`: `necktie loose-tie bow bow-tie badge field` | lies on the innermost top, so the outfit needs one. `at` = where it begins on the way from collar (0) to hip (1), `to` = where the tie ends, `stripe`: null without stripes; the badge is a card on a ribbon `field` = a folded neckerchief inside the collar of a shirt, up to below the jaw (`rise` = how high): for a man in uniform whose bare neck shows beside the collar. It hides under a beard and crowds a low neckline |
| `letters`, `print` | words in letters of our own, A-Z 0-9 - . + &, never a real brand. On a top: `["top", {"cut": "lettertee", "letters": {"mat": "print_cloth", "at": [0, 0.36], "size": 0.3, "text": "EASY"}}]`; on an apron: `"print": [{"at": [0, 1.2], "size": 0.17, "text": "FRESH & LOCAL"}]`. A word too long for the bib is written smaller |
| `apron`: `bib garden long half butcher` | goes over whatever is worn, after it in the outfit. `butcher` has blood and tears: only for infected or for a butcher at work without `slits` |
| `top`: `tank`, `dress flowerdress workdress` | bare shoulders; the kit puts short trousers below every dress by itself |

## 3. Build and look (5 minutes a run)

```
WITH="figures/builder.json" sh tools/filmfig/figure.sh builder
```

`WITH` names your files that are not committed yet; everything else comes from the last commit, so nobody disturbs you.
It builds, checks and photographs in about three minutes (it prints how long it waited for others: two builds at a time on this Mac). In `mi-pixar/figures/builder/` you get `builder.glb`, two light versions for crowds `.lod1.glb` and `.lod2.glb`, and `sheet.jpg`. The sheet is always of this build, also when a check stops it; `sheet-before.jpg` is the build before. No sheet means that nothing was built, and the last lines say why.

The sheet: above standing and the face, below walking, striking and lying from the camera of the game. Look first whether you know who that is, then at the face, then in the lower row where cloth meets cloth: hem over skirt, armholes, shoulders, collar. A slash of another colour there is a fault, even if no check stops. Near pictures lie in `shots/`. Collect everything you see, change it in one go, build again. Two rounds are enough.
A check that stops says what and where (`mouth`, `sizes`, `shoulder`, `layers`, `under`, `stretch`, `floor`). `mouth`: the words under `set` that it names go nearer to 0. The others: mostly two garments don't go together: take a wider one (`"ease": 1.1`), a longer one (`"hem"`) or another cut. Never change a check.
For the shoulders the line brings its own picture, red = the place. The others name the movement and the second; look at that moment: `node --import tsx tools/filmmotion/look.ts claw builder --from 0.36 --to 0.44 --tall 1.75` (picture in `mi-pixar/motion/quick`; without cloth, so knees look out of a skirt there; not for a mood such as `tired`). Nothing to see? Then the figure is good; hand the line in with it.

How it moves, once per figure, no browser: the check (one minute) and quick pictures, from the worktree.

```
node --import tsx tools/filmmotion/check.ts fights,places,rolls,wrists,stairs,feet,wounds,weapons,corpses,rest,arms,heads,ball,face,idle builder
node --import tsx tools/filmmotion/look.ts walk,forehand,fall-back,die-front builder
```

BAD lines about movement are not yours: hand them on with the name of the figure. Never tune numbers against them.

## 4. A part is missing

1. Can a part of the library be it with another colour, `cloth` or number? `["hat", {"cut": "cap", "color": "#445"}]`. Do that.
2. If not: a new entry that starts from the nearest one and names only what differs, in its table: garments `kit/wardrobe/PIECE.json`, hair `kit/hair.json`, bodies `kit/bodies.json`:
   as `trousers/field` is made: `"field": {"from": "cargo", "break": 5, "band": 20}`. Numbers replace one by one, a list as a whole, `null` takes a pocket or a cuff off. Colours of skin and eyes: a new line in `kit/faces.json`; stuff: `kit/materials.json`.
   Add the table to `WITH`. Your part belongs to everybody from now on: choose a name that says what it is, not who wears it.
   Others write in the same tables at the same moment: read the file again right before you add your line, touch no other line, and commit it as soon as it builds (section 5).
3. Never change an existing entry for your figure. The build stops if others wear it. Really wrong for everybody? See the end of this page.
- Clothes can be fitted without Blender and its queue, in about 10 seconds: `sh fit.sh OUT.png NAME views=f34,b34,side`, close-up `at=handL tall=.36`, another body `body=stout`, single garments `only=gloves,bands`.
  It is clay at rest: fit, length, gaps, cloth through cloth. Movement, hair, stuffs and checks need a build with `figure.sh`. Pink = one looks at the inside of a cloth.

## 5. Hand it in

Commit your recipe and your new entries by name; the unfinished lines of others stay out:

```
sh tools/filmfig/figure.sh --commit "Builder" figures/builder.json trousers/field
```

Then once without `WITH`: `sh tools/filmfig/figure.sh builder`, so that the finished file belongs to a commit. Your new parts get their picture with `sh tools/filmfig/library.sh hat` (the kind).

## Later: one part is wrong, on everybody who wears it

```
sh tools/filmfig/figure.sh --uses hair/mop          # who wears it
WITH="kit/hair.json" sh tools/filmfig/figure.sh --rebuild hair/mop      # try the correction; without WITH after the commit
sh tools/filmfig/figure.sh --back                   # as it was, byte for byte
```

`--rebuild` builds exactly these figures with their light versions. If a check fails, that figure keeps its old file and the sheet says so; if you look and it is right, `--take NAME` puts it in place. The sheet with before and after, from the camera of the game and near, lies in `mi-pixar/rebuild/`. Nobody else's file is touched.

After a change in `kit/light.py` or `kit/lod.py` alone the near figures need no build: `sh tools/filmfig/figure.sh --light NAME ..` renews only the two light versions from the finished figure, about a minute each, two at a time. It asks what a build asks of them (`bones.py`, `light_cloth.ts`; a version whose clothes do not hold is made again with up to four other thicknesses of the cloth, `kit/light_cloth.sh`), makes a new `light.jpg` and packs again. The near one stays byte for byte; if a check stops, nothing is replaced and the new ones lie in `NAME/light-failed`. The ones before lie in `NAME/before-light-TIME`.
