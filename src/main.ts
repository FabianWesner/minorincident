// Adapted from folio-2025 by Bruno Simon (MIT): staged boot, without a singleton.
import './levels/install';
import { Game } from './game/Game';
import { installCheat } from './game/cheat';
import { installAssetVersions } from './render/assets/assetUrl';
import { campaignStartLevel } from './sim/progression/Campaign';

installAssetVersions();

const params = new URLSearchParams(location.search);
async function start(): Promise<void> {
  if (__QA_HOOKS__) {
    const { installViewProbes } = await import('./debug/viewQa');
    installViewProbes(params);
    if (params.has('film')) await (await import('./debug/filmFigures')).installFilmFigures();
  }
  if (__QA_HOOKS__ && params.has('motionlab')) {
    const { startMotionLab } = await import('./debug/motionlab/MotionLab');
    await startMotionLab(params);
  } else {
    const tryId = params.get('try');
    const tryRoute = tryId ? await (await import('./game/try/registry')).resolveTryRoute(tryId) : undefined;
    const game = new Game(params);
    if (tryRoute) params.set('tryScenario', tryRoute.scenario);
    installCheat(params, game.world);
    if (__QA_HOOKS__) game.qaScenarios = (await import('./debug/scenarios')).qaScenarioHooks;
    const ready = (async () => {
      await game.init();
      if (__QA_HOOKS__ && (import.meta.env.DEV || params.get('debug') === 'true')) {
        const { Inspection } = await import('./debug/Inspection');
        game.inspect = new Inspection(game);
        if (params.get('inspect') === '1') {
          await game.loadLevel(params.get('level') ?? campaignStartLevel(), { seed: Number(params.get('seed') ?? 1) });
          game.view.unfreeze();
          game.world.systems.missions?.begin();
          game.ui.show(null);
          game.clock.resume();
          game.inspect.enable(true, { courier: params.get('bot') === 'complete' ? 'bot' : 'ghost' });
        }
      }
    })();
    try {
      if (
        __QA_HOOKS__ &&
        (import.meta.env.DEV || params.get('test') === '1' || params.get('testApi') === '1' || params.get('debug') === 'true')
      ) {
        const { installTestApi } = await import('./debug/testApi');
        installTestApi(game, ready);
        if (params.has('scenelab')) {
          const { installSceneLab } = await import('./debug/scenelab/SceneLab');
          installSceneLab(game);
        }
      }
      await ready;
      if (tryRoute) tryRoute.install(game);
      else {
        // Anonymous play telemetry for real players of the live site (never in tests, dev or automation).
        void import('./telemetry')
          .then(({ telemetryMode, installTelemetry }) => {
            const mode = telemetryMode(params, location.hostname, navigator.webdriver);
            if (mode) installTelemetry(game, mode);
          })
          .catch(() => {
            /* telemetry must never break the game */
          });
        if (__QA_HOOKS__ && (params.has('lookdev') || (import.meta.env.DEV && params.has('debug') && !params.has('scenelab')))) {
          if (params.has('lookdev')) await game.loadLevel(campaignStartLevel(), { seed: Number(params.get('seed') ?? 1) });
          const { Debug } = await import('./debug/Debug');
          const debug = new Debug(game);
          if (import.meta.hot) import.meta.hot.dispose(() => debug.dispose());
        }
      }
      if (import.meta.hot) import.meta.hot.dispose(() => game.dispose());
    } catch (error) {
      game.dispose();
      document.querySelector('#game')!.textContent = 'Minor Incident could not start. Please use a browser with WebGL2 support.';
      console.error(error);
    }
  }
}
// The film figures extend the game's own views and so import this very bundle: they come only once it has been evaluated.
if (__QA_HOOKS__ && params.has('film')) void start();
else await start();
