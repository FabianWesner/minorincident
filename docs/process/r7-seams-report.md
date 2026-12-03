# R7 seams

The initial review inventory was nine grouped veto/contact seams (12 event names) and eight one-caller setter/command families. All nine groups and the named setters are retained as explicit level differences: the tutorial hold, aftermath acquisition, animal-arena response/loadout lock, evacuation hatch/respawn, finale rejoin, rescue boarding and authored contact opportunities depend on the owning level's active story. Applying them to every level would change the authored behavior. No behavior was adopted globally and no fingerprint baseline was re-recorded.

## Changes

- `src/levels/README.md` now requires named, declared seams, including veto events and public commands. There is no sim seam count cap.
- `src/sim/level/seams.ts` records 18 event types, 24 one-caller commands, three public mutable paths and three existing rule/hook exceptions. `tests/shared/architecture.test.ts` checks discovery and owners, boolean preparation methods, veto listeners, setter calls including nested aliases, public field writers, literal/sentinel switches and distinct strategy implementations. The obsolete numeric hook-count fixture is deleted.
- `levels/L5/alphaAcquisition.ts` → `sim/ai/infected/reactions.ts:applyAlphaAcquisition`; `levels/L3/retreatContact.ts` → `sim/ai/infected/humanBrain.ts:tryCourierStrike`; `levels/L4/movingContact.ts` → `tryCivilianContact`. Level listeners now call the shared steps.
- Four follower travel lambdas → two exports in `sim/followers/motionStrategy.ts`; nine redundant `standardSenses` supplies deleted. Shared defaults count once by function identity.
- L10 views no longer check their own level identity. Direct Mega phase field resets → `MegaPursuit.resetPhase` → `sim/ai/megaPhaseReset.ts`.
- The `entryBehindM` exception explicitly describes the armoured-trail profile's offscreen-entry behavior.

## Validation

- Both TypeScript projects pass; lint has zero errors and 118 warnings; lint ratchet remains 1 file-length and 117 function-length warnings.
- Architecture: 10/10 tests pass. Local and required remote engine/shared suite: 60 files, 297/297 tests pass (remote 620.43 s).
- Strict full fingerprint halves: 30/30 + 30/30 identical against the committed baseline. No simulation delta.
- `qa:threat --levels L3,L4,L5 --maxWorkers=4`: branch 8 flags (418.2 s); clean `origin/main` b58db6dd 8 identical flags (339.0 s). L3: density/cap and competent rate; L4: first hold attack and its criterion; L5: follower 12 pace in look/search and missing search pace coverage for 28/31. Both runs completed all three skilled routes. The main comparison checkout was removed.
- No gameplay/tuning change, acceptance baseline update or report-fixture update is included.
