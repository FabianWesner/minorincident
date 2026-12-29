import type { EntitySnapshot } from '../../sim/world/types';

declare module '../../sim/world/types' {
  interface LevelActorState {
    l8Gate?: { leg?: string };
  }
}

/** Read and upgrade a gate leg from a saved infected component. */
export function gateLeg(actor: EntitySnapshot): string | undefined {
  const old = actor.infected as (NonNullable<EntitySnapshot['infected']> & { breachApproach?: string }) | undefined;
  if (old?.breachApproach !== undefined) {
    const legacy: Record<string, string> = {
      'l8-gate': 'gate',
      'l8-south-gate': 'south-gate',
      'l8-west-gate': 'west-gate',
      'l8-north-gate': 'north-gate',
      'l8-north-side': 'north-side',
      'l8-north-attack': 'north-attack',
    };
    ((actor.levelActor ??= {}).l8Gate ??= {}).leg ??= legacy[old.breachApproach] ?? old.breachApproach;
    delete old.breachApproach;
  }
  return actor.levelActor?.l8Gate?.leg;
}

export function setGateLeg(actor: EntitySnapshot, leg: string | undefined): void {
  gateLeg(actor);
  if (leg !== undefined) ((actor.levelActor ??= {}).l8Gate ??= {}).leg = leg;
  else if (actor.levelActor?.l8Gate) {
    delete actor.levelActor.l8Gate;
    if (!Object.keys(actor.levelActor).length) delete actor.levelActor;
  }
}
