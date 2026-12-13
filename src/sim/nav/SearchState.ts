/** Caller-owned A* frontiers and the bounded cell-edit history that decides whether a frontier may resume. */
/** One caller-owned budgeted A* search (a PathQueue request, a follower route): the open heap plus parent/cost/state
 * of every cell it touched, valid while grid edits leave those cells unchanged. After a failed search `cells` is the explored start pocket
 * (`escapeCell` reads it) and `size` the cells it expanded. */
export class PathSearch {
  from = -1;
  to = -1;
  revision = -1;
  size = 0;
  state: 'idle' | 'partial' | 'found' | 'failed' = 'idle';
  /** Workspace visit stamp (and stamp epoch) it was parked under: cells still carrying it hold its values (not saved). */
  stamp = 0;
  stampEpoch = -1;
  readonly heap: number[] = [];
  readonly cells: number[] = [];
  readonly parents: number[] = [];
  readonly costs: number[] = [];
  readonly states: number[] = [];
}

/** Plain-data form carried by checkpointed route state. */
export type PathSearchSnapshot = Pick<
  PathSearch,
  'from' | 'to' | 'revision' | 'size' | 'state' | 'heap' | 'cells' | 'parents' | 'costs' | 'states'
>;

export function restorePathSearch(snapshot?: PathSearchSnapshot): PathSearch {
  const search = new PathSearch();
  if (!snapshot) return search;
  search.from = snapshot.from;
  search.to = snapshot.to;
  search.revision = snapshot.revision;
  search.size = snapshot.size;
  search.state = snapshot.state;
  search.heap.push(...snapshot.heap);
  search.cells.push(...snapshot.cells);
  search.parents.push(...snapshot.parents);
  search.costs.push(...snapshot.costs);
  search.states.push(...snapshot.states);
  return search;
}

export function snapshotPathSearch(search: PathSearch): PathSearchSnapshot {
  return {
    from: search.from,
    to: search.to,
    revision: search.revision,
    size: search.size,
    state: search.state,
    heap: [...search.heap],
    cells: [...search.cells],
    parents: [...search.parents],
    costs: [...search.costs],
    states: [...search.states],
  };
}

export class SearchRevisions {
  private readonly changedCells = new Map<number, number[]>();
  private historyFloor = 0;
  reset(revision: number): void {
    this.changedCells.clear();
    this.historyFloor = revision;
  }
  record(revision: number, cells: number[]): void {
    this.changedCells.set(revision, cells);
    while (this.changedCells.size > 2048) this.changedCells.delete(this.changedCells.keys().next().value!);
  }
  /** A search may resume across blocker revisions when none of its discovered cells changed. */
  canResume(search: PathSearch, current: number): boolean {
    if (search.revision === current) return true;
    if (search.revision < this.historyFloor) return false;
    let discovered: Set<number> | undefined;
    for (let revision = search.revision + 1; revision <= current; revision++) {
      const changed = this.changedCells.get(revision);
      if (!changed) return false;
      if (changed.length) {
        discovered ??= new Set(search.cells);
        if (changed.some(cell => discovered!.has(cell))) return false;
      }
    }
    return true;
  }
}

/** The NavGrid A* workspace a frontier is parked from and rehydrated into: per-cell arrays plus the search lists. */
export interface Frontier {
  heap: number[];
  cells: number[];
  parent: Int32Array;
  cost: Float64Array;
  open: Uint8Array;
  seen: Uint32Array;
  /** Position of each searched cell in `cells`. */
  index: Int32Array;
  /** Positions below the rehydrated base whose parent/cost/state changed since. */
  dirty: number[];
}

/** Copies the workspace frontier into `saved`. With `base` > 0, `saved` already holds the first `base` cells exactly as
 * they were rehydrated: only the `dirty` positions are rewritten and the newer cells appended (perf; same arrays). */
export function parkFrontier(saved: PathSearch, w: Frontier, base: number): void {
  saved.heap.length = 0;
  for (const value of w.heap) saved.heap.push(value);
  if (!base) saved.cells.length = saved.parents.length = saved.costs.length = saved.states.length = 0;
  else
    for (const i of w.dirty) {
      const cell = w.cells[i];
      saved.parents[i] = w.parent[cell];
      saved.costs[i] = w.cost[cell];
      saved.states[i] = w.open[cell];
    }
  for (let i = base; i < w.cells.length; i++) {
    const cell = w.cells[i];
    saved.cells.push(cell);
    saved.parents.push(w.parent[cell]);
    saved.costs.push(w.cost[cell]);
    saved.states.push(w.open[cell]);
  }
}

/** Restores `saved` into the workspace under visit `stamp` (its own parked stamp, or a fresh one). */
export function rehydrateFrontier(saved: PathSearch, w: Frontier, stamp: number): void {
  w.heap.length = 0;
  for (const value of saved.heap) w.heap.push(value);
  w.cells.length = w.dirty.length = 0;
  for (let i = 0; i < saved.cells.length; i++) {
    const cell = saved.cells[i];
    w.cells.push(cell);
    w.index[cell] = i;
    // A cell still carrying `stamp` was last written by this same search: it already holds the parked values.
    if (w.seen[cell] === stamp) continue;
    w.seen[cell] = stamp;
    w.parent[cell] = saved.parents[i];
    w.cost[cell] = saved.costs[i];
    w.open[cell] = saved.states[i];
  }
}
