/**
 * The end-of-level stat card (PO 2026-12-16: "level one shows statistics at the end and no other levels doing that. Let's keep this
 * consistent ... really keep the numbers low ... like zombies killed or survivors survived, pedestrians killed"). One short set for
 * every level, read from counters the sim already keeps; a level may override or hide (null) the saved/lost rows.
 */
import type { Mission } from '../sim/missions/Mission';
import type { MissionResult } from '../sim/missions/types';
import type { SimWorld } from '../sim/root/SimWorld';
import { presentationOf } from './levelPresentation';

export type ResultStatKey = 'infected' | 'saved' | 'lost' | 'deaths' | 'time';
export interface ResultStatRow {
  readonly key: ResultStatKey;
  readonly label: string;
  readonly value: string;
}
/** Level overrides: a number replaces the shared value, null hides the row (it does not apply to the level). A level that sets
 * saved or savedOf has its own rescue group; without one the row shows only people the courier freed from a hold (if any). */
export interface LevelResultStats {
  readonly saved?: number | null;
  /** Shown as 'saved of total' (a level's own named group). */
  readonly savedOf?: number;
  readonly lost?: number | null;
}

export const resultStatLabels: Record<ResultStatKey, string> = {
  infected: 'Infected taken down',
  saved: 'Survivors saved',
  lost: 'Civilians lost',
  deaths: 'Deaths',
  time: 'Time',
};

/** m:ss (h:mm:ss past an hour). */
export function formatResultTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds)),
    h = Math.floor(total / 3600),
    m = Math.floor((total % 3600) / 60),
    s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** Pedestrians who turned: crowd civilians that rose as infected plus outbreak victims (both counters survive checkpoint restores). */
export function civiliansLost(world: SimWorld): number {
  const civilians = world.systems.npcs?.civilians;
  return (civilians?.turns ?? 0) + (civilians?.outbreak?.stats.turned ?? 0);
}

/** The card rows for a finished level: 3-5 numbers, the same order everywhere. */
export function resultStatRows(result: MissionResult, shared: { lost: number }, level: LevelResultStats = {}): ResultStatRow[] {
  // A level with its own rescue (L5-L8 groups) always shows the row. Elsewhere it counts only the people the courier freed from
  // an infected's hold and shows only when she freed someone (PO 2026-12-17: "I didn't rescue a single survivor, so why is that
  // shown?").
  const group = level.saved !== undefined || level.savedOf !== undefined;
  const saved = level.saved !== undefined ? level.saved : group || result.rescued > 0 ? result.rescued : null,
    lost = level.lost === undefined ? shared.lost : level.lost;
  const rows: [ResultStatKey, string | null][] = [
    // A knockdown counts: most fights end in one (only fire and explosives kill for good).
    ['infected', String(result.kills + result.knockdowns)],
    ['saved', saved === null ? null : level.savedOf === undefined ? String(saved) : `${saved} of ${level.savedOf}`],
    ['lost', lost === null ? null : String(lost)],
    ['deaths', String(result.deaths)],
    ['time', formatResultTime(result.time)],
  ];
  return rows.filter((row): row is [ResultStatKey, string] => row[1] !== null).map(([key, value]) => ({ key, label: resultStatLabels[key], value }));
}

/** The rows for the mission's live result; empty before it has one. */
export function missionResultStats(mission: Mission): ResultStatRow[] {
  const result = mission.state.result;
  if (!result) return [];
  return resultStatRows(result, { lost: civiliansLost(mission.world) }, presentationOf(mission.world).objective?.resultStats?.(mission));
}
