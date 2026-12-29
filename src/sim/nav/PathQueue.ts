/**
 * Fair path-request queue for the infected routes: every agent owns at most one `PathRequest` with its own A* frontier
 * (`PathSearch`). Once per tick every open request expands up to its own allowance (`perRequest` cells of its lane), so
 * how fast a route is found depends only on that route, not on how many other agents search. The lane cap (`lane`
 * cells per tick) is a safety valve for alarm bursts: when it runs out, requests are served by distance band from the
 * focus (the courier, `bandM` rings around the request's start cell), then strictly by waiting time (`queuedAt`, then
 * the owner's agent key). A request only ever waits for requests nearer the courier or, in its own band, for requests
 * that arrived before it, so far searches never take budget from near ones (locality). Results
 * are read by the owner on a later tick (`take`). Requests whose owner stopped asking are dropped after `idleTicks`.
 */
import { dHypot } from '../../core/deterministicMath';
import { PathSearch } from './SearchState';
import { type NavGrid } from './NavGrid';

export type PathLane = 'crowd' | 'wide';
export type PathStatus = 'queued' | 'searching' | 'found' | 'failed';

export interface PathRequest {
  /** Agent key of the requester (not the entity id). */
  readonly owner: number;
  readonly lane: PathLane;
  readonly nav: NavGrid;
  readonly from: number;
  readonly to: number;
  /** The goal cell the owner routes for (`to` unless the search targets a stand-in cell, e.g. a wide body's nearest reachable cell). */
  readonly goal: number;
  /** Tick the request was made (the aging key). */
  readonly queuedAt: number;
  /** Last tick the owner asked for it. */
  touched: number;
  status: PathStatus;
  readonly path: number[];
  readonly search: PathSearch;
  /** Distance band of `from` around the focus, set at each `serve` (0 without a focus). */
  band: number;
}

/** Cells per tick for one lane: each request's own allowance and the lane's safety cap. */
export interface LaneBudget {
  perRequest: number;
  lane: number;
}
export interface PathBudget {
  crowd: LaneBudget;
  wide: LaneBudget;
}

/** A request nobody asked for in this many ticks (dead, released, script-held owner) is dropped. */
const idleTicks = 60;
/** Width of one serving band around the focus (m). */
const bandM = 30;
const byAge = (a: PathRequest, b: PathRequest) => a.queuedAt - b.queuedAt || a.owner - b.owner;
const byBand = (a: PathRequest, b: PathRequest) => a.band - b.band || byAge(a, b);

export class PathQueue {
  private readonly byOwner = new Map<number, PathRequest>();
  private readonly open: PathRequest[] = [];
  constructor(readonly budget: PathBudget) {}
  /** Queue a search for `owner`, replacing any request it had. */
  request(owner: number, lane: PathLane, nav: NavGrid, from: number, to: number, tick: number, goal = to): PathRequest {
    this.cancel(owner);
    const request: PathRequest = {
      owner,
      lane,
      nav,
      from,
      to,
      goal,
      queuedAt: tick,
      touched: tick,
      status: 'queued',
      path: [],
      search: new PathSearch(),
      band: 0,
    };
    this.byOwner.set(owner, request);
    this.open.push(request);
    return request;
  }
  /** The owner's request (open or finished, not yet taken); marks it as still wanted. */
  get(owner: number, tick: number): PathRequest | undefined {
    const request = this.byOwner.get(owner);
    if (request) request.touched = tick;
    return request;
  }
  /** Removes and returns the owner's finished request; undefined while it is still open (or there is none). */
  take(owner: number, tick: number): PathRequest | undefined {
    const request = this.get(owner, tick);
    if (!request || request.status === 'queued' || request.status === 'searching') return undefined;
    this.byOwner.delete(owner);
    return request;
  }
  cancel(owner: number): void {
    const request = this.byOwner.get(owner);
    if (!request) return;
    this.byOwner.delete(owner);
    const i = this.open.indexOf(request);
    if (i >= 0) this.open.splice(i, 1);
  }
  /** Drops every request (checkpoint restore). */
  clear(): void {
    this.byOwner.clear();
    this.open.length = 0;
  }
  /** Open (queued or searching) requests in serving order. */
  pending(): readonly PathRequest[] {
    return this.open.sort(byAge);
  }
  /** Expand every open request by its allowance, nearest band to `focus` first and oldest first within a band, until a
   * lane cap is spent. */
  serve(tick: number, focus?: { readonly x: number; readonly z: number }): void {
    for (const [owner, request] of this.byOwner) if (tick - request.touched > idleTicks) this.cancel(owner);
    for (const request of this.open)
      request.band = focus
        ? Math.floor(dHypot(request.nav.x(request.from) - focus.x, request.nav.z(request.from) - focus.z) / bandM)
        : 0;
    this.open.sort(byBand);
    this.serveLane('crowd', this.budget.crowd);
    this.serveLane('wide', this.budget.wide);
    for (let i = this.open.length - 1; i >= 0; i--)
      if (this.open[i].status === 'found' || this.open[i].status === 'failed') this.open.splice(i, 1);
  }
  private serveLane(lane: PathLane, budget: LaneBudget): void {
    let left = budget.lane;
    for (const request of this.open) {
      if (left <= 0) break;
      if (request.lane !== lane) continue;
      const nav = request.nav,
        state = nav.search(request.search, request.from, request.to, Math.min(budget.perRequest, left), request.path);
      left -= Math.max(1, nav.expansions);
      request.status = state === 'partial' ? 'searching' : state;
    }
  }
}
