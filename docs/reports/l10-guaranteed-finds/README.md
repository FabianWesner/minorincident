# l10-guaranteed-finds (PO 2026-12-17, P1, L10 build 0dacdd823)

PO: "I'm at level 10 and I got the Molotov cocktail, but I did not get the gun, something went wrong. This should never happen.
There must be a guarantee that I get everything and even keep it after I died, but I did not even get it."

## Cause (from the PO's replay)
Replay `163ddf0a-7e27-4f86-bf76-a2184e364145` (L10, build 0dacdd823, seed 1, simple, zoom 1.5, fresh level start with her L9
campaign), replayed natively on 0dacdd823 through `HeadlessGame` with the recorded frames:
- tick 582: machete taken at the crash site (0.41 m from its anchor).
- The road past the farmstead runs at z ≈ 5. Her closest approach to the farmhouse rifle (698, 25) was **19.6 m** (tick 3678 at
  698.5, 5.4). The find is taken on approach at 1.5 m only.
- `presentation.ts` moves the objective ring on to the next find once she is 15 m east of one ("a find she has walked past no
  longer pulls the ring back"), so from x 713 on the ring pointed at the shed. Nothing ever gave her the rifle; it stayed in the
  farmhouse for the rest of the level. The pickup spawned fine; it was not consumed, fetched or dropped by a restore.
- Deaths: the machete (and in the fixed replay the rifle) stayed in the rack through every retry: the 12-16 keptPickups rule holds.
(The uploaded log ends at 13 650 samples, before the molotov; the PO took it after the last uploaded chunk.)

## Fix
- `MissionDef.guaranteedWeapons` (`src/sim/missions/types.ts`, validated in `schema.ts`), applied every tick by
  `src/sim/missions/guaranteedWeapons.ts` from `Mission.update`: an entry is due once its step `by` is completed, or once she is
  past `pastX` (route finds). A due weapon she does not carry is delivered through `Pickups.deliver` (the authored ground copy, else a
  copy she dropped in a swap, else a new one under her feet), i.e. the same path as walking onto it: the reached checkpoint keeps it
  (keptPickups), no copy stays on the ground, the L10 find ledger never re-places it. Her selected weapon stays selected. A HUD/radio
  line says what happened.
- L10: each find is handed over 15 m past its anchor (`cureFindPassedM`, the same distance at which the ring moves on), with the
  line "Grabbed the hunting rifle from the farmhouse." (etc.).
- Native replay of the PO's input on the fix: tick 3882 `pickup.collected weapon.hunting-rifle` + the line, rack
  `fists, kick, machete, hunting-rifle`, kept through two later deaths.

## Guaranteed weapons per level (data: each level's `mission.ts`; test table in `tests/levels/guaranteed-weapons.test.ts`)
| Level | Weapon | By step | Route find: handed over past x |
| --- | --- | --- | --- |
| L1 | bat | `weapon` (garage) | – |
| L2 | fire axe (optional objective kept; handed over at boarding by `rescue/ride.ts` `board()` → `takeAxe`, line "Grabbed the fire axe from the rack.") | `board` | – |
| L3 | handgun | `armory` | – |
| L4 | army MG | `quartermaster` | – |
| L5 | shotgun (cellar shelf; handed over once she is out of the cellar, line "Grabbed the shotgun from the cellar shelf.") | `look` started (`at: 'start'`) | – |
| L6, L8, L9 | – (start racks only, no route weapons) | – | – |
| L7 | rocket launcher | `rocket` | – |
| L10 | machete | `farmstead` | 547 (crash site 532) |
| L10 | hunting rifle | `farmstead` | 713 (farmhouse 698) |
| L10 | molotov | `farmstead` | 1180 (shed 1165) |
| L10 | nail gun | `farmstead` | 1412 (workshop 1397) |
| L10 | assault rifle | `restricted-zone` | 1975 (guard tower 1960) |
| L10 | hangar set: machete, handgun, shotgun, assault rifle, hunting rifle, nail gun, flamethrower, rocket launcher, molotov, pipe bomb | `cure` | – |

Follow-up (coordinator decision 12-17, branch lane/l2l5-guaranteed): the L2 axe and the L5 cellar shotgun are guaranteed too.
The L2 `axe` objective stays optional: boarding still cancels it when she did not take it, so the result card lists it only when
she took it herself. `GuaranteedWeapon.at: 'start'` makes an entry due once its step has started. Bots take both themselves
(0 hand-overs; L2 retried axe, doors, escape, cluster; L5 outside, survivor-1..5). Focused: tests/levels/optional-weapons-guaranteed.test.ts.

## Tests
- `tests/levels/guaranteed-weapons.test.ts`: per level the list equals the table and validates (10 tests); for L1, L3, L4, L7, L10 a
  complete bot run checks every tick that every due weapon is in her rack, and a second complete bot run kills her once at every
  checkpoint she first reaches and checks the rack after each retry.
- Bot-run results (local, seed 1, 290 s for all ten): every run `complete`, 0 violations, 0 hand-overs (the complete bot takes
  every find itself). Deaths at checkpoints: L1 accident, bat; L3 armory, fallback, segment-2/2b/3/3b; L4 arrival, turn,
  line-break, key; L7 night-exit, rocket, corridor; L10 all 11 reached (cure-crash … cure-disperse-ready): rack complete after
  each retry, every level still completes.
- `tests/levels/L10/walked-past-find.test.ts`: her replay's line (20 m south of the farmhouse): no rifle at +10 m, rifle + line at
  +15 m, no ground copy, weapon selection unchanged, kept after a death, farmhouse not restocked.
- Focused: tests/levels/L10 (incl. retry-keeps), kept-pickups, missions, save-progression: 14 files / 52 tests pass; tsc clean;
  eslint clean on changed files.

## Fingerprints
Pending. The guarantee only reads the racks unless a due weapon is missing; the complete bots hand over nothing (0 in all five
levels), so their hashes should stay identical. `npm test` hit its 240 s budget under shared load (exit 124, no failing test
reported) — rerun in the TEST phase.

## Browser QA needed
- L10 HIGH then LOW, zoom 1.5: walk the road past the farmstead (z ≈ 5) without entering the farmhouse → at x ≈ 713 the line
  "Grabbed the hunting rifle from the farmhouse." shows, the rifle appears in its rack slot (key), the held weapon does not change,
  nothing lies in the farmhouse. Die → retry: the rifle is still in the rack.
- Same for the shed molotov (walk by at x 1180) and the workshop nail gun (x 1412).
