# Four-legged animals

One recipe per animal in `beasts/NAME.json`; it only names entries of `shelf.json`:
`frame` (joints and soft balls of the body), `head`, `ears`, `tail`, `feet`, `coat` (ground colour, spots, `stripes`), `gear`, `state` (`infected`), `nature` (how it moves, `tools/filmmotion/quad/beast.ts`).

Units are centimetres before the frame's `size`: x to its left, forward, up. `m: 1` or `*` puts a thing on both sides. Every ball or cone also says which joints carry it (`b`), which way its fur lies (`comb`) and how long it is (`len`).

1. `python3 clay.py /tmp/SHEET.jpg NAME ..` shape and colours in 10 s, no Blender, no queue. Writes the joints beside the sheet.
2. `node --import tsx tools/filmmotion/quad/check.ts NAME.joints.json` feet, reach, jumps in every gait and act.
3. `sh beast.sh NAME` the finished file and its two light versions (waits its turn at Blender, two minutes of work). `quick` leaves the light ones out.
4. `node --import tsx tools/filmmotion/quad/page/film.mts walk,run,sit --figure NAME.glb [--game 0.6] [--video]` pictures in motion.

Near figure: skin with its own picture (bent, finely painted fur), cut-out tufts from the shared strand sheet, eyes and lids of its own, mouth that really opens, faces as shape keys (`blinkL/R`, `browUp`, `browDown`, `smile`, `bare`, `wide`). Light versions: one mesh, one material, spikes of two triangles instead of tufts.

`over: 1` on a row of the head: it hangs before the mouth and is not cut by it (trunk). `tusk`, `joints` (trunk1..4) in a head; `seat: 1` in `nature`: does not sit.
Not from this kit: the flamingo (two legs, feathers). Gorilla and monkey walk on all fours here; standing up, beating the chest or holding things would need the people's arms.

Fur: `len` over 1.25 grows cut-out tufts, below it the coat is only painted. `cards` in a recipe raises that limit for the body (lion, zebra): small tufts on bare legs look like scales, most of all at night. `fluff` on an ear puts fur inside it. `lock` in a coat gives a mane its own colours.
Many pictures in one turn of the browser: `film.mts --jobs jobs.json` (see its head).

**Long fur lies along the animal** (`coat.follow`): no part of a tuft over 3 cm is further off the shape than .4 cm + a fifth of its length. Measured against `B.rest(P)`, not `rest(P, True)`: the latter leaves the mane out and presses it flat.
**An infected animal is a threat**: `states.infected.form` hangs the corners of the mouth and lowers the lids (shape, needs a build); snarl, brows, ears back and the low head come from the motion (`nature.sick`).
