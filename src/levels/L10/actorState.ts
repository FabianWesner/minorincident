import type { EntitySnapshot } from '../../sim/world/types';

declare module '../../sim/world/types' {
  interface LevelActorState {
    l10Finale?: { megaBurnTicks?: number; armourBroken?: boolean };
    l10BreakerSquad?: true;
  }
}

/** Upgrade actor records written before finale state moved into the level component. */
export function migrateFinaleActor(entity: EntitySnapshot | null | undefined): void {
  if (!entity?.infected) return;
  const old = entity.infected as typeof entity.infected & { megaBurnTicks?: number; megaArmourBroken?: boolean };
  if (old.megaBurnTicks === undefined && old.megaArmourBroken === undefined) return;
  const state = ((entity.levelActor ??= {}).l10Finale ??= {});
  if (old.megaBurnTicks !== undefined) state.megaBurnTicks ??= old.megaBurnTicks;
  if (old.megaArmourBroken !== undefined) state.armourBroken ??= old.megaArmourBroken;
  delete old.megaBurnTicks;
  delete old.megaArmourBroken;
}
