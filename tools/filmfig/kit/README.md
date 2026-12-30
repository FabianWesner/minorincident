# filmfig: people for the game, built by program

**To make a figure, or to correct a part of all figures: `../BLUEPRINT.md`.** That page is enough. This one is for whoever changes the code of the kit.

## Units

Everything is modelled in **sheet pixels** of the turn sheet: x from the middle to her left, d forward (side view column),
y down. `S.to_m` / `S.to_px` convert. So a number read off the target drawing goes straight into the design file.

## What is where

| file | what it does |
|---|---|
| `shape.py`, `body.py` | section tables bend the base body; arms are a bone chain |
| `body.py`, `bodies.json`, `wardrobe/` | one solver, six bodies in cm, `Measure` (landmarks and sections of the finished mesh); garments as gaps from the skin that fit every body. `wardrobe/look.py` = fitting room: `blender -b --factory-startup -P kit/wardrobe/look.py -- OUT bodies=child poses=rest,crouch cloth` |
| `wardrobe/outfit.py` | `known()` lists every garment and cut; `make` sews the outfit in layers (outer first, tucked shirts into the belt). `sweater`, `tops`, `trousers`, `lower` (skirt, robe, sash, threads), `shoes`, `extras` (hats, bags, socks, glasses, watch); numbers in the JSON of the same name, colours in `cloths.json` |
| `wardrobe/top.json` `workshirt` | short round sleeves with a turned cuff, the closed collar and button strip of `shirt` |
| `wardrobe/trousers.json` `trunks` | plain short underpants, for whoever wears only a robe or a skirt: line `trousers` before the robe, so nobody is bare when the skirt falls open |
| `vest.json` `reach` | how far the shoulder of a vest reaches out over the arm, in shoulder widths; the edge of a `vee` neck is a rolled binding (`sweater.bind`), the skin dips under it |
| `sweater.json` `sash` | `tails` (rows: start, end, width in shoulder widths) and `knot` size; `skirt` takes the ring bones over from just below the belt |
| `wardrobe/trousers.json` `work` | cargo trousers with deep folds from knee to hem, a plain hem and flap pockets behind |
| `wardrobe/vest.json` `hivis` | one belt stripe (`rings`) and shoulder stripes (`braces`: front, top, back), yoke and back seams (`seams`) |
| `wardrobe/vest.json` `roadwork`, `top.json` `roadshirt`, `trousers.json` `heavy` | Alpha's work clothes in today's shape: round back, belly, folds, rings over the boots. Made for `giant`, in shares like every cut. `hole` = armhole in rows (share of the way down, half width), `slit` = the front runs apart towards the hem, `inner` = how far the shirt lies below the vest |
| `wardrobe/tops.py` `zipper` with `tape` | heavy zip `from` .. `to`: cloth band, teeth, slider with a ring to pull; the rows of teeth run on along V and slit. `tapes.up` = how high reflecting tape stands on the vest |
| `wardrobe/usage.py` `smudges`, `grime` | dirt that belongs to the cut, as attribute `dirt`: spots (angle, share of the way down, radius, strength), and from a share on towards the hem. Lighter knees and crests are the cloth's own `dusty` |
| `wardrobe/sweater.py` `strapped` | above the arm joint everything a shirt has below the strap of a vest moves with the strap; at the armpit the sleeve stays free, or it stretches |
| `wardrobe/top.json` `uniform` | shirt with two flap pockets, shield badge (`badge`: place, half size) and shoulder flaps (`flaps`: from, to, width in shoulder widths) |
| `wardrobe/belt.json` `duty` | wide belt with `gear`: pouch, holster, radio, each at its angle round the belt, rigid on the hip |
| `sweater.pit`, `tug`, `drape` | weights where one garment hangs on two limbs: round the armpit cloth and skin of both sides share the way of the arm; a hem below the hip joint goes a little with the thighs |
| `sweater.join`, `cap`, `foot` | where a sleeve comes out from under trunk or vest, every layer takes the sleeve's weights along that line, so the edge stays put; the yoke (`yoke`) reaches down the inner half of the upper arm, and `sink` sets the skin back more beside the neck and at the armpit; the skin at the neckline stays with the collar instead of the collarbone (`foot`); below the yoke the arm keeps its skin for wounds |
| `sweater.lying`, `tucked_in`; `extras.lining`; `tops.show_only` | a hood lies 6 units clear on trunk and sleeves and dives under them only in its last row (two surfaces that part at a flat angle cross in steps in the game model); the T-shirt goes on below the hood beside and behind its collar; a sweatband closes the slit between cap and brim; of a shirt below a whole vest only neck, armholes and hem are kept, so its trunk cannot come through |
| `wardrobe/sweater.json` `robe` | short, wide, open in front, sloping shoulders; `marks` = flat light strokes [part, angle, share of the way down, half length, half width, tilt]; `holes` = real holes at named places in the same first three numbers; every end of the sash is a chain of its own; put `trunks` below |
| `sweater.nape` | across the top of a round back the layers below lie lower, along the surface |
| `wardrobe/bag.json` `schoolbag`, `pack.py` | rigid pack on a joint of its own (`backpackSocket`) with a solid in its size; the straps lie on the clothes (rule `strap`) and only their ends hold on to the pack |
| `belt.json` `ribboned`, `trousers.json` `turnup-shorts`, `top.json` `fittee`, `socks.json` `striped`, `watch.json` `sweatband` `bandwatch`, `plaster.json` | the heroine's outfit; the ribbon is a chain, `stamp` a print on the chest, the stripes are film detail only |
| `plump.grid(joint=)` | rows of a limb gather at a bent joint |
| `grown.py`, recipe `"grown": 1` | 0 to 1, 0 when it says nothing: an adult who could be taken for a child. The last step of the build bends the space round the finished figure: head 12 % smaller, eyes 17 %, longer lower face, broader neck and shoulders. A finished file without a build: `python3 kit/grown.py 1 IN.glb OUT.glb`, light files too. Face and body numbers in the recipe stay as they are: they count before the step |
| recipe `"parts"` | a colour per part of one garment: `"parts": {"sleeve": "#6b6238", "gore": "#6b6238"}`; `gore` is the side panel of a robe's skirt; a single `color` string colours the trunk's cloth |
| `shoes` cut `bare` | nobody's shoes: both feet are skin, broad and flat (`body.bare_foot`), and stand on the ground |
| `infected.swollen` | 0..1: tight, raw skin with veins and sores on the belly (the bloated one) |
| `infected.raw` | 0..1: hands and wrists scraped raw (the crawler) |
| `light_check.py FULL.glb [OUT.jpg]` | a picture: full body, as the street thins it from close by, lod1, lod2; no verdict. With `row`: lod1 and lod2, standing and running, as on every sheet |
| `bodies.json` `bloated` | the belly that is about to burst: 77 cm wide, 63 cm deep. `openshirt` and `lowshorts` were made for it and fit everybody. `lowshorts` only for a belly: on a slim body the seat shows |
| `body.reach` | `shape.arms`: longer arms from shoulder to wrist, the hand keeps its size; sleeves, joints and movement are measured from the same points and follow |
| `bodies.json` `hunch` | how far the back of every top rises behind the neck, in shoulder widths; the body itself stays |
| `wardrobe/jackets.py`, `jacket.json` | open jacket `casual`, `hooded`, `suit`, `labcoat`: line `jacket` before the shirt or hoodie. The trunk of a cut is a `sweater` with `open` and falls straight from chest, belly and seat (`hanging`: `fall`, `fill`, `clear` for the legs under a long coat). `lapels`: `from`, `to` = height of collar and end of the fold, `turn` = where the notch is, `stand`, `out` |
| `jackets.finish`, `settle` | when all layers are sewn: `hooded` lays the hood of a hoodie over the jacket and takes away what would look out of its opening, `collared` presses a shirt collar into the fold and puts a strip of lining back below it, `legs` keeps trousers inside a long coat. Then the tears, then `settle` gives the jacket its own weights |
| `jackets.moving` | from the waist down a ring of 8 columns swings. A short jacket rests on belly, chest and thighs, a long coat only on the legs: on the belly, the seat of the trousers came through its back when he was pushed |
| `wardrobe/neckwear.py`, `neckwear.json` | `necktie`, `loose-tie`, `bow`, `bow-tie`, `badge`: sewn last, on whatever top is there; tie, tails and card are strands on the chest and lean along chest and belly |
| `wardrobe/torn.py` | torn clothes: `"torn": 0..1, "seed": n` in any line of an outfit; hems in notches, one cuff, one hole, threads. Names stay; skin under a hole is never hidden. `"lost": "left"` in the line `shoes` leaves one foot bare; with socks it wears a sock (`sockfootL/R`), and `"slip": 0..1` in the line `socks` lets its empty tip hang and its shaft slide down; a robe with `"holes": []` in its table takes no holes from `torn` |
| `wardrobe/leaks.py` | does skin or the inside of cloth look out at collar and shoulders? Rays onto the reduced game meshes, at rest and in the crouch, in cm2 |
| `wardrobe/sweater.py` `sewn`, `foot` | one zone round the neckline (`away`: .12 to .38 chest widths from the edge) in which every layer of cloth and the skin under it stay with the collar when shoulders drop or lift: no collar splits from its sweater, no skin comes up beside it |
| `wardrobe/sweater.py` `waist_in` | share by which a hoodie or sweater is taken in at the waist, softly, never tighter than the body (`waist_in: .12`). Skin and lining run 3.5 cm on below the edge of every collar (`throat`, `brim`): cut closer, one sees a jagged line when the head turns |
| `wardrobe/tops.py` `stand`, `neckband.along` | a collar without `leaf` gets a cloth strip from inside the shirt's edge to its highest line, so nobody sees the neck under it from below; `along` lays a wide neckband on the slope of the shirt instead of upright |
| `slipper.py`, `shoes.json` `slipper` | flat sole, `ground` = lowest point of the sole in the table's own units (it must match the profile, else the shoe stands in the ground); plush roll round the heel only |
| `floor.ts` | lowest point of every shoe against the ground at rest, 5 mm allowed, exit 1 when BAD: `npx tsx tools/filmfig/kit/floor.ts FILE.glb`; must-fail: mi-pixar/body/mustfail/trial-zombie-slippers.glb |
| `layers.ts` | at rest: skin between two pieces of cloth (judged, however large; the threads of a torn edge are left out, a tear on purpose is named in the figure's file, `tears.ts`; must fail on a torn back: `--tears=none`, `--tears=beside`), cloth through its neighbour (told). `--gap` cuts a hole that must be found |
| `shoulder.ts` | in motion: skin through the cloth at the shoulders, 0.5 cm2 is already BAD; told by `figure.sh`, not yet a stop; must-fail files in mi-pixar/body/mustfail |
| `under.ts` | in poses with a bent trunk: does hidden cloth (lining of the shoulders, inner end of a sleeve) come through the cloth above it? Counts from 4 mm on, that is three picture points at 2 m; more than 1 cm2 is BAD. Must fail: mi-pixar/body/mustfail/belly/trial-stout.glb |
| `loops.ts` | in motion: does a narrow strip that lies on cloth at rest (hem band, binding, waistband) leave all of it as a loop? BAD from 12 cm of its length standing more than 25 mm off (a hem band that swung with an apron: 45 cm, 44 mm; cured: none, at most 7 mm). Not part of `figure.sh` yet |
| `hem_back.py` | no check: a finished file whose shirt hem swings with the apron's panel gets its weights back; then light versions and pack anew |
| `stretch.ts` | in motion: does cloth stretch like rubber (an edge more than 4 times as long as at rest)? More than 250 cm2 is BAD, accepted figures stay below 210. Must fail: mi-pixar/body/mustfail/armhole/trial-stout.glb |
| `pose.ts` | no check of its own: loads the clothes of a finished file and moves them, for `under.ts` and `stretch.ts` |
| `crawl.ts` | without one leg: does the other knee come up over the hip, at least 80 % of today's figure (`--against=TODAY.glb`) |
| `hair_ends.py` | locks on the outline that end as wide as a board, and locks whose wide end lies open on the hair (more than three = slats); told, not yet a stop |
| `hair_lay.py` | steps, turn and outline of short hair as numbers; report only |
| `glance.sh` | healthy and infected mixed at game distance, day and night, near and distance model: a sheet for the eye, for every infected figure |
| `glance_hard.sh`, `glance_score.py` | the harder test for a judge who knows nothing: pairs, healthy people in dull and worn clothes among them, from behind and from the side too. Each kind of mistake (healthy taken for infected, infected taken for healthy) counts on its own: at most 1 in 20 by day and 1 in 10 at night, and none when the face is in view, because whoever sees a face has to know. Hands in view are only told, not judged: the arms hang at the sides, so a hand is in view in nearly every picture from behind too, and the rule would allow no mistake at all |
| `face.py`, `eyes.py` | face solver driven by profile curves; lids are rings on the eyeball; lashes, brows |
| `hair.py` | locks swept along curves: `comb` (skull to band), `on_head` (fringe), `layered` (thin locks on big ones), `ponytail` (big wavy tail), `flyaways` (loose strands), `smooth_guide` (rounds the bends of a guide), `tail` (old, small) |
| `strand.py` | one strand picture shared by all locks; only colour by vertex differs |
| `turn.py` | adds held turns to a GLB, for pictures from any angle |
| `wear.py`, `shoe.py` | shells, cuts, hems, ribbons, patches, decals, stitches, buckles; the high-top |
| `bake.py` | islands, skyline atlas, film-to-game bake, push-pull filling |
| `rig.py`, `pose.py` | joints without rest rotation, bone heat, weight transfer; poses by limb direction |
| `lod.py` | voxel remesh, reduce, bake again |
| `../figure.sh`, `recipe.py`, `parts.py`, `forge.py`, `finish.py` | `sh figure.sh NAME [quick]`: `figures/NAME.json` (fields: `figures/SCHEMA.md`) to a finished GLB, distance models, checks and pictures in 2 to 4 minutes; it builds the last commit, `work` takes the files as they lie here |
| `uses.py`, `rebuild.sh` | who wears which part, by name; what changed since a file was built (noted in `NAME.json`, `made`); one part corrected on everybody. Behind `figure.sh --uses`, `--rebuild`, `--back` |
| `areas.py` `threads`, recipe `"wear": {"fine": true}` | for a figure seen from near: the picture stays plain and the drawing lays the threads over it; the build writes which weave belongs to which colour |
| `tables.py` | a garment may start from another one of its file: `"field": {"from": "cargo", "band": 20}`. Numbers one by one, lists whole, null takes a part off |
| `areas.py`, `palettes.json` | which corner wears which colour of a palette, and the named palettes. Clothes that belong together as a uniform stand under `uniforms` and keep theirs |
| `light.py` `bordered`, `areas.py` `level` | light bodies in another palette: triangles are cut along the border of two areas, every area has its own pieces of the picture and shows nothing of its neighbour, so no bright rim at a neckline or armhole |
| `infect.py` `mud`, `mat.py` `cover` | the mud on an infected: `mud` says softly where and how thick, `cover` breaks it into flecks finer than the mesh |
| `wardrobe/hat.json` `helmet` | hard hat with chin strap: `dome` (half width, half depth, height), `edge` (angle from the front, how far down), `flare`, `band` |
| `materials.json` `leather_worn`, `rubber_worn` | boots that have been worn for years: dust, dirt and scuffs; a recipe gives only the colour |
| `materials.json`, `stuff.py`, `infect.py`, `surface.py` | cloths by name (`woven` = no stitches); the infected twin of a recipe; class per vertex for fewer draws |

Names carry meaning: `add('st@tee', ...)` = film detail that is baked onto the game piece `tee` and does not exist in the
game model. `wear.LOW` = pieces build themselves with fewer segments.

## Hair without a bake

Bake nothing: give every lock a column of the strand picture (`strand.uv`, room is reserved in the head atlas by a dummy board)
and put root, middle, tip and occlusion into the vertex colour. It stays sharp at any size and the hair costs almost no texture.
Every other piece that is joined with the hair needs a white `Color` attribute, or the join turns it black or drops the tones.

## Limbs that move and come off cleanly

The game drops every triangle that touches a vertex with more than half its weight on the lost limb. So a clean cut needs an edge
loop exactly on the cut plane, and weights that flip exactly there. In your `export.py`, for the skin and for every sleeve:

    rig.cut_loop(obj, plane)                         # plane = (point, normal), before the weights are made
    V = W.near(P, 3, N=normals)                      # N: only skin that faces the same way (a sleeve never copies the ribs)
    V = rig.settle(V, faces, times)                  # evens the weights out
    V = rig.hold_cut(V, P, N, plane, limb, rest, whole, faces)

Leave a ring of skin under the sleeve on export. Without `N` and without these calls everything works as before.

- Straps: `rig.shed(V, {'armL': 'clavicleL', ...})` hands the upper arm's share to the collar bone; tie both ends to `backpackSocket`.
- Cuffs, bands and watches: one weight for the whole piece (`Weights.band`), otherwise they tear.
- Shoes: the sole has a smooth ramp to `toe`. The game's recorded walk and run hold the toe at 0 degrees, so the shoe only
  rolls when the game (or the retarget) bends that joint.

## Budget of the near model

At most 65 000 triangles, 3 maps of 2048 and 3 of 1024: colour and body normals stay large, everything else is halved without a visible loss.

## Lessons

- **Closing an eye**: moving the lid's edge down makes a puckered blink, wider offsets tear at the corners. `E['closed'] = (open curve, open offsets)`
  spreads the lid from the seam to where the open lid ends, and nothing above it moves. Set `socket_keep=5` for that shape.
- **An older, stern face** came from the hollow between eye and nose, not from the mouth: `socket_smooth` with `socket_in=2.5` fills it.
  Also: a socket baked with full occlusion looks tired. Sculpted detail on the face at .10, no more.
- **Corners in the hair outline** come from rings that bunch up at the guide's knots. `smooth_guide` plus `adapt` cure it; more triangles do not.
- Ponytail: pale, blunt tips read as roof shingles. Length, two waves and a tail that gets narrower read as hair; hooks at the tips do not.
- Distance models: thin locks vanish in the voxels (`thicken=.004`), and rays that start 24 mm out hit the cheek instead of the hair (`cage=.010`).

- **Hair locks must be pulled apart for the bake** (`apart`). Baked in place, every lock takes over its neighbours' colour.
- **A ponytail needs clumps**: 3 locks share one S-curve and end in one curl. Loose locks with their own waves look like wet fingers.
- Thin locks lying on every big fringe lock (`layered`) remove the sausage look. Skull locks start wide and deep under
  the skin so that they close to one line; narrow roots show as beads or thorns along the hairline.
- **Occlusion has a floor** (0.42 on the body). Armpits baked in the A-pose turn into black holes when the arm goes up.
- Texels no ray reached are found through the occlusion channel and filled from around (`bake.fill`); normals that point
  sideways are set flat. Before that: grey blots on the shirt and green eye corners.
- Join all film pieces into one object before baking. Cycles bakes once per source object: 180 pieces took over 6 minutes, one takes 1 s.
- Read material names before renaming any. Renaming during the loop gave the right eye a nameless material and a black eye.
- Bone heat silently fails on a 1.4 m figure (everything follows the head). Scale by 20 first; the script now stops if it fails.
- Recalculating normals guesses wrong on open caps (eyes) and flat shells (decals); those are turned by hand.
- Fold valleys deeper than the cloth's thickness push the inside layer through the outside.
- Decals need enough rings, or the curved shirt pokes through their middle.
- Collapsing the game mesh for distance models does not work (hundreds of small pieces). Voxel remesh needs closed bodies:
  fill all holes first, or arms, legs and shirt vanish. Then remove what cannot see the outside (`cull`), or the hollow
  under the fringe pokes through as black patches.
- The nose of the base body could not be bent by a smooth field (nostril and wing fold over); it is flattened with a Tutte
  layout and rebuilt as a height field.
- An open mouth is an arc from corner to corner. Moving the whole lower lip down gives a letterbox.

## What the renderer reads

Material names start with the class (`skin`, `hair`, `cloth`, `denim`, `leather`, `rubber`, `metal`, `eye`, `cornea`, `teeth`).
`eye` carries `irisColor`, `iris`, `pupil`. The hair mesh carries `_FLOW`, the direction of each lock.
Lashes and brows are `rubber_*`: as `hair` they shine, as `cloth` they show a weave.

## Groom (`groom.py`, `groom_sheet.py`)
Hair and beards from a table; the styles are in `hair.json` (next section but one: how to look at one).
- Hair map: X to the person's left, Y front, crown (0,0), 1 = a right angle; heights in head radii. The same table fits any head.
- `cap` hairline outline, `whorl`, `tone` root/middle/tip, `steps`, `floor` (darkest shade), `seed`.
- `rows`: masses round the whorl, `dict(az=(from, to), count, r=(root, tip), h=(third, two thirds, tip), swirl, w)`. `masses`: single curves `dict(p=[(X, Y, h), ...], w, m=1 mirrored too)`.
- `lock` (or the same keys on a row or mass): a mass is one full body with grooves (`lobes`, `groove` = how dark they are, `thick` = height/width) that ends in one curled point, plus `n` - 1 narrower locks that leave it at `part` and curl on their own (`over` = their width, `splay` = how far they go).
  `wave=(swing, waves)`, a mass can fix its `phase`; `curl=(degrees outwards, sideways, start)`: 110 to 140 flicks up and out, negative rolls under; `tip` (low = long point), `root`, `grow`, `jit` (messiness), `rings`, `sides` (at least 2 x lobes).
- Size: `height` scales all masses that are not `round`, `full=(factor, lift)` lets the ends of the `round` ones stand further out and lifts their middle (head radii), so one style also gives a bigger mane; `lods={"1": {locks, most}}`: a distance model with fewer locks, each up to `most` times as wide; `fit=(half width, half depth, height)` in metres holds the bodies before they curl, `limit=(half width, half depth)` draws the tips in.
- Face free from above: `see` (default 0.45, smaller = further back) pulls locks in front of the face behind a line that rises from the brows, never into the skin. The log prints the share of brows and eyes the game camera sees with the head bent by 0, 15 and 30 degrees; look at it with `shots.mts --only bent`.
- The face file is another artist's: the run stops when its pictures are newer than the mesh, and the finished GLB is renamed into place.
- Two materials: `hair_solid` (bodies, no alpha) and `hair_rim` (cut out: `wisp`s on the edges of the locks, `fly`, `edge`). `loose=0` leaves the wisps away. Faces that nobody can see from outside are deleted, the rest is sorted from outside in.
- `brows`: soft body and tufts instead of modelled brows, `dict(mat, above)` says which old faces go (their place and tilt are kept), `n`, `rows`, `len`, `up` (degrees at the nose), `high`, `thick`, `shift`. The same function makes the moustache (`lip`).
- `tails`: a free bundle, `dict(p=[(left, back, up)] in head radii from `centre`, r=radius along it, count, turn)`; with `keep=1` the hair tie of the old hair stays. `shrink` narrows locks towards their end (hair pulled into a tie).
- `fly` loose strands, `edge` tufts at the hairline, `rim` hair under a hat is pressed inside it, `beard` tone, body height and tuft layers; tufts follow the face shapes.
- Sheet first: `python3 kit/groom_sheet.py OUTDIR`. Colour is sheet x vertex colour.
- Motion: `swing=1` adds chains `hair1a`-`hair1b` to `hair6a`-`hair6b` (children of `head`, no rest rotation, 16 degrees each looks natural). Every hair vertex has `_SWAY` = (reach 0..1.5, phase 0..1, mass number) for a shader instead, and `_FLOW` = strand direction.
- No cut ends: every lock starts round and gathers to a round point (`tip`, `taper`; bigger `tip`, smaller `taper` = fuller end). `over` lifts a lock over neighbours that would hide its middle and show only its tip (`over=0` for hair tied in a tail). Keep `h` of the rows inside `fit`: squeezed rows lie in one another and look like plates. Low masses along the forehead (`h` .10 to .17) close the gap that shows when the head goes back.
- Brows are small round tufts laid on the skin (`cards=1`: cut-out tufts, used for the moustache). The edge of a beard is cut along the line, not along the triangles (`trim`).
- Look from all sides: `filmlab/shots.mts --only turn0,turn45,...,turn0t-25,turn0t25` (t = head bent, + forward).
- Distance: level 1 fewer locks over an inner skin, level 2 one closed skin that measures the near hair (`far_front`, `jag`); `spikes` loose ends of three triangles that break its outline.
- Cost: every face shape is read for every point of a mesh, so brows and beard only carry shapes that move them (`follow`, `least`); one more mesh or material is one more draw, twice with shadows.

### Hair library (`hair.json`, `groom_part.py`)
Recipe: `"hair": {"style": "low-bun", "tones": "black", "beard": "full", "brows": "thick", "set": {...}}`. Names: `styles`, `tones`, `beards`, `brows` in `hair.json`; lengths are head radii, so a style fits every head; `python3 kit/hair_json.py` keeps the file readable.
Look at one in 10 s: `blender -b --factory-startup -P kit/groom_try.py -- kid+freckled@child mop OUT.jpg tones=red brows=thin [beard=full] [morph=smile:1] [lod=2]` (a face of `faces.json` on a body of `bodies.json`).
- Swept back hair: `whorl` where the hair is tied, rows with `r` from 1 to .13, `start` below 0 so locks rise out of the cap, `cap_h` with the last number above 0 so the cap itself is the hairline.
- A back of the head that is not a set of plates: rows with `sym=0`, `swirl` 30 to 60, `tip` 1.25, `root` .34, `grow` .42: locks turn round the whorl, are widest at a third and end long and thin.
- `bald=[share, degrees]` leaves the crown and the forehead free. `onskin=1` lays the edge of the cap on the real skin; without it the skin cuts it as a zigzag.
- `groom_beard.py`: `cheek` and `jaw` = [degrees round the head, height 0 eye to 1 chin]; 90 = front of the ear, wherever the head has it. `clumps` = long tufts that walk down the skin; `roll` = moustache as one body with `lobes` strands. Nothing grows over the lip.
- `groom_brow.py`: a soft body with flat strands on it; `high`, `thick`, `bush`. `hairs` = loose fine hairs over a smaller `core`, for bushy and grey brows.
- **Locks, not slats** (keys of `lock`, off unless asked for): `roll` .4 to .5 lets the section close under its widest place, `sink` .7 to .9 starts the lock in a point inside the hair below, `calm` 1 to 2 smooths bends, `fine` 1 halves the strands. They cure the lock, not its path: a path laid in corners stays a slat, then lay it anew.
- `round` 1 on a mass: points are (degrees round the head, out, up) in head radii from the middle of the skull. For hair that hangs to one line (bob, long back).
- `edge` may be several rows of tufts (`out`, `lift`, `tone`, `keep`, `bare`): short hair that runs out into the skin at the nape. `open` 1 on masses combed away from the hairline: no dark roots there. `uneven` lets a row end at different lengths.
- **Short hair, the rule**: all locks lie at nearly one height over the skull, neighbours fall the same way, roots hide under the row above, the outline is round and the widths vary (`wide` per row). `python3 kit/hair_lay.py FILE.glb` prints steps between neighbours, how far they turn and how rough the outline is; it reports, it stops nothing.
- Correcting single locks without moving the others (keys of a row, by lock number): `skip`, `trim`, `late`, `wide`, `sway` (degrees), `drop` (lower), `alone` (no side locks). `last` = masses laid after all others, for a broad lock under a gap. `dice` on a mass keeps an approved part as it is when something before it changes.
- `peel` 1: side locks leave their lock along its surface and do not break through it. Long swept locks look stringy with it.
- Wreath: `behind` 1 goes on under the back of the ear, `swell` above 1 lets it rise slowly, `fade` as a pair (side, back). Brows: `reach` lengthens the loose hairs.
- The cut-out mark on `hair_rim` is set by `finish.py`, the last step of `figure.sh`. A file straight from `forge.build` shows fine tufts as solid plates: do not judge hair or beard on it.
- `trim` and `late` on a row shorten one lock at its end or its start, `last` = masses laid after all others so that their dice change nothing.
- Which lock is that? Its number is the third value of `_SWAY`; numbers count rows first, then `masses`, then `last`.
- Farthest model: a closed skin plus the `tips` (22) real lock ends that leave it most, so the outline stays that of the near hair.

## Faces (`face_*.py`)
One smooth surface through measured points, driven by one table per base.

**The library** (`faces.py`, `faces.json`): `T = faces.load(recipe); faces.fit(b, T); faces.make(b, T, film)`; every call is listed at the top of `faces.py`.
- Bases: `heroine` (hers alone), `dad grandma zombie alpha kid officer woman man`; the last two are plain grown-ups to build residents from. `skin`, `eyes`, `teeth` = names in the same file; `set` = small changes, -1 to 1:
  `jaw chin cheeks nose nosewide eyes deep hood lids tilt mouth lips smile brow ridge ears age lashes scowl tusks gape` (`lashes -1`: a man on a base with long lashes), `stubble` (0 to 1, only painted: the shadow of a shaven beard), `red` (+ more colour in the lips; .5 already looks like lipstick), `stare` (0 to 1: eyes torn open at rest, and on an infected face a mouth open in a cry), for the skull `crown` (- lower and rounder), `back` (+ fuller between ear and nape), `furrows` (0 to 1: folds across the forehead) and `shine` (- duller); a bald man: `crown -1.4, back 1, furrows .8, shine -.7`; and how the face rests: `grumpy worried dreamy cheerful proud tired` (`face_set.py`; `age` 0 to 1 brings laugh lines, bags, crow's feet).
  Every combination within -1 to 1 is meant to hold: small chin, thin lips or a wide mouth pull less, and what the settings do to mouth and lids at rest a strong mood takes back (`face_shapes.give_way`), so nobody smiles in pain or fights with sleepy eyes.
  The camera of the game looks down on a face: an upper lid at rest lower than 21 degrees above the middle of the eyeball hides the eye. Settings lower it no further; the build raises it and says so. Weariness = `tired` (bags, brows, mouth), not `lids`.
- Numbers are in **head measure**: 1 = a hundredth of the head's height, crown 0, chin 100, x to his left, d forward. `face_table.SPEC` says what each number is. `body.head` and `body.eye` of the recipe give the size in cm.
- All 18 shapes exist on every base: `blinkL blinkR lookUp lookDown browUp browDown smile open sneer fear slack wide blinkMidL blinkMidR closed press bare frown`. A mouth that rests closed bares its teeth with the lips alone, the jaw stays.
- `lopsided` = a crooked mouth at rest, `skew` = a shape that goes further on one side, `brow.pts_r` = a right brow of its own. A little of each makes a person out of a doll.
- Look: `blender -b --factory-startup -P kit/face_look.py -- OUT base=kid+freckled+green body=child head=29 eye=8.4 shapes=rest,happy,afraid,angry,sad,shut [set=jaw:.3] [clay] [close=mouth]` (3 to 10 s a head).
- With library hair: add `style=bob tones=blond [beard=full] [brows=thick]` and `zoom=.84` to the picture command.
- **People ready to use** (`people` in `faces.json`, each with face, body sizes and hair; look at them with `preset=NAME`): `thin-old-man broad-woman long-faced-young-man round-grandmother red-bearded-man small-faced-woman`.
  A new neighbour = the nearest of them with other numbers. Eyes are read first: vary size (`body.eye` 6.5 to 9), distance (`eyes`), depth (`deep`) and lid (`hood`, `lids`), then the resting mood, then nose and jaw. Values up to 1.5 held in every picture so far; look at `happy`, `afraid` and `open*1` of a new extreme face before you use it, the corners of the mouth break first.
- Times on the Mac Mini: a head at rest 6 to 10 s with picture; all shapes 15 to 25 s, zombie and alpha about 2.5 minutes; one new base from an existing table about 10 minutes to the first picture, one more round to finish.
- Teeth: `faces.check(glb)` or `blender ... -P kit/face_check.py -- A.glb ...`.
- A new base: copy the nearest one in `faces.json` and change its numbers. A point must lie near the `skull` curve at its row, or it makes a pouch: 2 units off is a cheek, 5 is a lump.

Order of work
1. Mark landmarks by hand in the paintings: `VIEWS`, `LANDMARKS` (pixels). `face_measure.measure` solves all cameras and one symmetric set of 3D points together;
   above 2 px rms look for a wrongly marked point. A painted "front" is rarely frontal (12 and 1.6 degrees so far), so never read x and y straight off it.
2. Copy the points into the table, build with `clay`, look beside the painting at its own camera, correct the table. `person.sh NAME clay face close`.
3. Export, then `face_finish.py`: flattens the normal map where a blink stretches the lid, asks for the round eye light.

Files: `face_measure` cameras; `face_surface.Surface` depth of any point; `face_sculpt.build_head` which vertex sits where (`layout='face'` or `'person'`);
`face_parts` eyeball, lashes, brows, teeth, skin paint, welded nostrils; `face_shapes` the game's face shapes, built by the same functions from changed numbers; `face_finish` the GLB.

Table `FACE` (sheet pixels: x to the person's left, d forward, y down)
- `line` profile, `points` (x, d, y[, weight]) for the rest, `skull` height above the brows; `rim_hold` how strongly the lid edges pull the surface.
- `eye` centre, radius `r`, `upper` / `lower` lid curves from the inner corner, `splay`; `lash`, `fold`, `lid_upper` / `lid_edge` red of the lids.
- `nose_form` profile; `ball=(depth, row, half width, half depth, half height, blend)` for a big soft nose, `steep`; `nose_patch` rows that are relaid.
- `mouth` half width, row, `smile`, `curve`, `open`, `up` / `low` lip heights, `puff` volume, `tuck`, `dimple`; `teeth`.
- `creases` laugh lines, bags, jowls: `(points, depth, width, bulge, ends)`. Shallow and wide reads as age; deep and narrow reads as a scar.
- `paint` soft colour spots, `red` lips, `seam`, `nostril`; `shapes` overrides per face shape. `BROW`, `IRIS`, `PUPIL` beside it.

Open mouths, far-wrapped eyes (bases `zombie` and `alpha` in `faces.json`)
- `mouth` with `corner` (row of the corners) + `rows` (lip rows as share of the lip width), `power`; `soft_edge=False` pins the outermost row too. `red_low` = [[share of the half width, lip widths], ...]: where the red of the lower lip ends, so that it is a clean arc when the mouth shuts (the skin off the middle slides further than the middle). `cave=dict(deep, wide, up, down, at)` the inside of the mouth.
- `eye_rays` lids that wrap round the temple are looked up from the ball's middle; `settle_on` keeps the skin on the surface while it settles; `lid_thick`, `down` (how far under the chin), `free`, ball `narrow` (towards the bridge).
- `px=K` calms the moves of the shapes: single points that jump against their neighbours are pulled back. Always set it.

Face shapes: how to play them
- **Weights 0 to 1, gain 1.** Shapes are plain offsets in head space, so a head may be scaled smoothly about its joint if the offsets are scaled along.
- **Only the blinks close an eye.** browDown, sneer and open hardly move the lids (on infected they open them), so a threat keeps its eyes open.
- **Blink**: `blinkL/R = w` and `blinkMidL/R = 4 w (1 - w)`, 0 for w < 0. Without the second one the lid cuts through the ball half way.
- **Clean lids** (`shapes.blink.even` in the table, on for `kid`): the lower lid stands further off the ball and the skin round the eye follows the lids evenly, so no ball shows through and no corner crumples when brow, nose and lids push together. `fear.up`, `wide.up` and `browUp.up` add up when somebody is afraid: above about 5 together the upper lid rolls in under its fold and takes the lashes along.
- **Half open lids**: the lower lid stays on the ball (rule in `face_shapes.py`, every base); `shapes.blink.weary` lowers the temple side of a half shut lid, for slanted eyes that look sly when tired. Check: `kit/lid_gap.py -- A.glb B.glb` (every mood, gaze up, level, down).
- **Teeth and tongue**: the row starts at the gap between the front teeth, each tooth has its own length and tone; `teeth.worn` 0 to 1 (0.35 if absent) makes them uneven and yellow. The tongue takes its place from the lower teeth and the jaw, `tongue.y` and `d` count only for faces with pegs.
- **Infected face**: `set.turned` 0 to 1, last in the list: hanging mouth, heavy lids, a V and bared teeth in rage, eyes torn open in fear.
- A quick build without `figure.sh` needs `kit/finish.py OUTDIR NAME --shared-strands`, or fine hair is drawn as solid plates.
- **Dead face**: `slack = 1`, everything else 0, blinks included: lids half closed, jaw slack, no smile.
- **`wide`** tears both eyes open, with the lids on the ball. Never play a blink below 0 instead: that pushes lid and lashes off the eye.
- **Mouths that stand open at rest** have four shut mouths: `closed` (quiet), `press` (lips tight), `bare` (teeth bared, jaw nearly shut), `frown` (corners down). Together at most 1; `open` near 0 beside them; no strong `sneer` on closed, press or frown.
- `browDown` with `v`, `tilt` and `temple` in the table makes a brow that slopes sadly at rest into a real V, lowers the inner lid and lifts the outer corner of the eye.
- Teeth: `blender -b --factory-startup -P kit/face_check.py -- FIG.glb ...` plays moods and pairs, also with the head bent, and fails when a tooth stands outside the mouth. The whole face must hang on the head joint (`face_sculpt.head_weights`), or a nod pushes the teeth through the chin.
- Skin at the mouth: the same run casts rays from five sides, from outside the body, and adds up where the back of the skin shows (a fold, a hole, or a lower lid that leaves the eyeball). More than 150 mm2 in any of the 166 combinations stops the build. It needs the material `teeth`, so it runs before the life rig; on a finished file it may take lashes for teeth. A mouth bag (`cave`) that is too deep lets the throat come through when the head nods, one that is too low or narrow swallows the teeth: look at `open*1.3+sneer*.75`.
- Grim faces: the same run follows the corners of the lips. In anger, pain, effort, fear and sadness they may lie at most 18 % of half the mouth's width above the middle of the upper lip and not above where they lie at rest (line `SMILE`; `--mouth` plays only this). Eyes: `faces.place` refuses a face whose eyes reach more than 2.2 further out than on its base. `kit/face_cases.py` holds the wrong faces that passed once; run it after a change to a check.
- Open mouths (`corner` in the table) are laid out by `kit/unfold.py`: a flat map seen from the middle of the head on which no face can flip. The points of the lip keep their place along the edge in every shape, so shapes add up. A line `faces round the mouth still folded: N shape` means that shape asks for a corner where there is no skin: make it less wide.
- `throat` = [back, front, rows, sag, jaw rows]: the skin between chin and throat. A step at the seam seen from the side: let one or two jaw rows give way too (`man` has 2), then set how low it hangs with `sag`.
- `closed` (open resting mouths only) shuts the lips. A frown is `smile` down to -0.75; teeth and corners follow.
- Upper teeth never move with a shape: they belong to the skull. Lower teeth follow the jaw.
- Look at sums, not at single shapes.

Measured on the Mac Mini: cameras 0.2 s, face build 5 to 6 s, with pictures 10 to 15 s, full export 45 to 65 s. Resident B took about 10 minutes from an empty table to a first lab picture.

Lessons
- Iris about two thirds of the opening is friendly, half of it stares.
- An eyeball must be closed at the back: the lab takes its centre and radius from the whole ball.
- Round the eyes project straight in depth, not radially, or lid rows slide over the ball. Rows of the lid must stay in order in the closed lid too.
- Lashes: many (16), thin (root .2 + 4 % of the length), short in the middle, longer outside. Few thick ones look like thorns.
- Shards at a lip in motion: first count folded faces of the base cage at rest, then compare each point's move with its neighbours', then check the way from base to game mesh. Snapping to the "nearest" film skin mixes up the inner and outer lip.
- Looking up depth radially shifts a low mouth corner by 3 px; lip rows are corrected until they land where the table says.
- A streak in the lab: switch the inputs off one by one before changing the model. The orange comb on closed lids looked like paint and was the normal map.
