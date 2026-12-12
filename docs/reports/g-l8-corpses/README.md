# g-l8-corpses: L8 zoo corpses read at the game camera

This lane changes render and asset code only. It makes no sim change, so it needs no fingerprints. Corpses are never hidden or removed.

The lane answers two QA findings from 12-12 (`docs/reports/g-vqa-1212/README.md`):

- "Zebra legs: at zoom 1.5 the four legs are straight, parallel and evenly spaced, like a comb."
- "the gorilla reads as a dark blob"

## What changed

### Four-legged corpses: varied leg arrangements (`src/render/characters/clips.ts`)

This covers the zebra (both coats), lion, lioness and elephant.

**Cause of the comb.**
- The shared `animal-death` clip bends the four upper legs by 15–35°.
- For continuous skins (`crowdQuadruped`), a 75 % softening cuts that to 4–9°.
- The knees (`foreArm*` front, `shin*` hind) were never animated.
- So all four legs lay straight and almost parallel.

**Fix.** A data table, `quadrupedRest`, sets the settle pose for each leg:
- Upper-leg swing: front legs reach forward, hind legs go back, each by a different amount.
- Knee fold: front knees fold back, hind knees fold forward, each by a different amount.
- The bend eases in over the last 70 % of the fall and is complete in the frozen last frame.
- It applies only to rigs whose knees sit under `legF*`/`legB*`. The flamingo, gorilla and monkey are unaffected.

**Three arrangements.** Animal corpses already pick one of the three crowd death poses per id (`corpsePose`: back, side or crumple). Each pose now samples its own arrangement:
- `animal-death`
- `animal-death-side`
- `animal-death-crumple`

These are aliases of the same authored clip, so a herd does not repeat one pose.

**Rebake.** New tool `tools/assets/rebake-skinned-crowd.ts <ids>` rebakes only the named models and deletes the bake files it replaced. Eight models × 3 LODs were rebaked: `inf/amb` zebra, lion, lioness and elephant.

**Determinism check.** Rebaking flamingo and gorilla reproduced their committed bytes exactly.

### Gorilla corpse: face down, arms laid out (`deathPose.ts`, `viewTraits.ts`, `CrowdBatches.ts`, `CrowdFigures.ts`)

**Cause of the blob.**
- The gorilla has humanoid joints but no `legFL`, so it played the human death clips raw on its knuckle-walking rest pose.
- The humanoid lay-out repair (`repairDeathPoses`) skipped it, because its rest spine leans 56° and the repair needs an upright figure.
- The result was limbs folded under a dark body.

**Fix.**
- `inf.gorilla` and `amb.gorilla` get the existing `proneDeath` view trait. The crowd batch passes it as `prone`, the same path the Alpha uses.
- A hunched rest pose (spine more than 40° off vertical) is now laid out when the body is prone, and still skipped when it is not. That keeps the crawler rule: the monkey shares the rig but has no trait, so it is unchanged.
- Knuckle-walkers use a `sprawl` table: long arms flung out toward the head at 85–150°, legs splayed at 14–36°, one table per death pose. The head turns onto its cheek.
- Corpse placement (presentation only) now gives prone gorillas the same clear strip as Alphas (`deathReach`).

**Shading.** I did not change the gorilla night fill. An older note says a higher fill turned it into a "flat pale-blue blob". With the silver back facing up and the black arms out to the sides, the body now has contrast without a fill change.

### Tests

**`tests/shared/zebra-death.test.ts`, existing test.**
- The upper-leg bound goes from 15° to 30° relative to the body, which still means no crossed leg. The 15° bound was what pinned the legs into the comb, so this is the requested design change, not a looser target.
- Body roll at 90° and head under 15° are unchanged.

**`tests/shared/zebra-death.test.ts`, new test.** Applies to zebra, lion, lioness and elephant, all LODs:
- knee bends differ by more than 20° within each corpse;
- at least two knees are bent more than 20°;
- no knee bends more than 75°;
- the three death poses give three different arrangements.

**`tests/shared/gorilla-death.test.ts`, new.**
- The gorilla corpse lies along the floor in all three poses and all LODs, with both hands more than 0.8 m out from the spine.
- The monkey without the trait keeps its own fall.

## Evidence

![before / after](01-before-after.jpg)

**How the captures were made.**
- Scene Lab, headless, WebGL2, one browser, night lighting.
- Scenes are in `tests/scenes/l8-corpses/` (zebra ×3, gorilla ×4, other zoo animals).
- In Scene Lab, `zoom` multiplies the camera radius, so `0.667` equals game scale 1.5.
- Before = base `b2fba17e`, captured with the same scenes. I opened every shot.

| View | Before | After |
|---|---|---|
| Zebra HIGH scale 1.5 | The two side-lying zebras show four straight, parallel, evenly spaced legs (the comb). | Front legs reach forward and hind legs back, and the knees fold by different amounts. The three zebras show three different arrangements. Skin stays continuous at the knees, with no tearing or shards. |
| Zebra LOW scale 1.5 / HIGH scale 1 | Same comb. | Same varied legs as HIGH; at scale 1 it reads as a dead zebra with relaxed legs. |
| Gorilla HIGH/LOW scale 1.5 and 1 | Black lumps: limbs folded under the body, some half-sitting, no readable arms. | Face down, silver-grey back up, long black arms flung out to the sides with grey hands, legs splayed behind. It reads as a fallen great ape. The head is still dark between the arms; there is no bright face. |
| Lion, lioness, elephant | Comb-like legs, mildly. | Legs vary slightly (short limbs, so a small change). The elephant has one foreleg forward, with no skin tearing. Not worse. |
| Monkey, flamingo | — | Unchanged by eye (code path not affected; bakes byte-identical). |

**Checks run.**
- `npm run typecheck`: PASS.
- Focused eslint on changed files: clean.
- Prettier: clean.
- `tests/shared/zebra-death`, `gorilla-death`, `render-contracts` (45), `asset-contract` and `qa/invariants/accessories`: PASS (`--maxWorkers=1`).
- No remote jobs (the runner is busy, per the brief). No fingerprints, because nothing in the sim changed.

## Open items

- **WebGPU not captured.** Only WebGL2 was used. The change is clip and pose data, so it is backend-neutral, but it is still unverified.
- **No in-level run.** I did not replay the L8 seed-1 corpses (ids 46, 48, 49, 66, 67).
- **Wider gorilla footprint.** The prone gorilla's arms reach about 1.4 m to each side. Placement keeps a clear strip along its length, but not across its width.
- **Gorilla face.** Its fur stays near-black at night. Lifting it would need a tuned night fill, which this lane did not attempt.
- **Lion and lioness.** Their legs barely change because the legs are short.

## Browser QA needed

| Level | Where / tick | Quality | Zoom | What to check |
|---|---|---|---|---|
| L8, seed 1 | Zebras 48 (57.9, 18.8), 49/67 and 66 (52–56, 31–33), t≈14500–21500 | HIGH, then LOW | 1 and 1.5 | Legs bent and varied, not a comb. No knee tearing. Zebra 48 against the paddock fence. |
| L8, seed 1 | Gorilla 46 (65.5, -35.1), t≈21500 | HIGH, then LOW | 1, 1.5 and 3 | Face down, arms laid out, reads as a gorilla. Arms do not clip into props or fences. The live death (fall into the pose) has no snapping. |
| L8 | Lion 45 + lioness, elephant 47, monkeys, flamingo bed | HIGH | 1.5 | No worse than PROD. |
| Scene Lab | `tests/scenes/l8-corpses/*.json` with `--backend webgpu` | HIGH | — | Same look as WebGL2. |
