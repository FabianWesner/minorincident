/** Upgrade L4 actor fields in old campaign records before they are validated or written again. */
export function migrateL4SaveRecord(raw: Record<string, unknown>): Record<string, unknown> {
  const migrate = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      let copy: unknown[] | undefined;
      value.forEach((item, index) => {
        const next = migrate(item);
        if (next !== item) (copy ??= [...value])[index] = next;
      });
      return copy ?? value;
    }
    if (!value || typeof value !== 'object') return value;
    const source = value as Record<string, unknown>;
    let copy: Record<string, unknown> | undefined;
    for (const [key, item] of Object.entries(source)) {
      const next = migrate(item);
      if (next !== item) (copy ??= { ...source })[key] = next;
    }
    const actor = copy ?? source,
      infected = actor.infected;
    if (!infected || typeof infected !== 'object') return copy ?? value;
    const old = infected as Record<string, unknown>;
    const fields = ['armyApproach', 'clearingStreet', 'flankTarget'] as const;
    const retreat: Record<string, unknown> = {};
    for (const field of fields) {
      const legacy =
        field === 'flankTarget'
          ? (old.flankTarget ?? old.l4FlankTarget)
          : (old[field] ?? (field === 'armyApproach' ? old.l4ArmyApproach : undefined));
      if (legacy !== undefined && !(field === 'armyApproach' && legacy === false)) retreat[field] = legacy;
    }
    const levelActor = actor.levelActor && typeof actor.levelActor === 'object' ? (actor.levelActor as Record<string, unknown>) : {};
    const l4Retreat =
      levelActor.l4Retreat && typeof levelActor.l4Retreat === 'object' ? (levelActor.l4Retreat as Record<string, unknown>) : {};
    const nextInfected = { ...old };
    const hadLegacy = [...fields, 'l4ArmyApproach', 'l4FlankTarget'].some(field => Object.hasOwn(old, field));
    if (!hadLegacy) return copy ?? value;
    for (const field of [...fields, 'l4ArmyApproach', 'l4FlankTarget'] as const) delete nextInfected[field];
    if (!Object.keys(retreat).length) return { ...actor, infected: nextInfected };
    const merged = { ...retreat, ...l4Retreat };
    return { ...actor, infected: nextInfected, levelActor: { ...levelActor, l4Retreat: merged } };
  };
  const saved = migrate(raw) as Record<string, unknown>;
  const entry = saved.shelterEntry;
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    const anchor = entry as Record<string, unknown>;
    if (!Number.isFinite(anchor.radius)) saved.shelterEntry = { ...anchor, radius: 0 };
  }
  return saved;
}

/** L4 owns and validates the doorway its collapse writes for the return route. */
export function validL4SaveRecord(save: import('../../sim/progression/Campaign').CampaignSave): boolean {
  const entry = save.shelterEntry;
  return entry === undefined || (!!entry && [entry.x, entry.z, entry.radius, entry.yaw].every(Number.isFinite));
}
declare module '../../sim/progression/Campaign' {
  interface CampaignLevelRecords {
    /** L4's safe-space doorway, consumed by its return route. */
    shelterEntry?: import('../../sim/missions/types').Anchor;
  }
}
