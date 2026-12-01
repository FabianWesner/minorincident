/**
 * Fair path-request queue: every route owns one `PathRequest` with its own A* frontier (`PathSearch`), and the queue
 * serves the open requests once per tick, oldest first (`queuedAt`, then the owner's agent key), in `slice`-cell
 * round-robin slices until the lane's cell budget is spent. A request only waits for requests that arrived before it,
 * so adding or removing an agent elsewhere does not reorder anyone's route. Neutral scaffold (wave 3 K P1): nothing
 * in the simulation uses it yet; the F2 flip replaces `RouteBudget`, the shared interrupted-search map in
 * `NavGrid.path` and the pocket cache with it (docs/process/core-systems-design.md §3.4).
 */
import { PathSearch, type NavGrid } from '../ai/NavGrid';

export type PathLane = 'crowd' | 'wide';
export type PathStatus = 'queued' | 'searching' | 'found' | 'failed';

export interface PathRequest {
  /** Agent key of the requester (not the entity id). */
  readonly owner: number;
  readonly lane: PathLane;
  readonly from: number;
  readonly to: number;
  /** Tick the request was first made (the aging key). */
  readonly queuedAt: number;
  status: PathStatus;
  readonly path: number[];
  readonly search: PathSearch;
}

export interface PathBudget {
  crowd: number;
  wide: number;
  /** Cells one request may expand before the next request gets a turn. */
  slice: number;
}

const byAge = (a: PathRequest, b: PathRequest) => a.queuedAt - b.queuedAt || a.owner - b.owner;

export class PathQueue {
  private readonly open: PathRequest[] = [];
  constructor(
    private readonly grids: { crowd: NavGrid; wide: NavGrid | null },
    private readonly budget: PathBudget,
  ) {}
  /** The route's request for (lane, from, to); keeps an existing matching request, replaces any other. */
  request(route: { request?: PathRequest }, owner: number, lane: PathLane, from: number, to: number, tick: number): PathRequest {
    const current = route.request;
    if (current && current.lane === lane && current.from === from && current.to === to && current.owner === owner) return current;
    this.cancel(route);
    const request: PathRequest = { owner, lane, from, to, queuedAt: tick, status: 'queued', path: [], search: new PathSearch() };
    route.request = request;
    this.open.push(request);
    return request;
  }
  cancel(route: { request?: PathRequest }): void {
    const request = route.request;
    if (!request) return;
    const i = this.open.indexOf(request);
    if (i >= 0) this.open.splice(i, 1);
    route.request = undefined;
  }
  /** Open (queued or searching) requests in serving order. */
  pending(): readonly PathRequest[] {
    return this.open.sort(byAge);
  }
  /** Spend this tick's cell budget per lane on the open requests, oldest first, round-robin in slices. */
  serve(): void {
    this.open.sort(byAge);
    this.serveLane('crowd', this.budget.crowd);
    if (this.grids.wide) this.serveLane('wide', this.budget.wide);
    for (let i = this.open.length - 1; i >= 0; i--)
      if (this.open[i].status === 'found' || this.open[i].status === 'failed') this.open.splice(i, 1);
  }
  private serveLane(lane: PathLane, cells: number): void {
    const nav = lane === 'wide' ? this.grids.wide! : this.grids.crowd;
    let left = cells;
    for (let served = true; left > 0 && served; ) {
      served = false;
      for (const request of this.open) {
        if (left <= 0) break;
        if (request.lane !== lane || request.status === 'found' || request.status === 'failed') continue;
        const state = nav.search(request.search, request.from, request.to, Math.min(this.budget.slice, left), request.path);
        left -= Math.max(1, nav.expansions);
        request.status = state === 'partial' ? 'searching' : state;
        served = true;
      }
    }
  }
}
