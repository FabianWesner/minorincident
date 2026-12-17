# corgi-yield: the standing dog never seals the courier off

Decision (orchestrator, after lane/wall-slide): a standing companion steps aside when an infected presses behind it for
over a second, in every level; implemented in companion behaviour, the dog stays solid for infected.

## Change

- `src/sim/npc/companionInfectedYield.ts` (new, called from `Companion.updateCompanion` before fetch/follow):
  - press: the nearest living infected in `chase`/`attack` within 1.6 m of the dog, farther from the courier than the dog
    and more than 1.5 m from her, held within 0.5 m of where the press started for 60 ticks;
  - spot: rings 1.2/1.8/2.4/3 m round the courier (16 spokes, nearest first) that are in her straight view (infected nav,
    0.35), nearer her than the presser, >= 1.4 m from the presser's courier flow route (truncated where it would stand to
    strike, 1.1 m from her), and clear for the dog's long body facing away from her;
  - the dog walks there on the follower controller (`slot`, 4.5 m/s), up to 180 ticks; no spot: retried after another
    held second.
- `companionPasses` (actorContact.ts): a yielding dog and the courier skip each other's spacing ring, so the dog can walk
  past her deeper into a dead-end nook.
- `Companion` state `infectedPress` / `infectedYield` (+ tick fields; cleared where `contactYield` is cleared).

## Verification

- `tests/engine/corgi-yield.test.ts`: dead-end 1.2 m nook off a 1.3 m corridor, courier inside, dog standing in the
  mouth, runner from the corridor: the dog steps aside and the runner is within 1.25 m of the courier at tick 167 (2.8 s;
  gate < 4 s). Without the yield the runner stands at 2.46 m for the whole 6 s. Second test: no chaser, the dog keeps
  its spot.
- L4 forced-nook probe (passive, courier in the nook at (-27.3, -5.3) when the north breach opens), first north-member
  attack: seed 1 2.9 s, seed 2 8.0 s, seed 3 7.5 s (main: none), seed 4 7.5 s. The probe is chaotic (main seed 6:
  90.3 s from an unrelated detour), so single-seed shifts elsewhere are not attributable.
- Remote: companion-related engine/level tests and `npm run test:changed` (see report).

Fingerprints: pending (sim change in every level with the corgi).

## Browser QA needed

- L4 north breach, courier backed into the nook at (-27.3, -5.3), HIGH, zoom 1 and 1.5: the corgi walks out of the
  corridor (through the courier) within ~1 s of an infected stopping behind it; no snapping, no running in place.
- Any level, courier standing in a doorway with the corgi beside her and infected arriving: the corgi should not dance
  back and forth (press -> yield -> follow back -> press).
