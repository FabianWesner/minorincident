# Combined figure experiment — 2026-12-23

Decision: stop at the prerequisite review, as requested if either method clearly failed. No combined figures were built. The existing kit woman-b fails the target-quality requirement; image-model painting has not demonstrated a quality improvement. This is a rejection of these prototypes for rollout, not proof that either technique can never work.

## Evidence reviewed

Read both reports in `results/reuse-experiment/report.md` and `results/texture-experiment/report.md` and visually inspected their comparison sheets. The sheets below are unchanged copies of existing experiment evidence, not new combined results. No new images or external APIs were used.

![Kit woman-b: target, legacy individual, kit](woman-b-prerequisite.jpg)

The kit preserves the mechanical mesh/rig contract, but its woman-b lacks the target bun, glasses, rolled cuffs, neck pouch and leather shoes. Hair is visibly patched; the reuse report explicitly calls this unacceptable final art. Painting cannot supply missing silhouette and accessory geometry. Elderly reuse preserves an already-authored figure; its historical 84 score does not establish new-figure quality.

![Texture trial: baseline, projected painting, target](texture-prerequisite.jpg)

The texture trial reports no demonstrated improvement over scratch-a. The sheet shows weaker clothing contrast after projection. View-transition patches and inconsistent registration remain documented limitations, and the face had to retain baseline paint. Historical scores 73 and 85 are not new independent evaluations. The inherited construction-worker triangle and mid-map figures also do not demonstrate compliance with the pedestrian kit budgets.

## Quality and time comparison

| Method | Reported time per figure | Quality evidence |
|---|---|---|
| Kit elderly | About 1 minute configuration | Preserves existing authored geometry; no new score |
| Kit woman-b | About 7 minutes configuration | Missing target features and unacceptable hair patching |
| Image projection on construction worker | About 7 minutes observed prototype; 10–20 minutes estimated repeat | No demonstrated improvement; face protection and cleanup required |
| Code painting | Comparable isolated timing unavailable | Existing baseline remains the comparison; no controlled timing trial |
| Combined pipeline | Not attempted | Prerequisite quality failure; no score or speedup claimed |

These earlier session estimates exclude or do not reliably allocate shared setup, production cleanup and independent judging. Adding their times would not yield a measured combined minutes-per-figure estimate. This review stopped well within the 75-minute limit.

## Recommendation for remaining figures

Retain code-built geometry and code painting as the current baseline. Reuse complete approved bodies and their rig/semantic data where the target actually matches. Author the missing clothing, hair, footwear and accessory geometry before treating the kit as a general production authoring system. Do not roll out image-model projection across the remaining figures on this evidence.

A future separately authorized pilot should first fix woman-b geometry and hair UV quality, then establish a clear matched-view improvement from painting while preserving face registration. Compare against code paint with measured end-to-end time, independent visual review and the actual per-figure budgets before rollout. The existing reports describe sampled clips/cuts/burning coverage, not exhaustive face or continuous-motion verification; this review makes no new preservation claims.

## Delivery

Report and existing evidence sheets copied to the requested `mi-figurebench/results/combined-experiment/` directory and versioned under `docs/reports/combined-experiment/` on `lane/fig-u`. No merge, push, production/hosted artifact update, tests, builds or figure changes were performed.
