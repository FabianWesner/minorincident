import type { LevelNumber } from '../level/level';

type CampaignNumberFields = {
  completedLevels: LevelNumber;
  unlockedLevel: LevelNumber;
  pending?: { level: LevelNumber };
  world?: { infectionCleared?: { level: LevelNumber } };
};

/** Convert runtime campaign positions to stable persisted numbers at save boundaries. */
export function writeLevelNumber(value: LevelNumber): number {
  return value === noCompletedLevels ? 0 : value - positionOffset();
}

/** Canonicalize a runtime campaign position found in a diagnostic/state snapshot. */
export function writeRuntimeLevelNumber(value: unknown, registeredOrder: { readonly length: number }): number | undefined {
  if (value === 0) return 0;
  const offset = positionOffset();
  if (!Number.isInteger(value) || Number(value) < 1 + offset || Number(value) > registeredOrder.length + offset) return undefined;
  return Number(value) - offset;
}

/** Convert the stable persisted representation back to a runtime position. */
export function readStoredLevelNumber(value: unknown, registeredOrder: { readonly length: number }): LevelNumber | undefined {
  if (value === 0) return 0 as LevelNumber;
  if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > registeredOrder.length) return undefined;
  return (Number(value) + positionOffset()) as LevelNumber;
}

/** Stable storage representation for every persisted campaign position. */
export function storedCampaign<T>(save: T & CampaignNumberFields): T {
  return {
    ...save,
    completedLevels: writeLevelNumber(save.completedLevels),
    unlockedLevel: writeLevelNumber(save.unlockedLevel),
    ...(save.pending ? { pending: { ...save.pending, level: writeLevelNumber(save.pending.level) } } : {}),
    ...(save.world?.infectionCleared ? {
      world: { ...save.world, infectionCleared: { ...save.world.infectionCleared, level: writeLevelNumber(save.world.infectionCleared.level) } },
    } : {}),
  } as T;
}

/** Restore persisted campaign positions once, before level-owned save migrations run. */
export function runtimeCampaign(record: Record<string, unknown>, registeredOrder: { readonly length: number }): Record<string, unknown> {
  const world = record.world && typeof record.world === 'object' ? record.world as Record<string, unknown> : undefined;
  const cleared = world?.infectionCleared && typeof world.infectionCleared === 'object'
    ? world.infectionCleared as Record<string, unknown> : undefined;
  return {
    ...record,
    completedLevels: readStoredLevelNumber(record.completedLevels, registeredOrder) ?? record.completedLevels,
    unlockedLevel: readStoredLevelNumber(record.unlockedLevel, registeredOrder) ?? record.unlockedLevel,
    ...(record.pending && typeof record.pending === 'object' ? {
      pending: { ...(record.pending as Record<string, unknown>), level: readStoredLevelNumber((record.pending as Record<string, unknown>).level, registeredOrder) ?? (record.pending as Record<string, unknown>).level },
    } : {}),
    ...(cleared ? { world: { ...world, infectionCleared: { ...cleared, level: readStoredLevelNumber(cleared.level, registeredOrder) ?? cleared.level } } } : {}),
  };
}

const noCompletedLevels = 0;

function positionOffset(): number {
  return Number((globalThis as typeof globalThis & { process?: { env?: Record<string, string | undefined> } }).process?.env?.LEVEL_POSITION_OFFSET ?? 0);
}
