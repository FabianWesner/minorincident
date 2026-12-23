# amb.monkey

The scanned monkey body on the primate rig (`tools/blender/figures/canopy.py`), with coat, tail and paint from `tools/blender/figures/monkey_paint.py`: the target picture in `assets/skin.amb.monkey/paint/` was drawn over a render of this mesh, so it is projected back onto it (`view.npz` holds that pose and camera). Short fur tips are existing vertices pulled out along the hair; the long locks of LOD0 are three added triangles each (`locks`), painted by the strands beside them. Belly and nails are painted by position (`belly`, `nails`).

Motion is baked by `tools/assets/monkey-motion.ts` on the solver shared with the gorillas (`drawn-contact.ts`). Its stride lengths must match `strides` in `src/assets/viewTraits.ts`. Healthy only: grooming and climbing stay in the swing and windup clip slots.

Rebuild: `npx tsx tools/assets/build.ts skin.amb.monkey`, then `npx tsx tools/assets/bake-figure.ts amb.monkey`, then the mid and low maps with `downscale` of `tools/assets/albedo-low.py`.
