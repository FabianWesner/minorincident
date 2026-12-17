# l8-soldier-damage (PO 2026-12-17: L8 soldiers have infinite health; everyone vulnerable; thrown stones hurt anyone)

## Root causes
1. `src/levels/L8/arenas/moves.ts` `hit()` only ever damaged `targetId: 1`. Every arena blow (gorilla pound/grab-slam/roar,
   lion swipe/pounce/flank, zebra kick/stampede, elephant swipe/stomp/charge, monkey/flamingo contact) ignored everyone else.
2. `Damage.routeHit`: a living civilian (soldiers and survivors are civilians) took no health from a hit without a knockdown or
   a stagger, so an infected's blow without a stagger only played a reaction.
3. Story protection (`hooks.protects` 'stays-human') returned before any damage: L8 Private Reyes (all level) and Major Hale
   (until his scripted fall) could not be hurt at all; they are the two soldiers that go into every cage with her.
4. Thrown objects (Mega stones, living missiles, Alpha cars/crates, L8 debris/throws) searched only living humans
   (special projectiles) or only the courier (physical prop flights); the faction rule also dropped infected-on-infected hits.

## Changes
- Arena blows hit every person in the drawn area (`bystanders`/`hitArea`); same amounts, same tell geometry; a person killed
  by an animal turns through the ordinary `fatalByInfected` path.
- Damage: any infected melee (`infected.*`) takes health from a living civilian; story-protected soldiers take damage and
  knockdowns but are held at 1 HP (`keepAlive`) until their beat; thrown hits (`thrown`) cross the faction rule.
- Thrown objects strike the first figure on their line, other infected included (`src/sim/ai/thrownStrike.ts`).
- Soldiers in a cage fight: `standOff` keeps them ~7 m from every live animal and 1.2 m outside every live tell (circle or
  charge lane), else behind the courier away from the nearest animal; allies never rifle-butt an arena animal
  (`protectHit` targets), they keep their move order instead of planting.

## Native L8 bot (complete policy, default save)
| run | courier deaths | healthy survivors | soldier deaths | animal hits on soldiers (dmg) | soldiers' share of damage to animals |
|---|---|---|---|---|---|
| main seed 1 | 3 | 28/28 | 0 | 2 (48) | 13.5 % |
| lane seed 1 | 5 | 27/27 | 0 | 11 (395) | 12.5 % |
| main seed 2 | 6 | 29/30 | 0 | 3 (101) | 10.7 % |
| lane seed 2 | 3 | 27/28 | 0 | 7 (200) | 11.2 % |
Before `standOff` + no-shove (first lane try): seed 1 one lion swipe hit four soldiers at 1.0-2.4 m and one guard died and
turned; 23/27 survivors. Remaining soldier hits: flamingo dives (17 m/s lane, too fast to step out of) and elephant stomps
(5-6 m ring).

Fingerprints pending (sim change on every level: infected melee on civilians, thrown hits on infected, ally shove rule).

## Browser QA needed
- L8 gorilla house, HIGH then LOW, zoom 1 and 1.5: soldiers (Hale, Reyes, guards) show hit reactions/knockdowns when inside
  the red pound circle; they back out of the circle during the tell and stand ~7 m off; no one stands inside the circle.
- L8 lion habitat: soldiers do not stand next to a lion; a lion swipe hits at most the person in front of it.
- L8 flamingo pond: soldiers hit by dives fall and get up (no frozen pose); HP-0 guard turns into an infected with its own look.
- L10 Mega: a thrown stone/living missile that crosses an infected hurts it (hit reaction), then stops.
