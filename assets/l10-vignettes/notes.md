# L10 vignette asset batch

Reproduce locally from the repository root with headless Blender and Node.

```sh
blender --background --factory-startup -t 1 --python-exit-code 1 --python assets/l10-vignettes/build.py -- --batch
python3 assets/l10-vignettes/atlas.py
node --import tsx/esm tools/assets/l10-vignettes.ts
blender --background --factory-startup -t 1 --python-exit-code 1 --python assets/l10-vignettes/render.py
```

The small Blender props use the limits recorded in `build-report.json`. The table in `delivery-report.json` gives the actual geometry and bytes for all 33 deliveries. The current production worker's skinned crowd bake supplies the three static poses. The exporter keeps the pose colours, quenches the eyes through StaticCorpses, and simplifies the frozen poses to 1,000 / 830 / 410 triangles. The worker's original generator is `assets/skin.inf.common-worker/build.py`. The export fits the existing footprints and leaves the district collision bake untouched.

The cow shares the farm stock builder, with a dairy coat, horn and resting muzzle. Each distance uses authored geometry and fits the original envelope. The two car shells use the touring car and taxi wrecks. Helicopter reuses the army helicopter, rolls the hull, detaches the bent rotor, and turns off emissive lenses. Vehicle derivatives retain fixed physics-only colliders.

The atlas contains only the two verbatim environmental messages authorized in `docs/design/story-script.md`, plus spent casings and cold ash. Runtime cells 0/1 are writing, 12/13 are scatter. CPU Cycles renders are generated in `docs/reports/eg-l10-vignettes/assets/`; screenshots remain local under repository ignore rules. These are asset inspections, not game captures.
