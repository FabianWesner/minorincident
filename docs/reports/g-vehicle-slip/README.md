# Vehicle-contact foot slip

The cheap foot solver now retains each foot's touchdown rotation along with its touchdown position, including through phase wrap. `scene-gate` runs and reports campaign motion independently of the contact check's exit status. No limits, fixtures, sample sets, actor statistics, simulation code or assets changed.

## Root cause and bisect

`GroundContacts` latched the landing point at 82% of swing but continued interpolating the foot rotation toward the body's changing heading. Its orientation was also reset to the current body heading at phase wrap. At the APC hull, a slowly moving actor could therefore turn a shoe already inside the 1.2 cm contact band. The failing trace at frames 183–187 shows the right foot marked `landed: true`, with identical horizontal targets and a changing rotation. The fix holds both position and heading through touchdown and stance.

The original HIGH surrounded result was reproduced exactly: infected-2, 21 contacts, p95 5.1 cm, maximum 5.6 cm, worst contact starting at frame 183. LOW measured 4.4 cm p95. The fixed values are **0.5 cm HIGH / 0.4 cm LOW**.

Historical source snapshots, original authored layouts and the unchanged surrounded fixture were measured in both tiers. The first-parent bisect found the following adjacent changes; full commit IDs and measurements are in [bisect-summary.json](bisect-summary.json).

| Before | First changed commit | HIGH infected-2 p95 |
| --- | --- | --- |
| `0164ccd1` | `7f98cde9`, per-entity RNG (December 1) | 1.1 → 1.5 cm |
| `9de3df7f` | `d4b39a9a`, shared steering driver (December 1) | 1.5 → 3.4 cm |
| `1c113af1` | `92ccfde8`, turn-braking merge (December 8; implementation `ed7c5871`) | 3.4 → 5.1 cm |

The initial RNG change altered the generated look and motion; the earlier 1.1 cm actor used the elderly model, whereas the later actor uses woman-b. Steering changes then altered its resolved motion against the hull. These changes exposed an existing contact-rotation defect; reverting routing or changing the generated look would hide it. The correction is confined to the foot solver.

## Contact results

**16/16 HIGH/LOW fixtures pass**, including clinging's airborne and boarding proofs. The original source baseline is `a4fe5318`; current main `eea97f46` differs from that baseline only in documentation. All 60 grounded walker tracks were compared individually; the other eight tracks belong to the separate clinging checks.

- Highest fixed grounded p95: **1.1 cm** (limit 5).
- Largest increase against main: **0.1 cm**, for reach-recovery infected-5 in both tiers (0.9 → 1.0 cm; allowance 0.3).
- No other walker exceeds the allowed regression. Full per-actor comparisons are in [contact-summary.json](contact-summary.json).

Checks used the existing scripts, with one authored scene per reservation, both tiers and all original frames/actors. They are headless browser checks despite the brief's “native/no browser” description. Remote attempts encountered a disappearing pool and then SwiftShader's ten-minute cap; focused checks used the Mac's headless Metal pool with one browser at a time. Raw captures and tracks remain under `test-results/`, outside Git.

## Campaign results

All eight windows ran with their original frame counts and samples, sourceStable true, and one common runtime hash. **Overall campaign result: FAIL (4/8 windows pass)**. Grounded motion rows satisfy the original limits. Results and pre-fix comparisons are in [campaign-summary.json](campaign-summary.json).

| Campaign case | HIGH p95 / max cm | LOW p95 / max cm | Result |
| --- | --- | --- | --- |
| L9 | 2.3 / 5.9 | 2.3 / 5.9 | FAIL: unproven hatch actor 214 |
| L7 bus | 0.4 / 0.8 | 0.2 / 0.8 | PASS |
| L4 parked | 0.7 / 0.9 | 0.5 / 1.4 | PASS |
| L4 tank | 1.4 / 2.2 | 1.2 / 2.2 | FAIL: two unproven collision corrections |

Remaining findings, reproduced identically on pre-fix a4fe5318 in both tiers:

- L9 hatch/hull-ground/214: 58 samples, zero grounded contacts, classified unproven; samples contain alpha-pounce and get-up across frames 5903–7102. Peak foot clearance is 264.8 cm.
- L4 tank collisionM/198: one visible sample at frame 854 / tick 5175, zero contacts, classified unproven. At approximately (-13.13, 23.74), resolved speed is 127.1 m/s and the collision correction is 0.823 m.
- L4 tank collisionM/282: six visible samples around frame 961 / tick 5282, zero contacts, classified unproven. At approximately (-13.12, 23.84), resolved speed is 125.9 m/s and the first collision correction is 0.598 m.

The tank observations include approximately two-metre single-frame displacements and sparse visibility. They are separate findings, not a reason to waive the gate. None is the planted-foot rotation defect; no further simulation, classification or sampling changes were made.

## Validation

The touchdown-turn regression failed before the fix and passes after it. Together with the six scene-gate subprocess cases, focused tests pass 7/7. The 45 render-contract tests also pass after restoring their existing flamingo GLB from the sparse checkout. Typecheck, full lint with a 4 GB Node heap (0 errors, 118 warnings), and git diff --check pass.

The exact npm run verify -- E31 command ran remotely with its test child capped at one worker. That full gate is **not green**: lint exhausted the default 2 GB Node heap, and npm test exceeded its unchanged 240-second budget (exit 124). The slim checkout initially omitted the flamingo test asset; it was restored byte-for-byte from Git and its failed contract then passed in the focused 45-test run. Full tests did not finish. No test budget or worker cap was relaxed. The receipt is test-results/epics/E31/checks.json.

No simulation fingerprint re-recording is needed: the simulation is unchanged. No push, merge or deployment.

## Browser QA needed

L9 APC surrounded, frames 175–205 (especially 183–195), HIGH and LOW, game camera zoom 1.5: inspect infected-2 behind the hull for a stable shoe heading at touchdown and an ordinary lifted turn on its next step. Check clinging boarding and reach-recovery with the same authored cameras. Manual WebGPU presentation review remains separate from the measured headless WebGL2 results.

For the remaining campaign findings, inspect L9 frames 5903–7102 at (376, -222), zoom 1.5, HIGH/LOW, during the leaper pounce/recovery beside the APC. Inspect L4 tank frames 854 and 961 (ticks 5175/5282), around (-13.1, 23.8), HIGH/LOW, authored zoom 1.5, for abrupt body displacements and contact coverage.
