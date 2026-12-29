/** Authored pursuit route, construction options and serialized state. */
import type { PursuitNode } from './PursuitGraph';
import type { StallMark } from '../../../sim/steering/route';

/** Authored reachable waypoints (street centre lines, region seams); links are walkable both ways. */
export interface PursuitRoute {
  nodes: readonly PursuitNode[];
  links: readonly (readonly [string, string])[];
  /** Final courier approach: close the distant gap on connected offscreen links, then resume ordinary cruise and detailed steering. */
  pressure?: { from: string; trailM?: number };
}
export interface PursuitOptions {
  profile?: import('./profile').MegaProfile;
  route?: PursuitRoute;
  /** Seam: true where detailed collision/nav is loaded. Default: inside the AI nav grid and its active-district mask. */
  resident?: (x: number, z: number) => boolean;
  /** Authored introduction point; default: the route node nearest `startBehindM` route-metres from the player, else straight behind her. */
  spawn?: { x: number; z: number };
  /** Absolute tick of the automatic introduction; null = the mission calls introduce(). Default: install tick + introduceS. */
  introduceTick?: number | null;
}
type PursuitMode = 'dormant' | 'detailed' | 'close' | 'coarse' | 'recover' | 'breach' | 'dead';
export type PursuitBand = 'distant' | 'approaching' | 'near';
export interface MegaPursuitState {
  /** Tick of the last capture or restore (bookkeeping, not rebased). */
  tick: number;
  id: number;
  mode: PursuitMode;
  introducedAt: number;
  introduceTick: number | null;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  /** Approximate player position, refreshed at 2 Hz. */
  target: { x: number; z: number };
  /** Remaining authored node ids towards the node nearest the target. */
  route: string[];
  routeAt: number;
  /** Last authored node reached; the current leg is passed → route[0]. */
  passed: string | null;
  /** Link key → avoided until tick; -1 = authored block (collapsed street) until breached or unblocked. */
  blocked: Record<string, number>;
  breach: { link: string; until: number } | null;
  /** Stuck recovery: escalation `level` since `since`, consecutive failed route ticks, the walk-out goal, the stall mark. */
  stuck: { level: number; since: number; noPath: number; goal: { x: number; z: number } | null; stall?: StallMark };
  lastDamage: { tick: number; amount: number; sourceId: number } | null;
  /** True once the Mega has stood unoccluded in the widest frame; until then it closes the gap faster (megaAlpha.firstSightingSurge). */
  sighted?: boolean;
  /** Metres advanced while coarse (telemetry). */
  coarseM: number;
  introduced?: boolean;
  audio?: { next: number; step: number; index: number; last?: { x: number; z: number } };
}
