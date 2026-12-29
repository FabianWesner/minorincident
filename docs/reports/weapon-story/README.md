# weapon-story — weapon storyline, rack numbering, L8 launcher hand-over (Opus, 2026-12-16)

PO (verbatim):
1. "One thing I observed in level three: when I got the axe, the baseball stick was gone. Which makes sense, to have only one weapon per type. I get that, that makes sense. But then in level four, the numbering is not consistent anymore. Have a look. Where did number three go?"
2. "I want you to have an agent look at the whole weapon idea. I also know that at later levels I get a second type of machine gun out of nowhere, which is first pointless because why should we get two machine guns? And second, I never got it. So let's make sure the whole weapon storyline makes sense. And also how the inventory looks like and how I can select them."
3. "Also in the zoo level, when I get rid of the rocket launcher, this must be happening right in the beginning, not just after a few seconds. With a bit of storyline. Maybe in the briefing it is written down that I needed to hand out the launcher."

## How racks work (unchanged model)
A level's opening rack is its authored `campaign.startRack` (src/levels/*/index.ts), never the carried save
(`campaignLoadout`, src/sim/progression/apply.ts). The HUD rack shows one tile per number key for the level's set
(`startRack` + `rackPickups`, `levelRackWeapons`), with dim holes for pickups not found yet. Number keys come from one
table (src/data/weaponSlots.ts); Shift+Q / mouse wheel / touch swipes / gamepad selector all cycle in key order; Q flips to
the last-used weapon.

## A) Audit (before this lane, main 6cfd8e02)

| Level | Start rack | Authored pickups / grants / removals (how the player learns) | Keys shown (old table) | Findings |
|---|---|---|---|---|
| L1 | fists | Bat: garage pickup, objective "Find something to defend yourself" | 1 | ok |
| L2 | bat | Fire axe: optional station axe rack, objective "Take the fire axe". Bat stayed in the rack behind key 1 (second press). `unlocks: molotov` (ownership only, never racked) | 1 | two melee on one key; molotov unlock never obtainable |
| L3 | bat + axe | Handgun: armory table, Sergeant "Armory table, by the door. Take a handgun." | 1, 2 | bat hidden behind key 1 ("the baseball stick was gone"); axe granted even if L2's optional rack was skipped, no beat |
| L4 | axe, handgun | Army MG: quartermaster issue (interact). `unlocks: army-mg, rocket-launcher, pipe-bomb` (launcher/pipe bomb ownership only) | 1, 2, **4** | **gap: no 3** (3 = shotgun, not in L4); launcher/pipe-bomb unlocks never obtainable |
| L5 | axe, handgun, MG | Shotgun: basement shelf (optional); survivor-only dropped rifles | 1, 2, 3, 4 | order of keys ≠ order found (MG 4 before shotgun 3) |
| L6 | axe, handgun, MG, shotgun | none | 1–4 | ok |
| L7 | axe, handgun, MG, shotgun, **assault rifle** | Rocket launcher: military truck wreck at the exit | 1–5, 9 | **assault rifle out of nowhere** (no pickup, no line; key 5 next to MG key 4 = "second machine gun"); keys jump 5 → 9 |
| L8 | axe, handgun, MG, shotgun, assault rifle, **rocket launcher** | Gate soldier collects the launcher when the calm ends (breach), HUD line 4 s later | 1–5, 9 | **launcher taken minutes/seconds into play, not at the start**; assault rifle again |
| L9 | axe, handgun, MG, shotgun, assault rifle | Bridge crash takes everything (cinematic + caption) | 1–5 | assault rifle again |
| L10 | fists | Machete (barn), hunting rifle (farmhouse), molotov (shed), nail gun (workshop), assault rifle (guard tower); hangar armory (Ruiz) issues the ten-weapon set incl. flamethrower + launcher, removes bat/MG | 1–3, 5–10 | gap at 4 (MG gone), 0 = key 10 |

Redundant ids: `weapon.machine-gun`, `weapon.smg`, `weapon.pistol` are E06 fixture/ally ids (allies shoot `weapon.pistol`);
no campaign level grants them. They stay as key variants so old saves/fixtures resolve, they never reach a player rack.
Army MG (bottomless, pierce, 140 dps) vs assault rifle (30-round magazine, torch, 195 dps) are two automatic rifles; before
this lane L7–L9 carried both.

## B) Storyline (decisions)
- One weapon per type; an upgrade replaces the lower weapon on the same key: bat → fire axe (L2, "Fire Axe replaces
  Baseball Bat · press 1"); army MG (L4–L9) → assault rifle (L10 guard tower, after the MG went into the river). Only
  throwables (key 9) keep switchable variants (molotov / pipe bomb).
- Every weapon has a source: bat (L1 garage), axe (L2 station rack; the L3 briefing now names "Engine 3's fire axe on your
  back" so a skipped rack is still explained), handgun (L3 armory sergeant), army MG (L4 quartermaster), shotgun (L5
  basement), launcher (L7 truck wreck), L10 finds and Ruiz's hangar issue.
- Assault rifle cut from L7, L8, L9 start racks (it was the "second machine gun out of nowhere"). It now appears only in L10,
  where it takes the MG's key. Damage values unchanged; L7–L9 lose the rifle's extra dps, the MG and shotgun remain.
- L8: the launcher is handed over before play. Briefing card: "The zoo is an army sanctuary now. Heavy weapons stay at the
  armory: you hand the rocket launcher over at the gate. Follow Nadia to the central plaza." At the first playable tick the
  gate soldier says "Launcher stays here. Heavy weapons go to the armory, rules of the sanctuary. Keep your sidearm, the axe,
  the shotgun and the MG." (the soldier is already the briefing's conversation partner), and 4 s later the HUD line
  "Rocket launcher handed over to the armory." The launcher is not in L8's start rack; `surrenderHeavyWeapons` now runs in
  `begin()` before the `sanctuary` checkpoint (still strips a carried launcher from the save).
- Left as is (flagged): L2 `unlocks: molotov` and L4 `unlocks: rocket-launcher, pipe-bomb` add ownership that no rack ever
  shows (L5 preset already filters them). Harmless to the player; removing them touches save validation/power score, so it is
  a separate cleanup if wanted.

## C) Inventory / selection
Decision: fixed keys per type, numbered in story order, so a weapon has the same key in every level and L1–L9 racks are
always contiguous from 1 (no dim placeholders needed, no renumbering between levels):

| Key | Type | Weapons |
|---|---|---|
| 1 | Melee | fists/kick, bat, fire axe, machete (+ fixture melee) |
| 2 | Sidearm | handgun (pistol = ally/fixture) |
| 3 | Automatic | army MG (L4–L9) → assault rifle (L10) (machine-gun/smg = fixtures) |
| 4 | Shotgun | shotgun |
| 5 | Launcher | rocket launcher |
| 6 | Hunting rifle | |
| 7 | Nail gun | |
| 8 | Flamethrower | |
| 9 | Throwables | molotov, pipe bomb (+ fixture throwables) |

Racks per level now (from the data contract): L1 `1`; L2 `1`; L3 `1 2`; L4 `1 2 3`; L5–L6 `1 2 3 4`; L7 `1 2 3 4 5`;
L8–L9 `1 2 3 4`; L10 `1–9` (holes until found). Key 0 no longer selects anything.
Cycling (Shift+Q, wheel, touch swipe, gamepad) follows the same key order, so it now runs in story order. Pickup hint:
"New weapon: Army MG · Hold a line; bullets pass through · press 3"; upgrades: "Fire Axe replaces Baseball Bat · press 1"
(the old upgrade hint always said "· 0"). Hole tooltip "Not found yet · Key N".
Replays: input logs now carry `weaponKeyVersion: 4`; version-3 logs are remapped type by type (`weaponKeyFromV3`), so old
telemetry/recordings select the same weapon type.

## D) Changes
- src/data/weaponSlots.ts: story-order key table, `weaponKeyFromV3`.
- src/telemetry/codec.ts: key version 4 + v3 remap.
- src/ui/hud/HudWeapons.ts: `pickupHint`, `weaponShortcut`.
- src/levels/L2/rescue/ride.ts: the axe replaces the bat (emits `replaced`).
- src/levels/L3/index.ts, dialogue.ts: start rack axe only; briefing names the axe.
- src/levels/L7/index.ts, data.ts: no assault rifle; rackPickups = launcher only; default arsenal without bat.
- src/levels/L8/index.ts, LevelEightZoo.ts, zoo/escape.ts, dialogue.ts: launcher handed over at begin; briefing + soldier text.
- src/levels/L9/index.ts: no assault rifle.
- src/debug/bot/levels/L9/bot.ts, tools/playtest/fight.ts: keys via `weaponKey()` (fight.ts pressed 5 for the MG, already wrong).
- Tests: new tests/engine/weapon-story.test.ts (no out-of-nowhere start weapons, sources for every pickup, one weapon per key,
  never two automatic rifles in a level, rack numbering contract incl. contiguity, v3 remap, pickup hint); updated
  input/save-progression/world-systems/vehicles/nightly campaign expectations.

## Tests run (remote, focused only; PO rule 12-16: no full suite/fingerprints/bots in lanes)
- `npx tsc --noEmit -p .`: 0 errors. `npx eslint <21 changed files>`: clean.
- `vitest tests/engine/weapon-story.test.ts`: 5/5. `input.test.ts`, `input-log-codec.test.ts`, `world-systems.test.ts`: pass
  after updating key expectations. `save-progression.test.ts`: 26/26 with `--testTimeout=180000`; at the default 30 s the
  L1-L10 handover test timed out once on the shared runner (36 s with 2 workers) — timing, not an assertion.
- Not run here: vehicles.test.ts (L9 hatch now selects key 3 = MG), nightly campaign (L9 lost weapons now list the MG),
  fingerprints, complete bots, smoke. **Fingerprints pending** (sim behaviour changes in L2, L3, L7, L8, L9; cycle order
  follows the new keys everywhere).

## For the TEST phase
- Full suite: yes (key table is shared; L9 index changed).
- Architecture guards: yes (new imports: telemetry → data/weaponSlots, L2 ride → data, L8 zoo → L8Gate).
- Fingerprints: all levels may change (cycle order follows keys; start racks changed in L3, L7, L8, L9; L2 axe pickup).
  Expected real changes: L3, L7, L8, L9 (rack contents), L2 complete row after the axe pickup. Others should hold.
- Acceptance candidates: L8 opening (S rows around the gate/calm), L7–L9 threat rows (no assault rifle).
- Complete bot seed 1: L2, L3, L7, L8, L9.

## Browser QA needed
- L4 high, zoom 1: rack reads 1 axe · 2 handgun · 3 MG hole → MG after the quartermaster; "New weapon: Army MG … press 3".
- L2 axe rack: hint "Fire Axe replaces Baseball Bat · press 1", key 1 shows the axe only, pressing 1 twice stays on the axe.
- L8 start (high, zoom 1 and 1.5): briefing card text fits, soldier speaks at the first tick, HUD line at ~4 s, rack 1–4 with no
  launcher tile at any time.
- L7 exit: launcher tile 5 lights up after the truck pickup. L10 after the hangar: 9 tiles + corgi G, no key 0.
- One rack sheet per level (L1–L10) for the report.
