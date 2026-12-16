# L1 courier bicycle

Worktree `lane/astra-bike` started at `6cfd8e02` and was rebased onto `64fa406e2`. [L1 comparison sheet](bike.jpg).

## Why the block bike appeared

The manifest assigned `veh.courier-bike` to the static `veh.parcel-cycle` prop. Its packed scene had a body and a front marker but no wheel nodes. BicycleView therefore displayed its emergency placeholder. The before pictures show what players actually saw.

## Design and integration

The four reference sheets show the courier pack, medical patches and service vehicles. I found no pedal bike on them. I used the pack’s teal with orange straps, brass buckles and cream crosses. A sloping cargo tub sits behind the small front wheel. The lower frame carries the steering linkage and a folding stand. The rear rack carries a strapped rain roll and reflector. Other details include tread blocks, spoke reflectors, rim stripes, mudguards, a toothed chainring, platform pedals, grips, brake levers, a bell and a front lamp. Only the motorbike takes the corgi in a sidecar. The pedal bike has a parcel basket.

Rebuild with `npm run assets:build -- veh.parcel-cycle`. The two manifest entries share the same three files. The model contains the trim, so I removed the runtime overlay that hid the tub and duplicated the wheel detailing. One palette material with baked vertex colours and occlusion uses eight draws per tier. No texture maps were added. BicycleView continues to request the near model for the pedal bike on both quality settings.

| Tier | Triangles | Limit | Packed bytes | Game silhouette IoU vs LOD0 |
| --- | ---: | ---: | ---: | ---: |
| LOD0 | 11,052 | 30,000 | 194,020 | 1.000 |
| LOD1 | 4,120 | 6,000 | 79,360 | 0.949 |
| LOD2 | 1,600 | 2,000 | 34,260 | 0.940 |

## Verification

- Validated both manifest IDs with `assets:validate -- --ids veh.courier-bike,veh.parcel-cycle`. The minimum top, front, side or game silhouette IoU is 0.849 using the nightly raster check.
- Decoded each packed GLB with Three and compared world positions against the original `assets/veh.courier-bike/report.json`. All recorded nodes match within 0.000001 m. The longitudinal limits are −1.385681 and +1.411812 m. The width is 0.760 m and height 1.204 m at authoring scale. Root, 0.6 game scale, frozen collision GLB, physics boxes, simulation, ride logic and courier rig are unchanged.
- Captured the D-GROVE bike start from `specs/scenes/qa-courier-bike.json` in headless WebGL2. Four orbit views move the courier clear. The paired follow crops use HIGH and LOW at zoom 1 and 1.5.
- Strict comparison with a fresh run of main at `6cfd8e02` matched all 60 cases. The full JSON files are byte-identical. Typecheck, changed-file ESLint, Blender recipe Ruff, and 112 asset contract and architecture checks passed. Vitest used one worker with a 5,376 MiB heap after the default worker ran out of heap.

## Ridden check after the hotfix

Main merged the pose fix at 43055ef6a. All four hotfix contract tests passed locally against the redesigned model across three LODs. The [ridden comparison](ridden.jpg) uses the L1 Scene Lab bike route through tick 610, from approach to dismount. F0 is the heroine at tier 0 and M4 is the hero at tier 4. Each pair uses the same fitted courier. Only the bicycle GLB changes between the static 6cfd8e02 asset and the redesign.

- HIGH WebGL2 and LOW WebGPU at zoom 1 and 1.5 produced 476 fully mounted samples per redesigned run. The old static model had no mounting nodes. Maximum error was under 0.001 mm at the five authored targets, including the saddle and sole offsets. These measurements track joints and sockets. Side views check the visible contact separately.
- The external astra-motion archive contains bike-f0.jpg, bike-m4.jpg, bike-contacts.jpg and rider-contacts.csv. The additional side camera has fixed radius and repeats the same view at both zoom settings. The pedal bike has no companion sidecar.

## Integration note

Rebased onto local main at `64fa406e2` with the ride hotfix. The courier-bike alias retains the articulated parcel-cycle asset, missing-node diagnostic and all four rider contract tests.

The vehicle audit found the green sedan, green SUV, white pickup, fuel truck and wreck in static roles. The rideable military APC used the convoy carrier with fixed wheels. Rebuilt six wheel pivots and brake lights on the chassis and retained the seat, exits and front marker. This is the unarmed transport. The renderer removes armament from that variant. The three intact and three damaged tiers use 7,672 / 2,612 / 1,052 triangles. Both manifest IDs validated at every tier. The Scene Lab rear-entry test used the existing rear boarding point. See carrier.jpg in the astra-motion evidence archive.

BIKE DONE

Rebased on a00fbf18d with the bike pose fix. Main owns the driven vehicle nodes and the vehicle contract suite. Removed the redundant local transport test and kept main’s carrier files.
