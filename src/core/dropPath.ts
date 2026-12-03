/** Clear a cached route and its search/view state when an actor's destination becomes invalid. */
export interface DropablePath {
  path: number[];
  goal: number;
  pathIndex: number;
  pending?: unknown;
  direct?: unknown;
}

/** Use path scope when replacing the path without invalidating the cached search or visibility result. */
export function dropPath(route: DropablePath, scope: 'all' | 'path' = 'all'): void {
  route.path.length = 0;
  if (scope === 'path') return;
  route.goal = -1;
  route.pathIndex = 0;
  delete route.pending;
  delete route.direct;
}
