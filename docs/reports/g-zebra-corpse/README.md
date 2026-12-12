# L8 zebra corpse repair

The striped shard appearance had two zebra-specific causes: the older infected LOD0/LOD1 and healthy zebra skins lacked `crowdQuadruped`, so death retargeting applied full dog neck/leg bends; the corpse renderer also retained that older fragmented LOD1 instead of the continuous TRELLIS-derived LOD2 delivered later. The corrected metadata reduces the final head/front-leg bend relative to the body from 25° to 6.25°. The whole rig still rolls 90° onto its side. Auditing the original LOD1 GLB metadata for zebra, lion, lioness, elephant, gorilla, monkey and flamingo confirms zebra was the only one missing this declaration.

`fix-zebra-death-metadata.ts` patches only the GLB JSON metadata and regenerates the zebra crowd bakes. LOD0/LOD1 binary chunks (mesh, skin and texture payloads) are byte-identical to their previous versions. Infected LOD2 already declares the correct contract and its bytes are unchanged. Healthy LOD2 now uses the same retained continuous TRELLIS surface, exported through `s229-zebra-lod2.ts <output> --healthy` without infection paint (628 triangles, one closed component, 65,688 bytes). No body was rebuilt in Blender. The two zebra asset definitions now declare their required corpse LOD. The generic renderer preloads that authored surface before a near batch can freeze a fallback mesh; this also covers Scene Lab model overrides without branching on catalog IDs.

The shared freeze path also retains the pose clip together with its source geometry. Other species share this mismatch: maximum LOD0/LOD2 death-matrix differences are 0.01923 for lion and 0.02796 for elephant (zebra 0.00637). Skin indices must use their source's pose/bind data rather than whichever visible batch happens to freeze them. No shared death articulation was changed. No simulation, placement, layout, persistence, corpse lifetime or fingerprint baseline was changed.

## Evidence and review

![Before and after, HIGH and LOW, scales 1 and 1.5](01-before-after.jpg)

I opened this sheet and the source captures. The top four panels are the supplied main QA baseline (HIGH t14500, LOW t18000). The next four are this lane's final seed-1 native-bot replay after 14500 explicit steps: actual HIGH t14502 and LOW t14501 (inspection advances initial ticks before pause). Camera target is (57.92,0,18.78), offset (10.87,11.17,10.87) divided by scale. The debug overlay is retained. The source full-size HIGH reproduction independently showed the original folded shape before changes.

| Frames | Observation |
| --- | --- |
| Before HIGH, scale 1 | Angular striped flank and crossed projecting legs. |
| Before HIGH, scale 1.5 | Closer view makes the limb folds and thin triangular panels clearer. |
| Before LOW, scale 1 | Same folded outline as HIGH. |
| Before LOW, scale 1.5 | Same crossing legs and angular flank at closer scale. |
| After HIGH, scale 1 | Whole side-lying silhouette, four separated legs and continuous striped flank. |
| After HIGH, scale 1.5 | Connected neck/body and separated legs; no former thin crossing panels. |
| After LOW, scale 1 | Same continuous side-lying silhouette as HIGH. |
| After LOW, scale 1.5 | Same separated limbs and connected flank at close range. |

The final four panels show a healthy zebra fixture at (61,36), after setting its civilian state to finished and health to zero and advancing 180 ticks. I opened the full-size captures and this expanded sheet: HIGH and LOW at scales 1 and 1.5 all show its natural striped coat, continuous side-lying body and four separated legs. The audit was extended to healthy zoo deliveries too: healthy zebra was again the only species missing the declaration.

Additional opened captures show naturally killed zebra 49 and lion 45 in HIGH and LOW. Zebra 49 has a continuous body and separated legs; nearby zebra corpses overlap each other in that view. Lion 45 retains its whole outline; an adjacent lioness overlaps it. These samples do not establish corpse-to-corpse separation for the whole zoo. Raw captures, entity snapshots, transformed vertices and diagnostics remain under `test-results/g-zebra-corpse/` and are not committed.

## Paddock fence measurement

The final frozen zebra 48 has world bounds X 56.80353–60.49084, Y 0.04500–0.77639, Z 17.84117–21.64815. Nearby crowd fence 1890 has collision bounds X 54.78100–56.93323, Y 0.432–2.700, Z 17.975–18.025. Their AABBs overlap at a corner, so AABB overlap alone cannot decide penetration. Transforming every indexed frozen-body triangle into each nearby fence's local frame and testing it against the authored collision box finds **zero triangle intersections**, including fence 1890. Testing against the larger world-space visual AABBs of all nearby fence placements also finds zero triangle intersections, so the visual fence thickness is covered as well. Extending the authored-box test to all 16 nearby placements with collision data also finds zero triangle intersections. Thus the sampled apparent fence overlap does not warrant moving the corpse. This measurement is for zebra 48's actual paddock, not the historical entrance fixture.

## Validation

- New delivered zebra death-pose regression: PASS, both coats, all three LODs and all three corpse clips; checks a whole-body side fall and local limb/neck angles below 15°.
- Existing focused skinning/freezing, death-pose, texture-binding and permanent-retention contracts: PASS (4 tests).
- `npm run typecheck`: PASS.
- `npm run lint`: PASS (existing warnings).
- Headless browser pool, private port 4382, WebGL2/Metal, one browser at a time; final HIGH/LOW runs report no browser errors.
- `sh tools/remote/run.sh "$PWD" -- npx tsx tools/sim-runner/fingerprint.ts --levels L8 --compare tests/fixtures/sim-fingerprint/base.json`: PASS, 6/6 cases identical (HIGH/LOW, empty/complete/retry, seed 1); no baseline re-recorded.

## Browser QA needed

WebGPU remains a manual check. Sample other zoo species and other death headings for visual regression, especially crowded corpse groups. The reviewed seed-1 zebra 48 paddock case at HIGH t14502 / LOW t14501 passes HIGH/LOW scales 1 and 1.5. No corpse was hidden or removed.
