# R16 crossguard report

## Changes

- `tests/helpers/architecture/entityFieldWriters.ts` resolves the declaring level for augmented entity fields through the TypeScript root symbol and gives augmented members stable interface paths. `tests/helpers/architecture/levelOwnedReads.ts` checks concrete level-package reads and writes, including property access, element access and destructuring. A cross-level access now fails unless its field path, declaring level and reader/writer levels are declared in `levelSeams.crossLevelFields`.
- The initial live scan reported 46 cross-level accesses that the previous shared-only scan did not cover. The final live scan reports 0 undeclared accesses. The catalogue has 15 entries for campaign hand-overs. Its keys use interface paths and its entries state the numeric declaring, reading and writing levels.
- The fixture covers an L4 write to an L5-declared field, an L5 destructured read of an L7-declared field, declaring-level resolution to L7, and a declared hand-over that permits the L5 read while the L4 write still fails.
- The view-seam detector now catches `const { registry } = this`, renamed destructuring, aliases of `this.registry`, and destructuring from the registry. A synthetic fixture covers all four forms (R16-m7).
- Removed L8 and L9 reads of L10’s `infected.pursuit` member. The L8 shot-response and L9 bridge-collapse paths cannot contain L10’s persistent Mega; the R16-sim fingerprints confirm those reads did not affect simulation outcomes.
- Declared the legacy `LevelResults.survivors` fields in L6 and L8, the levels that consume those records during their own save migrations.

## Hand-over catalogue

The 15 entries cover L1 campaign world state into L2; L4’s shelter doorway into L5; L5’s survivor roster and metro occupants into L6 and the later L9 standalone transport; L6’s escaped group into L7; L7’s escaped group and companion into L8; and L9’s committed crash record, removed weapons, corgi and research companion into the L10 continuation. L8 also reads the committed L9 crash record so replay cannot replace the consumed transport.

## Validation

- `npx tsc --noEmit -p tsconfig.json` — passed.
- `npx tsc --noEmit -p tsconfig.sim.json` — passed.
- `npm run -s lint` — 0 errors, 118 warnings.
- `node --import tsx tools/qa/lint-ratchet.ts` — passed: 1 max-lines warning and 117 max-lines-per-function warnings, within the ratchet.
- `npx vitest run tests/shared/architecture` — passed: 12 files, 42 tests.
- Strict full fingerprints against `tests/fixtures/sim-fingerprint/base.json`, run sequentially — L1–L5 30/30 identical; L6–L10 30/30 identical. No fixture was re-recorded.
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared --maxWorkers=2` — unavailable, exit 69: no healthy Hetzner runner is provisioned. The wrapper also refused local fallback with `MI_LOCAL_FALLBACK=1`.
- Direct local fallback `npx vitest run tests/engine tests/shared --maxWorkers=2` — 83 of 84 files passed (378 of 379 tests). The remaining test, `tests/shared/render-contracts.test.ts`, fails because `assets/inf.flamingo/model.skin.glb` is missing. This unrelated asset was not generated or changed.

## Browser QA needed

- `npm run test:smoke` — not run because this environment has no browser listeners.

The required remote engine/shared gate is not green yet: the remote runner is unavailable and the local suite has the missing flamingo asset failure. The code, architecture fixtures, and fingerprints pass; completion still requires a green common gate.
