import type { Game } from '../../game/Game';

const profiles = new WeakMap<Game, Record<string, number>>();
/** Opt-in CPU wall times, summed over one render frame. Nested categories overlap.
 * Install after level readiness; this lives in the query-gated test API chunk. */
export function profileCpu(game: Game): Record<string, number> {
  const existing = profiles.get(game);
  if (existing) return { ...existing };
  const times: Record<string, number> = {},
    frame: Record<string, number> = {};
  profiles.set(game, times);
  const wrap = (target: unknown, method: string, category: string, maximum?: string) => {
    if (!target || (typeof target !== 'object' && typeof target !== 'function')) return;
    const original: unknown = Reflect.get(target, method);
    if (typeof original !== 'function') return;
    const calls = category + 'Calls';
    frame[category] ??= 0;
    frame[calls] ??= 0;
    if (maximum) frame[maximum] ??= 0;
    let depth = 0;
    Reflect.set(target, method, function (this: unknown, ...args: unknown[]) {
      const outer = depth++ === 0,
        start = outer ? performance.now() : 0;
      try {
        return Reflect.apply(original, this, args);
      } finally {
        if (--depth === 0) {
          const elapsed = performance.now() - start;
          frame[category] += elapsed;
          frame[calls]++;
          if (maximum) frame[maximum] = Math.max(frame[maximum], elapsed);
        }
      }
    });
  };
  const view = game.view;
  wrap(game, 'simTick', 'simTick', 'simTickMax');
  wrap(game.world, 'update', 'sim');
  wrap(game.world.physics, 'update', 'physics');
  wrap(game.world.systems.npcs, 'update', 'simNpcs');
  wrap(game.world.systems.infected, 'update', 'ai');
  const infected = game.world.systems.infected;
  if (infected) {
    for (const grid of new Set([infected.nav, infected.admissionNav, infected.wideNav])) {
      wrap(grid, 'setBlocker', 'navBlocker');
      wrap(grid, 'flow', 'navFlow');
      wrap(grid, 'reachableFrom', 'navFlood');
      wrap(grid, 'search', 'navSearch');
      wrap(grid, 'path', 'navPath');
      wrap(grid, 'reachPath', 'navReach');
    }
  }
  wrap(game.world.systems.destruction, 'impact', 'impact');
  wrap(game.world.trapRescue, 'update', 'trapRescue');
  wrap(game.audio, 'update', 'audio');
  wrap(game.input, 'tap', 'telemetry');
  wrap(game.input, 'sample', 'input');
  wrap(view, 'advance', 'camera');
  wrap(view, 'update', 'view');
  wrap(Reflect.get(view, 'weather'), 'update', 'weather');
  wrap(game.view.renderer, 'render', 'render');
  const actors = Reflect.get(view, 'actors');
  if (actors) {
    const crowd = Reflect.get(actors, 'crowd');
    wrap(actors, 'updateEntityViews', 'actors');
    wrap(crowd, 'update', 'crowd');
    if (crowd) wrap(Reflect.get(crowd, 'staticCorpses'), 'updateDetail', 'corpseDetail');
    wrap(Reflect.get(actors, 'npcs'), 'update', 'npcs');
    wrap(Reflect.get(actors, 'accessories'), 'finish', 'accessories');
  }
  const scene = Reflect.get(view, 'districtScene');
  const districts: unknown = scene && Reflect.get(scene, 'districts');
  wrap(districts, 'syncDestruction', 'destructionView');
  wrap(districts, 'cull', 'cull');
  wrap(districts, 'updateFoliage', 'occlusion');
  wrap(districts, 'updateDoors', 'doors');
  wrap(districts, 'updateLods', 'lod');
  wrap(game.view.lightField, 'render', 'lightField');
  wrap(view, 'updateLights', 'lighting');
  wrap(game.ui, 'update', 'ui');
  game.ticker.events.on(
    'frame',
    () => {
      for (const key in frame) frame[key] = 0;
    },
    -100,
  );
  game.ticker.events.on(
    'frame',
    () => {
      Object.assign(times, frame);
    },
    100,
  );
  return { ...times };
}
