# Recipe and part contract

Status: FROZEN on 27 Dec. Owner: 2d. A field may be added, none is renamed or removed.
The types live in `kit/part.py`; where this page and that file differ, the file counts.

## 1. Recipe: `figures/<name>.json`

| Field | Meaning | Default | Read by |
|---|---|---|---|
| `name` | same as the file name | required | all |
| `from` | another recipe to start from | – | pipeline |
| `body` | `base` from `kit/bodies.json`; `head eye top` in cm (width of the head with ears, eye, height with hair); `hand` and `shoe` come with the body and are named only where one figure differs; `sink`: the head sits this many cm lower, on a shorter neck; `shape`: `{shoulders, waist, hips, hands, legs, arms}` as shares of the base's width, 1 = as it is; `legs` makes the legs longer (1.12 = about 5 % taller), `arms` the arms from shoulder to wrist (sleeves follow; up to about 1.35); `along: 1`: the hands of the giant, which lie in a table of their own, move out with much wider shoulders (without it the forearm bends towards the old place). A body may start from another one (`from`) and bring its own `shape` and `waist_in`: `woman-grown` is `woman-sturdy` with a waist and longer legs | sizes of the base | body, size check |
| `face` | `base` from `kit/faces.json`; `skin`, `eyes`, `teeth` = names in the same file; `set` = small changes `{jaw: 0.3}` in the units faces.json defines | – | face |
| `hair` | `style`, `tones`, `beard`, `brows` = names in `kit/hair.json`; `set` = changed fields of the style | no hair, `brows: "plain"` | hair |
| `outfit` | list of `[piece, table]`, from the skin outwards, one line per garment. A cut brings its details (hoodie: hood, cords, pouch, shirt in the neck; trousers: loops, pockets; shoes: laces); `null` switches one off: `{"cut": "hoodie", "pouch": null}` | required | wardrobe |
| `wear` | `dirt`, `worn`: 0 to 1 | 0 | pipeline |
| `infected` | `amount`, `seed`, `motion`, `torn` (default: the amount), `lost` (left, right), `sign` (the one large tear: `sleeve left`, `leg right`, `back`, `shoe right`, `none`; default: drawn by the seed from what the clothes allow, a shoe only with dark shoes; those `born` have none), `born` (true: was never healthy, the zombie; only eyes, nails, dirt and rags), `veins` (0 to 1, in the eyes of those `born`) | – | `kit/infect.py`, runs on the recipe before the build |
| `motion` | Needs only `persona` and `voice`: without `sheet` the body decides how it moves and what it weighs (`filmmotion/core/nature.ts`). `sheet` = attitude (person, undead, giant, child, stout), required for a child; `set` = changed numbers of it (fields of `Sheet`, `filmmotion/core/characters.ts`); `habits` (at least 2 for the sheet `person`, the others bring their own), `persona` (bright, nervous, drowsy, sour, firm, curious, warm; `ill` = whoever fell ill, set by `infected`), `kg`, `voice`; optional, defaults from `sheet`: `traits` (heavy, undead, one-handed), `speed` {walk, run, accel, brake, turn, rise} in m/s, m/s2, rad/s, s; `fight` {hunt, wait} | required | motion |
| | With the sheet `person` the recipe names every value of the character itself (list in `kit/motion.ts`); `figure.sh` refuses a gap, prints all values with their source and keeps them in `motion.txt`. The other sheets are a nature of their own. Speeds come from the length of the leg unless `speed` names them | | `kit/motion.ts` |
| `extra` | one Python file for handmade figures: `extra(ctx)` runs after hair and may add or change pieces | – | pipeline |
| `tris` | `[near, far1, far2]` | `[37000, 6000, 1200]` | pipeline |
| `bare` | tears that are meant to show skin near a shoulder: `[["L", x, y, z, radius]]`, cm from that arm joint; the shoulder check leaves them out | – | shoulder check |
| `neckline` | how far covered skin beside the bare neck may show when the head moves, share of the height; only for an open collar | as the body says, else 0.012 | shoulder check |

Rules
- Lengths in cm, else shares of the body. No pixels, no formulas, no conditions.
- A garment of the library starts from another one the same way: `"field": {"from": "cargo", "band": 20}` in `kit/wardrobe/trousers.json`.
- `from` merges field by field. A list replaces the list. To change single pieces of an inherited outfit use `"change": {"sweater": {"color": "#445"}, "hat": null}`; `null` takes the piece off.
- An unknown field or name stops the build and lists the known ones.
- Colours: `color` is a string (role `main`) or a list in the order of the garment's `colors`. `cloth` is a name in `kit/materials.json`.

## 2. Order of the build

```
recipe (from, change, infect)
body -> face.fit -> tape measure -> face.make -> garments      twice: film=True and film=False
hair -> [extra]                                                once, on the game pass
bake -> weights -> shapes -> export -> size check -> life rig -> distance models -> picture sheet
```

- The face comes before the garments because it moves the neck. Nobody changes `b.co` after `face.fit`, except `under` (applied by the pipeline).
- Hair comes after the garments, so it knows the hat, and before the bake, so its shadow lies on the right face.
- Both passes must give the same named pieces, apart from film details with a `host`. The pipeline checks this.

## 3. What each part offers

`b` is the body of `kit/body.py`: `b.co` (metres), `b.faces`, `b.parts`, `b.table`, `b.normals()`. Its vertex order never changes.
Every `make` returns a `Result` from `kit/part.py`.

| Part | Calls |
|---|---|
| body (2a) | `body.load(base) -> b`; `body.Measure(b) -> M` |
| garment (2a) | `wardrobe.make(piece, table, tailor) -> Result`, one call per outfit line. `tailor` carries `M`, `film` and what is already worn (`tailor.on`); one tailor per pass, the same for the whole outfit. `wardrobe.known() -> {piece: [cuts]}` |
| face (2b) | `faces.load(recipe) -> T` (whole recipe: `body.head` and `body.eye` set the size, so nothing is scaled later); `faces.fit(b, T)` changes `b.co` in place, both passes; `faces.make(b, T, film) -> Result`: eyes, lashes, teeth, tongue; `faces.skin(b, T) -> {name: value per body vertex}`: `tint` (n, 3) linear for the WHOLE body, `dirt`, `stubble`, `streak`; `faces.dress(o, b, T, film)`: sockets, nose, refinement on the finished skin object; `faces.weights(b, W) -> W`; `faces.shapes(b, T) -> {shape: (n, 3) metres on the body's vertices}`, the same 18 names on every base (14 of `NAMES` + closed, press, bare, frown); `faces.carry(b, T, o) -> (field per body vertex -> field per mesh point)` through the attribute `bid`, never by nearest point (lips and lids are two skins close together); `faces.protect(b, T) -> (n,)` 0 to 1, where the skin must not be reduced; `faces.brow_line(b, T) -> (k, 3)` left brow, inner end first; `faces.brow_moves(b, T) -> (P -> {shape: (n, 3)})`; `faces.check(glb)` teeth check on the finished file. `notes['eyes'] = {'eyeL': (centre, radius), ...}` |
| hair (2c) | `kit/groom_part.py`: `load(recipe) -> D`; `make(head, D) -> Result`, called once, after the game pass: hair, rim, brows, beard, moustache. `head` has `V, F` (skin of head and neck after `fit`), `centre`, `eyes`, `brow_line`, `brow_moves`, `shapes` (= `faces.shapes`, per body vertex), `marks` (landmarks at rest: `nose_base`, `lip_up`, `lip_low` from corner to corner, `chin`, `ear_front`), `hat` (triangles or None), `around` (V, F of body and clothes), `b`, `T` |
| motion (2e) | reads `motion` from the recipe and `moving`, `solids` from the finished GLB; calls nothing here |

Brows belong to the hair, not to the face. The face gives the line and the movement: brow pieces take `moves=head.brow_moves`, because the skin under a brow hardly moves. Each beard strand hangs on a skin point the hair part chooses and brings its `moves` finished; `'skin'` = nearest skin, for things away from the lips.
The skin object keeps the attribute `bid` (number of the body vertex) until the export.

## 4. The fields that need care (`kit/part.py`)

- **`weigh(P, near)`, `moves(P)`, `tint(P)` are functions of position**, not arrays (`near` = `rig.Weights` of the skin): the pipeline reduces the mesh first and asks afterwards. Only a piece with `reduce=1` and `strip=True` (eyes, lashes, teeth, tongue, all hair) may give arrays: `moves` as `{shape: (n, 3)}`, `weigh` as `{joint: (n,)}`, `tint` as (n, 3), and in `attrs` also `normal`, `_FLOW`, `_SWAY` (n, 3), which are kept as they are.
- **Order of the weights**: heat weights of the body, `faces.weights`, then `Result.skin` of every line in outfit order, then `tailor.near = rig.Weights(b, W)` of the whole body, hidden skin included, and only then any `weigh`. The functions of the game pass are used.
- **`stain`**: `(share per body vertex 0 to 1, colour)`: colours the skin under beard and hair, so no bare skin shines through at the edges.
- **Names**: pieces of one name become one mesh; left and right end in L and R.
- **`hides`**: the edge of the hidden skin lies at least 5 % of the body height behind the edge of the cloth and follows a clean loop. (The Alpha showed a jagged neck when he lifted his head.) At shoulder, elbow, knee and wrist a closed ring of skin stays, because the game takes limbs off.
- **`reduce`, `density`** come from the garment's own JSON table, not from the figure. This replaces `DECIMATE` and the density list of the export scripts.
- **`mats`**: `{'main': {'cloth': 'knit', 'color': '#5b524d'}, 'rib': {'cloth': 'rib', 'color': 'main', 'shade': 0.95}}`. `color: 'main'` takes the colour of that role.
- **`moving`** names pieces (in the file: kind, look, name, parent, on, more): `Moving('strand', 'cord', 'cordL', 'chest', on=('cordL',), more={'joints': 2})`. `life/rig.ts` finds them through the vertex attribute `_PIECE`; no boxes, no patterns. In `more`: points `at root tip whorl` and the extent `size` in metres, Blender axes, turned by the pipeline (size: y and z swapped, no sign); `levels` = heights in metres above the ground; `over` = name of the ring a strand lies on; `joints columns groups first most hits` untouched. Names are unique in the whole figure; `hair1, hair2 ...` belong to the hair. The breath is made by the life rig, cheeks come from the face, a soft belly from the garment or the body.
- **`solids`**: only extra ones (backpack, holster, big hat): `(name, joint, end joint or point, on)`. Head, trunk and limbs are measured by the life rig.
- **`far`**: hair brings its own models for the levels 1 and 2; everything else is melted by `kit/lod.py`.

## 5. Materials: `kit/materials.json` (owner 2d)

name -> class, how it is painted, settings. First stock: `knit rib jersey terry denim twill canvas felt cord lining thread leather suede rubber plastic metal brass skin nail scalp`.
Class = what the renderer knows (`filmlab/surfaces.ts`): skin, hair, cloth, denim, leather, rubber, metal, eye, teeth, emissive. Pieces of one class become one draw. Who misses a cloth sends one line: name, class, stitch width in mm, relief in mm, melange, sheen.

## 6. What the pipeline writes

Into `/Users/wesner/Workspace/mi-pixar/figures/<name>/`: `<name>.glb`, `<name>.lod1.glb`, `<name>.lod2.glb`, `sheet.jpg`, `log.txt`. That folder belongs to the figure lane; for a build of your own: `FIGURES=/your/folder sh figure.sh NAME`.
In the GLB, scene extras `figure`: `{name, version, body, height, outline: [body, head, top, bottom], motion, pieces, moving, solids, sizes, eyes}`, metres, game axes (x left, y up, z front). `pieces` is the list of names, the vertex attribute `_PIECE` the place in it; it is dropped after the life rig.

Strand sheet: `/Users/wesner/Workspace/mi-pixar/shared/strands_{color,orm,normal}.webp`, one picture for all. A changed picture gets a new name (`strands2_...`), never the old one. Hair materials are `hair_solid` and `hair_rim` with extras `{"sheet": "strands", "silk": 1.3, "rough": 1.35}` and no pictures. Checked in the finished GLB: TEXCOORD_0 and COLOR_0 on the hair, two separate materials, both double sided, `hair_rim` with alphaMode MASK. Until the loader knows the extras, `--own-strands` (default for now) packs the pictures in. A material with its own pictures wins.
Meshes with shapes hold only triangles that a shape moves; the rest lies in meshes without shapes, with the same positions and normals along the border.

## 7. Example

```json
{ "name": "resident-a",
  "body": { "base": "man-square", "top": 155, "head": 32.6, "eye": 8.6 },
  "face": { "base": "dad", "skin": "tan-3", "eyes": "amber", "teeth": "even" },
  "hair": { "style": "short-under-cap", "tones": "brown-dark", "beard": "full", "brows": "thick" },
  "outfit": [["sweater", {"cut": "hoodie", "hem": "hip", "color": "#5b524d", "cloth": "knit"}],
             ["trousers", {"cut": "jeans", "color": "#322c37", "cloth": "denim"}],
             ["shoes", {"cut": "sneaker", "color": ["#54405e", "#d8c6ae", "#cc742f"]}], ["hat", {"cut": "cap", "color": "#463055"}]],
  "wear": { "dirt": 0.15, "worn": 0.25 },
  "motion": { "sheet": "person", "set": {"cadence": 1.12, "hunch": 0.1}, "habits": ["beard", "startle", "watch"], "persona": "nervous", "kg": 82, "voice": "man-2" } }
```
