# Pedestrian reuse experiment

Use an existing authored body by default. A config selects its self-contained
production figurebench pack, proportions, palette and optional donor mesh slot.
No TRELLIS geometry is used. Outputs are experimental workbench packs, not a
replacement for the production asset pipeline.

```sh
nice -n 10 npx tsx tools/figurebench/build.ts
nice -n 10 ~/.venvs/3dpipeline/bin/python tools/blender/figures/reuse/kit.py \
  tools/blender/figures/reuse/woman-b.json --out /path/to/results/packs
nice -n 10 npx tsx tools/blender/figures/reuse/capture.ts /path/to/results
```

Run elderly.json similarly before capture. The capture tool routes only its
own browser context to the experimental packs and releases that context.
It does not publish or overwrite production packs.

`sheets.py` is the actual adult-m sheet/weight primitive library. Adult-m and
elderly now import it, including target-picture projection fitted to their own
captured camera and head frame. Existing figure topology is unchanged by that
extraction. New authored parts can use the same Body, tube/grid semantics,
roles, winding and per-vertex weights through the existing sculpt/paint build.

The mesh backend uses **existing geometry**, not another sculpt: body/rig,
clothing, shoes, hair and hats stay with their base until a named joint/role
slot replaces them. Replacement geometry is transformed through the two bind
frames, with joint indices mapped by name. One replacement slot per config is
supported. Palette changes select exact alpha labels. Atlas donors are packed
inside each calm/panic panel so the shader's half-width offset still works.
Skin, turned panels, cuts and burning labels retain their integer alpha IDs.
The donor's source face model is carried with the pack to the workbench shader.

Triangle caps are 6500/600/300 and every mid map must be <=150 KiB. Optional
hair reduction changes only rigid head feature geometry; face topology is
preserved. This coarse semantic selection cannot distinguish every tiny hair
accessory or stump from a head feature: review cuts after any such reduction.
A new material/draw call is not created. Preserve the donor rig's animation
palette and timings rather than rebaking clips for each outfit.

Limits: this is a prototype at the baked-mesh boundary. Shape changes are
rigid joint-local fitting, not a full body morph system. It does not author
new garments automatically, recover individual sewing panels from a merged
mesh, or create a missing bun, glasses, handbag or boot model. Mesh slots reuse
such details when a compatible code-built donor exists. UV transfer during hair
reduction uses nearest source vertices and can lose strand detail. The report
records visual shortcomings; a successful mechanical reuse is not a quality
approval. Do not install the experiment as production art without that review.

Dependencies are the existing pipeline Python environment (NumPy, SciPy, Pillow)
and fast-simplification 0.2.0 (MIT, installed package license verified). No new
package was installed.
