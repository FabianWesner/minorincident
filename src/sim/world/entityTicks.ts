/**
 * Tick fields of an entity (src/core/ticks.ts): one descriptor per component, composed into `entityTicks`, which
 * `rebaseEntity` (rebase.ts) applies on every restore path (checkpoint restore, live-save resume, chunk wake-up,
 * transport handover) and tests/engine/tick-fields.test.ts checks for coverage. The descriptors live here, beside the
 * entity type, so the world's snapshot schema does not depend on the packages that own the component behaviour.
 */
import { entityTickContributions } from '../level/levelRegistry';
import { tickFields, type AnyTickFields, type AnyTickSpec } from '../../core/ticks';
import type { SurvivorState } from '../../data/survivor';
import type { HumanBrain } from '../ai/Search';
import type { InfectedState } from '../ai/types';
import type { AllyState, Civilian, Companion, Escort, Traffic } from '../npc/types';
import type { InfectionState } from '../outbreak/types';
import type { RouteState } from '../steering/route';
import type { EntitySnapshot } from './types';
import { bodyTicks } from '../body/bodyState';

/** Tick fields of a steering route (part of every routed actor's descriptor). */
export const routeTicks = tickFields<RouteState>({
  pending: { obj: { since: 'tick' } },
  retry: { obj: { until: 'tick', since: 'tick' } },
  stall: { obj: { at: 'tick' } },
  escape: { obj: { until: 'tick' } },
  direct: { obj: { tick: 'tick' } },
});

/** Tick fields of a human brain (checkpoint rebase, src/core/ticks.ts). */
export const humanBrainTicks = tickFields<HumanBrain>({
  seenTick: 'tick',
  lockedAt: 'tick',
  pauseUntil: 'tick',
  hearingUntil: 'tick',
  cueUntil: 'tick',
  ignoreUntil: 'tick',
  focusUntil: 'tick',
  search: { obj: { startTick: 'tick', until: 'tick', doubleBackAt: 'notTick', next: 'notTick' } },
});

/** Special-move timers of an infected brain (part of `infectedTicks`). */
const infectedSpecialTicks = tickFields<InfectedState>({
  alphaSpecialStarted: 'tick',
  targetLockedAt: 'tick',
  pressureTarget: { obj: { until: 'tick' } },
  shotRefreshAt: 'tick',
  staggerReady: 'tick',
  roar: { obj: { until: 'tick', speedUntil: 'tick' } },
  specialAttack: {
    obj: {
      grabReleaseTick: 'tick',
      projectile: { obj: { started: 'tick' } },
      barrageProjectiles: { each: { obj: { started: 'tick' } } },
      barrageNextTick: 'tick',
      impactTick: 'tick',
      obstructionUntil: 'tick',
      startTick: 'tick',
      activeTick: 'tick',
      cooldownExpiry: 'tick',
      recoveryUntil: 'tick',
    },
  },
  specialRecoveryUntil: 'tick',
  specialCooldowns: { values: 'tick' },
});

/**
 * Every tick field of an infected brain (checkpoint restore, chunk wake-up, transport handover: src/sim/world/rebase.ts).
 * The `restoreVelocity` flags and the attack sequence follow in `infected/restore.ts`.
 */
export const infectedTicks = tickFields<InfectedState>({
  ...infectedSpecialTicks,
  until: 'tick',
  cooldown: 'tick',
  strike: { obj: { endedAt: 'tick' } },
  tactic: { obj: { until: 'tick' } },
  activeUntil: 'tick',
  grabUntil: 'tick',
  grabNextTick: 'tick',
  recoverAt: 'tick',
  deadAt: 'tick',
  ...routeTicks,
  wideFallbackUntil: 'tick',
  chargeStep: { obj: { tick: 'tick' } },
  vault: { obj: { started: 'tick', pausedAt: 'tick' } },
  spearheadUntil: 'tick',
  provoked: { obj: { until: 'tick' } },
  downedAt: 'tick',
  human: { obj: humanBrainTicks },
});

/** Tick fields of an armed ally. */
export const allyTicks = tickFields<AllyState>({
  nextAttack: 'tick',
  strikeAt: 'tick',
  forceUntil: 'tick',
  stepAfter: 'tick',
  reloadUntil: 'tick',
  flinchUntil: 'tick',
  panicUntil: 'tick',
  calloutAt: 'tick',
  blockedAt: 'tick',
  aimMoveAt: 'tick',
  aimMoveRestUntil: 'tick',
  step: { obj: { until: 'tick' } },
  still: { obj: { tick: 'tick' } },
  follow: { obj: { breakoutUntil: 'tick', spacingAt: 'tick' } },
});

/** Tick fields of a civilian (survivors, allies, story walkers, zoo animals). */
export const civilianTicks = tickFields<Civilian>({
  ...routeTicks,
  entered: 'tick',
  until: 'tick',
  pauseUntil: 'tick',
  knockedUntil: 'tick',
  activityUntil: 'tick',
  activityStarted: 'tick',
  dangerUntil: 'tick',
  startled: { obj: { calmAt: 'tick', settleAt: 'tick', story: { obj: { start: 'tick' } } } },
  vehicleYield: { obj: { until: 'tick' } },
  lastTravelProgress: 'tick',
  walkOut: { obj: { at: 'tick' } },
  ally: { obj: allyTicks },
  survivor: {
    obj: {
      waitAt: 'tick',
      fearUntil: 'tick',
      restAt: 'tick',
      stirAt: 'tick',
      foundAt: 'tick',
      briskAt: 'tick',
      pace: { obj: { tick: 'tick' } },
    },
  },
  panic: {
    obj: {
      repickAt: 'tick',
      noticed: 'tick',
      graceUntil: 'tick',
      progressAt: 'tick',
      doorAt: 'tick',
      flightAt: 'tick',
      corneredUntil: 'tick',
    },
  },
  story: { obj: { start: 'tick' } },
  animalActivity: { obj: { started: 'tick', until: 'tick' } },
});

/** Tick fields of the corgi. */
export const companionTicks = tickFields<Companion>({
  ...routeTicks,
  until: 'tick',
  barkAt: 'tick',
  hurtAt: 'tick',
  transitionUntil: 'tick',
  contactFrom: { obj: { at: 'tick' } },
  contactYield: { obj: { until: 'tick' } },
  infectedPress: { obj: { at: 'tick' } },
  infectedYield: { obj: { until: 'tick' } },
  letPass: { obj: { until: 'tick' } },
  warn: { obj: { nervousUntil: 'tick' } },
  fight: { obj: { biteAt: 'tick', bitAt: 'tick', hurtAt: 'tick' } },
});

/** Tick fields of an escort. */
export const escortTicks = tickFields<Escort>({ ...routeTicks, downedAt: 'tick', attackAt: 'tick', knockedUntil: 'tick' });

/** Tick fields of a traffic car. */
export const trafficTicks = tickFields<Traffic>({ yieldUntil: 'tick' });

/** Tick fields of a bitten pedestrian's transformation. */
export const infectionTicks = tickFields<InfectionState>({ startedTick: 'tick', endsTick: 'tick', holdUntil: 'tick' });

type Combat = NonNullable<EntitySnapshot['combat']>;
type VehicleState = import('../vehicles/types').VehicleState;
type SideState = import('../combat/Loadout').LoadoutState['LEFT'];
type ActionSlot = SideState['rack'][number];

const combatTicks = tickFields<Combat>({
  staggerUntil: 'tick',
  statuses: { each: { obj: { expires: 'tick', nextDot: 'tick', nextSpread: 'tick' } } },
  reaction: { obj: { started: 'tick', until: 'tick' } },
  shieldBrokenAt: 'tick',
  shieldBrokenUntil: 'tick',
});
const vehicleTicks = tickFields<VehicleState>({
  apcContacts: {
    obj: {
      infected: { values: { obj: { separatedAt: 'tick', windupAt: 'tick', cooldownUntil: 'tick' } } },
      obstacles: { values: { obj: { separatedAt: 'tick' } } },
    },
  },
  apcBoarders: { values: { obj: { startedAt: 'tick', nextHit: 'tick' } } },
  ramImpactUntil: 'tick',
  nextBoardAt: 'tick',
  passengers: { each: { obj: { started: 'tick', pauseUntil: 'tick', story: { obj: { start: 'tick' } } } } },
  explodeAt: 'tick',
  recoveringUntil: 'tick',
  impactStallUntil: 'tick',
});
const slotTicks = tickFields<ActionSlot>({ nextCharge: 'tick', reloadUntil: 'tick', readyAt: 'tick', lastFuelUse: 'tick' });
const sideTicks = tickFields<SideState>({ swapUntil: 'tick', rack: { each: { obj: slotTicks } }, unarmed: { obj: slotTicks } });
const survivorTicks = tickFields<SurvivorState>({
  knockdown: { obj: { started: 'tick', until: 'tick' } },
  knockdownGuardUntil: 'tick',
  attack: { obj: { started: 'tick', activeAt: 'tick', recoveryAt: 'tick', endsAt: 'tick' } },
  animationTick: 'tick',
  invulnerableUntil: 'tick',
  diedAt: 'tick',
});

/** Every tick field of an entity: the one checkpoint rebase descriptor and the coverage reference of tests/engine/tick-fields.test.ts. */
const sharedEntityTicks = tickFields<EntitySnapshot>({
  feelings: { obj: { at: 'tick' } },
  mind: { obj: { since: 'tick', loss: 'tick', pauseAt: 'tick', nextAttack: 'tick', swingAt: 'tick', strikeAt: 'tick', stageAt: 'tick', doneAt: 'tick', frozeAt: 'tick', calledAt: 'tick', prowlAt: 'tick' } },
  infected: { obj: infectedTicks },
  civilian: { obj: civilianTicks },
  companion: { obj: companionTicks },
  escort: { obj: escortTicks },
  traffic: { obj: trafficTicks },
  infectionRise: { obj: { started: 'tick', until: 'tick' } },
  infection: { obj: infectionTicks },
  combat: { obj: combatTicks },
  light: { obj: { startedAt: 'tick' } },
  vehicle: { obj: vehicleTicks },
  weapons: { obj: { corgiReady: 'tick', LEFT: { obj: sideTicks }, RIGHT: { obj: sideTicks } } },
  survivor: { obj: survivorTicks },
  ashDeath: { obj: { at: 'tick' } },
  body: { obj: bodyTicks },
  noiseTarget: { obj: { until: 'tick' } },
  speedBuff: { obj: { until: 'tick' } },
  hearing: { obj: { lureUntil: 'tick' } },
  barricade: { obj: { hitTick: 'tick' } },
  bicycle: { obj: { lockUntil: 'tick', squashBumpAt: 'tick' } },
  hazard: { obj: { fuseAt: 'tick', activeUntil: 'tick', spreadAt: 'tick' } },
  destructible: { obj: { burningUntil: 'tick' } },
  toy: { obj: { until: 'tick', rearmAt: 'tick' } },
  interactable: { obj: { interruptedAt: 'tick' } },
  locomotion: { obj: { updatedAt: 'tick' } },
  // Metres along the doorway.
  doorLane: { obj: { start: 'notTick' } },
});

/** Combined snapshot schema, populated when the composition root registers all level packages. */
let entityTicks = sharedEntityTicks;
let folded: readonly AnyTickFields[] | undefined;

/** Fold package-owned descriptors into the shared schema without losing sibling component fields. */
export function getEntityTicks(): typeof sharedEntityTicks {
  if (folded === entityTickContributions) return entityTicks;
  const contributions = entityTickContributions;
  const merge = (left: AnyTickFields, right: AnyTickFields): AnyTickFields => {
    const result: Record<string, AnyTickSpec | undefined> = { ...left };
    for (const [key, spec] of Object.entries(right)) {
      const previous = result[key];
      if (previous && spec && typeof previous === 'object' && typeof spec === 'object' && previous.obj && spec.obj)
        result[key] = { obj: merge(previous.obj, spec.obj) };
      else if (previous !== undefined && JSON.stringify(previous) !== JSON.stringify(spec))
        throw new Error(`Conflicting entity tick descriptor: ${key}`);
      else result[key] = spec;
    }
    return result;
  };
  entityTicks = contributions.reduce(merge, sharedEntityTicks as AnyTickFields) as typeof sharedEntityTicks;
  folded = contributions;
  return entityTicks;
}
