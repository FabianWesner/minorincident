/** Caller-owned A* frontiers and the bounded cell-edit history that decides whether a frontier may resume. */
import { CellSlots } from './CellSlots';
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
  /** perf: position of each cell in `cells` (built on demand, kept in step by this module; null = not built). */
  slots: CellSlots | null = null;
}

/** Invariant checks the tests turn on (tests/setup/strict-invariants.ts); production falls back instead of throwing. */
export const frontierChecks = { strict: false };

/** Empties the frontier (heap and cell arrays) of `s`. */
export function clearPathSearch(s: PathSearch): void {
  s.heap.length = s.cells.length = s.parents.length = s.costs.length = s.states.length = 0;
  s.slots?.clear();
}

/** Cell -> position in `s.cells`. */
export function slotsOf(s: PathSearch): CellSlots {
  let slots = s.slots;
  if (!slots) {
    slots = s.slots = new CellSlots();
    for (let i = 0; i < s.cells.length; i++) slots.set(s.cells[i], i);
  }
  return slots;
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
  /** perf: the recorded revisions in insertion order from `head`, so evicting the oldest needs no Map iterator (which
   * walks every deleted slot at the front of the table: a checkpoint restore records thousands in one tick). */
  private readonly order: number[] = [];
  private head = 0;
  private historyFloor = 0;
  reset(revision: number): void {
    this.changedCells.clear();
    this.order.length = this.head = 0;
    this.historyFloor = revision;
  }
  record(revision: number, cells: number[]): void {
    if (!this.changedCells.has(revision)) this.order.push(revision);
    this.changedCells.set(revision, cells);
    while (this.changedCells.size > 2048) this.changedCells.delete(this.order[this.head++]);
    if (this.head > 4096) {
      this.order.splice(0, this.head);
      this.head = 0;
    }
  }
  /** Visits the cells changed by every revision after `from` up to `current`; false when that history is not kept. */
  changedSince(from: number, current: number, visit: (cells: readonly number[]) => void): boolean {
    if (from < this.historyFloor) return false;
    for (let revision = from + 1; revision <= current; revision++) if (!this.changedCells.has(revision)) return false;
    for (let revision = from + 1; revision <= current; revision++) visit(this.changedCells.get(revision)!);
    return true;
  }
  /** A search may resume across blocker revisions when none of its discovered cells changed. */
  canResume(search: PathSearch, current: number): boolean {
    if (search.revision === current) return true;
    if (search.revision < this.historyFloor) return false;
    let discovered: CellSlots | undefined;
    for (let revision = search.revision + 1; revision <= current; revision++) {
      const changed = this.changedCells.get(revision);
      if (!changed) return false;
      if (changed.length) {
        discovered ??= slotsOf(search);
        if (changed.some(cell => discovered!.has(cell))) return false;
      }
    }
    return true;
  }
}

/** The NavGrid A* workspace a frontier is parked from and lazily rehydrated into: per-cell arrays plus the search lists. */
export interface Frontier {
  heap: number[];
  /** The cells this workspace session added, at positions `offset` and up (`offset` = the rehydrated prefix length). */
  cells: number[];
  parent: Int32Array;
  cost: Float64Array;
  open: Uint8Array;
  seen: Uint32Array;
  /** Position of each searched cell in the search's full cell list. */
  index: Int32Array;
  /** Positions below the rehydrated prefix whose parent/cost/state changed since. */
  dirty: number[];
  /** The search this session was rehydrated from (its cells are restored on first touch, `touchCell`), else null. */
  prefix: PathSearch | null;
  slots: CellSlots | null;
}

/**
 * Copies the workspace frontier into `saved`. Positions below `offset` belong to `prefix`, the search this session was
 * rehydrated from (its arrays are unchanged since: a resident search is never edited outside the workspace); `dirty`
 * names the ones the session changed. Parking a search back into itself rewrites the dirty positions and appends the new
 * cells (perf); any other target gets the prefix copied first. Same arrays as a full copy of the old eager workspace.
 */
export function parkFrontier(saved: PathSearch, w: Frontier, offset: number): void {
  const prefix = w.prefix;
  if (offset > 0 && (!prefix || prefix.cells.length !== offset)) {
    if (frontierChecks.strict) throw new Error('NavGrid frontier: the rehydrated prefix changed while resident');
    // Production: the session's prefix positions can no longer be trusted, so nothing of it is kept. The search parks
    // empty under an unresumable revision and its next request starts afresh (the eager full-copy semantics from zero).
    clearPathSearch(saved);
    saved.size = 0;
    saved.revision = -1;
    return;
  }
  if (saved !== prefix) {
    clearPathSearch(saved);
    const slots = offset || saved.slots ? (saved.slots ??= new CellSlots()) : null;
    for (let i = 0; i < offset; i++) {
      const cell = prefix!.cells[i];
      saved.cells.push(cell);
      saved.parents.push(prefix!.parents[i]);
      saved.costs.push(prefix!.costs[i]);
      saved.states.push(prefix!.states[i]);
      slots!.set(cell, i);
    }
  }
  // A rehydrated session runs on the search's own heap array: parking it into itself copies nothing.
  if (saved.heap !== w.heap) {
    saved.heap.length = 0;
    for (const value of w.heap) saved.heap.push(value);
  }
  for (const i of w.dirty) {
    const cell = saved.cells[i];
    saved.parents[i] = w.parent[cell];
    saved.costs[i] = w.cost[cell];
    saved.states[i] = w.open[cell];
  }
  const slots = saved.slots;
  for (let j = 0; j < w.cells.length; j++) {
    const cell = w.cells[j];
    if (slots) slots.set(cell, saved.cells.length);
    saved.cells.push(cell);
    saved.parents.push(w.parent[cell]);
    saved.costs.push(w.cost[cell]);
    saved.states.push(w.open[cell]);
  }
}

/** Starts a workspace session on `saved`: it runs on the search's own heap array; cells are restored on first touch (`touchCell`). */
export function rehydrateFrontier(saved: PathSearch, w: Frontier): void {
  w.heap = saved.heap;
  w.cells.length = w.dirty.length = 0;
  w.prefix = saved;
  w.slots = slotsOf(saved);
}

/** Starts a fresh workspace session on the workspace's own (emptied) heap. */
export function beginFrontier(w: Frontier, heap: number[]): void {
  w.heap = heap;
  heap.length = w.cells.length = w.dirty.length = 0;
  w.prefix = w.slots = null;
}

/** Before the workspace reads `cell`: a parked cell of the session's search not restored yet is restored under `stamp`
 * (a cell already carrying `stamp` holds the search's values), exactly as the eager copy wrote it. */
export function touchCell(w: Frontier, cell: number, stamp: number): void {
  const saved = w.prefix;
  if (w.seen[cell] === stamp || !saved) return;
  const i = w.slots!.get(cell);
  if (i < 0) return;
  w.seen[cell] = stamp;
  w.index[cell] = i;
  w.parent[cell] = saved.parents[i];
  w.cost[cell] = saved.costs[i];
  w.open[cell] = saved.states[i];
}
