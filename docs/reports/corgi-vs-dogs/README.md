# corgi-vs-dogs (PO 12-17)

PO (verbatim, screenshot: an infected dog lunging at the courier's corgi on the street): "I want Corgi to attack the
dogs, with Corgi himself being immortal and still attacking relatively weakly. But basically it should be like this: if
I do nothing at all, Corgi will defeat the dog."

## What changed
- `src/sim/npc/companionDogFight.ts` (new): an infected dog (the `dogLook` archetype `infected.dog`; never human
  infected or zoo animals) in chase/attack/alerted within 8 m of the courier or the corgi, in sight, draws the corgi in.
  It runs at the dog (9 m/s) and bites for 4 HP every 1.2 s within 1.3 m (`campaignTuning.corgi.fight`). A regular dog
  (30 x 1.5 = 45 HP) dies after 12 bites, ~15 s in the unit fixture. The kill is permanent (no get-up). Breaks off when
  the dog is dead/hidden or the corgi is 12 m from her; fighting has priority over fetch/yield (a carried pickup is put down).
- Aggro: while fighting, the dog's `noiseTarget` is the corgi (refreshed every tick, lapses 20 ticks after). In
  `archetypeBrain.followLure` a dog lured by the corgi bites it at its own cadence (0.65 s windup in attack pose, bite,
  2 s cooldown) and emits `infected.attack` (amount 0) for its vocal; `Companion.bitten` makes the corgi yelp
  (`corgi.sound` hurt) and knocks it back 0.35 m. Courage is never touched by a dog while fighting (immortal).
- `reactions.ts`: a hit from the corgi never provokes (the corgi is not a chase target; before this the dog reset to
  idle because the corgi is no "human"), and a dog whose live lure is the corgi skips the party-notice retarget.
- Presentation: fighting reads as the warning `growl` stage (growl clip when standing, head look at the dog, alert face
  from astra-12 `CorgiFace`, ears up); each bite plays a head-down lunge with the jaw open and a fading shake
  (`CorgiReaction.respond` bite/shake); being bitten plays the existing recoil. Audio: `corgi.bite` plays a low
  snarling `corgi.warning` bark.
- Deterministic (sim ticks only), LOW/HIGH identical (no tier reads). Same in every level with infected dogs (L8, L9, L10).

## Validation
See the lane report. Fingerprints pending (sim change in levels with dogs: L8, L9, L10).

## Browser QA needed
- L10 (any chase with dogs, e.g. the dispersal-assault charge dogs) and L9 road packs (`pack` dogs): courier idle, corgi
  beside her, dog approaching. HIGH first, then LOW; zoom 1 and 1.5.
- Check: corgi runs at the dog, faces it, growl clip/face while standing, visible bite lunge + shake every ~1.2 s, dog in
  attack pose biting the corgi every ~2.65 s, corgi recoils/yelps and keeps fighting, dog dies in ~10-20 s and stays
  down, corgi returns to her. No clipping between the two bodies (dog stops ~1.2 m from the corgi), no backwards trot.
- Scene Lab: no catalog scene yet. `tests/scenes/catalog/l10-dog-pounce.json` (courier idle + chasing dog at 9 m) plus
  a corgi actor beside the courier, run ~20 s, is the isolated check (not written: coding lanes start no browsers).
