# inf.monkey

The scanned monkey body on the primate rig (`tools/blender/figures/canopy.py`), with coat, tail and paint from `tools/blender/figures/monkey_paint.py`: the target picture in `assets/skin.inf.monkey/paint/` was drawn over a render of this mesh, so it is projected back onto it (`view.npz` holds that pose and camera). Short fur tips are existing vertices pulled out along the hair; the long locks of LOD0 are three added triangles each (`locks`), painted by the strands beside them. Belly and nails are painted by position (`belly`, `nails`).

Motion is baked by `tools/assets/monkey-motion.ts` on the solver shared with the gorillas (`drawn-contact.ts`). Its stride lengths must match `strides` in `src/assets/viewTraits.ts`. The sick one reaches out with both hands in idle and search. Its moves monkey.grab and monkey.debris are layered on in AnimalMoves.ts.

Rebuild: `npx tsx tools/assets/build.ts skin.inf.monkey`, then `npx tsx tools/assets/bake-figure.ts inf.monkey`, then the mid and low maps with `downscale` of `tools/assets/albedo-low.py`.

The scan's broad tufts are pressed flat on crown, shoulders and chest (`lay_down`); only the narrow locks break the outline there. In a fall each arm goes limp (`limp` in `drawn-contact.ts`): the elbow is turned to the floor on the side that wrings the shoulder least, and the hand drops flat. On the way there the arm turns joint by joint from the stance (`drop`), and the tail settles clear of shins and feet (`crossed`).

Thrown on its back (`laid`), each arm also seeks the spot on the floor where elbow and wrist both lie. Pale tips and creases outside the belly take the coat beside them (`belly`). The brow ridge is pulled over the eyes in `brows`; lids and the dark rim round the glowing ball are drawn by `softLids` in CrowdMaterials.ts.

The mane's locks are leaves of seven triangles that lie back and lift their tips (`locks`); the other locks keep three. Soles, the coat behind the shins and the light and dark locks over shoulders and back are painted by position (`soles`, `heel`, `wave`). Shot dead (`die`) it lies differently from a knockdown (`dropped` in `monkey-motion.ts`).
