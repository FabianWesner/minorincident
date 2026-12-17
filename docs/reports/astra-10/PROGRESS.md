
[1](1.jpg) L6 abandon at head height, WebGL2 HIGH then LOW at zoom 1. Reshaped the pick, added a ferrule and rolled the blade around the hand socket. Checked axe, bat and machete. Axe source has 5,142 triangles.

[2](2.jpg) HIGH before and after. Reprojected 53 portrait sets with guarded source edges and full scan masks. Filter label coverage separately and use explicit base colour inside 3 m to remove dotted chart boundaries. The same decoded sizes and single promotion slot remain. Original painted shading and some coarse contours remain visible.

[3](3.jpg) Before and after on frozen infected and civilian bodies at HIGH. Refined curved head, hand and forearm edges when freezing the pose, leaving open cuts and UV boundaries untouched. The extra triangles are capped at 25 percent. The silhouette improvement is modest on the coarser civilian mesh.

[4](4.jpg) Both L10 placements at zoom 1, original LOW then revised LOW and HIGH. Both requested the wreck asset. Removed clear-coat reflections on charred vehicles, lowered the tank lamp and broke up the engine deck and skirts.

[4b](4b.jpg) Restored the shared 1.10× Alpha standing fit. Applied the height correction to the screamer silhouette in the same place as its width. The original five-Alpha lineup measures 1.602 m at the crown on both HIGH and LOW in WebGL2, below the 1.672 m limit. The unchanged actor-skins suite went from 1 failure to 15 passes. Typecheck and changed-file ESLint passed. This render-only follow-up came after the fingerprint comparison below.

[5](5.jpg) WebGL2 LOW zoom 1. Sandstone at the zoo, broken rotor stubs and blade debris, card readers and vents on the underground gates, hazard stripe and PARCEL label. Bottom row forces each corn model in order from LOD0 through LOD2 to check the corrected colour sequence.

## Verification

Typecheck, ESLint on changed files, 109 architecture tests, 56 contract tests, nightly LOD fidelity and asset validation passed. Strict simulation fingerprints matched a fresh e4dca6ac1 control in all 60 labelled cases. The runner shares 30 simulations between tier labels. Both runs hit 14,400 ticks on L3 and L7 retry and L8 and L10 complete and retry. Captures used headless WebGL2 on Metal. WebGPU still needs manual review.
