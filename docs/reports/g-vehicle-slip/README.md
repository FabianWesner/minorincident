# Vehicle-contact foot slip

Partial result: scene-gate now runs both vehicle checks even when contact motion fails or terminates by signal. Both results retain their existing summary and overall failure handling. Filtered, sharded and nightly runs retain their existing selection behavior.

## Evidence

- Focused regression tests execute the actual gate subprocess block with mocked child processes: six cases cover success, nonzero exit, signal termination, nightly mode, filtering and sharding.
- No motion code, thresholds, fixtures or sample sets changed.
- The supplied 5.1 cm measurement has **not** been independently reproduced. The 1.1 → 3.4 → 5.1 cm regression has **not** been bisected. No root cause is claimed.
- Static history comparison across December 1–8 shows no gait-phase algorithm change and only nonfunctional/contact-diagnostic changes in CourierGroundContacts; this does not exclude changed simulation trajectories or figure inputs.

## Open items

The brief describes no-browser native checks, but `qa:vehicle-motion` imports `SceneSession` from `tools/scenelab/session.ts`, whose `open()` launches Chromium. `qa:vehicle-campaign-motion` uses the same session through its batch runner. Asked for clarification before running these browser checks. The queued remote contact run was cancelled during rsync (exit 130), before executing QA.

Pending that clarification: reproduce main, bisect December 1–8 using identical fixtures, trace infected-2 against hull contact velocity and gait inputs, fix the proven cause, compare all walkers against main (≤0.3 cm regression), and run/report all campaign cases. Campaign findings are unmeasured, not passing. Full scene-gate was not run because it also launches browsers. No simulation fingerprint update is needed for the gate-only change.

## Browser QA needed

Once authorized, run both existing headless remote scripts via the browser pool. L9 APC `surrounded`, frames 140–145, HIGH and LOW quality, fixture camera/zoom: inspect infected-2's planted soles, step release and hull contact; compare all 60 walker p95 values with main. Run the existing L9/L7-bus/L4-parked/L4-tank campaign motion windows at their authored positions and camera zoom; inspect foot contacts and report unrelated failures separately. Do not change limits or fixture/sample selection.

Validation completed: `npx vitest run tests/tools/vehicle-gate.test.ts --maxWorkers=1` (6/6), focused ESLint on both changed TypeScript files, and `npm run typecheck` (both configurations). Full lint/test/verify and nightly suites were not run for this isolated tool change; browser-dependent acceptance remains outstanding.
