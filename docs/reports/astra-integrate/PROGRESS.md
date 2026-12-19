# Astra integration progress

## 1 · Drive hit reactions on a separate fixed-step Rapier rig

Read the PO checklist, regression notes, E05–07, architecture, test plan and Motion Studio E7, R4 and R5. The six dynamic links are driven relative to the authored pelvis, so existing sim travel and ground contacts own landing. HIGH reserves one courier and two nearby slots. LOW uses the same event clock with procedural offsets. Additional pose work is capped at 24/12 actors and reuses the crowd palette. Restore clears native state.

The WebGPU HIGH Scene Lab knockdown scene passed on rerun after an interrupted dev reload. Inspected frames 0–420. An isolated Node solve with three puppets and joint writes measured 0.113 ms p95 over 1,200 warm samples. Full courier cost in levels remains open. Initial typecheck identified a Rapier quaternion adapter and an invalid status tag, both corrected pending rerun. Need the resolved hit, action deadlines and persistent body fields from combat-body. Current impacts use centre mass.
