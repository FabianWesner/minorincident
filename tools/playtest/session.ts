import { installThreatObserver } from './threat-observer';
import { appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { launchProfile } from '../browser-pool/client';
import { canShootVehicleObjective, EscortClearance, look, visibleGroupTarget, type Body, type Eyes } from './eyes';
import { needsZoomInput, observeWithin, shouldResumePause } from './startup';
import {
  rangedWeaponPattern as ranged,
  campaignCombatWeapon,
  campaignThreat,
  canCoverVisibleAllies,
  fistsRetreatAttack,
  keepMovingWithFists,
  prioritizeAllyThreat,
} from './combat';
import { weaponKey } from '../../src/data/weaponKeys';
import { PlaytestProgress, qualifyingUnhittableAttacks, type ResolvedAttackEvidence } from './progress';
import { dodgeWalkKeys, markerWalkKeys } from './input';
import { frameInterval, installFrameProbe, type LongFrame } from './frames';
import { VehicleRecovery, VehicleRouteRecovery } from './driving';
import type { Game } from '../../src/Game';
import { installFinalAudit } from './final-audit';
import { installSoftlockAudit } from './softlock-audit';
import { installAcceptanceLedger } from './acceptance-ledger';
import { observeAttackStarts } from '../qa/threat/attackStarts';
import { l7DepartureOf, l7EncountersOf } from '../../src/levels/L7/services';
import { browserThreatWindows } from '../qa/threat/phases';

/**
 * One browser session of the playtest driver (run under tools/e2e-lock.sh by play.ts).
 * Plays levels by real device input only: physical WASD movement, mouse aim + LMB / Space to attack, E to interact, real clicks on the menu
 * and mission buttons. Camera zoom is explicit QA configuration. It follows the HUD objective text, the ring and the screen-edge arrow.
 * Game state is used (a) to read what the HUD shows anyway and (b) to locate itself when lost; every (b)
 * is logged as an "assist" entry and named in the report.
 */
import type { Issue, LevelRun, SessionOptions } from './types';
import {
  levelScript,
  browserLevelConfig,
  searchConfiguration,
  installLevelAudits,
  observeLevelAudits,
  writeLevelArtifacts,
  writeMetroArtifact,
  cleanupLevelAudit,
  levelObserverConfig,
  installLevelHandover,
  reportLevelHandover,
  waitLevelHandover,
  assertLevelHandover,
} from './level-scripts';

const hold = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function runSession(o: SessionOptions): Promise<{ runs: LevelRun[]; issues: Issue[]; yielded: boolean }> {
  if (o.saveOnYield && (o.levels.length !== 1 || !levelScript(o.levels[0]).saveYield || !o.sampleSeconds))
    throw new Error('Resume batches require one bounded L10 route');
  let yielded = false;
  const visibleOnly = process.env.PLAYTEST_VISIBLE_ONLY === '1';
  const heapProbe = process.env.PLAYTEST_HEAP_PROBE === '1';
  if (heapProbe && (process.env.PLAYTEST_THREAT_AUDIT !== '1' || process.env.PLAYTEST_FRAME_GATE === '1'))
    throw Error('Collected heap probes require paused threat captures and are diagnostic, not frame qualification');
  const searchConfig = searchConfiguration(visibleOnly);
  const l5Order = searchConfig?.order,
    plannedL5Search = searchConfig?.planned ?? false;
  mkdirSync(o.out, { recursive: true });
  mkdirSync(join(o.out, 'captures'), { recursive: true });
  const logFile = join(o.out, `log-${o.tag}.jsonl`);
  const log = (entry: object) => appendFileSync(logFile, JSON.stringify({ t: new Date().toISOString(), ...entry }) + '\n');
  const cueAudio = process.env.PLAYTEST_AUDIO_CUES === '1';
  const args =
    process.platform === 'darwin'
      ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  args.push('--explicitly-allowed-ports=5061');
  if (cueAudio) args.push('--mute-audio'); // Keep real cue scheduling while silencing the host's speakers.
  const webgpu = process.env.PLAYTEST_BACKEND === 'webgpu';
  if (webgpu) args.push('--enable-unsafe-webgpu');
  const context = await launchProfile(resolve(o.profile), {
    headless: true,
    args,
    viewport: o.viewport ?? { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const page = context.pages()[0] ?? (await context.newPage());
  let pageClosed = false;
  let pageCrashed = false;
  page.on('close', () => {
    pageClosed = true;
  });
  page.on('crash', () => {
    pageCrashed = true;
  });
  try {
    // tsx keeps function names with a __name helper; page-side functions need it defined.
    const noFrameTiming = process.env.PLAYTEST_NO_FRAME_TIMING === '1';
    if (noFrameTiming && (process.env.PLAYTEST_FRAME_GATE === '1' || process.env.PLAYTEST_CPU_PROFILE === '1'))
      throw new Error('PLAYTEST_NO_FRAME_TIMING conflicts with frame/CPU profiling');
    await page.addInitScript(
      noFrameTiming
        ? 'window.__name = f => f; window.__playtestFrames = [];'
        : `window.__name = f => f; (${installFrameProbe.toString()})(${frameInterval.toString()}${process.env.PLAYTEST_FRAME_MIN_MS ? `, ${Number(process.env.PLAYTEST_FRAME_MIN_MS)}` : ''});`,
    );
    if (process.env.QA_BROWSER_ROUTE_AUDIT === '1')
      await page.addInitScript(() => {
        const scope = window as unknown as { __qaBrowserRoutes: { level: string; events: unknown[]; samples: unknown[] }[] };
        scope.__qaBrowserRoutes = [];
        let bound: Game['world']['missions'];
        const bind = () => {
          requestAnimationFrame(bind);
          const w = (window.__SCENE__ as unknown as { game?: Game })?.game?.world,
            m = w?.missions;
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
              if (w.missions !== m) return;
              const e = event as unknown as { sourceId?: number; targetId?: number; target?: { id?: number } };
              row.events.push({ ...event, source: actor(e.sourceId), victim: actor(e.targetId ?? e.target?.id), courier: actor(1) });
            });
          w.events.on('sim.tick', () => {
            if (w.missions !== m || w.tick % 60) return;
            const roster = l7EncountersOf(w)?.state.roster;
            row.samples.push({
              tick: w.tick,
              phase: m.state.phase,
              checkpoint: m.state.checkpoint,
              active: Object.keys(m.state.steps).filter(id => m.state.steps[id].status === 'active'),
              player: actor(1),
              stats: { ...m.state.stats },
              roster: roster?.map(r => ({ status: r.status, actor: actor(r.id) })),
              boarded: l7DepartureOf(w)?.boarded,
              gun: w.mountedGun && { mounted: w.mountedGun.mounted, heat: w.mountedGun.heat },
              charge: m.state.counters['charge-ticks'],
            });
          });
        };
        requestAnimationFrame(bind);
      });
    await installLevelAudits(page);
    if (process.env.PLAYTEST_ACCEPTANCE_LEDGER === '1')
      await page.addInitScript(
        `window.__name = f => f; (${installAcceptanceLedger.toString()})(${observeAttackStarts.toString()}, ${process.env.PLAYTEST_L4_CORPSE_CAPTURES === '1'});`,
      );
    const holdAudit = levelObserverConfig();
    const observerOptions = {
      threat: process.env.PLAYTEST_THREAT_AUDIT === '1',
      l6Hold: holdAudit?.l6Hold ?? false,
      scream: !!o.screamCaptures,
      l6HoldPhases: holdAudit?.l6HoldPhases,
    };
    if (observerOptions.threat || observerOptions.l6Hold || observerOptions.scream)
      await page.addInitScript(
        `(${installThreatObserver.toString()})(${!noFrameTiming}, ${JSON.stringify(browserThreatWindows)}, ${JSON.stringify(observerOptions)});`,
      );
    if (process.env.PLAYTEST_SOFTLOCK_AUDIT === '1')
      await page.addInitScript(`window.__name = f => f; (${installSoftlockAudit.toString()})();`);
    if (visibleOnly) await page.addInitScript(`(${installFinalAudit.toString()})();`);
    await installLevelHandover(page);
    const issues: Issue[] = [],
      runs: LevelRun[] = [],
      consoleSeen = new Set<string>();
    let eyes: Eyes | null = null;
    const metroShots = new Set<string>();
    const capture = async (name: string): Promise<string> => {
      const file = `captures/${o.tag}-${name.replace(/[^a-z0-9-]+/gi, '-')}.jpg`;
      let resume = false;
      try {
        if (process.env.PLAYTEST_THREAT_AUDIT === '1')
          resume = await page.evaluate(() => {
            // Exclude only the RAF interval spanning an intentional screenshot pause.
            const audit = (window as unknown as { __threatPlaytestAudit?: { captureEpoch: number } }).__threatPlaytestAudit;
            if (audit) audit.captureEpoch++;
            const g = (window.__SCENE__ as unknown as { game?: Game })?.game;
            if (!g || g.clock.paused || g.world.missions?.state.phase !== 'playing') return false;
            window.__SS__!.pause();
            return true;
          });
        if (heapProbe && resume) {
          const cdp = await page.context().newCDPSession(page);
          try {
            await cdp.send('HeapProfiler.collectGarbage');
            const heap = await cdp.send('Runtime.getHeapUsage');
            const at = await page.evaluate(() => {
              const g = (window.__SCENE__ as unknown as { game: Game }).game;
              return { level: g.world.scenario, tick: g.world.tick };
            });
            log({ collectedHeap: { ...at, usedMB: heap.usedSize / 1_000_000, backingStorageMB: heap.backingStorageSize / 1_000_000 } });
          } finally {
            await cdp.detach();
          }
        }
        await page.screenshot({ path: join(o.out, file), type: 'jpeg', quality: 72 });
        // PLAYTEST_MESH_AUDIT=1 (l4-hold-fair D3, floor weapon litter): every drawn instanced batch with instances lying low (< 0.5 m above
        // the courier's feet) within 10 m of her, by batch name and parent, beside the capture.
        if (process.env.PLAYTEST_MESH_AUDIT === '1')
          writeFileSync(
            join(o.out, file.replace(/\.jpg$/, '.mesh.json')),
            JSON.stringify(
              await page.evaluate(() => {
                const g = (window.__SCENE__ as unknown as { game: Game }).game as unknown as {
                  world: Game['world'];
                  view: { scene: import('three/webgpu').Scene };
                };
                const p = g.world.entities.get(1)!.transform,
                  out: { mesh: string; parent: string; count: number; capacity: number; low: number; near: number }[] = [];
                g.view.scene.traverse(o => {
                  const m = o as unknown as {
                    count?: number;
                    instanceMatrix?: { array: Float32Array; count: number };
                    name: string;
                    parent: { name: string } | null;
                    visible: boolean;
                  };
                  if (!m.instanceMatrix || !m.count || !m.visible) return;
                  let low = 0,
                    near = 0;
                  const a = m.instanceMatrix.array;
                  for (let i = 0; i < m.count; i++) {
                    const x = a[i * 16 + 12],
                      y = a[i * 16 + 13],
                      z = a[i * 16 + 14];
                    if (Math.hypot(x - p.x, z - p.z) < 10) {
                      near++;
                      if (y - p.y < -0.2) low++;
                    }
                  }
                  if (near)
                    out.push({ mesh: m.name, parent: m.parent?.name ?? '', count: m.count, capacity: m.instanceMatrix.count, low, near });
                });
                const props = [...g.world.entities.iterate()].filter(
                  e => e.droppedProp && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 10,
                ).length;
                const holders = [...g.world.entities.iterate()].filter(
                  e => e.appearance?.handProp && e.health.current > 0 && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 10,
                ).length;
                return { tick: g.world.tick, courier: { ...p }, droppedPropsNear: props, liveHoldersNear: holders, batches: out };
              }),
              null,
              1,
            ),
          );
        if (
          process.env.PLAYTEST_MESH_BISECT === '1' &&
          /-t\d+$|checkpoint/.test(name) &&
          Number(name.split('-t').at(-1)) >= Number(process.env.PLAYTEST_MESH_BISECT_MIN_TICK ?? 0)
        )
          await (await import('./mesh-bisect')).meshBisect(page, o.out, file.replace(/\.jpg$/, ''));
        // Reveal diagnostics beside each capture (courier, camera, see-through cut placements, foreground state).
        if (process.env.PLAYTEST_REVEAL_AUDIT === '1')
          writeFileSync(
            join(o.out, file.replace(/\.jpg$/, '.json')),
            JSON.stringify(
              await page.evaluate(() => {
                const g = (window.__SCENE__ as unknown as { game: Game }).game as unknown as {
                  world: Game['world'];
                  clock: { paused: boolean };
                  view: {
                    districts?: { seeThroughAudit(): unknown };
                    view: { getState(): unknown };
                    marker?: import('three/webgpu').Group;
                    courierForeground?: boolean;
                  };
                };
                const p = g.world.entities.get(1)!.transform,
                  a = window.__SS__!;
                const render = a.getState().render as { backend: string; quality: string; healthBars?: unknown };
                const figures = new Map(a.crowdFigures().map(f => [f.id, f]));
                const bodies = [...g.world.entities.iterate()]
                  .filter(e => e.health.current <= 0 && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) <= 12)
                  .slice(0, 30)
                  .map(e => ({
                    id: e.id,
                    archetype: e.archetype,
                    at: { ...e.transform },
                    corpse: !!e.corpse,
                    state: e.infected?.state,
                    lod: figures.get(e.id)?.lod,
                    clip: figures.get(e.id)?.clip,
                    drawn: figures.get(e.id)?.drawn,
                  }));
                const followers = (l7EncountersOf(g.world)?.state.roster ?? [])
                  .filter(r => r.status === 'following')
                  .map(r => {
                    const e = g.world.entities.get(r.id)!,
                      figure = figures.get(r.id);
                    return {
                      id: e.id,
                      hp: e.health.current,
                      at: { ...e.transform },
                      state: e.civilian?.state,
                      knockedUntil: e.civilian?.knockedUntil,
                      clip: figure?.clip,
                      lod: figure?.lod,
                      drawn: figure?.drawn,
                      joints: figure?.joints,
                    };
                  });
                const cue = document.querySelector<HTMLElement>('[data-testid=survivor-world-cue]'),
                  box = cue?.getBoundingClientRect();
                const alarmCue = cue
                  ? {
                      text: cue.innerText,
                      hidden: cue.hidden,
                      alarm: cue.dataset.alarm,
                      opacity: getComputedStyle(cue).opacity,
                      box: box && { x: box.x, y: box.y, width: box.width, height: box.height },
                    }
                  : null;
                const marker = g.view.marker,
                  mission = g.world.missions;
                const hud = (id: string) => {
                  const e = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
                  return e
                    ? {
                        text: e.textContent,
                        visible: !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden',
                        style: e.getAttribute('style'),
                      }
                    : null;
                };
                const objective = {
                  markerId: mission?.state.marker,
                  authoredAnchors: mission?.def.anchors,
                  activeSteps: mission?.def.steps
                    .filter(s => mission.state.steps[s.id].status === 'active')
                    .map(s => ({ id: s.id, anchor: s.anchor, started: mission.state.steps[s.id].started })),
                  marker: marker && {
                    visible: marker.visible,
                    position: marker.getWorldPosition(marker.position.clone()).toArray(),
                    children: marker.children.map(c => ({
                      visible: c.visible,
                      position: c.getWorldPosition(c.position.clone()).toArray(),
                    })),
                  },
                  tracker: hud('mission-tracker'),
                  pin: hud('mission-marker'),
                  minimap: hud('minimap-objective'),
                  route: hud('minimap-route'),
                };
                const companions = [...g.world.entities.iterate()]
                  .filter(e => !!e.companion)
                  .map(e => ({
                    id: e.id,
                    archetype: e.archetype,
                    health: { ...e.health },
                    hidden: !!e.hidden,
                    passengerOf: e.passengerOf,
                    state: e.companion?.state,
                    transform: { ...e.transform },
                  }));
                const vehicles = [...(g.world.vehicles?.cars.values() ?? [])]
                  .filter(
                    c =>
                      c.entity.id === g.world.vehicles?.active ||
                      c.entity.vehicle?.driver != null ||
                      (c.entity.vehicle?.attached.length ?? 0) > 0 ||
                      (c.entity.vehicle?.passengers?.length ?? 0) > 0,
                  )
                  .map(c => ({
                    id: c.entity.id,
                    archetype: c.entity.archetype,
                    transform: { ...c.entity.transform },
                    vehicle: c.entity.vehicle,
                  }));
                return {
                  tick: g.world.tick,
                  objective,
                  companions,
                  vehicles,
                  alarmCue,
                  paused: g.clock.paused,
                  backend: render.backend,
                  quality: render.quality,
                  healthBars: render.healthBars,
                  bodies,
                  followers,
                  player: { x: p.x, y: p.y, z: p.z },
                  camera: g.view.view.getState(),
                  audit: g.view.districts?.seeThroughAudit(),
                  courierForeground: g.view.courierForeground,
                };
              }),
              null,
              1,
            ),
          );
      } catch {
        /* page busy */
      } finally {
        if (resume) await page.evaluate(() => window.__SS__!.resume()).catch(() => undefined);
      }
      return file;
    };
    const photoPresentation = () =>
      page.evaluate(() => {
        const a = window.__SS__!,
          render = a.getState().render as { camera: { zoom: number; targetZoom: number }; quality: string; healthBars?: unknown };
        const world = (window as unknown as { __SCENE__: { game: Game } }).__SCENE__.game.world;
        const followedActors = [...world.entities.iterate()]
          .filter(
            e =>
              e.id !== 1 &&
              !e.companion &&
              !e.hidden &&
              !e.infection &&
              !e.infected &&
              !e.corpse &&
              e.health.current > 0 &&
              (e.civilian?.survivor?.mode === 'follow' || e.civilian?.ally?.follow?.targetId === 1 || e.escort?.state === 'follow'),
          )
          .map(e => ({ id: e.id, hp: e.health.current, maxHp: e.health.max }));
        const courier = world.entities.get(1)?.survivor;
        return {
          captureTick: world.tick,
          actualZoom: render.camera.zoom,
          targetZoom: render.camera.targetZoom,
          actualQuality: render.quality,
          survivor: courier && { variant: courier.variant, gearTier: courier.gearTier },
          healthBars: render.healthBars,
          followedActors,
        };
      });
    const issue = async (severity: Issue['severity'], kind: string, text: string, shot = true, frame?: LongFrame): Promise<Issue> => {
      const e = eyes,
        item: Issue = {
          level: frame?.level ?? e?.level ?? '?',
          tick: frame?.tick ?? e?.tick ?? -1,
          x: +(frame?.x ?? e?.player?.x ?? 0).toFixed(1),
          z: +(frame?.z ?? e?.player?.z ?? 0).toFixed(1),
          severity,
          kind,
          text,
          captures: [],
          step: frame ? null : (e?.step ?? null),
          objective: frame ? '' : (e?.objective ?? ''),
        };
      if (shot) item.captures.push(await capture(`${item.level}-${item.tick}-${kind}`));
      issues.push(item);
      log({ issue: item });
      console.log(`[${severity}] ${item.level} t${item.tick} (${item.x},${item.z}) ${kind}: ${text}`);
      writeFileSync(join(o.out, `issues-${o.tag}.json`), JSON.stringify(issues, null, 2));
      return item;
    };
    page.on('console', m => {
      if (m.type() === 'error' && !consoleSeen.has(m.text())) {
        consoleSeen.add(m.text());
        void issue('P2', 'console-error', m.text().slice(0, 300), false);
      }
    });
    page.on('pageerror', e => {
      if (!consoleSeen.has(e.message)) {
        consoleSeen.add(e.message);
        void issue('P1', 'page-error', e.message.slice(0, 300), false);
      }
    });

    const threatCaptured = new Set<string>();
    const acceptanceCaptured = new Set<string>();
    const corpseCaptured = new Set<string>();
    const acceptanceStarts = new Map<string, number>();
    const handoversCaptured = new Set<string>();
    let acceptanceTick = -Infinity;
    let l6FightCaptured = false,
      l6RetreatFightCaptured = false;
    const l6RailCaptures = new Set<string>();
    const l6ShieldPhotos = new Set<number>();
    const l7DeparturePhotos = new Set<number>();
    const l7BoardingPhotos = new Set<string>();
    const l3EvacPhotos = new Set<number>();
    const l3ArmoryPhotos = new Set<number>();
    const l7RoutePhotos = new Set<string>();
    let l6GatePhoto = false;
    let l5GuardStarted = false,
      l5GuardDone = false,
      l5MetroPhoto = false;
    let l6DeathExercise = process.env.PLAYTEST_L6_DIE_ONCE === '1';
    let l10DeathExercise = process.env.PLAYTEST_L10_DIE_ONCE === '1',
      l10Mortal = false;
    let l10ConsoleWalk = process.env.PLAYTEST_L10_CONSOLE_WALK === '1' ? 0 : -1;
    let l10PullAway = process.env.PLAYTEST_L10_PULL_AWAY === '1';
    const escortAlarms = new Set<string>();
    const see = async () => {
      await observeLevelAudits(page);
      eyes = await observeWithin(page.evaluate(look));
      await levelScript(eyes.level).captureRoute?.(eyes, { page, quality: o.quality, zoom: o.zoom, l7RoutePhotos, capture, log });
      await levelScript(eyes.level).captureScenes?.(eyes, {
        page,
        quality: o.quality,
        l3ArmoryPhotos,
        l3EvacPhotos,
        capture,
        log,
        photoPresentation,
      });
      await levelScript(eyes.level).captureDeparture?.(eyes, {
        page,
        quality: o.quality,
        zoom: o.zoom,
        l7BoardingPhotos,
        l7DeparturePhotos,
        capture,
        log,
        photoPresentation,
      });
      l6GatePhoto =
        (await levelScript(eyes.level).captureShield?.(eyes, { page, l6ShieldPhotos, gatePhoto: l6GatePhoto, capture, log })) ??
        l6GatePhoto;
      if (process.env.PLAYTEST_COMPANION_TRACE === '1' && eyes.phase === 'playing' && !eyes.loading) {
        const alarm = await page.evaluate(() => {
          const g = (window.__SCENE__ as unknown as { game: Game }).game;
          const a = g.world.missions?.state.l5?.alarm ?? g.world.missions?.state.l6?.alarm;
          const cue = document.querySelector<HTMLElement>('[data-testid=survivor-world-cue]');
          return a && g.world.tick < a.until
            ? {
                ...a,
                tick: g.world.tick,
                painted:
                  !!cue &&
                  !cue.hidden &&
                  cue.dataset.alarm === 'true' &&
                  cue.innerText.includes(a.text) &&
                  Number(getComputedStyle(cue).opacity) >= 0.85,
              }
            : null;
        });
        if (alarm?.painted && !escortAlarms.has(alarm.key)) {
          escortAlarms.add(alarm.key);
          await capture(`escort-alarm-${alarm.kind}-${alarm.tick}`);
        }
      }
      if (await levelScript(eyes.level).captureMetro?.(eyes, { page, zoom: o.zoom, captured: l5MetroPhoto, press, releaseAim, capture })) {
        l5MetroPhoto = true;
        eyes = await observeWithin(page.evaluate(look));
      }
      if (
        await levelScript(eyes.level).captureHandover?.(eyes, {
          page,
          handoversCaptured,
          press,
          releaseAim,
          capture,
          log,
          photoPresentation,
          hold,
        })
      )
        eyes = await observeWithin(page.evaluate(look));
      await levelScript(eyes.level).captureCorpses?.(eyes, {
        page,
        zoom: o.zoom,
        corpseCaptured,
        press,
        releaseAim,
        capture,
        log,
        photoPresentation,
      });
      if (
        process.env.PLAYTEST_ACCEPTANCE_CAPTURES === '1' &&
        eyes.level &&
        eyes.phase === 'playing' &&
        !eyes.loading &&
        !eyes.menu &&
        eyes.player
      ) {
        const key = `${eyes.level}-${eyes.step}`;
        if (!acceptanceStarts.has(eyes.level)) {
          acceptanceStarts.set(eyes.level, eyes.tick);
          // Record the opening HUD without waiting for a tier swap. Production
          // terrain swaps need four seconds of running play; pausing at the first
          // tick and awaiting their readiness deadlocks the high-quality photo.
          if (noFrameTiming) await capture(`${key}-opening-t${eyes.tick}`);
        }
        // Let production streaming admission open before pausing for the matrix.
        // Timing runs retain their longer cold interval.
        if (
          eyes.tick - acceptanceStarts.get(eyes.level)! >= (noFrameTiming ? 300 : 600) &&
          (!acceptanceCaptured.has(key) || eyes.tick - acceptanceTick >= 60 * 60)
        ) {
          acceptanceCaptured.add(key);
          acceptanceTick = eyes.tick;
          await press([]);
          await releaseAim();
          await page.evaluate(() => window.__SS__!.pause());
          try {
            const tiers = process.env.PLAYTEST_ACCEPTANCE_CAPTURE_TIERS === 'single' ? [o.quality] : (['low', 'high'] as const);
            for (const quality of tiers) {
              await page.evaluate(q => window.__SS__!.settings.set({ quality: q }), quality);
              for (const zoom of o.captureZooms ?? (noFrameTiming ? [1.5, 1, 0.5] : [1.5, 0.5])) {
                await page.evaluate(async z => {
                  window.__SS__!.camera.zoom(z);
                  await window.__SS__!.screenshotReady();
                }, zoom);
                const file = await capture(`${key}-t${eyes.tick}-${quality}-z${zoom}`);
                const presentation = await photoPresentation();
                log({
                  acceptancePhoto: {
                    file,
                    level: eyes.level,
                    step: eyes.step,
                    tick: eyes.tick,
                    quality,
                    zoom,
                    ...presentation,
                    objective: eyes.objective,
                    player: { x: eyes.player.x, z: eyes.player.z, hp: eyes.player.hp },
                    enemies: eyes.enemies.filter(e => e.drawn && e.hp > 0).length,
                    allies: eyes.allies.filter(e => e.drawn && e.hp > 0).length,
                  },
                });
              }
            }
          } finally {
            await page.evaluate(
              async ({ quality, zoom }) => {
                window.__SS__!.settings.set({ quality });
                window.__SS__!.camera.zoom(zoom);
                await window.__SS__!.screenshotReady();
                window.__SS__!.resume();
              },
              { quality: o.quality, zoom: o.zoom },
            );
          }
          eyes = await observeWithin(page.evaluate(look));
        }
      }
      if (
        process.env.PLAYTEST_THREAT_AUDIT === '1' &&
        !eyes.loading &&
        eyes.phase === 'playing' &&
        eyes.player &&
        eyes.level &&
        !threatCaptured.has(`${eyes.level}-${eyes.step}`) &&
        levelScript(eyes.level).threatCapture?.(eyes)
      ) {
        threatCaptured.add(`${eyes.level}-${eyes.step}`);
        await press([]);
        await releaseAim();
        await page.evaluate(() => {
          (window as unknown as { __threatAudit: { capturePaused: boolean } }).__threatAudit.capturePaused = true;
          window.__SS__!.pause();
        });
        try {
          for (const zoom of o.captureZooms ?? [0.5, 1.5]) {
            await page.evaluate(async z => {
              window.__SS__!.camera.zoom(z);
              await window.__SS__!.screenshotReady();
            }, zoom);
            await capture(`${eyes.level}-${eyes.step}-${o.quality}-z${zoom}`);
          }
        } finally {
          await page.evaluate(async z => {
            window.__SS__!.camera.zoom(z);
            await window.__SS__!.screenshotReady();
            window.__SS__!.resume();
            (window as unknown as { __threatAudit: { capturePaused: boolean } }).__threatAudit.capturePaused = false;
          }, o.zoom);
        }
        eyes = await observeWithin(page.evaluate(look));
      }
      if (levelScript(eyes.level).captureHold) {
        const state = { fight: l6FightCaptured, retreat: l6RetreatFightCaptured };
        await levelScript(eyes.level).captureHold!(eyes, {
          page,
          quality: o.quality,
          zoom: o.zoom,
          captureZooms: o.captureZooms,
          state,
          capture,
        });
        ({ fight: l6FightCaptured, retreat: l6RetreatFightCaptured } = state);
      }
      await levelScript(eyes.level).captureRail?.(eyes, {
        page,
        quality: o.quality,
        zoom: o.zoom,
        l6RailCaptures,
        press,
        releaseAim,
        capture,
        log,
      });
      if (
        process.env.PLAYTEST_THREAT_CAPTURES === '1' &&
        eyes.level &&
        eyes.phase === 'playing' &&
        !eyes.menu &&
        !eyes.loading &&
        !threatCaptured.has(eyes.level) &&
        eyes.enemies.some(e => e.drawn && e.hp > 0 && e.d < 6)
      ) {
        threatCaptured.add(eyes.level);
        const wasPaused = await page.evaluate(() => {
          const g = (window.__SCENE__ as unknown as { game: Game }).game;
          const paused = g.clock.paused;
          window.__SS__!.pause();
          return paused;
        });
        try {
          const tiers = process.env.PLAYTEST_THREAT_CAPTURE_TIERS === 'both' ? (['low', 'high'] as const) : [o.quality];
          for (const quality of tiers) {
            // Photo settings only: the fixed clock stays paused, so quality's
            // future population cap cannot admit or remove actors between shots.
            await page.evaluate(q => window.__SS__!.settings.set({ quality: q }), quality);
            for (const zoom of [1.5, 0.5]) {
              await page.evaluate(async z => {
                window.__SS__!.camera.zoom(z);
                await window.__SS__!.screenshotReady();
              }, zoom);
              await capture(`${eyes.level}-first-threat-${quality}-z${zoom}`);
            }
          }
        } finally {
          await page.evaluate(
            ({ zoom, quality, resume }) => {
              window.__SS__!.settings.set({ quality });
              window.__SS__!.camera.zoom(zoom);
              if (resume) window.__SS__!.resume();
            },
            { zoom: o.zoom, quality: o.quality, resume: !wasPaused },
          );
        }
      }
      return eyes;
    };
    const assist = (what: string, data: object = {}) => {
      log({ assist: what, level: eyes?.level, tick: eyes?.tick, ...data });
    };
    const keysDown = new Set<string>();
    const press = async (keys: string[]) => {
      for (const k of [...keysDown])
        if (!keys.includes(k)) {
          await page.keyboard.up(k);
          keysDown.delete(k);
        }
      for (const k of keys)
        if (!keysDown.has(k)) {
          await page.keyboard.down(k);
          keysDown.add(k);
        }
    };
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    const safe = (x: number, y: number, e: Eyes) => ({ x: clamp(x, 260, e.view.w - 260), y: clamp(y, 120, e.view.h - 170) });
    const walkTowardScreenPoint = async (x: number, y: number) => {
      await releaseAim();
      const movement = await page.evaluate(
        ({ x: sx, y: sy }) => {
          const g = (window as unknown as { __SCENE__?: { game: Game } }).__SCENE__?.game;
          const p = g?.world.entities.get(1)?.transform,
            ground = p && g?.input.cursor.project(sx, sy);
          if (!p || !ground) return null;
          const dx = ground.x - p.x,
            dz = ground.z - p.z,
            a = g!.view.view.azimuth;
          const right = Math.cos(a) * dx - Math.sin(a) * dz,
            down = Math.sin(a) * dx + Math.cos(a) * dz;
          const length = Math.hypot(right, down);
          if (length < 0.2) return null;
          const keys: string[] = [];
          if (Math.abs(right) / length > 0.34) keys.push(right > 0 ? 'KeyD' : 'KeyA');
          if (Math.abs(down) / length > 0.34) keys.push(down > 0 ? 'KeyS' : 'KeyW');
          return { keys, ms: Math.max(120, Math.min(1250, (length / 4.7) * 1000)) };
        },
        { x, y },
      );
      if (!movement) {
        await press([]);
        return;
      }
      await press(movement.keys);
      await hold(movement.ms);
      await press([]);
    };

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
        const g = (window.__SCENE__ as unknown as { game: Game }).game,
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
            phase: g.world.missions?.state.phase,
            loading: (g as unknown as { loading: boolean }).loading || !!(card && !card.hidden),
            asset,
            path,
            material: draw.material.name,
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
      await levelScript(first).installStallDeath?.(page);
      if (process.env.PLAYTEST_RAM_AUDIT === '1') {
        await page.exposeFunction('ramContactReceipt', (receipt: unknown) => log({ ramContact: receipt }));
        await page.evaluate(() => {
          const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
          let sample: { carId: number; started: number; last: number; entry: number; min: number; contacts: number } | null = null;
          const receipt = (r: unknown) =>
            void (window as unknown as { ramContactReceipt: (r: unknown) => Promise<void> }).ramContactReceipt(r);
          w.events.on(
            'sim.tick',
            () => {
              if (!sample) return;
              const car = w.vehicles?.cars.get(sample.carId);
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
            const car = w.vehicles?.cars.get(event.sourceId);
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
            const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
            const id = w.vehicles!.active!,
              car = w.vehicles!.cars.get(id)!,
              p = car.entity.transform;
            const c = Math.cos(p.yaw),
              s = Math.sin(p.yaw);
            return ['infected.brute', 'infected.armored', 'infected.runner', 'infected.sprinter', 'infected.crawler', 'infected.dog'].map(
              (type, i) => {
                const along = 12 + Math.floor(i / 3) * 1.2,
                  side = ((i % 3) - 1) * 0.7;
                return w.infected!.spawn(type, { x: p.x + c * along + s * side, z: p.z - s * along + c * side }, { state: 'chase' });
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
    } else await page.getByTestId(`level-${first}`).click({ timeout: 60_000, force: o.entry === 'debug' });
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

    // --- per-level state ---
    let run = null as LevelRun | null,
      wallStart = 0,
      tickStart = 0;
    let lastProgress = { key: '', tick: 0, wall: Date.now(), best: Infinity };
    let visibleProgress = new PlaytestProgress(),
      lastObservation = 0;
    let stuckLogged = new Set<string>(),
      lastClick = 0,
      lastE = 0,
      zoomed = false,
      assistMode = false,
      lastDeathTick = -1;
    let fetchHint: { x: number; z: number } | null = null,
      escort: { id: number; x: number; z: number } | null = null;
    let cureConsole: { x: number; z: number } | null = null;
    let escortClearance = new EscortClearance();
    let marketWaypoint = 0,
      marketWalkLogged = false;
    let marketLastPosition: { x: number; z: number } | null = null;
    let navPos = { x: 0, z: 0, wall: Date.now() },
      sideStep = 0,
      navAssist = false,
      navUntil = 0,
      navEpisodes = 0,
      navLog = 0,
      lastPos = { x: 0, z: 0, wall: Date.now() },
      lastShot = -1e9,
      lastTrace = -1e9,
      lastHp = 0,
      prevWeapons: string[] | null = null,
      frameCursor = 0,
      renderErrorsSeen = 0,
      forcedDeath = false,
      unstickDir = 0,
      stairFrame = 0;
    const allyWatch = new Map<number, { still: number; hits: number; backwards: number; lastHp: number; reported: Set<string> }>();
    const enemyWatch = new Map<number, { still: number; reported: boolean }>();
    const levelDeadline = () => wallStart + o.levelMinutes * 60_000;
    /** The ring the player sees: the active marker's authored anchor (as markerAnchor() resolves it for the 3D ring). The drawn
     * ring object can still sit at (0, 0, 0) on the first frame of a level, so it is not read directly (10-20: a cached origin ring
     * walked the courier 274 m away in L7). The drawn height is logged once per step for the audit. */
    const markerRing = async (): Promise<{ x: number; y: number; z: number } | null> =>
      page.evaluate(
        ({ strict, config }) => {
          if (strict) {
            const pin = document.querySelector<HTMLElement>('[data-testid="minimap-objective"]');
            const p = window.__SS__!.getEntity(1)?.transform;
            if (!pin || pin.hidden || pin.offsetParent === null || !p) return null;
            return { x: Number(pin.dataset.worldX), y: p.y, z: Number(pin.dataset.worldZ) };
          }
          const lab = window.__SCENE__ as unknown as
            | {
                game?: {
                  world: {
                    missions?: {
                      def: { id: string; anchors: Record<string, { x: number; z: number; y?: number }> };
                      state: { marker: string | null };
                    };
                  };
                };
              }
            | undefined;
          const m = lab?.game?.world.missions,
            key = m?.state.marker;
          if (!m || !key) return null;
          const a = m.def.anchors[config[m.def.id]?.markerAliases[key] ?? key];
          return a ? { x: a.x, y: a.y ?? 0, z: a.z } : null;
        },
        { strict: visibleOnly, config: browserLevelConfig },
      );
    const drawnRing = async (): Promise<number[] | null> =>
      page.evaluate(() => {
        const m = (window.__SS__!.getState().render as { missionMarker?: { visible: boolean; position: number[] } | null }).missionMarker;
        return m?.visible ? m.position.map(v => +v.toFixed(2)) : null;
      });
    let lastRingRead = 0;
    let ring: { x: number; y: number; z: number } | null = null,
      ringKey = '';
    const searchedL5Places = new Set<string>();
    // D2: HUD 'Look for anyone still alive · N m' samples (player position + shown distance); a human closes in on the spot where the number is smallest.
    let hudSamples: { x: number; z: number; d: number }[] = [];
    let l5SearchStop: { key: string; x: number; z: number } | null = null,
      l5SearchArrived = 0,
      l5SearchFound = 0;

    const startLevel = async (e: Eyes) => {
      await press([]);
      await releaseAim();
      shotAt.clear();
      ignored.clear();
      reportedUnhittable.clear();
      trail.length = 0;
      lastErr = null;
      steering = false;
      vehicleRecovery = new VehicleRecovery();
      vehicleRouteRecovery = new VehicleRouteRecovery();
      searchedL5Places.clear();
      hudSamples = [];
      l5SearchStop = null;
      l5SearchArrived = 0;
      l5SearchFound = 0;
      cureConsole = null;
      lastE = lastClick = 0;
      escortClearance = new EscortClearance();
      if (process.env.PLAYTEST_GOD === '1') {
        await page.evaluate(() => window.__SS__!.cheats.god(true));
        log({ fixture: 'god-mode', level: e.level });
      }
      run = {
        checkpoint: o.checkpoint,
        level: e.level!,
        entry: o.entry,
        heroine: o.heroine,
        finished: false,
        skipped: [],
        wallSeconds: 0,
        simSeconds: 0,
        maxNoProgressSeconds: 0,
        deaths: 0,
        assists: 0,
        attacks: {},
        weaponsStart: e.player?.weapons ?? [],
        weaponsEnd: [],
        renderErrors: 0,
        steps: [],
      };
      await page.evaluate(
        ({ audit, companionTrace, config }) => {
          const observation = window as unknown as {
            __playtestAttacks: Record<string, number>;
            __playtestCompleted?: unknown[];
            __playtestDamage: unknown[];
          };
          observation.__playtestAttacks = {};
          observation.__playtestCompleted ??= [];
          const game = (window.__SCENE__ as unknown as { game: Game }).game,
            world = game.world;
          const mission = world.missions!;
          if (config[world.scenario ?? '']?.traceCompanion && companionTrace) {
            const trace = window as unknown as { __playtestCompanionTrace?: unknown[]; __playtestEscortEvents?: unknown[] };
            trace.__playtestCompanionTrace = [];
            trace.__playtestEscortEvents = [];
            for (const type of ['l5.found', 'l5.lost', 'civilian.grabbed', 'infected.attack', 'combat.hit', 'l7.follower-alarm'] as const)
              world.events.on(type, event => {
                const id = 'targetId' in event ? event.targetId : 'id' in event ? event.id : -1;
                if (typeof id === 'number' && world.entities.get(id)?.civilian?.survivor)
                  trace.__playtestEscortEvents!.push(structuredClone(event));
              });
            world.events.on('sim.tick', event => {
              if (event.type !== 'sim.tick' || world.tick % 30 !== 0) return;
              const player = world.entities.get(1),
                dog = [...world.entities.iterate()].find(actor => actor.companion);
              const root = dog && game.view.labProbes().npcs?.heroRoot(dog.id);
              if (player && dog)
                trace.__playtestCompanionTrace!.push({
                  tick: world.tick,
                  paused: game.clock.paused,
                  render: {
                    present: !!root,
                    visible: root?.visible,
                    parentVisible: root?.parent?.visible,
                    world: root?.matrixWorld.elements.slice(12, 15),
                  },
                  hud: document.querySelector('[data-testid=corgi-state]')?.textContent,
                  survivors: (mission.state.l5?.survivors ?? mission.state.l6?.survivors ?? []).map(row => ({
                    id: row.id,
                    status: row.status,
                    hp: world.entities.get(row.id)?.health.current,
                  })),
                  player: { x: player.transform.x, z: player.transform.z },
                  corgi: {
                    id: dog.id,
                    x: dog.transform.x,
                    z: dog.transform.z,
                    hidden: !!dog.hidden,
                    state: dog.companion!.state,
                    following: dog.companion!.following,
                    path: dog.companion!.path.slice(),
                    goal: dog.companion!.goal,
                    pathIndex: dog.companion!.pathIndex,
                    velocity: dog.companion!.velocity,
                    motion: dog.motion?.speed,
                  },
                  distance: Math.hypot(player.transform.x - dog.transform.x, player.transform.z - dog.transform.z),
                });
            });
          }
          world.events.on('level.completed', event => {
            if (event.type !== 'level.completed') return;
            observation.__playtestCompleted!.push({
              level: event.id,
              tick: world.tick,
              result: structuredClone(event.result),
              steps: mission.def.steps.map(s => ({ id: s.id, optional: !!s.optional, status: mission.state.steps[s.id].status })),
            });
          });
          const resolvedAudit = window as unknown as {
            __playtestResolved: { attackId: number; tick: number; queryIds: number[]; hitIds: number[]; damage: unknown[] }[];
          };
          resolvedAudit.__playtestResolved = [];
          const resolvedSeen = new Set<number>(),
            attackDamage = new Map<number, unknown[]>();
          world.events.on('combat.hit', event => {
            if (event.type === 'combat.hit' && event.sourceId === 1) {
              const rows = attackDamage.get(event.attackId) ?? [];
              rows.push(structuredClone(event));
              attackDamage.set(event.attackId, rows);
            }
          });
          world.events.on('sim.tick', () => {
            const combat = world.combat,
              source = world.entities.get(1);
            if (!combat || !source) return;
            for (const attack of Object.values(combat.runner.running)) {
              if (!attack || !attack.resolved || attack.def.category !== 'melee' || resolvedSeen.has(attack.id)) continue;
              resolvedSeen.add(attack.id);
              const queryIds = combat.query
                .melee(
                  source.id,
                  source.transform,
                  attack.aim,
                  attack.def.range,
                  attack.def.arc,
                  attack.def.maxTargets,
                  attack.inPlace,
                  attack.target,
                )
                .map(target => target.id);
              resolvedAudit.__playtestResolved.push({
                attackId: attack.id,
                tick: world.tick,
                queryIds,
                hitIds: [...attack.hit],
                damage: attackDamage.get(attack.id) ?? [],
              });
              if (resolvedAudit.__playtestResolved.length > 200) resolvedAudit.__playtestResolved.shift();
              attackDamage.delete(attack.id);
            }
          });
          world.events.on('combat.attack', event => {
            if (event.type === 'combat.attack' && event.sourceId === 1)
              observation.__playtestAttacks[event.actionId] = (observation.__playtestAttacks[event.actionId] ?? 0) + 1;
          });
          observation.__playtestDamage = [];
          if (config[world.scenario ?? '']?.combatAudit || audit || companionTrace) {
            world.events.on('combat.hit', event => {
              if (event.type === 'combat.hit' && (event.sourceId === 1 || event.targetId === 1))
                observation.__playtestDamage.push({
                  ...event,
                  source: world.entities.get(event.sourceId)?.archetype,
                  target: world.entities.get(event.targetId)?.archetype,
                  targetHp: world.entities.get(event.targetId)?.health.current,
                  shieldBrokenUntil: world.entities.get(event.targetId)?.combat?.shieldBrokenUntil,
                });
            });
            world.events.on('player.damaged', event => {
              if (event.type === 'player.damaged') observation.__playtestDamage.push(event);
            });
            world.events.on('vehicle.durability-hit', event => {
              if (event.type === 'vehicle.durability-hit') observation.__playtestDamage.push(event);
            });
          }
        },
        {
          audit: process.env.PLAYTEST_COMBAT_AUDIT === '1',
          companionTrace: process.env.PLAYTEST_COMPANION_TRACE === '1',
          config: browserLevelConfig,
        },
      );
      runs.push(run);
      lastShot = -1e9;
      wallStart = Date.now();
      tickStart = e.tick;
      zoomed = false;
      assistMode = false;
      stuckLogged = new Set();
      allyWatch.clear();
      enemyWatch.clear();
      fetchHint = null;
      escort = null;
      lastProgress = { key: '', tick: e.tick, wall: Date.now(), best: Infinity };
      visibleProgress = new PlaytestProgress();
      lastObservation = 0;
      marketWaypoint = 0;
      marketWalkLogged = false;
      marketLastPosition = null;
      log({
        levelStart: e.level,
        tick: e.tick,
        ...levelScript(e.level).startFields?.(l5Order),
        weapons: run.weaponsStart,
        owned: await page.evaluate(() => window.__SS__!.campaign.state()?.ownedActions ?? []),
      });
      await levelScript(e.level).levelStart?.(page, o.out);
    };
    const finishLevel = async (e: Eyes) => {
      if (!run) return;
      run.finished = true;
      run.wallSeconds = Math.round((Date.now() - wallStart) / 1000);
      run.simSeconds = Math.round((e.tick - tickStart) / 60);
      const deaths = await page.evaluate(level => {
        // Auto-transition may already have replaced the mission by this poll.
        // Its completion event retains deaths missed between physical samples.
        const completed = (
          window as unknown as { __playtestCompleted?: { level: string; result: { deaths: number } }[] }
        ).__playtestCompleted
          ?.filter(row => row.level === level)
          .at(-1);
        if (completed) return completed.result.deaths;
        const m = window.__SS__!.missions.state();
        return m?.id === level ? m.stats.deaths : null;
      }, run.level);
      if (deaths !== null) run.deaths = deaths;
      run.attacks = await page.evaluate(() => ({
        ...(window as unknown as { __playtestAttacks: Record<string, number> }).__playtestAttacks,
      }));
      run.weaponsEnd = e.player?.weapons ?? [];
      prevWeapons = run.weaponsEnd;
      await levelScript(e.level).levelFinish?.(page, log);
      log({ levelEnd: e.level, run });
      await capture(`${e.level}-result`);
      writeFileSync(join(o.out, `runs-${o.tag}.json`), JSON.stringify(runs, null, 2));
    };

    // --- combat and following ---
    const shotAt = new Map<number, { hp: number; ms: number; last: number }>(),
      ignored = new Map<number, number>(),
      reportedUnhittable = new Set<number>();
    let aimHeld: number | null = null,
      lastCrowdKick = 0,
      l6CrowdUntil = 0;
    let dodgePosition = { x: 0, z: 0, at: 0 },
      dodgeAttempt = 0,
      dodgeDetourUntil = 0,
      dodgeDetourKeys: string[] = [];
    const releaseAim = async () => {
      if (aimHeld !== null) {
        aimHeld = null;
        await page.mouse.up();
      }
    };
    const aimArmyGun = async (e: Eyes, target: Body, keys: string[]) => {
      await releaseAim();
      await press(keys);
      const blocked = await page.evaluate(
        p => !!document.elementFromPoint(p.x, p.y)?.closest('button, input, select, textarea, [role="button"], [role="dialog"]'),
        target.aim,
      );
      if (blocked) {
        await page.mouse.move(e.view.w / 2, e.view.h / 2);
        return;
      }
      // Keyboard K fires along the movement cone. Retreat cover needs the
      // carried gun selected and LMB aimed at the visible pursuer instead.
      if (e.player?.current !== 'weapon.army-mg') {
        await page.keyboard.press('Digit5');
        return;
      }
      await page.mouse.move(target.aim.x, target.aim.y);
      await page.mouse.down();
      aimHeld = target.id;
    };

    const fight = async (e: Eyes): Promise<boolean> => {
      if (o.routeOnly) return false;
      // Carried guns cannot fire from a vehicle; keep following the driving objective.
      if ((e.driving || e.player?.riding) && !canShootVehicleObjective(e.level, e.objective ?? '')) return false;
      const levelFight = await levelScript(e.level).fightHold?.(e, { page, releaseAim, press, keysDown, wasdToward, aimArmyGun });
      if (levelFight !== undefined) return levelFight;
      const unarmed = !e.player?.current || /fists|kick|unarmed/.test(e.player.current);
      // While the objective is not progressing, only fight what is close: walking on matters more than ranged shots.
      const lostTime = (Date.now() - lastProgress.wall) / 1000 > 30;
      const reach =
        levelScript(e.level).combatReach?.(e, ranged.test(e.player?.current ?? '')) ??
        (lostTime ? 3 : ranged.test(e.player?.current ?? '') ? 14 : unarmed ? 1.6 : 4.5);
      // Threats to the group within 16 m count too (keep the group alive).
      const ok = (b: Body) => (ignored.get(b.id) ?? 0) < Date.now();
      const nearby = campaignThreat(e.level, e.step, e.enemies.filter(ok), reach);
      const allyThreat = e.enemies.find(
        b =>
          b.d < (levelScript(e.level).allyThreatReach ?? 16) &&
          ok(b) &&
          e.allies.some(
            a =>
              canCoverVisibleAllies(
                e.level,
                e.step,
                unarmed,
                { drawn: a.drawn, hp: a.hp, corpse: a.corpse, underAttack: b.attacking },
                e.objective,
              ) && Math.hypot(a.x - b.x, a.z - b.z) < 2.5,
          ),
      );
      const threat = levelScript(e.level).visibleGroupThreat?.(e, ok) ?? prioritizeAllyThreat(unarmed, nearby, allyThreat);
      if (!threat) {
        if (keysDown.has('Space') || keysDown.has('KeyJ') || keysDown.has('KeyK')) await press([]);
        await releaseAim();
        return false;
      }
      // Time spent on a target without hurting it accumulates across target switches.
      const now = Date.now(),
        seen = shotAt.get(threat.id) ?? { hp: threat.hp, ms: 0, last: now };
      // Checkpoint retries restore HP on the same actor ID; that begins a new
      // damage observation rather than inheriting the previous attempt's minimum.
      if (threat.hp !== seen.hp) {
        seen.hp = threat.hp;
        seen.ms = 0;
      } else seen.ms += Math.min(500, now - seen.last);
      seen.last = now;
      shotAt.set(threat.id, seen);
      if (seen.ms > 8000 && levelScript(e.level).mandatoryBoss?.(e) && threat.max >= 1000) {
        // Walking toward this objective marker means walking into the boss.
        // Keep the visible target, make space and retry the ordinary aim input.
        log({ mandatoryBossRetarget: threat.id, hp: threat.hp, tick: e.tick });
        seen.ms = 0;
        await releaseAim();
      }
      if (seen.ms > 8000 && threat.arenaBoss) {
        // An L8 arena boss is the objective; it cannot be walked past. On its rock shelf the gorilla takes no floor fire for a few seconds
        // (gb-low-a: the driver then ignored it for 20 s, and the unchanged HP re-flagged it at once, so it never fired again: HP 841
        // from 27 s to 200 s, 5 deaths). Keep it as the target with a fresh observation window.
        log({ arenaBossNoDamage: threat.id, hp: threat.hp, tick: e.tick });
        seen.ms = 0;
      }
      if (seen.ms > 8000) {
        // A target that takes no damage for 8 s is unreachable (behind a fence) or ignores hits: note it, walk on.
        const diagnostic = await page.evaluate(id => {
          const a = window.__SS__!,
            g = (window.__SCENE__ as unknown as { game: import('../../src/Game').Game }).game;
          const render = a.getState().render as unknown as { healthBars?: { bars: { id: number }[] } };
          return {
            entity: a.getEntity(id),
            bar: render.healthBars?.bars.some(b => b.id === id),
            input: g.world.inputFrame,
            control: g.world.controls.snapshot(),
            pick: g.input.picker.last,
          };
        }, threat.id);
        // A pointer cancellation releases the game's hold while Playwright still
        // remembers its mouse-down. Restore a real edge before judging damage.
        if (aimHeld !== null && !diagnostic.input.left.held && !diagnostic.input.right.held && !diagnostic.input.mouseAttack) {
          await releaseAim();
          await page.mouse.move(threat.aim.x, threat.aim.y);
          await page.mouse.down();
          aimHeld = threat.id;
          seen.ms = 0;
          log({ physicalAimRearmed: threat.id, tick: e.tick, diagnostic });
          return true;
        }
        // A fresh window after the 20 s: with unchanged HP the accumulated time re-flagged the target on sight, ignoring it for good.
        ignored.set(threat.id, Date.now() + 20_000);
        seen.ms = 0;
        log({ unhittable: threat.id, d: threat.d, state: threat.state, hp: threat.hp, diagnostic });
        await releaseAim();
        const resolvedRows = await page.evaluate(
          () => (window as unknown as { __playtestResolved?: ResolvedAttackEvidence[] }).__playtestResolved ?? [],
        );
        const resolvedEvidence = qualifyingUnhittableAttacks(resolvedRows, threat.id, e.tick);
        log({
          unchangedHpDiagnostic: threat.id,
          resolvedEvidence,
          reason: 'Observation time alone is not evidence of a qualifying attack',
        });
        if (!reportedUnhittable.has(threat.id) && resolvedEvidence.length >= 8) {
          reportedUnhittable.add(threat.id);
          await issue(
            'P2',
            'enemy-unhittable',
            `Infected #${threat.id} unchanged after 8 resolved melee queries qualified it; attack IDs ${resolvedEvidence.map(row => row.attackId).join(',')}; query/hit/damage evidence in unchangedHpDiagnostic`,
          );
        }
        return false;
      }
      if (levelScript(e.level).fightTravel) {
        const state = { aimHeld, lastCrowdKick };
        const handled = await levelScript(e.level).fightTravel!(e, threat, now, {
          page,
          state,
          ranged,
          releaseAim,
          press,
          wasdToward,
          l10TravelEscapeKeys,
          log,
        });
        ({ aimHeld, lastCrowdKick } = state);
        if (handled) return true;
      }
      if (threat.d > reach) {
        // walk toward the ally's attacker
        if (Date.now() - lastClick > 700) {
          const s = safe(threat.screen.x, threat.screen.y, e);
          await walkTowardScreenPoint(s.x, s.y);
          lastClick = Date.now();
        }
        return true;
      }
      if (levelScript(e.level).fightCrowd) {
        const state = { crowdUntil: l6CrowdUntil, lastCrowdKick };
        const handled = await levelScript(e.level).fightCrowd!(e, threat, now, { page, state, releaseAim, press, awayKeys, hold, log });
        ({ crowdUntil: l6CrowdUntil, lastCrowdKick } = state);
        if (handled) return true;
      }
      if (ranged.test(e.player?.current ?? '')) {
        const l10Travel = levelScript(e.level).coveringTravel?.(e) ?? false;
        if (l10Travel && e.player && ring && Math.hypot(ring.x - e.player.x, ring.z - e.player.z) > 1.2) {
          if (Math.hypot(e.player.x - navPos.x, e.player.z - navPos.z) > 0.6) navPos = { x: e.player.x, z: e.player.z, wall: now };
          // A nearby crowd must not monopolize this loop and starve ordinary
          // WASD route recovery. Reuse that recovery when covering fire stalls.
          if (now - navPos.wall > 3000) {
            await releaseAim();
            return false;
          }
        }
        if (levelScript(e.level).dodgeFinale) {
          const state = { dodgePosition, dodgeDetourUntil, dodgeDetourKeys, dodgeAttempt, aimHeld, lastCrowdKick };
          const handled = await levelScript(e.level).dodgeFinale!(e, threat, now, { page, cureConsole, state, press, log });
          ({ dodgePosition, dodgeDetourUntil, dodgeDetourKeys, dodgeAttempt, aimHeld, lastCrowdKick } = state);
          if (handled) return true;
        }
        // Keep covering pursuers while following a checkpoint or heard L5 cue,
        // rather than planting until every recovering street infected is clear.
        let retreatKeys: string[] = [];
        const coverGoal = levelScript(e.level).coverTarget?.(e) ?? ring;
        const coverDistance = levelScript(e.level).coverDistance?.(e);
        if (
          coverDistance !== undefined &&
          e.player &&
          coverGoal &&
          Math.hypot(coverGoal.x - e.player.x, coverGoal.z - e.player.z) > coverDistance
        ) {
          const points = await page.evaluate(
            ({ p, goal }) => {
              const a = window.__SS__!,
                w = (window.__SCENE__ as unknown as { game: Game }).game.world;
              const out = { ...goal },
                radius = w.entities.get(1)!.combat?.radius ?? 0.3;
              window.__SS__!.steering.route(
                w.infected!.nav.forPlayer(radius),
                p,
                goal,
                { path: [], goal: -1, pathIndex: 0 },
                radius,
                out,
                Infinity,
                true,
              );
              // Project a nearby point along the route: a far point behind the
              // camera can reverse its apparent screen bearing.
              const scale = Math.min(1, 3 / (Math.hypot(out.x - p.x, out.z - p.z) || 1));
              return [
                a.input.project(p, 'player'),
                a.input.project({ x: p.x + (out.x - p.x) * scale, z: p.z + (out.z - p.z) * scale }, 'player'),
              ];
            },
            { p: e.player, goal: coverGoal },
          );
          retreatKeys = markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, (stairFrame++ % 12) / 12);
          if (now - lastCrowdKick > 1500) {
            lastCrowdKick = now;
            log({ movingCover: e.tick, level: e.level, keys: retreatKeys, input: 'physical WASD + mouse; read-only route steering' });
          }
        }
        // Held LMB aims at the current cursor; no target command or approach is created.
        // A visible loss alarm points toward the threatened residents. Move
        // toward it while firing, so the shelter fight stays within view.
        const alarmKeys = levelScript(e.level).alarmKeys?.(e, wasdToward) ?? [];
        const sidestepState = { keys: retreatKeys, lastCrowdKick };
        await levelScript(e.level).sidestep?.(e, now, { page, state: sidestepState, log });
        ({ keys: retreatKeys, lastCrowdKick } = sidestepState);
        // L5 (D2): a runner biting every second is not walked away from; a player stops and shoots a contact within 3 m, then walks on.
        if (retreatKeys.length && levelScript(e.level).holdAgainstContact?.(e)) retreatKeys = [];
        await press(retreatKeys.length ? retreatKeys : alarmKeys);
        await page.mouse.move(threat.aim.x, threat.aim.y);
        if (aimHeld === null) {
          await page.mouse.down();
        }
        aimHeld = threat.id;
        return true;
      }
      if (levelScript(e.level).fightEscape) {
        const state = { navPos, aimHeld, lastCrowdKick };
        const result = await levelScript(e.level).fightEscape!(e, {
          page,
          threat,
          ring,
          now,
          navUntil,
          state,
          releaseAim,
          goalScreen,
          wasdToward,
          press,
          log,
        });
        ({ navPos, aimHeld, lastCrowdKick } = state);
        if (result !== undefined) return result;
      }
      // Approach was handled with WASD above; held LMB now attacks toward the visible infected.
      // On an unarmed rack it uses the fist chain even when the selected action is the kick. Space instead keeps
      // kicking along the facing cone, which left the fists campaign repeating L5 with no damage for eight seconds.
      if (
        keepMovingWithFists(
          e.level,
          e.step,
          !!e.player?.weapons.every(id => /fists|kick/.test(id)),
          e.enemies.filter(b => b.d < 3).length,
          (e.player?.hp ?? 1) / (e.player?.max ?? 1),
          threat.d,
        )
      ) {
        // Punch against one or two contacts; kick through a crowd while walking toward the visible ring.
        // Waiting for a fetched survivor keeps the courier beside that visible body.
        const contacts = e.enemies.filter(b => b.d < 3).length;
        const escortId = escort?.id,
          escortNear = escortId === undefined || e.allies.some(b => b.id === escortId && b.drawn && b.d <= 4);
        const walkingAttack = fistsRetreatAttack(contacts);
        const goal = escortNear && (e.step === 'retreat' || e.step === 'exit') ? await goalScreen(e) : null;
        const approach =
          goal && e.player && ring && Math.hypot(ring.x - e.player.x, ring.z - e.player.z) > 1.5 ? wasdToward(e, goal.x, goal.y) : [];
        await releaseAim();
        if (approach.length) {
          const feet = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), { x: threat.x, z: threat.z });
          await page.mouse.move(feet.x, feet.y);
          await press([...approach, walkingAttack]);
          if (now - lastCrowdKick > 750) {
            lastCrowdKick = now;
            log({ fistsRetreat: e.tick, keys: approach, attack: walkingAttack, enemy: threat.id });
          }
          return true;
        }
        // At a waiting ring, use the same punch/kick choice and leave room for E.
        if (now - lastCrowdKick > 750) {
          const feet = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), { x: threat.x, z: threat.z });
          await page.mouse.move(feet.x, feet.y);
          await press([walkingAttack]);
          await hold(400);
          await press([]);
          lastCrowdKick = now;
          log({ fistsAtRing: e.tick, attack: walkingAttack, enemies: contacts });
        }
        await press([]);
        return false;
      }
      if (!ranged.test(e.player?.current ?? '') && e.player && e.player.hp < e.player.max * 0.3 && threat.d < 2) {
        // A keyboard attack uses aim assist; mouse attacks aim through the ground ray.
        await releaseAim();
        await page.mouse.move(threat.screen.x, threat.screen.y);
        await press(['Space', ...awayKeys(e, threat)]);
        return true;
      }
      await press([]);
      await page.mouse.move(threat.aim.x, threat.aim.y);
      if (aimHeld === null) {
        await page.mouse.down();
      }
      aimHeld = threat.id;
      return true;
    };
    const l10TravelEscapeKeys = async (e: Eyes, threat: Body, destination = ring): Promise<string[]> =>
      (await levelScript(e.level).travelEscapeKeys?.(e, threat, destination, {
        page,
        awayKeys,
        nextPhase: () => (stairFrame++ % 12) / 12,
      })) ?? awayKeys(e, threat);
    const awayKeys = (e: Eyes, b: Body): string[] => {
      const dx = e.view.w / 2 - b.screen.x,
        dy = e.view.h / 2 - b.screen.y,
        out: string[] = [];
      if (Math.abs(dx) > 20) out.push(dx > 0 ? 'KeyD' : 'KeyA');
      if (Math.abs(dy) > 20) out.push(dy > 0 ? 'KeyS' : 'KeyW');
      return out;
    };
    const wasdToward = (e: Eyes, sx: number, sy: number): string[] => {
      const dx = sx - e.view.w / 2,
        dy = sy - e.view.h / 2,
        len = Math.hypot(dx, dy) || 1,
        out: string[] = [];
      if (dx / len > 0.38) out.push('KeyD');
      if (dx / len < -0.38) out.push('KeyA');
      if (dy / len > 0.38) out.push('KeyS');
      if (dy / len < -0.38) out.push('KeyW');
      return out;
    };
    /** Where the player would aim for: the ring if on screen, else a point toward the edge arrow. */
    const goalScreen = async (e: Eyes): Promise<{ x: number; y: number } | null> => {
      const levelGoal = await levelScript(e.level).routeScreen?.(e, page);
      if (levelGoal) return levelGoal;
      if (!e.marker || !e.marker.visible) return null;
      if (!e.marker.offscreen) {
        // The DOM diamond floats 1.8 m above the anchor; click the ring on the ground under it.
        if (ring && e.player && Math.hypot(ring.x - e.player.x, ring.z - e.player.z) < 40)
          return page.evaluate(r => window.__SS__!.input.project(r, 'destination'), ring);
        return { x: e.marker.x, y: e.marker.y + 40 };
      }
      const cx = e.view.w / 2,
        cy = e.view.h / 2;
      return { x: cx + (e.marker.x - cx) * 0.7, y: cy + (e.marker.y - cy) * 0.7 };
    };
    /** Vehicle WASD is local (W throttle, A/D steer). Heading comes from the car's own motion; which of A/D turns which way is
     * learned from what the car does (a turn that makes the error grow flips the sign). */
    const drive = async (e: Eyes, goal: { x: number; z: number }) => {
      if (await levelScript(e.level).drive?.(e, goal, { vehicleRecovery, vehicleRouteRecovery, log, press })) return;
      const recovery = vehicleRecovery.keys(e.driving!, Date.now());
      if (recovery) {
        trail.length = 0;
        lastErr = null;
        if (!keysDown.has('KeyS')) log({ vehicleReverse: e.tick, keys: recovery, at: e.driving });
        await press(recovery);
        return;
      }
      const car = e.driving!;
      trail.push({ x: car.x, z: car.z, t: Date.now() });
      while (trail.length > 2 && Date.now() - trail[0].t > 1200) trail.shift();
      const a = trail[0],
        hx = car.x - a.x,
        hz = car.z - a.z,
        moving = Math.hypot(hx, hz) > 0.8;
      const gx = goal.x - car.x,
        gz = goal.z - car.z;
      if (!moving) {
        await press(['KeyW']);
        return;
      }
      const err = Math.atan2(hx * gz - hz * gx, hx * gx + hz * gz);
      if (
        lastErr !== null &&
        Math.abs(err) > Math.abs(lastErr) + 0.05 &&
        Math.abs(err) > 0.3 &&
        Date.now() - steerFlip > 1500 &&
        steering
      ) {
        steerSign = -steerSign;
        steerFlip = Date.now();
        log({ steerSign, err: +err.toFixed(2) });
      }
      lastErr = err;
      const keys = ['KeyW'];
      steering = Math.abs(err) > 0.12;
      if (steering) keys.push(err > 0 === steerSign > 0 ? 'KeyD' : 'KeyA');
      await press(keys);
    };
    const trail: { x: number; z: number; t: number }[] = [];
    let steerSign = 1,
      steerFlip = 0,
      lastErr: number | null = null,
      steering = false;
    let vehicleRecovery = new VehicleRecovery(),
      vehicleRouteRecovery = new VehicleRouteRecovery();
    const l9Path = o.levels.map(level => levelScript(level).routePath?.(o)).find(path => path !== undefined);
    let l9Waypoint = 1,
      l9RouteLogged = false,
      l9BridgeRouteLogged = false;

    const watchAllies = async (e: Eyes) => {
      for (const a of e.allies) {
        const w = allyWatch.get(a.id) ?? { still: 0, hits: 0, backwards: 0, lastHp: a.hp, reported: new Set<string>() };
        allyWatch.set(a.id, w);
        const hit = a.hp < w.lastHp;
        w.lastHp = a.hp;
        const attacker = e.enemies.some(b => Math.hypot(b.x - a.x, b.z - a.z) < 1.6);
        w.still = attacker && !a.moving && !a.attacking ? w.still + 1 : 0;
        w.hits = w.still ? w.hits + (hit ? 1 : 0) : 0;
        // Only when it is really being hurt: the PO saw survivors hold still while zombies chew on them.
        if (w.still > 25 && w.hits >= 2 && !w.reported.has('still')) {
          w.reported.add('still');
          await issue(
            'P1',
            'ally-passive',
            `Ally ${a.kind}#${a.id} (${a.state}) stands still with an infected attacking it for ~4 s${hit ? ', losing health' : ''} (hp ${a.hp}/${a.max})`,
          );
        }
        if (a.corpse && a.hp >= a.max && !w.reported.has('dead-full')) {
          w.reported.add('dead-full');
          await issue('P2', 'ally-dead-full-health', `Ally ${a.kind}#${a.id} lies as a corpse but reports full health ${a.hp}/${a.max}`);
        }
        if (a.speed > 0.8) {
          const fx = Math.cos(a.yaw),
            fz = Math.sin(a.yaw),
            fx2 = Math.sin(a.yaw),
            fz2 = Math.cos(a.yaw),
            v = Math.hypot(a.vx, a.vz) || 1;
          // Yaw convention differs by system; count only when both conventions say backwards.
          const back = (fx * a.vx + fz * a.vz) / v < -0.7 && (fx2 * a.vx + fz2 * a.vz) / v < -0.7;
          w.backwards = back ? w.backwards + 1 : Math.max(0, w.backwards - 1);
          if (w.backwards > 20 && !w.reported.has('backwards')) {
            w.reported.add('backwards');
            await issue(
              'P1',
              'ally-backwards',
              `Ally ${a.kind}#${a.id} (${a.state}) moves opposite to its facing for ~3 s (speed ${a.speed.toFixed(1)} m/s)`,
            );
          }
        }
      }
      for (const b of e.enemies) {
        if (b.d > 10) continue;
        const w = enemyWatch.get(b.id) ?? { still: 0, reported: false };
        enemyWatch.set(b.id, w);
        w.still = !b.moving && !b.attacking && (b.state === 'chase' || b.state === 'attack') && b.d > 1.8 ? w.still + 1 : 0;
        if (w.still > 30 && !w.reported) {
          w.reported = true;
          await issue('P2', 'enemy-frozen', `Infected #${b.id} in state ${b.state} ${b.d.toFixed(1)} m away has not moved for ~5 s`);
        }
      }
    };

    // --- main loop ---
    let lastLevel: string | null = null,
      levelIndex = 0,
      lastPhase = '',
      idleScreens = 0,
      bootWall = Date.now(),
      lastSeenWall = Date.now();
    let manual = false,
      latestShot = 0,
      creditsVisibleAt = 0;
    const endingShots = new Set<string>();
    for (;;) {
      if (pageCrashed) throw new Error(`Playtest browser renderer crashed during ${run?.level ?? 'startup'}; session cannot continue`);
      if (pageClosed || page.isClosed())
        throw new Error(`Playtest browser page closed unexpectedly during ${run?.level ?? 'startup'}; session cannot continue`);
      let e: Eyes;
      try {
        e = await see();
        lastSeenWall = Date.now();
      } catch (error) {
        if (pageClosed || page.isClosed())
          throw new Error(`Playtest browser page closed unexpectedly during ${run?.level ?? 'startup'}: ${String(error)}`);
        if (pageCrashed || String(error).includes('Playtest observation timed out')) throw error;
        if (Date.now() - lastSeenWall > 15_000)
          throw new Error(`Playtest could not observe ${run?.level ?? 'startup'} for 15 s: ${String(error)}`);
        log({ seeError: String(error) });
        await hold(500);
        if (Date.now() - bootWall > 600_000 && !run) break;
        continue;
      }
      if (visibleOnly) {
        writeFileSync(join(o.out, 'latest.json'), JSON.stringify(e));
        if (Date.now() - latestShot > (manual ? 2000 : 10000)) {
          await page.screenshot({ path: join(o.out, 'latest.jpg'), type: 'jpeg', quality: 72 });
          latestShot = Date.now();
        }
        const state = { creditsVisibleAt };
        await levelScript(e.level).captureEnding?.(e, { page, state, endingShots, log, capture });
        creditsVisibleAt = state.creditsVisibleAt;
      }
      const control = process.env.PLAYTEST_CONTROL_FILE ?? join(o.out, 'control.json');
      if (control && existsSync(control)) {
        let command: {
          manual?: boolean;
          key?: string;
          keys?: string[];
          click?: [number, number];
          ms?: number;
          button?: string;
          capture?: string;
          resume?: boolean;
          combat?: boolean;
          pauseAfter?: boolean;
          skipObjective?: string;
        };
        try {
          command = JSON.parse(readFileSync(control, 'utf8'));
        } catch {
          await hold(50);
          continue;
        }
        unlinkSync(control);
        await page.bringToFront();
        await press([]);
        await releaseAim();
        if (command.manual !== undefined) manual = command.manual;
        if (command.skipObjective) {
          if (o.noSkip || !run || e.phase !== 'playing' || e.step !== command.skipObjective)
            throw new Error('Explicit continuation skip requires a matching playing objective and noSkip=false');
          await issue(
            'P0',
            'permitted-debug-continuation',
            `FAIL: explicitly permitted continuation of ${e.step} after the recorded real-input attempts; not a gameplay completion`,
          );
          run.skipped.push(e.step);
          run.assists++;
          assist('skip-step', { step: e.step, reason: 'user-permitted continuation after recorded failure' });
          await page.evaluate(id => window.__SS__!.cheats.completeObjective(id), e.step);
        }
        if (command.resume && (await page.getByTestId('resume-game').isVisible())) {
          await page.getByTestId('resume-game').click();
          // Re-establish a physical gameplay pointer after the menu click.
          await page.mouse.click(e.view.w / 2, e.view.h / 2);
        }
        if (command.key) await page.keyboard.press(command.key);
        if (command.button) await page.getByTestId(command.button).click();
        if (command.click) await walkTowardScreenPoint(...command.click);
        if (command.keys) {
          const until = Date.now() + Math.min(10000, command.ms ?? 1000);
          do {
            const view = command.combat ? await see() : null;
            const target = view?.enemies.find(b => b.drawn && b.d < (ranged.test(view.player?.current ?? '') ? 14 : 3.5));
            if (target) {
              const feet = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), { x: target.x, z: target.z });
              await page.mouse.move(feet.x, feet.y);
            }
            await press([...command.keys, ...(target ? ['Space'] : [])]);
            await hold(Math.min(150, Math.max(1, until - Date.now())));
          } while (Date.now() < until);
          await press([]);
        }
        if (command.capture) await capture(command.capture);
        if (command.pauseAfter && !(await page.getByTestId('resume-game').isVisible())) await page.keyboard.press('Escape');
        log({ manualInput: command, level: e.level, tick: e.tick });
        continue;
      }
      if (manual && run && o.sampleSeconds !== undefined && Date.now() - wallStart >= o.sampleSeconds * 1000) manual = false;
      if (manual) {
        await press([]);
        await hold(200);
        continue;
      }
      if (run && shouldResumePause(e.menu, e.loading)) {
        await press([]);
        await releaseAim();
        await page.getByTestId('resume-game').click({ timeout: 5000 });
        log({ resumedVisiblePause: true, level: e.level, tick: e.tick });
        await hold(150);
        continue;
      }
      // Hitches: long frames during play only.
      const frames = await observeWithin(
        page.evaluate(n => (window as unknown as { __playtestFrames: LongFrame[] }).__playtestFrames.slice(n), frameCursor),
      );
      frameCursor += frames.length;
      // PLAYTEST_FORCE_DEATH_SECONDS=N: one death N sim seconds into the run, so the game's own retry (in-place restore, reused ids) is covered.
      const forceDeath = Number(process.env.PLAYTEST_FORCE_DEATH_SECONDS ?? 0);
      if (forceDeath > 0 && run && !forcedDeath && e.phase === 'playing' && (e.tick - tickStart) / 60 >= forceDeath) {
        forcedDeath = true;
        await page.evaluate(() => {
          const a = window.__SS__!;
          a.cheats.god(false);
          a.survivor.damage(100_000);
        });
        log({ forcedDeath: { tick: e.tick, level: e.level, checkpoint: e.checkpoint } });
      }
      // l4-weapon-litter: a view that throws every frame is logged once and the frame tail silently stops (P1, any increase).
      const failed = await observeWithin(
        page.evaluate(() => {
          const v = (window.__SCENE__ as unknown as { game?: Game } | undefined)?.game?.view;
          if (v) return { count: v.renderErrors, last: v.lastRenderError };
          const p = window.__SS__?.perf();
          return p ? { count: p.renderErrors, last: p.lastRenderError } : null;
        }),
      );
      if (failed && failed.count > renderErrorsSeen) {
        if (run) run.renderErrors = (run.renderErrors ?? 0) + failed.count - renderErrorsSeen;
        log({ renderErrors: failed, tick: e.tick, level: e.level });
        if (!renderErrorsSeen)
          await issue(
            'P1',
            'render-error',
            `Render update threw on ${failed.count} frame(s); the rest of the frame update is skipped while it repeats (last: ${failed.last.slice(0, 240)})`,
          );
        renderErrorsSeen = failed.count;
      }
      for (const frame of frames) {
        log({ frame });
        if (frame.playMs > 200 && frame.level && o.levels.includes(frame.level)) {
          log({ hitch: frame.playMs, rawFrameMs: frame.ms, tick: frame.tick, level: frame.level, x: frame.x, z: frame.z });
          if (frame.playMs > 500)
            await issue(
              frame.playMs > 2000 ? 'P1' : 'P2',
              'hitch',
              `Frame of ${Math.round(frame.playMs)} ms at tick ${frame.tick}`,
              false,
              frame,
            );
        }
      }
      if (run && !e.ending && o.sampleSeconds !== undefined && Date.now() - wallStart >= o.sampleSeconds * 1000) {
        await press([]);
        await releaseAim();
        run.wallSeconds = Math.round((Date.now() - wallStart) / 1000);
        run.simSeconds = Math.round((e.tick - tickStart) / 60);
        run.weaponsEnd = e.player?.weapons ?? [];
        run.attacks = await page.evaluate(() => ({
          ...(window as unknown as { __playtestAttacks: Record<string, number> }).__playtestAttacks,
        }));
        if (o.saveOnYield) await levelScript(e.level).saveYield!(page, o.quality, log);
        yielded = true;
        log({ checkpointYield: e.checkpoint, level: e.level, tick: e.tick, finished: run.finished });
        const file = await capture(`${e.level}-checkpoint-yield`);
        if (process.env.PLAYTEST_ACCEPTANCE_CAPTURES === '1')
          log({
            acceptancePhoto: {
              file,
              level: e.level,
              step: e.step,
              tick: e.tick,
              quality: o.quality,
              zoom: o.zoom,
              ...(await photoPresentation()),
              sampleEnd: true,
            },
          });
        break;
      }

      // The title screen loads L1 speculatively behind the menu: ignore levels outside the range until the first one starts.
      if (!run && e.level && !o.levels.includes(e.level)) {
        if (Date.now() - bootWall > 600_000) break;
        await hold(300);
        continue;
      }
      if (e.level && e.level !== lastLevel && e.phase && e.phase !== 'result') {
        if (lastLevel && run && !run.finished) {
          log({ handoverWithoutResult: lastLevel });
          await finishLevel({ ...e, level: lastLevel });
        }
        if (lastLevel && o.stopAfterLevel) {
          await press([]);
          if (e.loading || e.phase === 'briefing') {
            if (!e.loading && e.panel.button)
              await page
                .getByTestId('mission-button')
                .click({ timeout: 5000 })
                .catch(() => undefined);
            await hold(100);
            continue;
          }
          await waitLevelHandover(page);
          await levelScript(e.level).captureHandoverFrom?.(lastLevel, page, capture);
          log({ handover: lastLevel, to: e.level, firstPlayableTick: e.tick, objective: e.objective });
          break;
        }
        lastLevel = e.level;
        levelIndex = o.levels.indexOf(e.level);
        if (levelIndex < 0) {
          log({ beyondRange: e.level });
          break;
        }
        await startLevel(e);
      }
      if (!run) {
        if (Date.now() - bootWall > 600_000) {
          await issue('P0', 'boot', 'No level started within 10 minutes of the menu click');
          break;
        }
        await hold(400);
        continue;
      }
      if (e.phase !== lastPhase) {
        log({ phase: e.phase, level: e.level, tick: e.tick, panel: e.panel });
        lastPhase = e.phase ?? '';
        idleScreens = 0;
      }

      const campaignEnd = await levelScript(e.level).finishCampaign?.(e, { page, run, press, releaseAim, hold, finishLevel, log });
      if (campaignEnd === 'waiting') {
        idleScreens = 0;
        continue;
      }
      if (campaignEnd === 'done') break;

      if (e.phase === 'briefing' || e.phase === 'retry' || e.phase === 'progression') {
        if (levelScript(e.level).endingScreen?.(e)) {
          idleScreens = 0;
          await press([]);
          await releaseAim();
          await hold(200);
          continue;
        }
        if (e.phase === 'retry' && lastDeathTick !== e.tick) {
          lastDeathTick = e.tick;
          run.deaths++;
          await issue('P3', 'retry', `Mission failed screen: ${e.panel.heading}`);
        }
        await press([]);
        await releaseAim();
        if (e.panel.button && !e.loading) {
          await page
            .getByTestId('mission-button')
            .click({ timeout: 5000 })
            .catch(() => undefined);
        }
        idleScreens++;
        if (idleScreens === 300) {
          await issue('P0', 'stuck-screen', `Stuck on the ${e.phase} screen for ~60 s (button ${e.panel.button})`);
          break;
        }
        await hold(200);
        continue;
      }
      if (e.phase === 'result') {
        await press([]);
        await releaseAim();
        if (!run.finished) await finishLevel(e);
        const last = levelIndex === o.levels.length - 1;
        if (last && o.levels.length > 0) {
          log({ done: e.level });
          if (!o.stopAfterLevel) break;
        }
        if (e.panel.button && !e.loading)
          await page
            .getByTestId('mission-button')
            .click({ timeout: 5000 })
            .catch(() => undefined);
        idleScreens++;
        if (idleScreens === 600) {
          await issue('P0', 'stuck-result', `Result screen did not hand over within ~2 min (button ${e.panel.button})`);
          break;
        }
        if (o.stopAfterLevel && idleScreens > 20 && !e.panel.button) {
          /* waiting for next level */
        }
        await hold(200);
        continue;
      }
      if (e.phase !== 'playing') {
        await press([]);
        await releaseAim();
        await hold(200);
        idleScreens++;
        if (idleScreens === 900) {
          await issue('P0', 'long-cinematic', `Phase ${e.phase} lasted ~3 min`);
          break;
        }
        continue;
      }

      // Direct-entry levels can report playing while their loading card still
      // owns input. Wait for it before sending the first wheel or movement input.
      if (e.loading) {
        await press([]);
        await releaseAim();
        await hold(200);
        continue;
      }

      // Playing.
      if (o.immortal) await page.evaluate(() => window.__SS__!.cheats.god(true));
      // Opt-in 1 Hz route trace (r9-l10pace): position plus on-screen living infected, for empty-stretch timing.
      if (process.env.PLAYTEST_ROUTE_TRACE === '1' && e.player && e.tick - lastTrace >= 60) {
        lastTrace = e.tick;
        log({
          routeTrace: {
            level: e.level,
            step: e.step,
            tick: e.tick,
            x: +e.player.x.toFixed(1),
            z: +e.player.z.toFixed(1),
            hp: Math.round(e.player.hp),
            enemies: e.enemies.length,
            nearest: e.enemies[0] ? +e.enemies[0].d.toFixed(1) : null,
          },
        });
      }
      if (e.tick - lastShot > Number(process.env.PLAYTEST_SHOT_SECONDS ?? 45) * 60) {
        lastShot = e.tick;
        await capture(`${e.level}-t${e.tick}`);
      }
      if (!zoomed) {
        await page.evaluate(q => window.__SS__!.settings.set({ quality: q }), o.quality);
        const quality = await page.evaluate(() => window.__SS__!.getState().render.quality);
        await levelScript(e.level).loadedPerformance?.(page);
        assert.equal(quality, o.quality, `Playtest requested ${o.quality} but ${e.level} rendered ${quality}`);
        log({ quality, level: e.level, tick: e.tick });
        await levelScript(e.level).verifyBodies?.(page);
        // Rack check at the first playing tick (the briefing can still show the previous rack).
        run.weaponsStart = e.player?.weapons ?? [];
        const lost = (prevWeapons ?? []).filter(w => !run!.weaponsStart.includes(w) && !/fists|kick|unarmed/.test(w));
        if (lost.length)
          await issue(
            'P1',
            'lost-weapon',
            `Carried ${lost.join(', ')} at the end of the previous level, not in the rack when ${e.level} starts (rack: ${run.weaponsStart.join(', ')})`,
          );
      }
      if (!zoomed) {
        if (o.weapon && e.player?.weapons.includes(o.weapon) && e.player.current !== o.weapon) {
          const shortcut = weaponKey(o.weapon);
          assert.ok(shortcut, `No weapon shortcut for ${o.weapon}`);
          await press([]);
          await releaseAim();
          if (e.driving) {
            // L9 starts inside the APC, where the UI locks weapon shortcuts. This
            // explicit diagnostic option selects a carried slot without changing the arsenal.
            await page.evaluate(key => {
              const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
              w.combat!.runner.loadout.input(
                {
                  move: { x: 0, z: 0 },
                  aim: null,
                  aimSource: null,
                  left: { down: false, held: false, up: false },
                  right: { down: false, held: false, up: false },
                  selector: 0,
                  interact: false,
                  pause: false,
                  selectedWeaponKey: key,
                },
                w.tick,
              );
            }, shortcut);
            log({ assist: 'requested starting weapon while driving', weapon: o.weapon, level: e.level });
          } else await page.keyboard.press(`Digit${shortcut === 10 ? 0 : shortcut}`);
          await hold(300);
          const selected = await page.evaluate(() => {
            const w = window.__SS__!.getEntity(1)!.weapons!;
            return w[w.selectedSide].rack[w[w.selectedSide].index]?.id;
          });
          assert.equal(selected, o.weapon, 'requested carried weapon selected');
          log({ selectedCarriedWeapon: o.weapon, level: e.level, tick: e.tick });
        }
        // Wheel notches change radius by exp(.14). With the launcher the nearest
        // notch can miss 1.5 by > .02 and retries oscillate forever. Set this QA
        // framing explicitly through the camera API, using the equipped weapon's limits.
        const { camera, requestedZoom } = await page.evaluate(
          ({ requested, strict }) => {
            const a = window.__SS__!,
              limits = a.getState().render.camera.zoomLimits;
            const requestedZoom = Math.max(limits[0], Math.min(limits[1], requested));
            if (!strict) a.camera.zoom(requestedZoom);
            return { camera: a.getState().render.camera, requestedZoom };
          },
          { requested: o.zoom, strict: visibleOnly },
        );
        if (!visibleOnly)
          assert.ok(
            !needsZoomInput(camera.targetZoom, requestedZoom),
            `Requested zoom ${requestedZoom}, observed target ${camera.targetZoom} (allowed ${camera.zoomLimits.join('–')}) in ${e.level}`,
          );
        zoomed = true;
        log({ zoom: camera.zoom, targetZoom: camera.targetZoom, level: e.level });
      }
      if (await levelScript(e.level).approachShotgun?.(e, { log, walkTowardScreenPoint, hold })) continue;
      const key = `${e.step}|${e.completed}|${e.checkpoint}|${e.objective
        .replace(/ · [\d.]+\s?m\b/g, '')
        .replace(/ · \d+:\d\d/g, '')
        .replace(/\d+\/\d+ ?s\b/g, '#')}`;
      if (key !== lastProgress.key) {
        if (lastProgress.key) log({ progress: key, tick: e.tick, after: Math.round((e.tick - lastProgress.tick) / 60) });
        await levelScript(e.level).progressObservation?.(page, log);
        lastProgress = { key, tick: e.tick, wall: Date.now(), best: e.distance ?? Infinity };
        assistMode = false;
        unstickDir = 0;
        navAssist = false;
        navUntil = 0;
        navEpisodes = 0;
        lastPos = { x: e.player?.x ?? 0, z: e.player?.z ?? 0, wall: Date.now() };
        if (e.step && !run.steps.some(s => s.id === e.step)) {
          ring = await markerRing();
          ringKey = `${e.step}|${e.marker?.anchor}`;
          await hold(300);
          run.steps.push({
            id: e.step,
            text: e.objective,
            tick: e.tick,
            marker: {
              anchor: e.marker?.anchor ?? null,
              ring,
              drawn: await drawnRing(),
              playerY: e.player?.y,
              pinVisible:
                (await page
                  .getByTestId('minimap-objective')
                  .isVisible()
                  .catch(() => false)) ||
                (await page
                  .getByTestId(`mission-pin-${e.step}`)
                  .isVisible()
                  .catch(() => false)),
            },
          });
          if (visibleOnly || process.env.PLAYTEST_SOFTLOCK_AUDIT === '1') await capture(`${e.level}-step-${e.step}`);
        }
        if (stuckLogged.size) bootWall = Date.now();
      }
      if (Date.now() - lastRingRead > 2000 && !(e.marker === null || !e.marker.visible)) {
        lastRingRead = Date.now();
        const r = await markerRing();
        if (r) ring = r;
      }
      if (`${e.step}|${e.marker?.anchor}` !== ringKey) {
        ring = await markerRing();
        ringKey = `${e.step}|${e.marker?.anchor}`;
        log({ marker: e.marker?.anchor, ring });
      }
      if (levelScript(e.level).consoleLandmark) {
        const state: { console: { x: number; z: number } | null } = { console: cureConsole };
        await levelScript(e.level).consoleLandmark!(e, { page, ring, state, run, assist });
        cureConsole = state.console;
      }
      if (levelScript(e.level).trackEscort) {
        const state: { fetchHint: { x: number; z: number } | null; escort: { id: number; x: number; z: number } | null } = {
          fetchHint,
          escort,
        };
        await levelScript(e.level).trackEscort!(e, { state, markerRing, log });
        ({ fetchHint, escort } = state);
      }
      if (levelScript(e.level).search) {
        const state: {
          l5SearchStop: { key: string; x: number; z: number } | null;
          hudSamples: { x: number; z: number; d: number }[];
          l5SearchFound: number;
          l5SearchArrived: number;
          ring: { x: number; y: number; z: number } | null;
        } = { l5SearchStop, hudSamples, l5SearchFound, l5SearchArrived, ring };
        const handled = await levelScript(e.level).search!(e, {
          page,
          searchedL5Places,
          plannedL5Search,
          l5Order,
          state,
          run,
          log,
          assist,
          press,
          releaseAim,
          hold,
        });
        ({ l5SearchStop, hudSamples, l5SearchFound, l5SearchArrived, ring } = state);
        if (handled) continue;
      }
      const observed = visibleProgress.update({
        context: `${e.level}|${e.step}|${e.checkpoint}|${run.deaths}`,
        text: e.tracker || e.objective,
        distance: e.distance,
        player: e.player,
        marker: ring,
        enemies: e.enemies.filter(body => body.drawn),
        megaBand: levelScript(e.level).progressBand ? levelScript(e.level).progressBand!(e) : null,
        tick: e.tick,
        nowMs: Date.now(),
      });
      if (observed.reason) {
        lastProgress.tick = e.tick;
        lastProgress.wall = Date.now();
        lastProgress.best = e.distance ?? Infinity;
        log({
          visibleProgress: {
            tick: e.tick,
            text: e.objective,
            distance: e.distance,
            player: e.player ? { x: e.player.x, z: e.player.z } : null,
            marker: ring,
            reason: observed.reason,
          },
        });
      }
      if (Date.now() - lastObservation >= 1000) {
        lastObservation = Date.now();
        log({
          observation: {
            tick: e.tick,
            step: e.step,
            checkpoint: e.checkpoint,
            menu: e.menu,
            text: e.objective,
            player: e.player ? { x: e.player.x, z: e.player.z, hp: e.player.hp, weapon: e.player.current } : null,
            driving: e.driving,
            enemies: e.enemies.map(b => ({ id: b.id, d: b.d, hp: b.hp, max: b.max, drawn: b.drawn, x: b.x, z: b.z })),
            ...levelScript(e.level).observationFields?.(e),
            marker: ring,
            noProgressSeconds: observed.seconds,
          },
        });
        await levelScript(e.level).auditRoster?.(page, log);
        await levelScript(e.level).auditEvacuation?.(page, log);
        await levelScript(e.level).auditMetro?.({ page, metroShots, capture, log });
        if (levelScript(e.level).combatAudit || process.env.PLAYTEST_COMBAT_AUDIT === '1' || process.env.PLAYTEST_COMPANION_TRACE === '1') {
          const damage = await page.evaluate(() => {
            const observation = window as unknown as { __playtestDamage?: unknown[] };
            return observation.__playtestDamage?.splice(0) ?? [];
          });
          if (damage.length) log({ damage });
          const controls = await page.evaluate(() => {
            const g = (window.__SCENE__ as unknown as { game: import('../../src/Game').Game }).game;
            const p = g.world.entities.get(1)!;
            const runner = g.world.combat!.runner,
              side = runner.loadout.state.selectedSide,
              slot = runner.loadout.current(side);
            return {
              focus: document.activeElement?.tagName,
              focusElement: document.activeElement?.outerHTML.slice(0, 800),
              centreElement: document.elementFromPoint(640, 360)?.outerHTML.slice(0, 800),
              device: g.world.deviceInput,
              pointer: { held: g.input.pointer.isHeld(0), valid: g.input.pointer.valid },
              keyboard: [...g.input.keyboard.pressed],
              pendingAdmission: p.pendingAdmission,
              storyLock: g.world.storyLock,
              inspection: g.inspect?.enabled,
              frame: g.world.inputFrame,
              staggerUntil: p.combat?.staggerUntil,
              attacks: (window as unknown as { __playtestAttacks: Record<string, number> }).__playtestAttacks,
              selected: side,
              slot,
              definition: runner.loadout.definition(slot.id),
              gunReady: runner.gunReady,
              intent: g.world.controls.snapshot(),
            };
          });
          log({
            controls: {
              tick: e.tick,
              keys: [...keysDown],
              visible: e.enemies.slice(0, 6).map(b => ({ id: b.id, d: b.d, archetype: b.archetype })),
              ...controls,
            },
          });
        }
      }
      if (e.distance !== null && e.distance < lastProgress.best - 2) {
        lastProgress.best = e.distance;
        lastProgress.wall = Date.now();
      }
      const stuckSim = observed.seconds,
        stuckWall = observed.seconds;
      run.maxNoProgressSeconds = Math.max(run.maxNoProgressSeconds, observed.seconds);
      if (e.player && e.player.hp < lastHp && e.player.hp <= 0) {
        run.deaths++;
        // Automatic checkpoint respawns release the game's device state too.
        // Keep the driver's held-key cache synchronized with that release.
        await press([]);
        await releaseAim();
        log({ releasedInputAfterDeath: e.tick, level: e.level });
      }
      if (e.player && e.player.hp <= 0) {
        await releaseAim();
        await press([]);
        lastHp = 0;
        await hold(120);
        continue;
      }
      lastHp = e.player?.hp ?? 0;
      await watchAllies(e);
      if (levelScript(e.level).guardFirst) {
        const state: { done: boolean; started: boolean } = { done: l5GuardDone, started: l5GuardStarted };
        const handled = await levelScript(e.level).guardFirst!(e, {
          page,
          state,
          log,
          capture,
          press,
          releaseAim,
          hold,
          wasdToward,
          fight,
        });
        ({ done: l5GuardDone, started: l5GuardStarted } = state);
        if (handled) continue;
      }
      if (levelScript(e.level).exerciseDeath) {
        const state: { l6Enabled: boolean; l10Enabled: boolean; mortal: boolean } = {
          l6Enabled: l6DeathExercise,
          l10Enabled: l10DeathExercise,
          mortal: l10Mortal,
        };
        const handled = await levelScript(e.level).exerciseDeath!(e, { page, state, releaseAim, press, wasdToward, hold, log });
        ({ l6Enabled: l6DeathExercise, l10Enabled: l10DeathExercise, mortal: l10Mortal } = state);
        if (handled) continue;
      }
      if (levelScript(e.level).pullAway) {
        const state = { pullAway: l10PullAway };
        const handled = await levelScript(e.level).pullAway!(e, {
          page,
          state,
          cureConsole,
          releaseAim,
          press,
          hold,
          nextPhase: () => (stairFrame++ % 12) / 12,
          log,
        });
        l10PullAway = state.pullAway;
        if (handled) continue;
      }
      const watchingEnding = levelScript(e.level).watchingEnding?.(e) ?? false;
      if (o.noSkip && observed.seconds >= 90 && !watchingEnding) {
        await issue(
          'P0',
          'cannot-finish',
          `No visible progress for ${observed.seconds.toFixed(1)} s; stopping without advancing the objective`,
        );
        log({ abortedNoSkip: true, level: e.level, tick: e.tick, step: e.step });
        break;
      }
      // Stuck ladder: 20 s confusion (issue), 60 s try E, 120 s state assist, levelMinutes cap → skip step.
      // The HUD distance can point at a moving guidance waypoint (L3 l3-route); the ring itself decides "at the ring".
      const ringDist = ring && e.player ? Math.hypot(ring.x - e.player.x, ring.z - e.player.z) : e.distance;
      const consoleAction = levelScript(e.level).consoleAction?.(e) ?? false;
      const atRing = ringDist !== null && ringDist < (consoleAction ? 2 : 4);
      if (stuckSim > 20 && stuckWall > 20 && !watchingEnding) {
        const tag = `${key}|${atRing ? 'ring' : 'nav'}`;
        if (!stuckLogged.has(tag)) {
          stuckLogged.add(tag);
          await issue(
            'P2',
            atRing ? 'stuck-at-ring' : 'stuck-navigating',
            `${Math.round(stuckSim)} s without objective progress ${atRing ? `standing at the ring (${e.distance?.toFixed(1)} m)` : `(distance ${e.distance?.toFixed(1) ?? 'none'} m, no marker: ${!e.marker?.visible})`}; HUD: "${e.tracker}"`,
          );
        }
      }
      if (Date.now() > levelDeadline()) {
        await issue(
          'P3',
          'sample-cap',
          `Stopped at the configured ${o.levelMinutes} minute playtest cap on step ${e.step} (objective: "${e.objective}")`,
        );
        log({ sampleCap: true, level: e.level, tick: e.tick, step: e.step, minutes: o.levelMinutes });
        break;
      }
      if (stuckSim > 420) {
        const mandatory = !!levelScript(e.level).stalledObjective || levelScript(e.level).mandatoryBoss?.(e);
        await issue(
          'P0',
          'cannot-finish',
          `Driver could not finish step ${e.step} ("${e.objective}") after ${Math.round(stuckSim)} s on it (${o.levelMinutes} min level cap: ${Date.now() > levelDeadline()}); ${o.noSkip || mandatory ? 'stopping without advancing the objective' : 'skipping it with the debug objective cheat'}`,
        );
        if (o.noSkip) {
          log({ abortedNoSkip: true, level: e.level, tick: e.tick, step: e.step });
          break;
        }
        const stalledObjective = levelScript(e.level).stalledObjective;
        if (stalledObjective) {
          await issue('P0', stalledObjective.kind, stalledObjective.text);
          break;
        }
        // The L10 Mega is a mandatory kill. Completing its objective in debug mode
        // leaves the living boss active, so it kills the courier during the cure
        // step and the mission returns to mega forever. Fail this run explicitly.
        if (levelScript(e.level).mandatoryBoss?.(e)) {
          await issue(
            'P0',
            'mandatory-boss-stalled',
            'The Mega Alpha cannot be skipped safely; stopping instead of advancing with the boss alive',
          );
          log({ abortedMandatoryBoss: true, level: e.level, tick: e.tick, step: e.step });
          break;
        }
        run.skipped.push(e.step ?? '?');
        assist('skip-step', { step: e.step });
        await page.evaluate(id => window.__SS__!.cheats.completeObjective(id ?? undefined), e.step);
        wallStart = Math.max(wallStart, Date.now() - (o.levelMinutes - 4) * 60_000);
        lastProgress.tick = e.tick;
        lastProgress.wall = Date.now();
        await hold(500);
        continue;
      }

      // Cover visible walkers before advancing to the next retreat ring.
      if (e.player) {
        const clearance = escortClearance.sample(e.level, e.step, e.player, ring, e.allies, observed.seconds);
        if (clearance && !e.enemies.some(b => b.d < 3)) {
          await releaseAim();
          if (Math.hypot(clearance.x - e.player.x, clearance.z - e.player.z) > 0.5) {
            const points = await page.evaluate(
              ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
              { p: e.player, goal: clearance },
            );
            await press(markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, (stairFrame++ % 12) / 12));
          } else await press([]);
          if (Date.now() - navLog > 3000) {
            navLog = Date.now();
            log({ visibleEscortClearance: clearance, tick: e.tick });
          }
          await hold(200);
          continue;
        }
        const groupTarget = levelScript(e.level).groupCue?.(e) ?? visibleGroupTarget(e.level, e.player, e.allies, 8, e.step);
        if (
          await levelScript(e.level).walkExitStairs?.(e, {
            page,
            ring,
            ringDist,
            groupTarget,
            nextPhase: () => (stairFrame++ % 12) / 12,
            frame: () => stairFrame,
            releaseAim,
            press,
            hold,
            log,
          })
        )
          continue;
        if (groupTarget && !levelScript(e.level).holdGroupMovement?.(e)) {
          if (await levelScript(e.level).moveToGroup?.(e, { page, nextPhase: () => (stairFrame++ % 12) / 12, releaseAim, press, hold }))
            continue;
          const screen = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), groupTarget);
          const sp = safe(screen.x, screen.y, e);
          await walkTowardScreenPoint(sp.x, sp.y);
          await hold(150);
          continue;
        }
      }
      if (levelScript(e.level).consoleWalk) {
        const state = { index: l10ConsoleWalk };
        const handled = await levelScript(e.level).consoleWalk!(e, { page, state, cureConsole, releaseAim, press, hold, capture, log });
        l10ConsoleWalk = state.index;
        if (handled) continue;
      }
      if (levelScript(e.level).interactConsole) {
        const state = { lastE };
        const handled = await levelScript(e.level).interactConsole!(e, { page, atRing, state, press, releaseAim, hold, log });
        lastE = state.lastE;
        if (handled) continue;
      }
      if (await levelScript(e.level).closeGate?.(e, { page, releaseAim, press, hold, log, goalScreen, wasdToward })) continue;
      if (levelScript(e.level).coverRetreat) {
        const state: { crowdUntil: number; aimHeld: number | null } = { crowdUntil: l6CrowdUntil, aimHeld };
        const handled = await levelScript(e.level).coverRetreat!(e, {
          page,
          state,
          nextPhase: () => (stairFrame++ % 12) / 12,
          releaseAim,
          press,
          hold,
        });
        ({ crowdUntil: l6CrowdUntil, aimHeld } = state);
        if (handled) continue;
      }
      const crowdWeapon = levelScript(e.level).crowdWeapon?.(e, Date.now(), l6CrowdUntil);
      if (crowdWeapon) l6CrowdUntil = crowdWeapon.until;
      const closeRocketBackup =
        process.env.PLAYTEST_CLOSE_ROCKET_BACKUP === '1' &&
        levelScript(e.level).closeRocketBackup &&
        e.player?.weapons.includes('weapon.shotgun') &&
        e.enemies.some(b => b.drawn && b.hp > 0 && b.d < 6);
      const weapon =
        e.player &&
        (closeRocketBackup
          ? 'weapon.shotgun'
          : crowdWeapon?.weapon
            ? crowdWeapon.weapon
            : o.weapon && e.player.weapons.includes(o.weapon)
              ? o.weapon
              : campaignCombatWeapon(
                  e.level,
                  e.player.weapons,
                  e.player.emptyWeapons,
                  Math.min(Infinity, ...e.enemies.filter(b => b.drawn && b.hp > 0 && !b.corpse).map(b => b.d)),
                ));
      const shortcut = weapon && weaponKey(weapon);
      if (weapon && shortcut && e.player?.current !== weapon) {
        await press([]);
        await releaseAim();
        if (shortcut <= 10) await page.keyboard.press(`Digit${shortcut === 10 ? 0 : shortcut}`);
        else await page.getByTestId(`weapon-rack-${weapon}`).click();
        await hold(300);
        log({ selectedCarriedWeapon: weapon, level: e.level, tick: e.tick });
        continue;
      }
      const marketEscape = levelScript(e.level).routeBeforeCombat?.(e) ?? false;
      const marketCrowd = marketEscape && e.enemies.filter(b => b.d < 4).length >= 3;
      if (await levelScript(e.level).collectPickup?.(e, { ranged, releaseAim, press, wasdToward, hold })) continue;
      if (levelScript(e.level).farmhouseDetour) {
        const state: { aimHeld: number | null; navLog: number } = { aimHeld, navLog };
        const handled = await levelScript(e.level).farmhouseDetour!(e, {
          page,
          ranged,
          state,
          travel: l10TravelEscapeKeys,
          press,
          releaseAim,
          hold,
          assist,
        });
        ({ aimHeld, navLog } = state);
        if (handled) continue;
      }
      // Keep the escape route in charge even between dense crowds. Chasing each
      // recovering straggler could pull the driver to the map edge indefinitely.
      if (!marketEscape && (await fight(e))) {
        await hold(120);
        continue;
      }
      if (e.driving) {
        const routeState: { waypoint: number; routeLogged: boolean; bridgeRouteLogged: boolean } = {
          waypoint: l9Waypoint,
          routeLogged: l9RouteLogged,
          bridgeRouteLogged: l9BridgeRouteLogged,
        };
        const routeHandled = await levelScript(e.level).followRoute?.(e, {
          l9Path,
          state: routeState,
          route: o.l9Route,
          ring,
          run,
          assist,
          drive,
        });
        ({ waypoint: l9Waypoint, routeLogged: l9RouteLogged, bridgeRouteLogged: l9BridgeRouteLogged } = routeState);
        if (!routeHandled) {
          if (ring) await drive(e, ring);
          else await press([]);
        }
        await hold(120);
        continue;
      }

      if (levelScript(e.level).walkBridge) {
        const state: {
          waypoint: number;
          walkLogged: boolean;
          lastPosition: { x: number; z: number } | null;
          navPos: { x: number; z: number; wall: number };
          sideStep: number;
          navLog: number;
        } = {
          waypoint: marketWaypoint,
          walkLogged: marketWalkLogged,
          lastPosition: marketLastPosition,
          navPos,
          sideStep,
          navLog,
        };
        const handled = await levelScript(e.level).walkBridge!(e, {
          page,
          visibleOnly,
          marketCrowd,
          run,
          state,
          assist,
          log,
          releaseAim,
          wasdToward,
          press,
          hold,
        });
        ({ waypoint: marketWaypoint, walkLogged: marketWalkLogged, lastPosition: marketLastPosition, navPos, sideStep, navLog } = state);
        if (handled) continue;
      }

      // Escort the person we just fetched, rather than running to the bring ring and leaving them out of view.
      // Only drawn allies update this remembered position; losing sight sends us back to where we last saw them.
      if (escort && e.player) {
        const seen = e.allies.find(b => b.id === escort!.id && b.drawn && b.hp > 0 && !b.corpse);
        if (!seen || seen.d > 4) {
          await press([]);
          if (Date.now() - lastClick > 700) {
            const s = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), { x: escort.x, z: escort.z });
            const sp = safe(s.x, s.y, e);
            await walkTowardScreenPoint(sp.x, sp.y);
            lastClick = Date.now();
            log({ escortWait: escort.id, at: { x: escort.x, z: escort.z }, tick: e.tick });
          }
          await hold(150);
          continue;
        }
      }

      if (!o.noSkip && stuckSim > 120 && stuckWall > 60 && !assistMode) {
        assistMode = true;
        run.assists++;
        const truth = await page.evaluate(() => {
          const a = window.__SS__!,
            m = a.missions.state()!;
          return { marker: m.marker, states: m.states, counters: m.counters, checkpoint: m.checkpoint };
        });
        assist('state-locate', { why: `stuck ${Math.round(stuckSim)} s`, truth });
        await issue(
          'P1',
          'hidden-condition',
          `Stuck ${Math.round(stuckSim)} s on "${e.objective}"; read mission state to locate the blocker: ${JSON.stringify(truth).slice(0, 400)}`,
        );
      }
      let g = await goalScreen(e);
      g = (await levelScript(e.level).searchScreen?.(e, page, l5SearchStop, ring)) ?? g;
      if (stuckSim > 60 && (atRing || !g) && Date.now() - lastE > 4000) {
        lastE = Date.now();
        await press([]);
        await page.keyboard.down('KeyE');
        await hold(1600);
        await page.keyboard.up('KeyE');
        continue;
      }
      // Prompts near the objective (or naming it) get E; side prompts (push a dumpster) are ignored like a player would.
      const relevant =
        e.prompt &&
        !/^push\b/i.test(e.prompt) &&
        (atRing ||
          (e.distance !== null && e.distance < 6) ||
          /pick|take|grab|open|bar|unbar|play|pack|install|release|board|enter|recover|console|activate/i.test(e.prompt));
      if (relevant && Date.now() - lastE > 2500) {
        lastE = Date.now();
        log({ prompt: e.prompt, tick: e.tick });
        await press([]);
        await page.keyboard.down('KeyE');
        await hold(1400);
        await page.keyboard.up('KeyE');
        continue;
      }
      if (!g && !e.marker?.visible) {
        // No ring/arrow: follow what the minimap shows (L5 "Search <place>" cue pin, or the active step's pin).
        const levelPin = !visibleOnly ? await levelScript(e.level).visibleCuePin?.(page) : null;
        const pin = levelPin?.handled
          ? levelPin.pin
          : await page.evaluate(strict => {
              if (strict) {
                const cue = document.querySelector<HTMLElement>('[data-survivor]:not([hidden])');
                const p = window.__SS__!.getEntity(1)?.transform;
                return cue && cue.offsetParent !== null && p
                  ? {
                      x: Number(cue.dataset.worldX),
                      y: p.y,
                      z: Number(cue.dataset.worldZ),
                      from: cue.getAttribute('aria-label') ?? 'visible minimap cue',
                    }
                  : null;
              }
              const lab = window.__SCENE__ as unknown as
                | {
                    game?: {
                      world: {
                        entities: Map<number, { transform: { x: number; z: number } }>;
                        missions?: {
                          def: {
                            anchors: Record<string, { x: number; z: number; y?: number }>;
                            steps: { id: string; anchor: string; waypoint?: boolean }[];
                          };
                          state: {
                            steps: Record<string, { status: string }>;
                          };
                        };
                      };
                    };
                  }
                | undefined;
              const m = lab?.game?.world.missions,
                p = lab?.game?.world.entities.get(1)?.transform;
              if (!m || !p) return null;
              const step = m.def.steps.find(s => m.state.steps[s.id]?.status === 'active' && s.waypoint !== false);
              const pinEl = step && document.querySelector<HTMLElement>(`[data-testid="mission-pin-${step.id}"]:not([hidden])`);
              if (step && pinEl) {
                const a = m.def.anchors[step.anchor];
                return a ? { x: a.x, y: a.y ?? 0, z: a.z, from: `minimap pin ${step.id}` } : null;
              }
              return null;
            }, visibleOnly);
        if (pin) {
          const changed = !ring || Math.hypot(ring.x - pin.x, ring.z - pin.z) > 0.5;
          ring = { x: pin.x, y: pin.y, z: pin.z };
          // A new pin: re-evaluate distances against it on the next pass.
          if (changed) {
            log({ pinGoal: pin, tick: e.tick });
            await press([]);
            continue;
          }
          // Cue pins use the same movement and stalled-route recovery as an
          // objective arrow. Repeated nearby clicks must not bypass that recovery.
          g = await page.evaluate(q => window.__SS__!.input.project(q, 'destination'), ring);
        } else {
          await press([]);
          await hold(200);
          continue;
        }
      }
      const arrived = atRing && ringDist! < 1.2;
      // WASD progress is stalled: the player is lost. Locate via the game's nav grid toward the ring and walk it with WASD (logged).
      const moved = e.player ? Math.hypot(e.player.x - lastPos.x, e.player.z - lastPos.z) : 0;
      if (moved > 2.5 && e.player) {
        lastPos = { x: e.player.x, z: e.player.z, wall: Date.now() };
      }
      // Once lost, keep walking the located route for at least 20 s (clicks led back into the same trap otherwise).
      // Far rings: walk the street route (the nav grid stands in for the player's map sense); clicks take over within 25 m.
      const far = !visibleOnly && ringDist !== null && ringDist > 25;
      const stalled = far || (Date.now() - lastPos.wall) / 1000 > 10 || stuckWall > 30 || Date.now() < navUntil;
      const l4Route = levelScript(e.level).visibleRouteRecovery?.(e) ?? false;
      if (
        ((levelScript(e.level).visibleMarkerRecovery?.(visibleOnly) ?? false) || l4Route) &&
        !atRing &&
        ring &&
        e.player &&
        Date.now() - lastPos.wall > 3000
      ) {
        // A raised marker can make repeated ground clicks stop on the stair edge.
        // Project both visible positions onto the courier's current floor and
        // walk toward the marker with physical keys, without reading navigation.
        const points = await page.evaluate(
          ({ p, goal }) => {
            const a = window.__SS__!;
            return [a.input.project(p, 'player'), a.input.project(goal, 'player')];
          },
          { p: e.player, goal: l4Route ? { x: e.player.x + e.route!.dx, z: e.player.z + e.route!.dz } : ring },
        );
        const dx = points[1].x - points[0].x,
          dy = points[1].y - points[0].y;
        // L4 hide route: follow the floor-relative minimap route; elsewhere rotate the bearing so a blocked one is not repeated.
        const keys = e.route ? wasdToward(e, e.view.w / 2 + dx, e.view.h / 2 + dy) : dodgeWalkKeys(dx, dy, unstickDir++);
        await releaseAim();
        await press(keys);
        await hold(e.route && Math.hypot(e.route.dx, e.route.dz) < 4 ? 250 : 700);
        await press([]);
        log({ visibleMarkerUnstick: e.tick, keys, guidance: e.marker?.guidance, arrow: e.marker && { x: e.marker.x, y: e.marker.y } });
        continue;
      }
      // Being within the four-metre observation band is not arrival. The L1
      // fire-bay lip can still need a detour three metres from the trigger;
      // suppressing route recovery there leaves the blocked bearing unrecovered.
      if (!(levelScript(e.level).visibleMarkerRecovery?.(visibleOnly) ?? false) && stalled && !arrived && ring && e.player) {
        if (visibleOnly) {
          const points = await page.evaluate(
            ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
            { p: e.player, goal: ring },
          );
          if (Math.hypot(e.player.x - navPos.x, e.player.z - navPos.z) > 0.6) navPos = { x: e.player.x, z: e.player.z, wall: Date.now() };
          const blocked = Date.now() - navPos.wall > 2500;
          const keys = blocked
            ? dodgeWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, ++unstickDir)
            : markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, (stairFrame++ % 12) / 12);
          await releaseAim();
          await press(keys);
          await hold(blocked ? 800 : 250);
          if (blocked) {
            navPos.wall = Date.now() - 1000;
            log({ visibleDetour: keys, tick: e.tick });
          }
          continue;
        }
        if (!navAssist) {
          navAssist = true;
          if (!far) navEpisodes++;
          navUntil = navEpisodes >= 2 ? Infinity : Date.now() + 20_000;
          if (!far) run.assists++;
          assist(far ? 'nav-follow' : 'nav-locate', { from: { x: e.player.x, z: e.player.z }, ring, distance: e.distance });
        }
        const step = await page.evaluate(
          ({ goal }) => {
            const w = (window.__SCENE__ as unknown as { game?: Game })?.game?.world,
              player = w?.entities.get(1);
            if (!w?.infected || !player) return null;
            // Route the physical player capsule, not the wider crowd bake. The
            // crowd grid can return a nearest stop on this side of a frontage even
            // though the player's street route reaches the requested destination.
            const p = player.transform,
              radius = player.combat?.radius ?? 0.3,
              nav = w.infected.nav.forPlayer(radius);
            const out = { x: 0, z: 0 },
              route = { path: [] as number[], goal: -1, pathIndex: 0 };
            if (!window.__SS__!.steering.route(nav, p, goal, route, radius, out, Infinity, true)) return null;
            const a = window.__SS__!,
              from = a.input.project(p, 'player'),
              d = Math.hypot(out.x - p.x, out.z - p.z) || 1;
            const to = a.input.project({ x: p.x + ((out.x - p.x) / d) * 3, z: p.z + ((out.z - p.z) / d) * 3 }, 'player');
            return { dx: to.x - from.x, dy: to.y - from.y };
          },
          { goal: ring },
        );
        if (Date.now() - navLog > 3000) {
          navLog = Date.now();
          log({
            nav: step,
            keys: step ? wasdToward(e, e.view.w / 2 + step.dx, e.view.h / 2 + step.dy) : null,
            at: { x: +e.player.x.toFixed(1), z: +e.player.z.toFixed(1) },
            tick: e.tick,
          });
        }
        // The route can run through something solid (a parked car): when the keys do not move us for 3 s, side-step around it.
        if (Math.hypot(e.player.x - navPos.x, e.player.z - navPos.z) > 0.6) navPos = { x: e.player.x, z: e.player.z, wall: Date.now() };
        if (step && Date.now() - navPos.wall > 3000) {
          const sides = [['KeyW'], ['KeyD'], ['KeyS'], ['KeyA'], ['KeyW', 'KeyD'], ['KeyS', 'KeyA'], ['KeyW', 'KeyA'], ['KeyS', 'KeyD']];
          sideStep = (sideStep + 1) % sides.length;
          log({ navBlocked: { x: +e.player.x.toFixed(1), z: +e.player.z.toFixed(1) }, try: sides[sideStep], tick: e.tick });
          await press(sides[sideStep]);
          await hold(1200);
          await press(wasdToward(e, e.view.w / 2 + step.dx, e.view.h / 2 + step.dy));
          await hold(800);
          navPos.wall = Date.now() - 1500;
          continue;
        }
        if (step) {
          await press(wasdToward(e, e.view.w / 2 + step.dx, e.view.h / 2 + step.dy));
          await hold(350);
          continue;
        }
        unstickDir = (unstickDir + 1) % 4;
        await press([['KeyA'], ['KeyD'], ['KeyW'], ['KeyS']][unstickDir]);
        await hold(700);
        await press([]);
        continue;
      }
      // Close to the ring but not in it (a click on the ring can pick a body lying there): step in with WASD like a player would.
      if (
        atRing &&
        ring &&
        e.player &&
        Math.hypot(ring.x - e.player.x, ring.z - e.player.z) > 0.35 &&
        (Date.now() - lastProgress.wall) / 1000 > 4
      ) {
        const r = await page.evaluate(
          ({ ring, p }) => {
            const a = window.__SS__!;
            return [a.input.project(ring, 'player'), a.input.project(p, 'player')];
          },
          { ring, p: { x: e.player.x, z: e.player.z } },
        );
        await press(wasdToward(e, e.view.w / 2 + r[0].x - r[1].x, e.view.h / 2 + r[0].y - r[1].y));
        await hold(200);
        await press([]);
        if (Date.now() - navLog > 3000) {
          navLog = Date.now();
          log({ ringStep: { x: +e.player.x.toFixed(2), z: +e.player.z.toFixed(2) }, ring, tick: e.tick });
        }
        continue;
      }
      if (navAssist && !stalled) {
        navAssist = false;
        await press([]);
        log({ navAssistEnd: e.tick });
      }
      if (!g) {
        await hold(150);
        continue;
      }
      if (!arrived && Date.now() - lastClick > 900) {
        await press([]);
        const s = safe(g.x, g.y, e);
        await walkTowardScreenPoint(s.x, s.y);
        lastClick = Date.now();
      } else if (arrived) await press([]);
      await hold(150);
    }
    await press([]).catch(() => undefined);
    if (run && !run.finished) {
      const finalView = await see();
      run.wallSeconds = Math.round((Date.now() - wallStart) / 1000);
      run.simSeconds = Math.round((finalView.tick - tickStart) / 60);
      run.weaponsEnd = finalView.player?.weapons ?? [];
    }
    writeFileSync(join(o.out, `runs-${o.tag}.json`), JSON.stringify(runs, null, 2));
    if (process.env.PLAYTEST_COMPANION_TRACE === '1') {
      writeFileSync(
        join(o.out, `${o.tag}-companion-trace.json`),
        JSON.stringify(
          await page.evaluate(() => (window as unknown as { __playtestCompanionTrace?: unknown[] }).__playtestCompanionTrace ?? []),
          null,
          2,
        ),
      );
      writeFileSync(
        join(o.out, `${o.tag}-escort-events.json`),
        JSON.stringify(
          await page.evaluate(() => (window as unknown as { __playtestEscortEvents?: unknown[] }).__playtestEscortEvents ?? []),
          null,
          2,
        ),
      );
    }
    writeFileSync(join(o.out, `issues-${o.tag}.json`), JSON.stringify(issues, null, 2));
    await writeLevelArtifacts(page, o.out, o.tag);
    if (process.env.PLAYTEST_SOFTLOCK_AUDIT === '1')
      writeFileSync(join(o.out, `${o.tag}-softlocks.json`), JSON.stringify(await page.evaluate('window.__softlockAudit ?? []')));
    await writeMetroArtifact(page, o.out, o.tag);
    const handoverReady = await reportLevelHandover(page, o.out, o.tag);
    if (cpu) {
      const cpuEndedAt = await page.evaluate(() => performance.now());
      const { profile } = await cpu.send('Profiler.stop');
      writeFileSync(
        join(o.out, `${o.tag}.cpuprofile`),
        JSON.stringify({
          ...profile,
          performanceStartedAt: cpuStartedAt,
          performanceEndedAt: cpuEndedAt,
          performanceNavigationStartMs: cpuNavigationStartMs,
        }),
      );
      await cpu.detach();
    }
    if (cpu || shaderGuard) {
      writeFileSync(
        join(o.out, `${o.tag}-clicks.json`),
        JSON.stringify(await page.evaluate(() => (window as unknown as { __playtestClicks: unknown[] }).__playtestClicks), null, 2),
      );
      writeFileSync(
        join(o.out, `${o.tag}-builds.json`),
        JSON.stringify(await page.evaluate(() => (window as unknown as { __playtestBuilds: unknown[] }).__playtestBuilds), null, 2),
      );
      writeFileSync(
        join(o.out, `${o.tag}-inputs.json`),
        JSON.stringify(await page.evaluate(() => (window as unknown as { __playtestInputs: unknown[] }).__playtestInputs)),
      );
    }
    const longFrames = await page.evaluate(() => (window as unknown as { __playtestFrames: LongFrame[] }).__playtestFrames);
    if (process.env.PLAYTEST_ACCEPTANCE_LEDGER === '1') {
      writeFileSync(
        join(o.out, `${o.tag}-acceptance-ledger.json`),
        JSON.stringify(await page.evaluate('window.__acceptanceInputLedger ?? []'), null, 2),
      );
      writeFileSync(
        join(o.out, `${o.tag}-audio.json`),
        JSON.stringify({ browserOutputMuted: cueAudio, ...(await page.evaluate(() => window.__SS__!.audio.snapshot())) }, null, 2),
      );
    }
    if (process.env.PLAYTEST_THREAT_AUDIT === '1')
      writeFileSync(join(o.out, `${o.tag}-threat.json`), JSON.stringify(await page.evaluate('window.__threatPlaytestAudit')));
    if (visibleOnly)
      writeFileSync(join(o.out, `${o.tag}-audit.json`), JSON.stringify(await page.evaluate('window.__finalE2eAudit ?? []'), null, 2));
    writeFileSync(join(o.out, `${o.tag}-frames.json`), JSON.stringify(longFrames, null, 2));
    writeFileSync(
      join(o.out, `${o.tag}-completion.json`),
      JSON.stringify(
        await page.evaluate(() => ({
          levels: (window as unknown as { __playtestCompleted?: unknown[] }).__playtestCompleted ?? [],
          campaign: window.__SS__!.campaign.state(),
          mission: window.__SS__!.missions.state(),
          backend: window.__SS__!.getState().render.backend,
          quality: window.__SS__!.getState().render.quality,
          camera: window.__SS__!.getState().render.camera,
        })),
        null,
        2,
      ),
    );
    if (process.env.PLAYTEST_FRAME_GATE === '1')
      assert.deepEqual(
        longFrames.filter(f => f.playMs > 200 && f.level && o.levels.includes(f.level)),
        [],
        'No gameplay frame may exceed 200 ms',
      );
    if (shaderGuard) {
      const builds = await page.evaluate(
        () => (window as unknown as { __playtestBuilds: { level: string; phase: string; loading: boolean }[] }).__playtestBuilds,
      );
      assert.deepEqual(
        builds.filter(b => o.levels.includes(b.level) && b.phase === 'playing' && !b.loading),
        [],
        'No node builds after level warm-up',
      );
    }
    assertLevelHandover(handoverReady);
    return { runs, issues, yielded };
  } finally {
    await cleanupLevelAudit('cleanupTilt', page, o.out, o.tag, log);
    if (process.env.QA_BROWSER_ROUTE_AUDIT === '1' && !page.isClosed()) {
      await page
        .evaluate(() => (window as unknown as { __qaBrowserRoutes: unknown[] }).__qaBrowserRoutes)
        .then(data => writeFileSync(join(o.out, `${o.tag}-route-audit.json`), JSON.stringify(data)))
        .catch(error => log({ qaRouteAuditError: String(error) }));
    }
    await cleanupLevelAudit('cleanupRail', page, o.out, o.tag, log);
    if (process.env.PLAYTEST_THREAT_AUDIT === '1' && !page.isClosed()) {
      await page
        .evaluate('window.__threatAudit')
        .then(data => writeFileSync(join(o.out, `${o.tag}-l3l4-threat.json`), JSON.stringify(data)))
        .catch(error => log({ threatAuditError: String(error) }));
    }
    await cleanupLevelAudit('cleanupHold', page, o.out, o.tag, log);
    if (visibleOnly && !page.isClosed()) {
      await page
        .evaluate<{ audit: unknown[]; frames: LongFrame[] }>(
          '({ audit: window.__finalE2eAudit ?? [], frames: window.__playtestFrames ?? [] })',
        )
        .then(data => {
          writeFileSync(join(o.out, `${o.tag}-audit.json`), JSON.stringify(data.audit, null, 2));
          writeFileSync(join(o.out, `${o.tag}-frames.json`), JSON.stringify(data.frames, null, 2));
        })
        .catch(error => log({ observerCleanupError: String(error) }));
    }
    await observeWithin(context.close(), 10_000).catch(error => log({ cleanupError: String(error) }));
  }
}

// CLI: tsx tools/playtest/session.ts '<json SessionOptions>'
if (process.argv[1]?.endsWith('session.ts')) {
  const options = JSON.parse(process.argv[2]) as SessionOptions;
  runSession(options).then(
    r => {
      console.log(
        JSON.stringify({
          runs: r.runs.map(x => ({ level: x.level, finished: x.finished, skipped: x.skipped, wall: x.wallSeconds })),
          issues: r.issues.length,
        }),
      );
      process.exit(0);
    },
    error => {
      console.error(error);
      process.exit(1);
    },
  );
}
