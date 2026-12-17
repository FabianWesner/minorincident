# Metro wall review

[Matched eye-level views](walls.jpg) on headless WebGL2 with Metal. The columns pair local main 92ac73f83 with this change. Each stop uses the same camera offsets from the target face, 0.3 m, 1 m and 3 m. HIGH appears above LOW. At the stairs the inner retaining edge also crosses the sight line. L9 shows the fixed driver view and instrument crops on each tier. I left the cab unchanged after checking the fasteners, trim, glass and gauges.

The old gate and recesses exposed flat colour. The flashlight clipped the pale station glaze, and the outdoor paving shader stretched along the stair edge. At the closest exit stops the player cutaway even opened a view through the wall. The replacement shares one 512² mipmapped relief texture across the L6 architecture (about 1.33 MiB RGBA including mips). Its channels hold slopes, roughness and reflectance. The shader projects in metres, compresses close highlights and keeps those walls solid. Ribbed diffusers dim near the eye. No new geometry, camera or simulation changes.

## Verification

Typecheck, changed-file ESLint and 47 station wall and render contract tests passed. After a default heap exhaustion the serial architecture run with a 6 GiB heap passed all 109 assertions but failed the packages-and-cycles cost hook (64 programs against 57). That file passed all 35 tests and its cost hook in isolation, with no change to the guard. On bf655b759 plus the wall fix the full serial rerun passed all 13 files and 109 tests including the cost hook.

The tracked simulation reference lacks LOW rows and differs on HIGH. All 12 L6/L9 tier-labelled cases matched fresh strict controls from both 92ac73f83 and the rebased parent bf655b759 (six simulations per build, tiers paired). The intervening pathfinding change left the renderer unchanged. L6 retry hit the tick budget on both revisions and their controls. WebGPU remains a manual check.
