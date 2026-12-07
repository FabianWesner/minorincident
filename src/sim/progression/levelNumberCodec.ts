import { levelIds, type LevelId } from '../level/level';

// Stable version-3 disk order. Runtime progression remains ids; this is the sole numeric boundary.
const storedOrder: readonly LevelId[] = [...levelIds];
type NumberFields = {
  completedThrough: LevelId | null;
  unlockedLevel: LevelId;
  pending?: { level: LevelId };
  world?: { infectionCleared?: { level: LevelId } };
};

export function storedLevel(id: LevelId): number {
  return storedOrder.indexOf(id) + 1;
}
function runtimeLevel(value: unknown): LevelId | null | undefined {
  if (value === 0) return null;
  return Number.isInteger(value) && Number(value) >= 1 ? storedOrder[Number(value) - 1] : undefined;
}
export function storedCampaign<T>(save: T & NumberFields): T {
  const rest = Object.fromEntries(
    Object.entries(save).map(([key, value]) =>
      key === 'completedThrough' ? ['completedLevels', value === null ? 0 : storedLevel(value as LevelId)] : [key, value],
    ),
  );
  return {
    ...rest,
    unlockedLevel: storedLevel(save.unlockedLevel),
    ...(save.pending ? { pending: { ...save.pending, level: storedLevel(save.pending.level) } } : {}),
    ...(save.world?.infectionCleared
      ? {
          world: {
            ...save.world,
            infectionCleared: { ...save.world.infectionCleared, level: storedLevel(save.world.infectionCleared.level) },
          },
        }
      : {}),
  } as T;
}
export function runtimeCampaign(record: Record<string, unknown>): Record<string, unknown> {
  const world = record.world && typeof record.world === 'object' ? (record.world as Record<string, unknown>) : undefined;
  const pending = record.pending && typeof record.pending === 'object' ? (record.pending as Record<string, unknown>) : undefined;
  const cleared =
    world?.infectionCleared && typeof world.infectionCleared === 'object' ? (world.infectionCleared as Record<string, unknown>) : undefined;
  const { completedLevels } = record;
  const rest = Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key === 'completedLevels' ? 'completedThrough' : key, value]),
  );
  const completedThrough = Object.hasOwn(record, 'completedThrough') ? record.completedThrough : runtimeLevel(completedLevels);
  const unlockedLevel = runtimeLevel(record.unlockedLevel);
  return {
    ...rest,
    completedThrough: completedThrough === undefined ? completedLevels : completedThrough,
    unlockedLevel: unlockedLevel ?? record.unlockedLevel,
    ...(pending ? { pending: { ...pending, level: runtimeLevel(pending.level) ?? pending.level } } : {}),
    ...(cleared ? { world: { ...world, infectionCleared: { ...cleared, level: runtimeLevel(cleared.level) ?? cleared.level } } } : {}),
  };
}
