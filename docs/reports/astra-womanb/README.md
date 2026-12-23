# Woman B mesh refinement

Retains the depot-clerk source reuse in figure.py and the existing rig, animations, fight clips, face expressions and material pipeline. The legacy finished-pack kit is not the installed production backend; reuse/stage.sh builds the authored donor-based figure into game assets and then figurebench.

Reduced shoulder/elbow/knee wound radii and recessed protruding tips. Extended the trouser turn-up inner return upward and inward. Smoothed tail control points without adding geometry. Triangles remain 6360/593/290; LOD0 mid texture is 108598 bytes.

Validation: stage.sh completed (source, GLB, living/infected game bakes, figurebench build). check.ts passed both npc.civilian-woman-b and turned.npc.civilian-woman-b, zero failures. No test suites run. Reviewed target, motion and cuts captures against reuse-experiment-2/target.jpg: no cap leaks apparent in sampled living poses; cut surfaces remain visible, though small. Crawl turn-up opening is reduced. Tail is smoother but still broader and more angular than the reference; lower-tier hair remains coarse. This is sampled visual evidence, not proof for every animation frame.

Captures: /Users/wesner/Workspace/mi-figurebench/results/astra-womanb/{target,close,motion,turned,cuts}.jpg

No upload, score change, push or deployment.
