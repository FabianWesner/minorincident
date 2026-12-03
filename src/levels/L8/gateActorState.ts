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
    ((actor.levelActor ??= {}).l8Gate ??= {}).leg ??= old.breachApproach;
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
