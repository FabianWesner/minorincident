# inf.monkey

The scanned monkey body on the primate rig (`tools/blender/figures/canopy.py`), with coat, tail and paint from `tools/blender/figures/monkey_paint.py`: the target picture in `assets/skin.inf.monkey/paint/` was drawn over a render of this mesh, so it is projected back onto it (`view.npz` holds that pose and camera). Fur tips are existing vertices pulled out along the hair, no added triangles.

Motion is baked by `tools/assets/monkey-motion.ts` on the solver shared with the gorillas (`drawn-contact.ts`). Its stride lengths must match `strides` in `src/assets/viewTraits.ts`. The sick one reaches out with both hands in idle and search. Its moves monkey.grab and monkey.debris are layered on in AnimalMoves.ts.

Rebuild: `npx tsx tools/assets/build.ts skin.inf.monkey`, then `npx tsx tools/assets/bake-figure.ts inf.monkey`, then the mid and low maps with `downscale` of `tools/assets/albedo-low.py`.
