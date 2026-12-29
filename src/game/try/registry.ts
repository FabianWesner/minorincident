import type { Game } from '../Game';

/** A `?try=<id>` debug route: registers its own scenario lazily and installs its presentation after the direct boot. */
export interface TryRoute {
  readonly id: string;
  readonly scenario: string;
  install(game: Game): void;
}

/** One entry per scenario; the value is a lazy import so the normal game start carries none of them. */
const routes: Readonly<Record<string, () => Promise<{ route: TryRoute }>>> = {
  'corgi-lure': () => import('./corgiLure'),
};

export async function resolveTryRoute(id: string): Promise<TryRoute | undefined> {
  const load = Object.hasOwn(routes, id) ? routes[id] : undefined;
  return load ? (await load()).route : undefined;
}
