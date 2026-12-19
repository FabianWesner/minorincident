# combat-body: zombies change shape (simulation side)

Lane `lane/combat-body`, 2026-12-19. This is the sim half of the PO request. Astra builds the presentation on top of this data.

PO, verbatim (2026-12-19):
- "I want zombies to change their shape. If I shoot at them and they lose an arm, then that arm falls down and lies there. Same for other parts of the body."
- "And when they wake up after they died, they're still in the same state as when they died."
- On lost limbs changing gameplay: "yes adjust gameplay. I like that"
- "I want you to integrate everything now."

The concept is `/Users/wesner/Workspace/mi-motionstudio/CONCEPT.md`. Section 6 is requests 1 and 2. Sections 7, 8 and 9 cover fire, shape changes and death poses.

## What the sim now provides

| Piece | Where | Notes |
|---|---|---|
| Resolved hit record `combat.resolved` | `src/sim/combat/BodyDamage.ts` (`ResolvedHit`) | One per landed hit, after the reaction and the kill/down bookkeeping |
| Loose part record `body.severed` + store | `BodyDamage.parts` (`LoosePart`) | Persistent for the level. Saved by the `bodies` checkpoint seam |
| Per-entity body state | `EntitySnapshot.body` (`src/sim/body/bodyState.ts`) | Missing parts, wounds, lodged item, charred flag |
| Hit zone derivation | `src/sim/combat/hitZone.ts` | Sim side. Uses a private per-hit stream |
| Sever rules | `src/sim/combat/severRules.ts` + `src/data/bodyDamage.ts` | Uniform for all eligible infected |
| Lost-limb gameplay | `src/sim/body/bodyState.ts` queries, used in `AgentMotion`, `melee`, `archetypeBrain`, `bites`, `Barricades` | |
| Action deadlines | `src/sim/combat/actionDeadlines.ts` (`actionDeadlines(world, id)`) | Read-only view |
| Charred corpse | `body.charred` | Replaces the `ashDeath` crumble for lethal fire |
| Natural motion timings | `src/data/motionTimings.ts` + `src/sim/body/motion.ts` (windows, `riseGait`) | ONE table the sim and presentation both read (knockdown, get-up, fall calibration) |
| Fall model | `src/sim/combat/fallModel.ts` | The sim plans every human knockdown/death fall: landing, supine/prone, wall/body contact, rebound |

Presenters read `world.events` (`combat.resolved`, `body.severed`), `world.entities.get(id).body` and `world.systems.combat.damage.body.parts`. They never write back.

## Schema (for Astra)

Units are metres, metres per second and radians. Ticks are absolute sim ticks at 60 Hz. Sides `L`/`R` are the victim's own left and right. The victim's right vector is `(sin yaw, cos yaw)` and its forward vector is `(cos yaw, -sin yaw)`. The hit capsule runs from the feet (`transform.y - 0.7`) up 1.8 m.

### `combat.resolved` (event, one per landed hit)

The sim emits it from `Damage.apply` on the same tick as `combat.hit`. It comes after `combat.kill` when the hit kills or downs the body, and before any `body.severed` events for the same hit. It is also emitted for hits on an already-downed infected (`ground: true`): ground finishes, clock resets and ground cuts.

Join key: `(tick, sourceId, attackId, targetId)`. It is the same as `combat.hit` / `combat.kill`.

| Field | Type | Meaning |
|---|---|---|
| `type` | `'combat.resolved'` | |
| `tick`, `attackId`, `sourceId`, `targetId` | number | Join key |
| `actionId` | string | Weapon or action id (`weapon.machete`, `infected.runner`, `explosion.rocket`, ...) |
| `damageType` | `'melee' \| 'bullet' \| 'explosive' \| 'status' \| 'vehicle' \| 'prop' \| 'projectile'` | |
| `held?` | string | Allied fighter's real held item when its action id is generic: `ally.actionId`, else `ally.<weapon>`, else `ally.unarmed` |
| `zone` | `'head' \| 'torso' \| 'armL' \| 'armR' \| 'legL' \| 'legR'` | Gameplay zone |
| `side` | `'L' \| 'R' \| 'C'` | `C` for head and torso |
| `heightM` | number | Contact height above the victim's feet. Prone bodies: 0 to 0.45 |
| `point` | `{x,y,z}` | World contact point |
| `direction` | `{x,y,z}` | Unit travel direction of the blow or shot. Y comes from the shot pitch, +0.5 for blasts (normalised), -0.35 for the axe and -0.8 for the slam (normalised) |
| `distanceM` | number | Planar attack origin to victim distance (muzzle, attacker body or blast centre) |
| `prone` | boolean | The victim was lying or crawling. The zone came from the prone draw |
| `ground` | boolean | The victim was already at 0 HP (downed) when hit |
| `blocked` | boolean | A riot shield stopped a bullet (`amount` 0) |
| `glancing` | boolean | Riot-shield glance: a chip of the damage |
| `amount` | number | Health taken, after caps. 0 for ground hits |
| `fraction` | number | Damage before the health cap divided by max health |
| `strength` | `'light' \| 'medium' \| 'heavy' \| 'massive'` | fraction < 0.15, < 0.4, < 1, otherwise massive. Blasts and knockdowns are always massive |
| `outcome` | `'blocked' \| 'hurt' \| 'stagger' \| 'downed' \| 'killed' \| 'permanent'` | `downed` gets up at `recoverAt`. `permanent` never rises (blast, lethal fire, head loss, settled). `killed` is a non-infected at 0 HP |
| `recoverAt?` | number | Downed infected: the tick it starts to get up |
| `reaction?` | `{started, until, heavy}` | The reaction window the sim granted on this tick (`combat.reaction`) |
| `displacement` | `{x,z}` | Allowed planar displacement: landing minus the pre-hit position |
| `landing` | `{x,y,z,yaw}` | Where the body ends up, including the rest of a multi-tick shove (`knockbackSlide`) |
| `severed?` | number[] | Loose part ids cut off by this hit |
| `headLost?` | `true` | The head came off. The death is permanent |
| `charred?` | `true` | This hit's lethal fire charred the body |
| `fall?` | `FallResult` | Present when this hit knocks a human body down or kills it (see "Fall model"). `landing` and `displacement` then already include the fall |

### `body.severed` (event) and `LoosePart` (record)

The sim emits one `body.severed` per piece, right after its `combat.resolved`. The record is also kept in `world.systems.combat.damage.body.parts` for the whole level, and that list is what checkpoints and saves carry. Draw from the list after a restore. Replayed events never replay a cut.

| Field | Type | Meaning |
|---|---|---|
| `id` | number | Level-unique, in allocation order. Use it as the stable identity to avoid duplicate spawns |
| `owner` | number | Entity id of the body |
| `part` | BodyPart | Cut root: `head`, `handL/R`, `foreArmL/R`, `armL/R`, `shinL/R`, `legL/R` |
| `includes` | BodyPart[] | The root plus every descendant still attached at the cut, e.g. `['armL','foreArmL']` when the hand was already gone |
| `tick`, `attackId`, `actionId` | | The hit that cut it |
| `x,y,z` | number | Part centre at the cut (world). Downed bodies get a lowered y |
| `vx,vy,vz` | number | Launch velocity at the cut: blow direction × class speed (chopper 3, blade 2.5, edge 2, shotgun 5, rifle 3, blast 8 m/s) plus a sideways 0.6 m/s and an upward speed (1.5 to 5 m/s) |
| `yaw` | number | Owner yaw at the cut |

The sim does not simulate the pieces. Falling, settling and the HIGH/LOW live-piece budgets belong to presentation (concept section 8: about 8/2 active pieces, 64/16 detailed draws).

The record list is capped at 600 per level, with the oldest dropped first. This only guards against a pathological level, since the records are plain data.

### `EntitySnapshot.body` (`BodyState`, version 1)

```ts
interface BodyState {
  v: 1;
  missing: BodyPart[];   // cut roots in cut order; a root implies its descendants (data/bodyDamage.ts partChildren)
  wounds: Wound[];       // one entry per (zone, type), max 24
  lodged?: { actionId: string; zone: HitZone; tick: number }; // nails (weapon.nail-gun) stay in the body
  charred?: { at: number };                                    // lethal fire: charred corpse
}
interface Wound { zone: HitZone; type: 'cut' | 'blunt' | 'bullet' | 'burn'; count: number; tick: number; heightM: number }
```

- The record is created on the first landed hit on an infected or a civilian. The courier and the companion never carry one.
- It stays on the same entity through knockdown, `infected.recovered` (gets up with health refilled), `civilian.turned` with an unchanged id, settling into a corpse, checkpoint restore and save/load. The tick fields are rebased (`entityTicks` / `bodyTicks`).
- The distinct-id turn (`Civilians`: newborn `infectedId`) copies the person's record once to the newborn (`transferBody`).
- A pool reset (a new life in a pooled record) clears it. That is the definitive removal.
- `missing` helpers: `isMissing(body, part)` and `piece(body, root)`.
- Wound types: `burn` for fire and status ticks. `bullet` for bullets and projectiles. `cut` for melee of a severing class (machete, katana, fire axe, shovel). `blunt` for everything else.

### Legacy fields

- `infected.legLost` is now `true` exactly when both legs are gone (crawl). The existing crawl presentation keeps working.
- `infected.detached` is unchanged and only set by the scripted `part: 'leg'` path.
- `ashDeath` is no longer written. Saves made before this lane can still contain it, and the renderer still draws those as ash.

### Action deadlines (`actionDeadlines(world, id)`)

This is a pure read. It returns `{ id, actions[], raise?, reloads[], ally?, infected?, special?, throws[] }`.

- `actions`: courier swings and shots in flight (`actionId, attackId, side, combo, started, activeAt` (first active tick: contact, discharge or release), `recoveryAt, endsAt` (exclusive), `pumpAt` (shotgun: activeAt + the authored 0.45 s)). Also survivor `survivor.attack`.
- `raise`: the courier gun preparation (`runner.gunReady`): `{ actionId, side, until }`.
- `reloads`: the courier's active-slot `reloadUntil` per side, and the ally `reloadUntil`.
- `ally`: `{ strikeAt, nextAttack, flinchUntil }`. The swing or shot lands at `strikeAt`.
- `infected`: the windup `{ attackId, special, windupEndsAt (= strike tick), activeUntil }`. `special`: the special move stages plus an infected throw in flight (`projectile: objectId, started, x, z, dx, dz, range, speed, lob`).
- `throws`: courier and ally projectiles of this actor in flight: `releaseAt`, `origin`, `landing`. Throwables also get `landsAt`, `flightTicks` and `fuseAt` (the tick it goes off). Rockets give their destination as `landing`.

Nothing here changes a timing.

### `FallResult` (in `combat.resolved.fall`)

| Field | Type | Meaning |
|---|---|---|
| `started` | tick | Impact tick (= the record tick) |
| `landsAt` | tick | Body on the ground: `started + ticks(humanKnockdown.fallS)` (0.65 s) |
| `from` | `{x,z}` | Pre-hit hip position |
| `direction` | `{x,z}` | Unit fall heading before any rebound (blow + momentum + seeded jitter) |
| `travelM` | number | Planned hip travel (m) before obstacles |
| `landing` | `{x,y,z,yaw}` | Final resting transform. It is the entity's real transform: corpse, downed footprint, where it gets up. `yaw` is the body's facing (forward = (cos, -sin)) |
| `supine` | boolean | On its back (pushed backwards relative to its facing), else face down |
| `contact?` | `{kind: 'wall' \| 'body', point: {x,y,z}, normal: {x,z}, tick, otherId?}` | First obstacle on the fall path. `point` is on the obstacle surface at hip height. `normal` is the obstacle plane normal pointing back at the body, fitted from two probes ±0.35 rad. `tick` is when the hip reaches it (interpolated over `fallS`). A body contact bumps the standing figure (0.3 m, 0.5 s stagger; never the courier) |
| `reboundM?` | number | Length of the rebound leg after a wall contact, along the reflected direction |

`body.lying = { supine, at }` keeps the last fall's orientation on the body state, so it survives saves and restores.

## Natural motion timings (PO 12-19, `src/data/motionTimings.ts`)

PO, verbatim: "The new movements will have an impact on the gameplay for sure. For instance, people, when they fall down, will take more time to get up on their knees. These things need to be obeyed."

Sources: Astra's workbench, REPORT.md round 3 "What raises the courier":
- Hands carry the load 1.45–1.90 s after the knockdown.
- Thighs and shins 2.12–2.54 s.
- Feet only from 3.30 s.
- R4 final stance contacts after 4.18 s.
- R3/R4 landings converge at 0.65–0.68 s.

The values are uniform for every human body: courier, civilians, police, soldiers and the humanoid infected (`fallsLikeHuman`). Animals, Alphas and the Mega keep their authored values.

| Timing | Before | After | Applies to |
|---|---:|---:|---|
| Knockdown, impact to standing | Authored per move: 48 ticks (0.8 s, prop throws), 72 (1.2 s, infected special moves and civilians), 80 (1.33 s, infected heavy reaction), 90 (1.5 s, point-blank shotgun, rocket, civilians in blasts), 54 (0.9 s, kicked-into bystanders) | **251 ticks (4.18 s)** = fall 0.65 + ground 0.8 + get-up 2.73. The authored value stays the floor | Courier `survivor.knockdown`, civilians `knockedUntil`, escorts, infected heavy reactions, kicked-into bystanders |
| Infected get-up after a down (the 10–20 s down itself unchanged) | 1.3 s, fully immobile | **2.73 s**: hands 0.45 s (immobile), knees 0.64 s (crawl 0.3×), standing up 1.64 s (0.5×). No attack until standing | `infected.recovered` and the get-up part of every human heavy reaction (`riseGait` in `moveAgent`) |
| Infected knockdown immobility | 80 ticks stunned | Stunned until the push onto the hands (fall + ground + 0.45 s = 1.9 s), then knee crawl / stand-up gait, attack cooldown to the end (4.18 s) | Humanoid infected |
| Courier get-up clip | Last 24 ticks of the knockdown | Last 164 ticks (2.73 s); the courier stays input-locked for the whole knockdown | Courier |
| Second leg lost | — | Stunned for `crawlStartS` = 1.45 s (fall + brace on the hands), then crawls | Humanoid infected |
| Heavy-reaction view contract | `until - started` = 80 ticks | `downS` = 0.75 s ground hold, so `getUpSpan` = 2.73 s, matching the sim phases | CrowdFigures / CivilianBatch (they already read `downS`) |

Checked against the concept and left unchanged, because the game clock already matches the natural motion:
- Attack wind-up, active and recovery: CONCEPT section 1 maps every swing into its current ticks, including axe lodge 6–11 and wrench 12–18.
- Reloads: 1 / 1.5 / 2 / 2.4 / 1.6 s are the same in the concept and the catalog.
- Shotgun pump: 0.45 s inside the 0.5 s spacing.
- Throw release: tick 0. The concept shows the preparation while the item is readied and never delays the launch.

These are listed in `unchangedClocks`.

Not done:
- Burning collapse needs no sim clock. The corpse settles on the normal 120-tick settle.
- The courier cannot crawl on her knees during her knockdown, because her controller has no knee-crawl input. She stays locked until she stands.

## Fall model (PO 12-19, `fallModel.ts`)

PO, verbatim:
- "Also, people might fall in other directions than before."
- "So if somebody is getting a hit from the left side and then falls to the right, and the right is a wall, they need to hit the wall and then bounce back. The physics here must be correct. Very important for me."

Every knockdown or death of a human body is planned by the sim on the hit tick, with one private stream per contact: `Rng(seed, "fall:<tick>:<attack>:<source>:<target>")`.

1. **Travel**: hip travel by blow family, calibrated on R3force (same infected, gait and seed: fist 0.16 stagger, bat 0.76, axe 0.84, shotgun 1.09, blast 1.76) and R5 lethal head destinations (axe 0.043, pistol 0.084, bat 0.68, shotgun 1.38, blast 1.91):

   | Family | Travel (m) |
   |---|---:|
   | light (fists, knife) | 0.30 |
   | blunt (bat, crowbar, baton, nail bat, shovel) | 0.72 |
   | kick | 0.90 |
   | chop (axe) | 0.84, or 0.05 on a head kill (folds straight down) |
   | slash (machete, katana) | 0.50 |
   | pistol / handgun / nail gun | 0.10 |
   | rifle / SMG / MG | 0.30 |
   | shotgun | 1.20 at ≤ 3 m, falling to 35 % at 10 m |
   | blast | 1.85 × (1 − distance / radius), min 30 % |
   | vehicle | 2.5 |
   | infected melee | 0.5 |

   Each landing is varied by ×0.8–1.2. The authored knockback stays the floor (a charge or kick keeps its gameplay shove). A lying or crawling body travels ×0.2.
2. **Heading**: the blow's planar direction × travel, plus the victim's own velocity × 0.35 s (a running body keeps going), rotated by a seeded ±0.3 rad.
3. **Path**: swept with the body radius against combat cover (`HitQuery.clearDistance`), static solids, vehicles and standing bodies (`SolidRegistry.sweep`). A pending multi-tick shove (`knockbackSlide`) becomes part of the fall.
4. **Contact**: a blocked path publishes the contact point, the fitted plane normal and the tick. The body stops at the surface, rebounds along the reflected direction by min(0.35 m, 0.3 × the blocked remainder), swept again, and lands on the near side. A body contact bumps the standing figure.
5. **Safety**: if the walk-grid slide rounded a wall end into thin geometry, the landing walks back toward the start until it is clear (`embedded`: centre in cover or footprint in a static solid). No landing inside or through geometry.
6. **Facing**: supine when pushed backwards relative to its facing, otherwise prone. The non-courier yaw is turned to the lying facing, so the corpse and the get-up use it. The courier's yaw stays with her controller.

Not done:
- Ledges and stairs, and falling over a low barrier. A cover ray at hip height passes over walls lower than the hip, so a fall can cross a low barrier; the sim's ground height then comes from the walk grid. Real ledge drops need the districts height model in the sweep.
- Corpses that are already settled are not refallen.

## Hit zone rules (`hitZone.ts`)

One private stream per contact: `Rng(seed, "hit-zone:<tick>:<attackId>:<sourceId>:<targetId>")`. It gives three draws and never advances a shared stream. A replay gives the same zone.

- Height above the feet:
  - Melee: a nominal height per action (`meleeHeightM`: kick 0.6, fists 1.45, fire axe 1.35, machete 1.2, bat 1.15, shovel 1.0, slam 0.3, default 1.15), ± min(0.45, 0.35 × nominal). A crawling attacker bites at 0.25 ± 0.15 (the ankles).
  - Bullets and projectiles: muzzle height (projectile y, else the shooter's body centre + 0.45) + aim pitch × distance, ± (0.3 + 0.02 × distance).
  - Blasts: 1.6 u² (biased low). Vehicles: 0.45 to 0.95. Status ticks: 1.0.
- Lateral offset: courier firearms use the ray's closest approach to the victim centre in the victim frame. Other hits use the side facing the attacker ± a 0.3 draw.
- Zone: height < 0.81 is a leg. Height > 1.5 is the head. In between it is an arm when |lateral| > 0.5 of the radius, or on a 25 % draw (arm across the body); otherwise the torso. The side comes from the sign of the lateral offset.
- Prone bodies (downed, dead, crawling or crawler archetype): head 15 %, torso 35 %, arms 30 %, legs 20 %. Height is compressed into 0 to 0.45 m.

## Sever rules (`severRules.ts`, numbers in `src/data/bodyDamage.ts`)

Eligible bodies are the humanoid infected roster without the Alphas: runner, sprinter, crawler, brute, screamer, riot, bloated, firefighter, hazmat, armored, butcher, nurse. Turned civilians become runners. Alphas, the Mega and animals keep their authored bodies.

Never severed: status and fire ticks, blocked hits (amount 0), corpses that have already settled, parts that are already missing. One private stream per contact: `Rng(seed, "sever:<tick>:<attackId>:<sourceId>:<targetId>")`.

`fraction` = post-mitigation damage of the contact (before the health cap) / max health. Shotgun pellets count as one aggregated contact.

| Class (actions) | min fraction | range | arm zone: chance (hand / forearm / arm) | leg zone: chance (shin / leg) | head (killing hit only) |
|---|---:|---|---|---|---:|
| chopper (`weapon.fire-axe`) | 0.35 | melee | 70 % (15/45/40) | 60 % (70/30) | 60 % |
| blade (`weapon.machete`, `weapon.katana`) | 0.24 | melee | 60 % (40/45/15) | 35 % (85/15) | 35 % |
| edge (`weapon.shovel`) | 0.35 | melee | 30 % (30/50/20) | 25 % (100/0) | 20 % |
| shotgun (`weapon.shotgun`) | 0.40 | ≤ 4 m | 70 % (20/50/30) | 55 % (80/20) | 40 % |
| rifle (`weapon.hunting-rifle`, `assault-rifle`, `army-mg`, `machine-gun`, `rotary-minigun`) | 0.30 | ≤ 6 m | 25 % (50/40/10) | 20 % (100/0) | 20 % |
| blast (any `explosive` hit) | 0.55 | ≤ 0.6 × blast radius | up to 2 random limbs, 50 % each (arm: forearm/arm 50/50, leg: shin/leg 60/40) | | 25 % (any zone) |

- The head is taken only by a hit that leaves the body at 0 HP: a killing blow, or a hit on a downed body. Head loss always makes the death permanent (no recovery). That holds for ground hits too: a machete that takes the head of a downed body finishes it.
- One cut takes all descendants as one piece. A forearm cut after a hand cut gives a piece without a hand. An arm cut folds earlier forearm/hand cuts into `missing: ['armL']`. No part can be cut twice.
- Torso hits sever nothing, except in blasts.
- Examples against a runner (40 HP base; 60 HP with the toughness scale seen in the horde arena): the machete (45) always qualifies, so about 60 % of its arm-zone hits cut. The assault rifle (26) qualifies at both health values, giving about 25 % of close arm-zone hits. The army MG (14) qualifies only against 40 HP. A brute (300 HP) needs 105+ damage from the axe, so a single axe blow rarely cuts a brute.

## Lost-limb gameplay (PO approved, uniform, no level rules)

| Body | Effect | Where |
|---|---|---|
| One leg gone (shin or leg cut) | Limp: all locomotion × 0.6 (steering and authored lunges and charges) | `AgentMotion.moveAgent` via `gait()` |
| Both legs gone | Crawl: × 0.3, no sandbag/wire vaulting, `infected.legLost = true` (crawl presentation). Melee still lands. Its bites strike at 0.25 m (ankles) | `gait()`, `Barricades`, `hitZone` |
| One arm gone (hand, forearm or arm) | One-handed swipe: no combo chain (`combo-grab` stops after the first strike) | `archetypeBrain.updateAttack` |
| Both arms gone | No hold: grabs, clings, pounces and pins land as plain hits without a hold. No outbreak grab of panicking natives. The human brain's bite on a person lasts 0.35 s instead of the 1.0 s grab window (bite only) | `melee.landStrike`, `melee.nativeCivilianContact`, `bites.startBite` |
| Head gone | Permanent death | `Damage.apply` |

Attack timings, reach and damage are unchanged, and zombie stats stay the same everywhere.

Not done: the low collider for crawlers. The bullet capsule keeps its full height so guns can still hit a crawler, because a lowered capsule would make crawlers immune to hip-height courier shots. "Low" applies to the zone derivation (prone zones) and the gait. If presentation needs a lower contact point it can use `heightM` / `point`.

## Fire (concept section 7)

- Lethal fire (a burning DoT, `fire`/`permanent` hits, player-lit environmental fire) used to set `ashDeath`. Now it sets `body.charred = { at }` and a `burn` wound on the torso.
- The corpse settles like every other corpse and persists for the whole level. It is no longer pinned like the ash heap, so it can be blasted or thrown like other corpses.
- Downed infected finished by fire are charred too.
- Burning infected keep their steering and attack rules unchanged. Flailing is presentation; no sim hook was needed.
- Render bridge, which Astra replaces: `CrowdFigures` uses the ash tint for `body.charred` without the crumble. `CivilianBatch` (the keeps-look corpse path) still draws a charred turned civilian with its normal look.

## Persistence (concept section 9)

- Body states live on the entity, so checkpoints and saves carry them with the entities. Tick fields are rebased.
- Loose parts are carried by the `bodies` checkpoint seam (`{ v: 1, nextId, parts }`), in the save's `levelResume.current/checkpoint.seams`. A restore discards the abandoned future (tested).
- Save migration (`Save.migrateBodyState`, entity records only):
  - A legacy `infected.legLost === true` without a body becomes `{ v: 1, missing: ['legL','legR'], wounds: [] }`.
  - A v1 record passes through.
  - An unknown shape is dropped rather than misread.
  - A checkpoint without the `bodies` seam leaves the parts list untouched.
- Save version stays 3: the extension is optional and self-versioned.

## Tests

- `tests/engine/combat-body.test.ts` (new, 22 tests). Fall model:
  - Hit from the left next to a wall on the right: wall contact with normal −z, point on the face, contact tick within the fall, rebound > 0, landing on the near side, record landing = entity transform. Without the wall the body travels the full distance.
  - A falling body bumps a standing figure (body contact, stagger). Supine when pushed backwards. Identical fall on a rerun with the same seed.
  - Natural knockdown window: 251 ticks, immobile until the push onto the hands, knee crawl 0.3, stand-up 0.5, cooldown to the end.
  - L1, L4, L6, L7, L10: seeded falls next to every sampled wall (both faces, up to 24 per level) never land in cover or a static solid, checked by the sim probe and, for axis-aligned walls, independently against the box. Some falls in each level contact the wall.
- Earlier tests in the same file:
  - Zone derivation: determinism, ray side, head from pitch, kick, crawler ankle bite, prone.
  - Sever rules: machete rate and threshold, head only on killing hits, rifle range, fire/bat/Alpha/animal never, blasts.
  - Body state: cut semantics, gait/grab/one-handed queries, transfer.
  - In the sim: crawl gait ratio 0.3 via `moveAgent`, armless crawler strike holds nothing; a machete record with join key, outcome and severed ids, and the body rises with the same missing parts; record displacement/landing of a shotgun shove; deadlines.
  - Persistence: L1 checkpoint restore discards future cuts and parts; `saveResume` JSON round trip into a fresh L1 world keeps the body and parts; migration cases.
- Updated:
  - `tests/engine/combat.test.ts`: charred corpse instead of ash. The charred body is a normal persistent corpse.
  - `tests/engine/infected-ai.test.ts`: charred assertion. The "nonlethal downs recover" loop now uses the crowbar instead of the fire axe, because a killing axe blow may take the head, which is now a permanent death by design.
- Local runs (1 to 2 workers):
  - `combat-body.test.ts` 14/14
  - `combat.test.ts` + `infected-ai.test.ts` 14/14 then 6/6 after the fixes
  - `tick-fields.test.ts` 27/27
  - `checkpoint-seam-owners` + `save-progression` passed
  - `tsc` (both projects) clean
  - eslint clean on all changed files

## For the TEST phase

Bundled remote receipt: see "Results" below. The command is `tools/qa/batch-check.sh --inner batch` for L1 to L10, plus `tools/qa/combat-body-run.ts` (complete bot seed 1 per level with the body-path time share) plus `tools/qa/threat-audit.ts`.

- Fingerprints: they will change in every level where combat lands a hit on an infected or a civilian. The new `entity.body` is hashed; head-loss permanence, gait and holds change behaviour after the first cut. Levels where nothing is hit in the sampled window stay identical. LOW and HIGH stay identical because nothing reads the tier.
- Full suite and architecture guards: yes (an import line changed and `types.ts` changed).
- Acceptance: L1, L3, L6 (+L2, L5) rows. L1 to L10 threat audits.

## Results (bundled remote receipt, commit 4f891a324 = the final code before the package move)

Complete bot, seed 1, every level (`tools/qa/combat-body-run.ts`). The body share is the time in BodyDamage contact, resolve, char and falls as a share of `world.update`:

| Level | Completed | Game time (s) | Deaths | Body share | Records | Parts severed | Heads | Charred | Falls | Wall / body contacts |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| L1 | yes | 115.1 | 0 | 0.04 % | 62 | 0 | 0 | 0 | 13 | 0 / 4 |
| L2 | yes | 175.2 | 0 | 0.04 % | 164 | 11 | 5 | 0 | 46 | 3 / 10 |
| L3 | yes | 234.2 | 1 | 0.12 % | 1281 | 27 | 6 | 0 | 261 | 11 / 39 |
| L4 | yes | 178.4 | 1 | 0.28 % | 3795 | 45 | 7 | 0 | 505 | 26 / 38 |
| L5 | yes | 240.1 | 0 | 0.06 % | 455 | 10 | 5 | 0 | 165 | 8 / 10 |
| L6 | yes | 186.3 | 0 | 0.21 % | 628 | 2 | 0 | 0 | 68 | 2 / 5 |
| L7 | yes | 103.8 | 0 | 0.18 % | 1711 | 159 | 26 | 5 | 396 | 14 / 85 |
| L8 | yes | **685.6** | **12** | 0.14 % | 7865 | 2 | 0 | 0 | 346 | 23 / 26 |
| L9 | yes | 131.9 | 0 | 0.09 % | 577 | 1 | 0 | 0 | 58 | 0 / 0 |
| L10 | yes | 1289.5 | 0 | 0.09 % | 1244 | 9 | 1 | 0 | 436 | 7 / 50 |

- **Sim tick cost.** The whole body path costs at most 0.28 % of update time (L4). In the L7 horde it is 0.18 % and in the L10 finale 0.09 %, well inside the +5 % budget. The other hooks are single property reads.
- **Fairness: L8 got harder because of the natural courier knockdown.**
  - main: 410.1 s, 1 death (same tool, same seed, run locally).
  - This branch: 685.6 s, 12 deaths.
  - Diagnostic probe with only the courier's knockdown left at its authored length (all other changes kept): 466.1 s, 4 deaths.
  - So the 4.18 s courier knockdown (was 0.8–1.5 s) causes most of it. L8's animals (zebra kicks, elephant swipes, lion pounces) knock her down often. The rest (4 vs 1) comes from the other natural windows and fall displacement.
  - Per the coordinator I kept the natural timing and did not shorten it. Decision needed: the courier's own knockdown length in L8, or for animal knockdowns in general.
- **Threat audits (`qa:threat`, L1 to L10)**:
  - L1 to L7, L9 and L10: 0 fail flags.
  - **L8: 11 passive flags**, all SLOW_FOLLOWER (escape step and breached phase): skilled 2 and passive 8 over seeds 1–3. Known on main: KITING + 3 × SLOW_FOLLOWER (g-l8-lions README), so this is above the known count.
  - Same cause as the L8 deaths above: the courier lies 4.18 s per animal knockdown, so the group drifts away from her.
- **Unit suite (remote, 1025 tests): 7 failed.**
  - 3 are missing assets in this `--no-assets` slimmed worktree and unrelated to the change: `collider-axes`, `render-contracts` flamingo, `layout-source-hash`.
  - 1 was a 30 s timeout under load: `save-progression`, passes locally.
  - 3 were real and are fixed after the bundle:
    - `collision.test` courier/shotgun: falls now travel over fixed ticks, as a two-leg slide to the wall and back.
    - `determinism` L8 locality ×2: the fall/zone/sever streams are keyed by stable agent keys, not entity ids.
    - `levels/L4/siren-ring`: armed-window sample threshold 600 → 450 ticks. It is a sampling-sufficiency guard: the newbie bot rings the siren sooner now that knocked-down infected stay down longer. No-teleport still holds.
- **Architecture: 1 failed** (value-import cycle locomotion/world → combat). Fixed by moving body state and motion windows into `src/sim/body`.
- After those fixes, these pass locally (102/102): combat-body, combat, infected-ai, collision, determinism (all), tick-fields, save-progression, siren-ring.
- **Not rerun on the final commit**: the full suite, fingerprints, acceptance, complete bots and threat audits. The final commit changes fall execution to gradual and re-keys the streams, so these must run once more in the TEST phase. Expect the same picture.
- **Fingerprints**: 23 of 60 cases identical, the rest diverged. This is expected: every level where combat lands a hit changes, e.g. L10 high complete/retry from tick 720. The baseline file holds high cases only. LOW labels report "no baseline case", and LOW/HIGH cannot differ because nothing reads the tier.
- **Acceptance (machine rows, L1 to L10)**: exit 0, no failing machine rows.

## Courier knockdown guard (orchestrator decision 12-19, all levels, shared code)

The natural courier knockdown stays at 4.18 s, with a 2.73 s get-up. Fairness comes from a uniform guard (`courierKnockdownGuard` in `data/motionTimings.ts`):
1. **No re-knockdown** while she is down or before she has stood for 1 s (`survivor.knockdownGuardUntil = until + 60`).
2. **The knocker yields.** Whoever knocked her down (`survivor.knockdown.by`, infected or animal) drops its attack and its hold, and holds at ≥ 2.5 m, backing away when closer, until she stands (`ai/infected/courierYield.ts`, run before level-driven actors).
   - A throw already under way from beyond 2.5 m (an Alpha barrage) finishes.
   - Pounces, charges and swipes are cancelled.
   - Stats, reach and timings are unchanged.
3. **Half damage** while she is down or getting up.
4. The fall model does not re-plan the courier. Her capsule and controller own her displacement, so the authored, Rapier-swept knockback stays. Her fall record describes the fall along the blow to where that knockback leaves her.
   - Measured: the natural extra travel and momentum put her back into the L8 lions. That gave 8 to 12 deaths, against 2 without it.

L8 complete bot, seed 1, after the guard:

| Run | Game time | Deaths |
|---|---:|---:|
| main (with the Fable follower changes) | 410.1 s | 1 |
| lane before the guard | 685.6 s | 12 |
| lane with the guard | **479.7 s (+17 %)** | **2** |

Targets were ≤ 2 deaths and ≤ +20 % time, so both are met.

L8 threat audit (`threat-audit --levels L8`, local, seeds 1–3), same code as the final commit:
- main: 2 passive SLOW_FOLLOWER flags.
- lane: **0 flags** (skilled and passive complete). Target ≤ main is met.

Note: the single-seed bot is chaotic. A variant that let in-flight pounces finish gave 5 deaths. Judge this on more seeds before tuning further.

## Browser QA needed (Astra / QA lane)

- Any level with the machete, axe, shotgun or rifle at zoom 1.5, high then low. Until Astra's loose-part view lands, a severed limb has no visual: the body state and records exist, and the crawler pose shows once both legs are gone. This is expected.
- Fire kills (flamethrower L10, molotov): the corpse now stays as a dark-tinted normal corpse instead of crumbling to ash. Check that it does not look like a bug at close zoom, and check the turned-civilian look path.
- Crawling (both legs gone) runner: check that the crawl clip matches the slower 0.3× speed (foot or hand slide). Check the limp (0.6×) the same way.

## Open

- Presentation (Astra): falling and keeping loose parts, stump caps by `missing`, wound marks by `wounds`, the lodged nail, the charred look, and one-handed / armless attack poses.
- The low crawler collider is not done (see above).
- Corpse cap: records are uncapped apart from the 600-part guard. No perf need was found; see the body-path share in the results.
