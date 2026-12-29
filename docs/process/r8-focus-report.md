# R8-3 focus retention — r8-focus

## Change

`InfectedSystem.retainsFocus` is the shared owner for authored-order retention, same-target sightings, completed-approach
sight holds, respawn restoration and L7's unconditional retention. `LevelRules.infected.focusRetention` provides a neutral
default and the existing per-level distinctions as data. L3/L4 keep the same-target focus hold; L8 also requires its
authored order to hold; L6 keeps any completed approach's sight and restores its released courier focus through shared
respawn; L7 retains any prior focus.

Removed `hooks.infected.sightingFocus`, `human.perceiving`, its catalogue entry and all four listeners, the old strategy
module, and L6's `focus.released` listener/event. Updated the seam catalogue, rules guard, and level architecture note.
The architecture assertion pins the complete L1–L10 focus policy table so new one-level values cannot silently appear.

## Evidence

- Strict fingerprints against the unchanged base: L1–L5 **30/30**, then L6–L10 **30/30**; **60/60 identical**.
- TypeScript checks: `npm run typecheck` passed.
- Lint: 0 errors, 118 warnings; lint ratchet passed at `max-lines=1`, `max-lines-per-function=117`.
- Architecture guard: **14/14 tests passed**.
- Engine/shared suite: **303/303 passed** with four workers (direct local Vitest invocation).
- The prescribed remote wrapper had no healthy Hetzner runner and its local fallback is unavailable in this non-macOS
  container. The same engine/shared Vitest command passed locally. No worker was provisioned.
- `qa:threat` ran for L3/L4/L6/L7/L8 in 312.6 s. The audit completed with **22 acceptance fail flags** (recorded in
  `test-results/qa-threat/README.md`); it is calibration evidence, not a clean pass. The local report notes source differs
  from main because of this lane's edits.
- The first local engine/shared attempt lacked the sparse-checkout-excluded tracked flamingo skin asset and failed only
  its render-contract test. Restored that existing tracked asset from `HEAD`; the complete rerun passed.

No fingerprint fixture was changed. `HEAD` was already equal to `origin/main` before implementation, so no merge was
needed before the final checks.
