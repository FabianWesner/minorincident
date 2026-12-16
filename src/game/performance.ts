/** Collects the game's last-frame simulation, renderer and resource counters for diagnostics. */
import type { Game } from './Game';
import { civilianBakeStats } from '../render/assets/civilianBake';
import { figureTextureMemory } from '../render/assets/registry';

/** Last-frame counters. With `?profile`, `profile` groups submitted geometry by
 * crowd/buildings/props/other and non-view passes (shadows plus fullscreen FX).
 * CPU timers cover presentation updates and renderer submission/driver waits;
 * they are not GPU timer queries. Without profiling, the extra timers stay zero.
 * `infected.liveCount` is the director cap count (including reserved recoveries),
 * while `infected.count` also includes settled bodies still in the active pool.
 * `firstLiveId` and beat counters avoid full debug snapshots in frame probes. */
export function gamePerf(game: Game) {
  const info = game.view.renderer.info;
  return {
    chunkResidency: game.world.systems.chunks?.stats() ?? null,
    terrain: game.view.terrainPerf(),
    infected: game.world.systems.infected
      ? {
          count: game.world.systems.infected.active.length,
          liveCount: game.world.systems.infected.population.living,
          firstLiveId: game.world.systems.infected.active.find(e => e.health.current > 0)?.id ?? null,
          available: game.world.systems.infected.pool.length,
        }
      : null,
    effects: game.view.effectPerf(),
    nodeBuildMaterials: { ...game.view.renderer.nodeBuildMaterials },
    crowdPreparation: { ...civilianBakeStats },
    nodeBuilds: game.view.renderer.nodeBuilds,
    drawBuilds: game.view.renderer.drawBuilds,
    drawBuildLog: [...game.view.renderer.drawBuildLog],
    profile: game.view.renderer.profile,
    profileAssets: game.view.renderer.profileAssets,
    updateCpuMs: game.view.updateCpuMs,
    renderCpuMs: game.view.renderCpuMs,
    propUploads: game.view.propUploads,
    awakeProps: game.world.systems.props?.items.filter(p => p.awake).length ?? 0,
    fps: game.frameMs ? 1000 / game.frameMs : 0,
    frameMs: game.frameMs,
    simMs: game.simMs,
    simTicks: game.simTicks,
    simWorldMs: game.simWorldMs,
    simTickMs: game.simTickMs,
    uiMs: game.ui.updateMs,
    drawCalls: info.render.drawCalls,
    triangles: info.render.triangles,
    geometries: info.memory.geometries,
    textures: info.memory.textures,
    figureTextures: figureTextureMemory(),
    entities: game.world.entities.size,
    backend: game.view.renderer.selectedBackend,
    loadTiming: game.lastLoad,
    quality: game.quality.snapshot(),
    renderedFrames: game.view.renderedFrames,
    renderErrors: game.view.renderErrors,
    lastRenderError: game.view.lastRenderError,
    contextLost: game.view.contextLost,
    paused: game.clock.paused,
    heapBytes: (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null,
    lighting: game.view.lightingPerf(),
  };
}

export async function prepareScreenshot(game: Game): Promise<void> {
  await game.view.synchronizeInteractions();
  await game.view.ready();
  for (let i = 0; i < 2; i++) {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    game.view.update(game.clock.paused ? 1 : game.clock.alpha);
  }
}
