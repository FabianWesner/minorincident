# R8-1 seam catalogue report

The catalogue's former `exceptions` block is now `hooks` and contains declared level-owned behavior. Rule-data scanner exemptions are test-local and keyed by file and rule leaf. The L5 senses methods are declared once for their real owner; the artificial nine-level implementer injection is gone.

The six shared switches were resolved as follows:

- Concealed sight and companion braking use explicit numeric values in every level, including neutral values.
- L3 owns regular-infected spawn selection; L1 owns its courier melee tuning.
- L5 owns its companion contact observation, state updates, route and escort decisions. Its four level-written companion fields are declared in `entityFields`.
- L10 owns ordered-trail introduction and respawn policy; profile data supplies the starting distance.

The L6, L7 and L8 focus-retention variants were shared-code switches, so their decisions and the L6 focus restoration moved to declared level hooks. The shared `authored-or-same-target` policy remains used by L3 and L4; all levels state their policy explicitly.

Validation is recorded below after the final gate completes. No fingerprint baseline was recorded in this lane. The branch was fast-forwarded to origin/main at d2e33f3b, which includes the entity-state baseline update.

Validation after merging origin/main:

- `npx tsc -p tsconfig.json --noEmit` and `npx tsc -p tsconfig.sim.json --noEmit`: pass.
- `npx tsx tools/qa/lint-ratchet.ts`: pass, 0 errors and 118 existing warnings.
- `npx vitest run tests/shared/architecture.test.ts`: 16/16 pass.
- Strict full fingerprint against main's `tests/fixtures/sim-fingerprint/base.json`, L1–L5 then L6–L10: 30/30 + 30/30 identical (core and full).
- `sh tools/remote/run.sh "$PWD" -- npx vitest run tests/engine tests/shared`: 64 files, 324 tests pass. The first pre-merge attempt lacked the tracked flamingo skin in the sparse worktree; restoring that file from the main checkout made the post-merge run pass.
