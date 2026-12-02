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
