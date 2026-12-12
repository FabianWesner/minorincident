# L8 zebra corpse investigation

No fix was made. The supplied `docs/reports/g-qa-stale/01-zebra-corpses.jpg` is absent from this worktree, so the reported pose has not been independently reviewed. The historical measurements in commits 256bf02a and 6713fef4 describe a different entrance fixture (zebra 426), whose measured geometry cleared its nearby fence; they do not establish clearance for zebra 48 at (57.92, 18.78).

The shared retargeter in `src/render/characters/clips.ts` rolls the whole quadruped rig for `animal-death` and softens local joint articulation for skinned animals. This is a lead, not a confirmed root cause. The frozen bake, actual selected death pose, other species, and paddock solid geometry still need inspection. No contact sheet, validation, or fingerprint comparison was produced.

## Browser QA needed

Reproduce L8 zebra 48 near (57.92, 18.78) at ticks 14500 and 18000. Capture HIGH and LOW at zoom 1 and 1.5, inspect the other animal corpses, and compare the zebra's frozen world-space vertices against nearby solids. After a fix, review a before/after contact sheet at the same settings.
