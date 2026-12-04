# R12 Mega state — work in progress

The lane is incomplete; this report records current evidence, not acceptance.

## Implementation

- Seven serialized pursuit fields moved from `src/sim/ai/types.ts` to L10's `mega/actorState.ts` module augmentation. This is a declared L10 behavior seam, preserving the existing snapshot names.
- Three absolute deadlines moved out of the shared entity descriptor. L10 supplies `entityTicks`; registration publishes contributions and a cached fold composes them with shared descriptors. Restore and coverage checks consume the same schema.
- Alpha-special and support admission now use separate ClaimPoints and completion commands.
- `bindL10LabFixture` installs pursuit hooks and actor presentation together; bare Mega Scene Lab and the health-bar fixture use it.
- Stale MegaPursuit ownership comment removed.

## Current evidence

- TypeScript app and sim configurations passed.
- Tick descriptor coverage across all levels passed (1 selected test). L10 real live-save resume round trip passed (1 selected test). Existing L10 legacy-save migration/resume passed (1 selected test). Bare lab pursuit and actor-state tests passed (5 tests).
- Original seven-field shared-declaration probe passed: seven out-of-invocation reads rejected, declared invocation reads accepted. Live invocation metadata wiring remains outstanding.
- `git merge origin/main`: already up to date at e24c08b8.
- Lint: zero errors, 118 warnings; lint ratchet passed.
- `tests/engine/l10-actor-state.test.ts`: 4/4 passed, including serialized pursuit state with deadline rebasing and unchanged relative weak ticks.
- Existing architecture suite: 20/20 passed. Level-declared records are handled by the new declaration-location read guard; the existing shared-field audit now consistently excludes both their owners and catalogue entries. No field-name allowlist was introduced.
- New guard fixtures cover augmented access, optional access, parameter destructuring and `in`. The fixture test passed after fixing its module path and parameter handling. The full strict scan is red on existing shared reads of level-declared event, presentation, fixture and tooling members. No allowlist was introduced.

- Separate support/Alpha ClaimPoint regression test passed: a nested support ask cannot consume the Alpha-special claim.
- Remote engine/shared suite: 340 passed, 4 failed (strict declaration read guard; missing flamingo GLB; navigation and L4 outside-wire timeouts). Navigation passes in isolated remote rerun. Restoring the missing tracked flamingo GLB from HEAD made the focused test pass both locally and remotely. L4 outside-wire also passes in isolation under its unchanged 300 s timeout (263.41 s test-file duration). Every launched process has finished. Logs: `/private/tmp/r12-mega-remote.log`, `/private/tmp/r12-mega-remote-navigation.log`, `/private/tmp/r12-mega-remote-flamingo.log`, `/private/tmp/r12-mega-remote-l4.log`.

## Guard migration follow-up

- The guard now canonicalizes mapped symbols and handles constant-key bracket access, string-key renamed destructuring, and non-null receiver types. Seven augmentation read shapes and the original seven-field invocation probe pass.
- Common event envelopes now reuse the existing `EventRecord`, parameterized by event name. `type` and `tick` are neutral shared event data supplied by all events, not level policy switches. Payload fields stay in their owning level declarations. Runtime event construction and dispatch are unchanged.
- This reduced the strict live declaration-read violations from 237 to 66 without an allowlist. Remaining violations are in Scene Lab/tooling, L9 vehicle presentation and campaign saves, and generic audio payload reads. Current diagnostic output: `/private/tmp/r12-level-read-envelope.log`.
- The more complete event type exposed `props.alarmsArmOn` as a single-level event switch. Removed that shared rule and moved the blast binding into L1, calling the existing shared `armAlarms()` API (also used by L2). This is level-owned policy through an existing shared command, not a replacement flag.
- After these changes: app/sim TypeScript pass, architecture 20/20 passes, lint zero errors and ratchet passes (118 warnings). Final fingerprints must be rerun after implementation completion; earlier fingerprint evidence predates this L1 binding move.

## L10 probe ownership follow-up

- Moved Mega sample collection, report formatting, and temporary reference-model mutation from shared Scene Lab into `src/levels/L10/labProbes.ts`. Shared clients invoke three declared tool capabilities; the payload/state inspection lives in L10. No simulation algorithm was copied.
- The moved sampler uses the existing deterministic distance helper, as required for level code. This affects diagnostic measurement only.
- Strict declaration-read violations reduced from 66 to 55. Current output: `/private/tmp/r12-level-read-labprobes.log`.
- `infected.model` now has two authored writers: L4 appearance preservation and L10 temporary reference captures. Its runtime declaration records both owners, replacing the obsolete single-writer entity declaration.
- Fixed a view-slot scanner false positive exposed by sample data: a property named `frame` must have a callable type to count as a `LevelView.frame` implementation. Numeric diagnostic data does not implement that callback.
- App/sim TypeScript, architecture 20/20, lint zero errors and ratchet pass. The L10 lab test (2/2) now also verifies sampling plus idempotent reference capture/restoration without pursuit-state mutation.

## L3 fixture ownership follow-up

- Moved army-boom admission and bystander clearance from shared `LabFixtures` into L3's `setupArmyBoom` tool. Shared lab state retains the existing opaque boom instance and closure timestamp; L3 owns all method calls on its controller and the fixed-tick listener. The catalogue now records L3's existing listener at its actual owner.
- Strict declaration-read violations reduced from 55 to 50. Current output: `/private/tmp/r12-level-read-boom.log`.
- App/sim TypeScript, architecture 20/20, lint zero errors and ratchet pass. Final full gates remain outstanding.

## Fixture configuration ownership follow-up

- L10 now interprets `authoredEncounter` through the declared `LabEncounterHost.id` callback; shared actor staging keeps using the encounter host's placement API.
- Moved finale/Mega camera decisions into `L10/labCamera.ts` behind the declared `scene-fixture-camera` callback, using a headless structural host over the existing follow/zoom API. Moved finale campaign-overlay scheduling into the declared `scene-fixture-campaign` callback. These are explicit L10 policy seams, not neutral-data conversions or replacement flags.
- The camera callback uses the existing deterministic logarithm helper required for headless level code. Ordinary follow cameras remain unclaimed; authored game-camera behavior preserves its original precedence because game and follow modes are mutually exclusive.
- Strict declaration-read violations reduced from 50 to 38. Current output: `/private/tmp/r12-level-read-fixtures.log`.
- App/sim TypeScript and lint ratchet pass with zero errors/118 warnings. Architecture and L10 lab tests pass 23/23, including production-follow camera selection. Final full gates remain outstanding.

## Neutral geometry and event metadata follow-up

- Extracted existing `routeLength` and `routeAt` implementations unchanged from L1 door routing into `core/polyline.ts`. Both are generic planar geometry with no level state, identity or policy; callers now import the shared implementation directly. Door placement/navigation policy stays in L1. Tangents are neutral geometric data consumed arithmetically.
- Added the shared offline `AudioFixture` contract implemented by both L4 and L5 (identifier, duration and playback callback), so the harness reads its public contract instead of inferred level-owned properties.
- Event identity, source entity and world position now reuse shared metadata declarations. These are neutral event provenance/geometry supplied with meaningful values by events across levels; event-specific payload members remain owned by their packages. Serialized payloads and runtime dispatch are unchanged.
- Strict declaration-read violations reduced from 38 to 20. Current output: `/private/tmp/r12-level-read-metadata.log`.
- App/sim TypeScript, architecture 20/20, lint zero errors and ratchet pass. Earlier fingerprints predate these changes; the final gate remains outstanding.

## Truck, audio schedule and credits ownership follow-up

- L1 door-route points now explicitly use shared `Vec2`; the obsolete level-local point-field declarations were removed. The algorithm and point values are unchanged neutral geometry.
- The L2 ride-pose capability exposes shared transform coordinates/yaw, without exposing truck policy members. L2 computes remaining authored ride distance through a declared tool callback; shared reports no longer read its driver state or path internals.
- Offline cue/time pairs use the shared `TimedAudioCue` record in both fixture scheduling and audio-render results. Both fields are neutral scheduling data interpreted uniformly by the graph; no level switch or sentinel was introduced.
- L9 owns crossing credits survivor selection through the declared `LevelCampaign.creditsSurvivors` callback. Shared credits use the first supplied roster, including an empty roster, then fall back to ordinary results. Regression tests cover legacy fallback, living sheltered passengers and empty-roster preservation (2/2 pass).
- Strict declaration-read violations reduced from 20 to 8, all shared readers of L9's vehicle floor. Current output: `/private/tmp/r12-level-read-credits.log`.
- App/sim TypeScript, architecture 20/20, lint zero errors and ratchet pass. Final full gates remain outstanding.

## L9 vehicle presentation follow-up

- Moved armour-floor HUD wording/accessibility metadata, exit hints and door/chassis-smoke visibility decisions into three declared L9 presentation callbacks. Shared code consumes panel text/attributes and visibility outputs uniformly; it no longer reads the floor tag for those decisions. Callback declarations carry explicit L9 ownership and reasons.
- Added the declared `LevelViews.vehicleDamageModel` factory. L9 selects its floor-marked armoured hull and invokes the existing shared `ApcDamage` geometry helper. The registry asks all guarded factories, so bare APC fixtures work without an L9 mission. No GameView construction order changed; actor loading resolves the existing levelScene host only when a model is loaded.
- Bare durability fixtures bind L9 vehicle presentation while retaining their simulation rules/hooks and other presentation fields. The existing L9 APC ram test passes with this binding. The world-binding ownership declaration now records both fixture owners, L9 and L10.
- Moved ordinary chassis effect posing into existing `VehicleChassis` to stay within VehicleView's size limit.
- Strict declaration-read violations reduced from 8 to 3: exhaust columns, VFX feedback and engine audio still read the floor tag. Current output: `/private/tmp/r12-level-read-floor-model.log`.
- App/sim TypeScript, architecture 20/20, lint zero errors and ratchet pass. Final full gates remain outstanding.

## Strict declaration-read guard green

- Moved persistent exhaust parameters and ordinary-damage-burst suppression into declared L9 vehicle presentation callbacks. Shared VFX no longer re-encodes the floor decision into another branch; its ordinary emitter runs only through the callback's fallback.
- Moved staged engine roughness/fire policy into declared `LevelAudio.vehicleEngine`, implemented in L9. Both ordinary engines and L9 stages call the shared low/high engine layer step; L9 owns stage selection and fire suppression. No audio algorithm was copied into the package.
- Moved the small vehicle damage burst loop into existing `VfxEnvironment` to meet the source-size limit.
- Strict level-declaration read guard now passes with zero live violations, without an allowlist. Together with architecture and audio tests, 31/31 focused tests pass. New regressions cover exact stage-three engine tuning, fire suppression, stage-four exhaust parameters and ordinary fallback.
- App/sim TypeScript and lint ratchet pass with zero errors/118 warnings. This proves declaration-location enforcement; live invocation-file enforcement for shared-declared single-owner fields and the grouped Mega hit-response concern are still incomplete.

## Live shared-field invocation enforcement

- Wired the shared-declaration extension into the live scan. The checker discovers field symbols and writer owners, counts shared runtime writes and collection mutations, and does not inflate ownership from neutral shared object initializers. A sole level writer requires the catalogue's `invocationFile`; an undeclared invocation fails closed.
- Added invocation files for exit availability, boarding spacing, territory movement constraints, APC model stages, traffic yielding and civilian route-progress sampling. Existing general entity state with shared runtime writers remains shared-owned.
- Added an actual ownership-discovery fixture using all seven original Mega names: neutral shared initializers do not exempt them; two undeclared reader files produce 14 failures, and supplying one declared invocation leaves precisely seven forbidden-reader failures. A field also written by shared runtime code is recognized as shared-owned.
- L5 owns its territory-return decision through a declared callback and calls the existing shared leash step. The raw territory field's shared movement consumer stays in AgentMotion. No shared algorithm was copied into the level.
- Consolidated stage consumption in the installed APC damage model. L9 supplies stage-aware readout metadata and headlight acceptance through declared presentation callbacks; ordinary wording remains in one shared formatter.
- App/sim TypeScript, architecture plus both live read guards/fixtures (25/25), and lint ratchet pass with zero errors/118 warnings.

## Damage concern grouping

- Replaced twelve public Damage claim commands and thirteen internal observation subscriptions with three declared registration hooks: hit response, hit admission and crowd/knockdown handling. L10 implementations return typed replies; shared Damage applies each reply through the existing decision's own ClaimPoint at the same pipeline location.
- Mortality/rocket history, interruption/stagger/flinch, and poise/knockdown/crowd impact remain implemented in their existing L10 modules. The flooring notification stays at its original point. No external consumer of the removed internal observation API remains in src/tests/tools.
- Added command discovery for callback registrations that return disposers. It also exposed L10's existing pursuit-grid attachment, now explicitly catalogued with its owner/reason.
- Added ownership declarations for the structured reply fields and the existing limb-target clearing; these are payloads of named concern hooks, not replacement state flags.
- App/sim TypeScript, architecture and live read guards (25/25), and lint ratchet pass with zero errors/118 warnings. Existing infected role/attack contracts and recovery/pipe-bomb Mega tests pass in focused runs. InfectedSystem lifecycle/movement/projectile grouping remains outstanding before final gates.

## Infected concerns and direct main probe complete

- Grouped the remaining L10 actor lifecycle, separation, projectile and special/targeting policies behind four declared registration hooks. Each synchronous decision retains its own ClaimPoint; Alpha-special and support admission remain separate. Existing shared lifecycle/projectile steps remain shared, and L10 retains the policy.
- Preparation-method auditing recognizes a registered concern only when its callback executes inside ClaimPoint. A negative fixture rejects both arbitrary boolean helpers and unregistered callback fields.
- Extracted the read scanner into one helper so the actual current scanner could run on a throwaway `git archive origin/main` with a shared seven-field probe. On e24c08b82d3d2309b5c70f2880c8b6ccda5dd7ec it rejects all 7 original Mega fields. Evidence: `/private/tmp/r12-main-owned-read-probe.json` and `/private/tmp/r12-main-read-probe.log`. The archive was removed after evidence capture.
- That probe exposed a mapped-descriptor false owner: proximityNotice's tick descriptor looked like a shared state write. Writer discovery now checks initializer assignability to the actual field type; a mapped-descriptor fixture protects the fix. Collection aliases are resolved for meaningful shared mutations, also covered by the fixture.
- Consolidated the existing companion pass comparison into one shared contact-permission consumer and declared the two companion field invocation files. No permission state or new behavior flag was added.
- Focused architecture/read/concern-hook/L10 lab checks pass 29/29; app/sim TypeScript and lint ratchet pass with zero errors/118 warnings. Existing Mega attack-contract and recovery/pipe-bomb tests pass. Only final merged-source gates and the final report audit remain.

## Outstanding

Merge origin/main, run the complete final static/remote gates and sequential fingerprints against the frozen source, and consolidate this report with final evidence. No fingerprint baseline has been re-recorded. Earlier 60/60 evidence predates the final refactor and is provisional.

## Browser handoff

The orchestrator must run:

```sh
E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/inf-mega-arrival.json --backend webgl2 --tier high --out <dir>
```

No scene specification has been edited. The L3 fixture move also needs these orchestrator loads:

```sh
E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/qa-l3-closed-boom.json --backend webgl2 --tier high --out <closed-boom-dir>
E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/qa-l3-finale.json --backend webgl2 --tier high --out <finale-dir>
```

 This lane has not opened a browser listener.


Additional L9 presentation handoff (high and low, plus the required scene gate before merge):

```sh
E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/veh-apc-damage-250.json --backend webgl2 --tier high --out <apc-high-dir>
E2E_UNITS=1 sh tools/e2e-lock.sh npx tsx tools/scenelab/cli.ts specs/scenes/catalog/veh-apc-damage-250.json --backend webgl2 --tier low --out <apc-low-dir>
npm run scene:gate
```
