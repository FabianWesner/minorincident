# Figure wiring verification — 2026-12-23

Reviewed 1fd2caa71 against its parent 1b042d6cc. Found and fixed one additional presentation omission: L10's finale breach can spawn `infected.butcher` (LevelTenEncounters), but that role was absent from its cast. Added it to the presentation cast only. No encounter, count, gameplay or asset changes.

## Findings

- **Verified:** L3 worker Alpha; L6 hoodie and suit; L9 football armor, firefighter, elephant, brute, crawler and screamer resolve to their own figures in live renderer data and inspected captures. These are controlled spawns in the actual levels, not a complete native playthrough. L9 bloated resolves to its own model; the final `game/L9-share--bloated-high.jpg` shows its distinct body, still partially occluded by the vehicle.
- **Verified with limits:** Alpha-fire has matching shared/isolated-material captures in L4. L10 captures show riot cop, cashier, suburban mom and teen skater as their own figures. Source review confirms per-object edge/dye/red-eye bindings and the skater's own face-elevation lookup. This is not a pixel-equivalence proof for every material property. The first outfit probes used an unsupported spawn option and are excluded from evidence.
- **Fixed:** L10 butcher cast omission. A normal `infected.butcher` debug spawn now resolves to `inf.butcher` and is visibly the butcher.
- **Verified with limits:** L1's existing residents resolve to adult-f/adult-m via view-only substitution. The female is visible; the seated male capture is poorly framed. Both Mega looks resolve and draw correctly using controlled actors and the real L10 mission-state selector (`mega-arrived`). Natural full-campaign arrival timing remains unverified.
- **Open, optional:** helicopter pilot has asset/render support but no gameplay placement. No pilot was added because there is no existing pilot actor to restyle without expanding scope.
- **Verified by source search:** no campaign placement was added for `npc.brother`; its generic escort rendering support remains.

## Measurements

One headless Chromium/ANGLE Metal GPU browser at a time through `tools/e2e-lock.sh`; private ports 3379/3380. High quality, WebGL2, 1280×720, DPR 1, seed 1, tick 121, default opening camera. Baseline is the parent of the reviewed commit; after includes the butcher fix. Total renderer draw calls include shadows. These are opening samples, not peak-combat budgets.

| Level | Before → after draws | Before → after entities | Matching simulation hash |
| --- | --- | --- | --- |
| L9 | 125 → 125 | 451 → 451 | c6d38278 |
| L10 | 106 → 106 | 133 → 133 | 70010085 |

Both measured sessions reported no renderer errors. These hashes establish equality at the sampled state, not for every route or full campaign. The sole simulation-file edit in 1fd2caa71 extracts unchanged L9 route/patrol lists into constants.

## Evidence

All captures and raw reports: `/tmp/astra-wirecheck/`.

- `contact.jpg`: inspected L6/L9 sheet (first bloated image obstructed).
- `contact2.jpg`: inspected L3, L1 residents and L4 shared/isolated Alpha-fire.
- `styles.jpg`: inspected riot cop, cashier, suburban mom and skater.
- `fix-mega.jpg`: inspected fixed butcher, ashen and ember.
- `game/`: original 640×720 close-ups; `L10-share--butcher-high.jpg`, `L10-share--ashen-high.jpg`, `L10-share--ember-high.jpg` are the final L10 specimens.
- `before-L9.json`, `after-L9.json`, `before-L10.json`, `after-L10.json`: full state, hash and renderer counters, with corresponding screenshots.

No test suites run, per request. No push, deployment, main or production changes.

Validation: changed-file ESLint and `git diff --check` pass. Typecheck fails on unchanged errors in `tests/shared/render-contracts.test.ts:213,220` (AnimalPose fields) and `tools/figurebench/motion.ts:203` (possibly undefined rush.travel). Temporary capture scripts were moved out of the repository before the final typecheck.
