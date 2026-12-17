/**
 * The corgi fights infected dogs (PO 12-17, screenshot of an infected dog lunging at the corgi: "I want Corgi to attack
 * the dogs, with Corgi himself being immortal and still attacking relatively weakly. But basically it should be like
 * this: if I do nothing at all, Corgi will defeat the dog.").
 *
 * An infected dog (the `dogLook` archetype, never human infected or the zoo animals) chasing or attacking within
 * `engageM` of the courier or the corgi draws the corgi in: it runs at the dog and bites with weak damage at a steady
 * rate (alone it kills a regular dog in ~10–20 s). While it fights, the dog's target is the corgi (a lure the archetype
 * brain follows and bites at, `followLure`), so the corgi protects her. The corgi stays immortal: the dog's bites make
 * it yelp and knock it back, never cost courage. It breaks off when the dog is dead or it is `leashM` from her, and
 * returns to following. Fighting has priority over fetching (a carried pickup is put down). Every level, deterministic.
 */
import { dHypot } from '../../core/deterministicMath';
import { campaignTuning } from '../../data/campaignTuning';
import { infectedTraits } from '../../data/infected';
import { combatHeightReachable } from '../targeting/height';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Companion as CompanionState } from './types';

const tuning = campaignTuning.corgi.fight;
/** States of a dog that threatens the courier or the corgi. */
const hunting = new Set(['chase', 'attack', 'alerted']);
/** The dog's aggro on the corgi is refreshed every tick and lapses this many ticks after the fight ends. */
const aggroTicks = 20;

/** An infected dog the corgi may fight (alive, standing, in play, on its level). */
export function fightableDog(world: SimWorld, e: EntitySnapshot, dog: EntitySnapshot | undefined): dog is EntitySnapshot {
  return (
    !!dog?.infected &&
    !!infectedTraits(dog.archetype)?.dogLook &&
    dog.health.current > 0 &&
    !dog.hidden &&
    !dog.infected.hidden &&
    !dog.emerging &&
    combatHeightReachable(dog, e)
  );
}

/** The dog the corgi should fight now: its current one while that lasts, else the nearest threatening dog. */
function pickDog(world: SimWorld, e: EntitySnapshot, c: CompanionState, player: EntitySnapshot): EntitySnapshot | undefined {
  const ai = world.systems.infected!,
    p = player.transform;
  if (dHypot(e.transform.x - p.x, e.transform.z - p.z) > tuning.leashM) return undefined;
  const current = c.fight ? world.entities.get(c.fight.target) : undefined;
  if (fightableDog(world, e, current) && dHypot(current.transform.x - p.x, current.transform.z - p.z) <= tuning.leashM) return current;
  let best: EntitySnapshot | undefined,
    nearest: number = Infinity;
  for (const dog of ai.active) {
    if (!fightableDog(world, e, dog) || !hunting.has(dog.infected!.state)) continue;
    const toCorgi = dHypot(dog.transform.x - e.transform.x, dog.transform.z - e.transform.z),
      toCourier = dHypot(dog.transform.x - p.x, dog.transform.z - p.z);
    if (Math.min(toCorgi, toCourier) > tuning.engageM || toCorgi >= nearest) continue;
    if (!ai.nav.visible(e.transform, dog.transform, 0.35)) continue;
    best = dog;
    nearest = toCorgi;
  }
  return best;
}

/** Ends the fight (the dog's aggro lapses on its own within `aggroTicks`). */
export function endDogFight(c: CompanionState): void {
  delete c.fight;
}

/**
 * One tick of the fight; true when the corgi fights this tick (the caller skips fetch/follow). `drop` puts down a
 * carried pickup (fighting has priority over fetching).
 */
export function fightDogs(world: SimWorld, e: EntitySnapshot, c: CompanionState, player: EntitySnapshot, drop: () => void): boolean {
  const dog = pickDog(world, e, c, player);
  if (!dog) {
    if (c.fight) endDogFight(c);
    return false;
  }
  const tick = world.tick;
  if (c.fight?.target !== dog.id) c.fight = { target: dog.id, biteAt: tick + 12, bitAt: -1, hurtAt: c.fight?.hurtAt ?? -1 };
  const fight = c.fight;
  if (c.carrying) drop();
  c.pickup = null;
  c.state = 'follow';
  c.following = true;
  // Aggro: the dog goes for the corgi instead of the courier while it fights.
  dog.noiseTarget = { id: e.id, until: tick + aggroTicks };
  const distance = dHypot(dog.transform.x - e.transform.x, dog.transform.z - e.transform.z);
  world.followers.run(e, {
    mode: 'companion',
    slot: { x: dog.transform.x, z: dog.transform.z, reachM: tuning.biteReachM - 0.35 },
    pace: { baseMs: 9 },
  });
  if (distance <= tuning.biteReachM && tick >= fight.biteAt) bite(world, e, dog, fight, distance);
  return true;
}

function bite(world: SimWorld, e: EntitySnapshot, dog: EntitySnapshot, fight: NonNullable<CompanionState['fight']>, distance: number) {
  const tick = world.tick,
    dx = (dog.transform.x - e.transform.x) / (distance || 1),
    dz = (dog.transform.z - e.transform.z) / (distance || 1);
  fight.biteAt = tick + Math.round(tuning.biteIntervalS * 60);
  fight.bitAt = tick;
  const amount =
    world.systems.combat?.damage.apply({
      attackId: 0,
      actionId: 'corgi.bite',
      sourceId: e.id,
      targetId: dog.id,
      origin: { x: e.transform.x, z: e.transform.z },
      direction: { x: dx, z: dz },
      base: tuning.biteDamage,
      multiplier: 1,
      type: 'melee',
      knockback: 0,
      stagger: 0,
      // A dog the corgi kills stays down (infected otherwise get up again after a while).
      permanent: true,
    }) ?? 0;
  world.events.emit({
    type: 'corgi.bite',
    tick,
    id: e.id,
    targetId: dog.id,
    amount,
    position: { x: e.transform.x, z: e.transform.z },
  });
}

/** The fought dog bit the corgi: a yelp and a short knock back, never a courage loss (immortal). */
export function bittenByDog(world: SimWorld, e: EntitySnapshot, c: CompanionState, dog: EntitySnapshot): void {
  if (c.fight) c.fight.hurtAt = world.tick;
  c.hurtAt = world.tick + 60;
  const dx = e.transform.x - dog.transform.x,
    dz = e.transform.z - dog.transform.z,
    length = dHypot(dx, dz) || 1;
  world.knockback.apply(e, { x: dx / length, z: dz / length }, tuning.knockbackM);
  world.events.emit({ type: 'corgi.sound', tick: world.tick, sourceId: e.id, position: { ...e.transform }, kind: 'hurt' });
}
