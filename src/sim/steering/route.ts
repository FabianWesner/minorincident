/**
 * RouteState: the one per-actor route record every steering call reads and writes (`steer`, steer.ts). Actor
 * components that walk (infected, civilian, companion, escort) carry it as their own fields; the Mega Alpha keeps one
 * per grid. It holds the cached grid path, the unfinished immediate search (`pending`), the one failed-route back-off
 * (`retry`), the one stall detector's mark (`stall`), the one pocket walk-out (`escape`) and the straight-view cache
 * (`direct`). Everything is serializable
 * plain data: checkpoints, retries and the state hash carry it, and `routeTicks` rebases its deadlines.
 */
import { tickFields } from '../../core/ticks';
import { dHypot } from '../../core/deterministicMath';

type Point = { x: number; z: number };

export interface RouteState {
  /** Cached grid route (cell indices) toward `goal` (a cell, -1 = none), walked from `pathIndex`. */
  path: number[];
  goal: number;
  pathIndex: number;
  /** Look-ahead ticks left before the next sampled corner cut. */
  hold?: number;
  /** District index the cached route belongs to (a changed district drops it). */
  grid?: number;
  /** An immediate search still running (budget used up, graph not exhausted): resumed every call from its anchor cell
   * `from` toward cell `to`, even after the body left `from`; unfinished since `since`. */
  pending?: { from: number; to: number; since: number };
  /** The one failed-route back-off: no new search toward (x, z) before `until`; `strikes` failures in a row since `since`. */
  retry?: { x: number; z: number; until: number; strikes: number; since: number };
  /** The one stall detector's mark (`watchStall`). */
  stall?: StallMark;
  /** Walking straight out of a pocket to (x, z) until `until`; `free` steps without the nav clamp (a body inside a solid). */
  escape?: { x: number; z: number; until: number; free?: boolean };
  /** Straight-view cache: the goal (x, z) was `visible` at `tick`. */
  direct?: { tick: number; x: number; z: number; visible: boolean };
}

export interface StallMark {
  x: number;
  z: number;
  /** Goal distance at `at` (`closing` windows). */
  d: number;
  at: number;
  strikes: number;
}

/**
 * When a body counts as stalled. `moved`: less than `minM` net travel per `ticks` window, `strikes` windows in a row
 * (a gap longer than two windows starts fresh: the body stood still on purpose). `closing`: the goal distance did not
 * shrink by `minM` within `ticks` while it is at most `withinM` and more than `reachM`.
 */
export interface StallWindow {
  mode: 'moved' | 'closing';
  ticks: number;
  minM: number;
  strikes: number;
  withinM?: number;
  reachM?: number;
}

export const routeTicks = tickFields<RouteState>({
  pending: { obj: { since: 'always' } },
  retry: { obj: { until: 'always', since: 'always' } },
  stall: { obj: { at: 'always' } },
  escape: { obj: { until: 'always' } },
  direct: { obj: { tick: 'always' } },
});

export function freshRoute(): RouteState {
  return { path: [], goal: -1, pathIndex: 0 };
}

/** Drop the cached path, the unfinished search and the straight-view cache (the next steer looks and searches again). */
export function dropPath(route: RouteState): void {
  route.path.length = 0;
  route.goal = -1;
  route.pathIndex = 0;
  delete route.pending;
  delete route.direct;
}

/** Forget everything (pool reuse, scripted placement). */
export function resetRoute(route: RouteState): void {
  dropPath(route);
  delete route.hold;
  delete route.grid;
  delete route.retry;
  delete route.stall;
  delete route.escape;
}

/** True while a failed search toward a goal within `sameM` (Manhattan) of (x, z) still backs off. */
export function backingOff(route: RouteState, tick: number, x: number, z: number, sameM: number): boolean {
  const r = route.retry;
  return !!r && tick < r.until && (sameM === Infinity || Math.abs(r.x - x) + Math.abs(r.z - z) < sameM);
}

/** Start a fresh stall window at the body's position (it stopped on purpose: attacking, held, arrived). */
export function restartStall(route: { stall?: StallMark }, position: Point, tick: number): void {
  route.stall = { x: position.x, z: position.z, d: Infinity, at: tick, strikes: 0 };
}

/**
 * The one stall detector, sampled on ticks the body tries to move. True when the window fired; the mark then starts a
 * fresh window.
 */
export function watchStall(route: { stall?: StallMark }, position: Point, goal: Point, tick: number, w: StallWindow): boolean {
  const m = route.stall;
  if (w.mode === 'closing') {
    const d = dHypot(position.x - goal.x, position.z - goal.z);
    if (!m || tick < m.at || d > (w.withinM ?? Infinity) || d < m.d - w.minM) {
      route.stall = { x: position.x, z: position.z, d, at: tick, strikes: 0 };
      return false;
    }
    if (tick - m.at < w.ticks || d <= (w.reachM ?? 0)) return false;
    route.stall = { x: position.x, z: position.z, d, at: tick, strikes: 0 };
    return true;
  }
  if (!m || tick < m.at || tick - m.at > w.ticks * 2) {
    route.stall = { x: position.x, z: position.z, d: Infinity, at: tick, strikes: 0 };
    return false;
  }
  if (tick - m.at < w.ticks) return false;
  const moved = dHypot(position.x - m.x, position.z - m.z);
  m.strikes = moved < w.minM ? m.strikes + 1 : 0;
  m.x = position.x;
  m.z = position.z;
  m.at = tick;
  if (m.strikes < w.strikes) return false;
  m.strikes = 0;
  return true;
}
