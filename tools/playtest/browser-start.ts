/** Owns browser instrumentation installation, renderer/profile setup and entry through the production menu or QA fixtures. */
import type { Page, BrowserContext } from 'playwright';
import type { Game } from '../../src/game/Game';
import type { SessionOptions } from './types';
import { join } from 'node:path';
import { installThreatObserver } from './threat-observer';
import { frameInterval, installFrameProbe } from './frames';
import { installAcceptanceLedger } from './acceptance-ledger';
import { observeAttackStarts } from '../qa/threat/attackStarts';
import { browserThreatWindows } from '../qa/threat/phases';
import { installSoftlockAudit } from './softlock-audit';
import { installFinalAudit } from './final-audit';
import {
  companionProbeScript,
  installLevelAudits,
  installLevelHandover,
  levelObserverConfig,
  levelSoftlockFactories,
  levelThreatObservers,
  levelThreatSamples,
  browserLevelConfig,
  levelScript,
  levelLedgerFactories,
} from './level-scripts';
const hold = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function initializeBrowser(page: Page, o: SessionOptions, visibleOnly: boolean) {
  // tsx keeps function names with a __name helper; page-side functions need it defined.
  await page.addInitScript(companionProbeScript);
  const noFrameTiming = process.env.PLAYTEST_NO_FRAME_TIMING === '1';
  await installFrameObservations(page, noFrameTiming);
  if (process.env.QA_BROWSER_ROUTE_AUDIT === '1')
    await page.addInitScript(() => {
      const scope = window as unknown as { __qaBrowserRoutes: { level: string; events: unknown[]; samples: unknown[] }[] };
      scope.__qaBrowserRoutes = [];
      let bound: Game['world']['systems']['missions'];
      const bind = () => {
        requestAnimationFrame(bind);
        const w = window.__SCENE__?.game?.world,
          m = w?.systems.missions;
        if (!w || !m || m === bound) return;
        bound = m;
        const row = { level: m.def.id, events: [] as unknown[], samples: [] as unknown[] };
        scope.__qaBrowserRoutes.push(row);
        const actor = (id?: number) => {
          const e = id === undefined ? null : w.entities.get(id);
          return e
            ? {
                id: e.id,
                kind: e.kind,
                archetype: e.archetype,
                hp: e.health.current,
                max: e.health.max,
                at: { ...e.transform },
                hidden: !!e.hidden,
              }
            : null;
        };
        for (const name of [
          'combat.attack',
          'combat.hit',
          'combat.kill',
          'combat.empty',
          'player.died',
          'telegraph',
          'civilian.grabbed',
          'infected.attack',
          'checkpoint.restored',
        ] as const)
          w.events.on(name, event => {
            if (w?.systems.missions !== m) return;
            const e = event as unknown as { sourceId?: number; targetId?: number; target?: { id?: number } };
            row.events.push({ ...event, source: actor(e.sourceId), victim: actor(e.targetId ?? e.target?.id), courier: actor(1) });
          });
        w.events.on('sim.tick', () => {
          if (w?.systems.missions !== m || w.tick % 60) return;
          const roster = window.__playtestCompanion(w).roster;
          row.samples.push({
            tick: w.tick,
            phase: m.state.phase,
            checkpoint: m.state.checkpoint,
            active: Object.keys(m.state.steps).filter(id => m.state.steps[id].status === 'active'),
            player: actor(1),
            stats: { ...m.state.stats },
            roster: roster?.map(r => ({ status: r.status, actor: actor(r.id) })),
            boarded: window.__playtestCompanion(w).boarded,
            gun: w.systems.mountedGun && { mounted: w.systems.mountedGun.mounted, heat: w.systems.mountedGun.heat },
            charge: m.state.counters['charge-ticks'],
          });
        });
      };
      requestAnimationFrame(bind);
    });
  await installLevelAudits(page);
  if (process.env.PLAYTEST_ACCEPTANCE_LEDGER === '1')
    await page.addInitScript(
      `window.__name = f => f; (${installAcceptanceLedger.toString()})(${observeAttackStarts.toString()}, ${process.env.PLAYTEST_L4_CORPSE_CAPTURES === '1'}, [${levelLedgerFactories()
        .map(factory => `(${factory.toString()})`)
        .join(',')}]);`,
    );
  const holdAudit = levelObserverConfig();
  const observerOptions = {
    threat: process.env.PLAYTEST_THREAT_AUDIT === '1',
    ...holdAudit?.options,
    scream: !!o.screamCaptures,
  };
  if (observerOptions.threat || holdAudit?.enabled || observerOptions.scream)
    await page.addInitScript(
      `(${installThreatObserver.toString()})(${!noFrameTiming}, ${JSON.stringify(browserThreatWindows())}, ${JSON.stringify(observerOptions)}, [${levelThreatObservers()
        .map(factory => `(${factory.toString()})`)
        .join(',')}],[${levelThreatSamples()
        .map(sample => `(${sample.toString()})`)
        .join(',')}]);`,
    );
  if (process.env.PLAYTEST_SOFTLOCK_AUDIT === '1')
    await page.addInitScript(
      `window.__name = f => f; (${installSoftlockAudit.toString()})([${levelSoftlockFactories()
        .map(factory => `(${factory.toString()})`)
        .join(',')}]);`,
    );
  if (visibleOnly) await page.addInitScript(`(${installFinalAudit.toString()})();`);
  await installLevelHandover(page);
  return { holdAudit, noFrameTiming };
}
export async function enterSession(
  page: Page,
  context: BrowserContext,
  o: SessionOptions,
  webgpu: boolean,
  cueAudio: boolean,
  holdAudit: ReturnType<typeof levelObserverConfig>,
  log: (entry: object) => void,
) {
  // --- boot and menu ---
  // The figure probe checks presence of `test`; production clock/UI/prewarming check `test=1`.
  // Enable rendered-pose observations while retaining the production play path.
  const params = `test=poses&testApi=1&scenelab=1&${webgpu ? '' : 'renderer=webgl&'}dpr=1&audio=${cueAudio ? 'enabled' : 'muted'}&quality=${o.quality}${o.entry === 'debug' ? '&debug=1' : ''}${holdAudit?.query ?? ''}`;
  await page.goto(`${o.origin}/?${params}`);
  await page.waitForFunction(() => !!window.__SS__, null, { timeout: 120_000 });
  await page.evaluate(async poses => {
    await window.__SS__!.ready;
    window.__SS__!.debug.figureJoints(poses);
  }, process.env.PLAYTEST_POSE_PROBES !== '0');
  const backend = await page.evaluate(() => window.__SS__!.getState().render.backend);
  if (webgpu && backend !== 'webgpu') throw new Error(`WebGPU playtest requested but renderer selected ${backend}`);
  log({ renderer: backend });
  const cpu = process.env.PLAYTEST_CPU_PROFILE === '1' ? await context.newCDPSession(page) : null;
  const shaderGuard = process.env.PLAYTEST_SHADER_GUARD === '1';
  let cpuStartedAt = 0,
    cpuNavigationStartMs: number | undefined;
  if (cpu) {
    await cpu.send('Performance.enable');
    await cpu.send('Profiler.enable');
    await cpu.send('Profiler.start');
    const { metrics } = await cpu.send('Performance.getMetrics');
    const navigationStart = metrics.find(metric => metric.name === 'NavigationStart');
    if (navigationStart) cpuNavigationStartMs = navigationStart.value * 1000;
  }
  // Shader acceptance can record builds without the CPU profiler's timing overhead.
  if (cpu || shaderGuard) {
    cpuStartedAt = await page.evaluate(config => {
      const g = window.__SCENE__!.game,
        previous = g.input.tap;
      const clicks: unknown[] = [],
        builds: unknown[] = [],
        inputs: unknown[] = [];
      (window as unknown as { __playtestClicks: unknown[] }).__playtestClicks = clicks;
      (window as unknown as { __playtestBuilds: unknown[] }).__playtestBuilds = builds;
      (window as unknown as { __playtestInputs: unknown[] }).__playtestInputs = inputs;
      const onBuild = g.view.renderer.debug.onNodeBuilderCreated;
      g.view.renderer.debug.onNodeBuilderCreated = (builder, object) => {
        onBuild?.(builder, object);
        const draw = object as unknown as {
          object: import('three/webgpu').Mesh;
          material: import('three/webgpu').Material & { id: number };
        };
        const path: string[] = [];
        let asset: string | undefined;
        for (let node: import('three/webgpu').Object3D | null = draw.object; node; node = node.parent) {
          path.push(node.name || node.type);
          asset ??= node.userData.assetId;
        }
        const card = document.querySelector<HTMLElement>('[data-testid=level-transition]');
        const cache = object as unknown as {
          getGeometryCacheKey(): string;
          getMaterialCacheKey(): number;
          getDynamicCacheKey(): number;
          context: { id: number };
        };
        const corpseCache = draw.material.name.startsWith('corpse_')
          ? {
              materialId: draw.material.id,
              program: draw.material.customProgramCacheKey(),
              geometry: cache.getGeometryCacheKey(),
              material: cache.getMaterialCacheKey(),
              dynamic: cache.getDynamicCacheKey(),
              context: cache.context.id,
            }
          : undefined;
        builds.push({
          at: performance.now(),
          tick: g.world.tick,
          level: g.world.scenario,
          phase: g.world.systems.missions?.state.phase,
          loading: g.loading || !!(card && !card.hidden),
          asset,
          path,
          material: draw.material.name,
          // Renderer.drawBuilds counts builds started inside render(): a rise against the previous entry marks a graph
          // built in a drawn frame rather than in a hidden compile.
          drawBuilds: g.view.renderer.drawBuilds,
          corpseCache,
        });
      };
      g.input.tap = (frame, scheme) => {
        previous?.(frame, scheme);
        if (config[g.world.scenario ?? '']?.recordInputs) inputs.push({ tick: g.world.tick, frame: structuredClone(frame) });
        if (frame.mouseAttack && frame.left.down && frame.aimPoint)
          clicks.push({
            tick: g.world.tick,
            position: { ...g.world.entities.get(1)!.transform },
            target: { ...frame.aimPoint },
            move: { ...frame.move },
          });
      };
      return performance.now();
    }, browserLevelConfig);
  }
  // The production menu reapplies persisted settings after boot, overriding the
  // URL's initial tier. Select through the visible UI so the requested quality
  // stays fixed throughout the campaign and is also saved for handovers.
  await page.getByTestId('title-settings').click({ timeout: 120_000 });
  await page.getByTestId('setting-quality').selectOption(o.quality);
  await page.getByTestId('settings-back').click();
  await page.getByTestId('start-game').click({ timeout: 120_000 });
  await hold(500);
  const first = o.levels[0];
  if (
    await page
      .getByTestId(`character-${o.heroine}`)
      .isVisible()
      .catch(() => false)
  )
    await page.getByTestId(`character-${o.heroine}`).click();
  // ?debug=1 lets locked levels start; they stay aria-disabled, so the click is forced.
  // QA checkpoint fixture (tests/fixtures/saves/qa): start mid-level instead of the menu click (fixture setup, real input after).
  const fixturePath = process.env.PLAYTEST_FIXTURE;
  if (fixturePath) {
    const { readFixture } = await import('../qa/fixture-io');
    const { loadFixtureInPage } = await import('../qa/load-fixture');
    const fixture = readFixture(fixturePath);
    if (fixture.level !== first) throw new Error(`PLAYTEST_FIXTURE is ${fixture.level}, session starts ${first}`);
    log({ fixture: fixture.label, state: await loadFixtureInPage(page, fixture) });
    await levelScript(first).lifecycle.setup({ phase: 'entry', page });
    if (process.env.PLAYTEST_RAM_AUDIT === '1') {
      await page.exposeFunction('ramContactReceipt', (receipt: unknown) => log({ ramContact: receipt }));
      await page.evaluate(() => {
        const w = window.__SCENE__!.game.world;
        let sample: { carId: number; started: number; last: number; entry: number; min: number; contacts: number } | null = null;
        const receipt = (r: unknown) =>
          void (window as unknown as { ramContactReceipt: (r: unknown) => Promise<void> }).ramContactReceipt(r);
        w.events.on(
          'sim.tick',
          () => {
            if (!sample) return;
            const car = w.systems.vehicles?.cars.get(sample.carId);
            if (!car) {
              sample = null;
              return;
            }
            const held = car.physics.intent.throttle > 0 && !car.physics.intent.brake;
            if (held) sample.min = Math.min(sample.min, car.physics.speed);
            if (!held || w.tick - sample.last >= 60) {
              receipt({
                window: true,
                ...sample,
                ended: w.tick,
                endReason: held ? 'contact-cleared' : 'throttle-or-brake',
                ratio: sample.min / sample.entry,
              });
              sample = null;
            }
          },
          999,
        );
        w.events.on('vehicle.durability-hit', event => {
          if (event.type !== 'vehicle.durability-hit' || event.source !== 'contact') return;
          const car = w.systems.vehicles?.cars.get(event.sourceId);
          if (!car) return;
          if (car.physics.intent.throttle > 0 && !car.physics.intent.brake) {
            sample ??= {
              carId: event.sourceId,
              started: w.tick,
              last: w.tick,
              entry: car.physics.speed,
              min: car.physics.speed,
              contacts: 0,
            };
            sample.last = w.tick;
            sample.contacts++;
          }
          void (window as unknown as { ramContactReceipt: (r: unknown) => Promise<void> }).ramContactReceipt({
            tick: w.tick,
            target: w.entities.get(event.targetId)?.archetype,
            speed: car.physics.speed,
            throttle: car.physics.intent.throttle,
            brake: car.physics.intent.brake,
            armorCost: event.before - event.after,
          });
        });
      });
    }
    if (process.env.PLAYTEST_RAM_PACK === '1') {
      log({
        ramPack: await page.evaluate(() => {
          const w = window.__SCENE__!.game.world;
          const id = w.systems.vehicles!.active!,
            car = w.systems.vehicles!.cars.get(id)!,
            p = car.entity.transform;
          const c = Math.cos(p.yaw),
            s = Math.sin(p.yaw);
          return ['infected.brute', 'infected.armored', 'infected.runner', 'infected.sprinter', 'infected.crawler', 'infected.dog'].map(
            (type, i) => {
              const along = 12 + Math.floor(i / 3) * 1.2,
                side = ((i % 3) - 1) * 0.7;
              return w?.systems.infected!.spawn(type, { x: p.x + c * along + s * side, z: p.z - s * along + c * side }, { state: 'chase' });
            },
          );
        }),
      });
    }
    await page.evaluate(z => {
      window.__SS__!.camera.zoom(z);
      window.__SS__!.resume();
    }, o.zoom);
  } else if (o.checkpoint) {
    // --checkpoint: the checkpoint's retry record (tools/playtest/checkpoint-snapshots.ts) restored through the game's own mission-resume path with the
    // level's campaign preset, as a Continue/death retry does. Mortal (god off); every input afterwards is real.
    if (o.levels.length !== 1 || !o.checkpointFixture) throw new Error('--checkpoint requires a single level and its snapshot');
    const { readFixture } = await import('../qa/fixture-io');
    const { loadFixtureInPage } = await import('../qa/load-fixture');
    const state = await loadFixtureInPage(page, readFixture(o.checkpointFixture));
    log({ checkpointStart: { requested: o.checkpoint, ...state } });
    await page.evaluate(z => {
      window.__SS__!.cheats.god(false);
      window.__SS__!.camera.zoom(z);
      window.__SS__!.resume();
    }, o.zoom);
    // No menu click led here: a menu control can still hold focus and swallow every key (see interaction-approach.ts).
    const { releaseUiFocus } = await import('./interaction-approach');
    const focus = await releaseUiFocus(page);
    if (focus) log({ checkpointStartReleasedFocus: focus });
  } else {
    // Continue normally loads world seed 1 regardless of the save's upgrade seed.
    // Supply just the menu load's seed, preserving the production save and resume path.
    if (process.env.PLAYTEST_WORLD_SEED !== undefined) {
      const seed = Number(process.env.PLAYTEST_WORLD_SEED);
      if (!Number.isSafeInteger(seed)) throw new Error('PLAYTEST_WORLD_SEED must be a safe integer');
      await page.evaluate(
        ({ first, seed }) => {
          const game = window.__SCENE__!.game;
          const load = game.loadLevel;
          game.loadLevel = (id, opts, scenario, speculative) => {
            if (id !== first || speculative) return load.call(game, id, opts, scenario, speculative);
            game.loadLevel = load;
            return load.call(game, id, { ...opts, seed }, scenario, speculative);
          };
        },
        { first, seed },
      );
    }
    await page.getByTestId(`level-${first}`).click({ timeout: 60_000, force: o.entry === 'debug' });
  }
  log({ session: o.tag, entry: o.entry, levels: o.levels, quality: o.quality, heroine: o.heroine });
  if (o.routeOnly || o.immortal)
    log({ acceptanceMode: o.immortal ? 'IMMORTAL / ROUTE ONLY' : 'ROUTE ONLY', immortal: !!o.immortal, routeOnly: !!o.routeOnly });

  if (o.screamCaptures) {
    const screamShots = new Map<string, number>();
    await page.exposeFunction('qaAlphaReceipt', (event: unknown) => log({ alphaObservation: event }));
    await page.exposeFunction('qaScreamCapture', async (event: unknown) => {
      const eventRecord = event as { level?: string; tick?: number; special?: string; kind?: string };
      const level = eventRecord.level ?? 'mission',
        count = screamShots.get(level) ?? 0;
      if (count >= 8) return;
      screamShots.set(level, count + 1);
      // A 4 fps burst makes the brief warning assessable in a moving real-input run.
      // Start immediately at the event, then sample for 0.75 s.
      for (let frame = 0; frame < 4; frame++) {
        if (frame) await hold(250);
        const file = `scream-${level}-${eventRecord.tick ?? count + 1}-${count + 1}-${frame}.jpg`;
        await page.screenshot({ path: join(o.out, 'captures', file), type: 'jpeg', quality: 75 });
        log({ screamCapture: { file, frame, hz: 4, event, quality: o.quality, zoom: o.zoom } });
      }
    });
    await page.evaluate('window.__startScreamObserver()');
  }

  return { cpu, shaderGuard, cpuStartedAt, cpuNavigationStartMs };
}

async function installFrameObservations(page: Page, noFrameTiming: boolean): Promise<void> {
  if (noFrameTiming && (process.env.PLAYTEST_FRAME_GATE === '1' || process.env.PLAYTEST_CPU_PROFILE === '1'))
    throw new Error('PLAYTEST_NO_FRAME_TIMING conflicts with frame/CPU profiling');
  await page.addInitScript(
    noFrameTiming
      ? 'window.__name = f => f; window.__playtestFrames = [];'
      : `window.__name = f => f; (${installFrameProbe.toString()})(${frameInterval.toString()}${process.env.PLAYTEST_FRAME_MIN_MS ? `, ${Number(process.env.PLAYTEST_FRAME_MIN_MS)}` : ''});`,
  );
}
