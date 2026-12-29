import type { EntitySnapshot } from '../../sim/world/types';

declare module '../../sim/world/types' {
  interface LevelActorState {
    l4Retreat?: { clearingStreet?: true; armyApproach?: boolean; breachLeg?: string; flankTarget?: number; sirenLure?: true };
  }
}

/** Read and upgrade a breach leg from an older infected record. */
export function breachLeg(actor: EntitySnapshot): string | undefined {
  const old = actor.infected as (NonNullable<EntitySnapshot['infected']> & { breachApproach?: string }) | undefined;
  if (old?.breachApproach !== undefined) {
    ((actor.levelActor ??= {}).l4Retreat ??= {}).breachLeg ??= old.breachApproach;
    delete old.breachApproach;
  }
  return actor.levelActor?.l4Retreat?.breachLeg;
}

export function setBreachLeg(actor: EntitySnapshot, leg: string | undefined): void {
  breachLeg(actor);
  if (leg !== undefined) ((actor.levelActor ??= {}).l4Retreat ??= {}).breachLeg = leg;
  else if (actor.levelActor?.l4Retreat) {
    delete actor.levelActor.l4Retreat.breachLeg;
    if (!Object.keys(actor.levelActor.l4Retreat).length) delete actor.levelActor.l4Retreat;
    if (!Object.keys(actor.levelActor).length) delete actor.levelActor;
  }
}

/** Restore an assignment stored on the infected component by older saves. */
export function armyApproach(actor: EntitySnapshot): boolean {
  const old = actor.infected as (NonNullable<EntitySnapshot['infected']> & { armyApproach?: boolean }) | undefined;
  if (old?.armyApproach !== undefined) {
    if (old.armyApproach) ((actor.levelActor ??= {}).l4Retreat ??= {}).armyApproach = true;
    delete old.armyApproach;
  }
  return actor.levelActor?.l4Retreat?.armyApproach === true;
}

export function setArmyApproach(actor: EntitySnapshot, active: boolean): void {
  armyApproach(actor);
  if (active) ((actor.levelActor ??= {}).l4Retreat ??= {}).armyApproach = true;
  else if (actor.levelActor?.l4Retreat) {
    delete actor.levelActor.l4Retreat.armyApproach;
    if (!Object.keys(actor.levelActor.l4Retreat).length) delete actor.levelActor.l4Retreat;
    if (!Object.keys(actor.levelActor).length) delete actor.levelActor;
  }
}

/** Read the street walk, migrating actors saved before the state belonged to L4. */
export function clearingStreet(actor: EntitySnapshot): boolean {
  const old = actor.infected as (NonNullable<EntitySnapshot['infected']> & { clearingStreet?: true }) | undefined;
  if (old?.clearingStreet) {
    ((actor.levelActor ??= {}).l4Retreat ??= {}).clearingStreet = true;
    delete old.clearingStreet;
  }
  return actor.levelActor?.l4Retreat?.clearingStreet === true;
}

export function setClearingStreet(actor: EntitySnapshot, active: boolean): void {
  if (active) ((actor.levelActor ??= {}).l4Retreat ??= {}).clearingStreet = true;
  else if (actor.levelActor?.l4Retreat) {
    delete actor.levelActor.l4Retreat.clearingStreet;
    if (!Object.keys(actor.levelActor.l4Retreat).length) delete actor.levelActor.l4Retreat;
    if (!Object.keys(actor.levelActor).length) delete actor.levelActor;
  }
}

/** Upgrade actor state before a checkpoint or chunk restore is rebased. */
export function prepareActorRestore(actor: EntitySnapshot): void {
  if (actor.archetype === 'device.barricade' && actor.barricade?.slot.groupId === 'l4-wall') actor.archetype = 'l4.wire-wall';
  armyApproach(actor);
  clearingStreet(actor);
  breachLeg(actor);
  flankTarget(actor);
}

/** Read and upgrade the defender assignment from an older infected record. */
export function flankTarget(actor: EntitySnapshot): number | undefined {
  const old = actor.infected as (NonNullable<EntitySnapshot['infected']> & { flankTarget?: number; l4FlankTarget?: number }) | undefined;
  if (old?.l4FlankTarget !== undefined && old.flankTarget === undefined) old.flankTarget = old.l4FlankTarget;
  if (old?.flankTarget !== undefined) {
    ((actor.levelActor ??= {}).l4Retreat ??= {}).flankTarget ??= old.flankTarget;
    delete old.flankTarget;
  }
  if (old) delete old.l4FlankTarget;
  return actor.levelActor?.l4Retreat?.flankTarget;
}

export function setFlankTarget(actor: EntitySnapshot, id: number | undefined): void {
  flankTarget(actor);
  if (id !== undefined) ((actor.levelActor ??= {}).l4Retreat ??= {}).flankTarget = id;
  else if (actor.levelActor?.l4Retreat) {
    delete actor.levelActor.l4Retreat.flankTarget;
    if (!Object.keys(actor.levelActor.l4Retreat).length) delete actor.levelActor.l4Retreat;
    if (!Object.keys(actor.levelActor).length) delete actor.levelActor;
  }
}

/** PO 2026-12-16: running to the town-hall siren (owned by war/opening.ts until the lure ends). */
export function sirenLured(actor: EntitySnapshot): boolean {
  return actor.levelActor?.l4Retreat?.sirenLure === true;
}

export function setSirenLured(actor: EntitySnapshot, active: boolean): void {
  if (active) ((actor.levelActor ??= {}).l4Retreat ??= {}).sirenLure = true;
  else if (actor.levelActor?.l4Retreat) {
    delete actor.levelActor.l4Retreat.sirenLure;
    if (!Object.keys(actor.levelActor.l4Retreat).length) delete actor.levelActor.l4Retreat;
    if (!Object.keys(actor.levelActor).length) delete actor.levelActor;
  }
}
