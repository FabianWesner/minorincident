# R16 save lane report

## Scope and ownership

- `MissionResult` now contains shared measurements only. `LevelResults` is augmented by L1 and L5–L8 in each owning level package. `MissionUI` renders shared measurements directly and asks the loaded level presentation for its extra rows; L1, L5, L6, L7 and L8 supply those rows.
- Completed results persist only the shared stats. The L5 survivor keys and occupant/rescue snapshots, L6/L7/L8 escape snapshots, and L7 companion snapshot are stored on their giving level's `CampaignLevelRecords` fields. The old `results.LN` payloads migrate into those records when a save loads. L6/L7/L8 validate their transferred civilian snapshots; L7 validates its companion snapshot. L5 continues validating its roster and metro payload.
- `keepArrivingGroup` copies a typed campaign record key. L7 and L8 presets consume the L6 and L7 records respectively. L7→L8 also carries the L7 companion record. Runtime carry-in and finale roster readers now use the same records.
- L4 declares and validates `shelterEntry`, the doorway L4 writes and L5 reads. L5 no longer declares or validates it.
- Reyes is a named `survivorCast` entry (`Private Reyes`). The five-person L5 `survivorRoster` remains the authored L5 list, so adding a zoo cast member does not make L5 look for an un-authored hiding place. The side-table label was removed.

The result fields are level-owned presentation data; shared UI does not branch on their names. Completion recording uses the existing `LevelCampaign.recordCompletion` seam, now declared for L6 and L7 too. The handover payloads are ordinary level-owned campaign records. No new per-level behavior is encoded as a shared flag.

## Save evidence

The existing save-decoding test now walks every committed file under `tests/fixtures/saves/`, including compressed QA fixtures, the metro fixture, and each save string in the b59/b60 compatibility campaigns. Every campaign loads, encodes, reloads, and reaches byte-stable encoding plus semantic equality. The same test synthesizes a legacy L5–L8 `results` payload and proves migration to the owner records with snapshots removed from results.

Focused progression assertions exercise L5 completion, L6 record storage, the L7 preset handover, L7 record storage, the L8 preset handover (including the companion), and L8 record storage. The nightly L1→L10 campaign contains additional runtime handover assertions, but currently stops in its geometry preflight before running the campaign (details below).

## Checks

- `npm run typecheck` — passed.
- `npm run lint` — 0 errors, 118 warnings; `node --import tsx tools/qa/lint-ratchet.ts` — passed.
- `npx vitest run tests/shared/architecture --maxWorkers=2` — 12 files, 40/40 passed.
- `npx vitest run tests/engine/save-progression.test.ts tests/engine/campaign-credits.test.ts tests/shared/architecture --maxWorkers=2` — 14 files, 57/57 passed.
- `node --import tsx tools/sim-runner/fingerprint.ts --levels L1,L2,L3,L4,L5 --strict-full --compare tests/fixtures/sim-fingerprint/base.json` — 30/30 identical.
- `node --import tsx tools/sim-runner/fingerprint.ts --levels L6,L7,L8,L9,L10 --strict-full --compare tests/fixtures/sim-fingerprint/base.json` — 30/30 identical. The baseline fixture was not re-recorded.
- `npx vitest run tests/engine tests/shared --maxWorkers=2` — 82 files, 373/373 passed locally.
- `node node_modules/vitest/vitest.mjs run --project default --configLoader runner --maxWorkers=4` — 89 files, 399/399 passed. The repository `npm test` wrapper first hit its built-in 240-second batch budget; the direct run of the same default project completed successfully in 156 seconds.
- `git diff --check` — passed.

The required remote wrapper was attempted, but no Hetzner runner is provisioned/healthy and its Mac fallback does not admit `tests/engine` or `tests/shared`. The same command passed locally at the repository's 2-worker cap.

The full `tests/nightly/campaign.test.ts` currently fails before campaign simulation in `megaBuildingOverlap()`: authored pursuit links overlap static colliders on the L10 route. The reported links include `cure-route-25 -> cure-route-26` and `cure-route-40 -> cure-route-43`. The focused save progression assertions pass, but the nightly runtime handover assertions need a rerun after that preflight is repaired.

## Browser QA needed

This sandbox has no browser listeners. Run:

- `npm run test:smoke`
- `npm run scene:gate`

The touched result screens are L1, L5, L6, L7 and L8.

## Merge baseline

At start, `HEAD` and `origin/main` both pointed to `4a139c6d03e409760f9a6b55874340e3325a98da`; no origin/main merge was needed before the gate.
