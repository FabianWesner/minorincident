import { foldLegacyHandover } from '../../sim/progression/legacyHandover';
import { boundaryOf } from '../../sim/progression/campaignBoundary';

/** Upgrade a pre-F7 checkpoint seam: open doors were `[id, door]` tuples and the boarding record was wrapped as
 * `{ state, tick }`; the old seam carried its own `tick`, which the checkpoint's rebase no longer reads. */
export function migrateL8Seam(saved: unknown): unknown {
  if (!saved || typeof saved !== 'object') return saved;
  const data = structuredClone(saved) as Record<string, unknown>;
  const state = data.state;
  if (state && typeof state === 'object') {
    const savedState = state as Record<string, unknown>;
    savedState.plazaBursts ??= 0;
    savedState.plazaWaveAt ??= 0;
    savedState.sealedAt ??= 0;
    savedState.routeStage ??= -1;
    savedState.routeNode ??= 0;
    savedState.legWaves ??= 0;
    savedState.guideDone ??= 0;
    savedState.guideLeg ??= 0;
    savedState.guideArrivedAt ??= 0;
    savedState.lionUntil ??= 0;
  }
  delete data.tick;
  if (Array.isArray(data.doors))
    data.doors = data.doors.map(door => (Array.isArray(door) && door.length === 2 ? { id: String(door[0]), door: door[1] } : door));
  const boarding = data.boarding;
  if (boarding && typeof boarding === 'object' && 'state' in boarding) data.boarding = (boarding as { state: unknown }).state;
  return data;
}
/** Upgrade the old L8 route leg in checkpoint actor records. */
export function migrateL8SaveRecord(raw: Record<string, unknown>): Record<string, unknown> {
  const leg = (value: unknown): unknown => {
    if (typeof value !== 'string') return value;
    const names: Record<string, string> = {
      'l8-gate': 'gate',
      'l8-south-gate': 'south-gate',
      'l8-west-gate': 'west-gate',
      'l8-north-gate': 'north-gate',
      'l8-north-side': 'north-side',
      'l8-north-attack': 'north-attack',
    };
    return names[value] ?? value;
  };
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
    if (
      typeof old.breachApproach !== 'string' ||
      typeof leg(old.breachApproach) !== 'string' ||
      leg(old.breachApproach) === old.breachApproach
    )
      return copy ?? value;
    const levelActor = actor.levelActor && typeof actor.levelActor === 'object' ? (actor.levelActor as Record<string, unknown>) : {};
    const l8Gate = levelActor.l8Gate && typeof levelActor.l8Gate === 'object' ? (levelActor.l8Gate as Record<string, unknown>) : {};
    const nextInfected = { ...old };
    delete nextInfected.breachApproach;
    return { ...actor, infected: nextInfected, levelActor: { ...levelActor, l8Gate: { leg: leg(old.breachApproach), ...l8Gate } } };
  };
  const withHandover = foldLegacyHandover(raw, 'L8', 'l8EscapedSurvivors', boundaryOf(raw, 'L8') === 'completed');
  return migrate(withHandover) as Record<string, unknown>;
}

/** L8's escape record contains only the civilians handed on from the zoo. */
export function validL8SaveRecord(save: import('../../sim/progression/Campaign').CampaignSave): boolean {
  const result = save.results?.L8;
  return !result || result.escapedSurvivors === undefined;
}
