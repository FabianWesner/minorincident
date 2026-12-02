/** Clear a cached route and its search/view state when an actor's destination becomes invalid. */
export interface DropablePath {
  path: number[];
  goal: number;
  pathIndex: number;
  pending?: unknown;
  direct?: unknown;
}

export function dropPath(route: DropablePath): void {
  route.path.length = 0;
  route.goal = -1;
  route.pathIndex = 0;
  delete route.pending;
  delete route.direct;
}
