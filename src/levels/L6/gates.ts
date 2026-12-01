/** The subway service gates' prompt rule (LevelController.gateIsCurrent): only the open gate the group targets offers it. */
import { LevelSixSubway } from './LevelSixSubway';
import { dHypot } from '../../core/deterministicMath';

/** Only the open gate targeted by the group's current waypoint offers its prompt. */
export function isCurrentOpenGate(
  state:
    | {
        marker?: string;
        leaderX: number;
        gateTargetId?: number | null;
        waypoint?: { x: number; z: number };
        gates: { id: number; x: number; closedAt: number }[];
      }
    | undefined,
  id: number,
): boolean {
  if (!state || state.marker !== 'l6-next') return false;
  if (state.gateTargetId !== undefined)
    return state.gateTargetId !== null && state.gates.some(g => !g.closedAt && g.id === id && g.id === state.gateTargetId);
  if (state.waypoint)
    return state.gates.some(
      g =>
        !g.closedAt &&
        g.id === id &&
        dHypot(LevelSixSubway.gateWait(g.x).x - state.waypoint!.x, LevelSixSubway.gateWait(g.x).z - state.waypoint!.z) < 0.1,
    );
  const next = state.gates.filter(g => !g.closedAt && g.x >= state.leaderX - 3).sort((a, b) => a.x - b.x)[0];
  return next?.id === id;
}
