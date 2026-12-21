import { installBubbleTrace } from './bubble-trace';
import { previousLevel } from '../../src/sim/level/level';
import { isLevelId } from '../../src/sim/level/levelRegistry';
import { runSessionCli } from './session-cli';
import { advanceMissionScreen } from './screen-flow';
import { auditSessionFrames } from './frame-audit';
import { createNavigationView } from './navigation-view';
import { createPhysicalInput, awayKeys, wasdToward } from './physical-input';
import { createVehicleDriver } from './vehicle-input';
import { createMountDriver } from './mount-input';
import { createActorAudit } from './actor-audit';
import { processManualControl } from './manual-control';
import { createProgressAudit } from './progress-audit';
import { installRunInstrumentation } from './run-instrumentation';
import { createSessionObserver } from './observation';
import { writeSessionReports, closeSessionObservers, finishLevelRun } from './session-reports';
import { initializeBrowser, enterSession } from './browser-start';
import type { NavigationLandmarkAction } from './navigation-policy';
import { navigate, type MovementState } from './navigation';
import { createSessionCombat } from './fight';
import { createSessionCapture } from './capture';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { launchProfile } from '../browser-pool/client';
import type { Body, Eyes } from './eyes';
import { needsZoomInput, shouldResumePause } from './startup';
import { rangedWeaponPattern as ranged } from './combat';
import { weaponKey } from '../../src/data/weaponKeys';
import { PlaytestProgress } from './progress';
import { InteractionApproach, WeaponSwitchGuard, approachInteraction, switchWeapon } from './interaction-approach';
import { createIssueReporter } from './report';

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
  createLevelExercises,
  createLevelCombatPolicies,
  createLevelNavigationPolicies,
  createLevelEndingPolicies,
  createLevelSearchControllers,
  waitLevelHandover,
} from './level-scripts';

const hold = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function runSession(o: SessionOptions): Promise<{ runs: LevelRun[]; issues: Issue[]; yielded: boolean }> {
  if (o.saveOnYield && (o.levels.length !== 1 || !levelScript(o.levels[0]).ending.resumable || !o.sampleSeconds))
    throw new Error('Resume batches require one bounded L10 route');
  let yielded = false;
  const visibleOnly = process.env.PLAYTEST_VISIBLE_ONLY === '1';
  const heapProbe = process.env.PLAYTEST_HEAP_PROBE === '1';
  if (heapProbe && (process.env.PLAYTEST_THREAT_AUDIT !== '1' || process.env.PLAYTEST_FRAME_GATE === '1'))
    throw Error('Collected heap probes require paused threat captures and are diagnostic, not frame qualification');
  const levelSearch = createLevelSearchControllers(visibleOnly);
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
  let stopBubbleTrace = () => {};
  try {
    const { holdAudit, noFrameTiming } = await initializeBrowser(page, o, visibleOnly);
    stopBubbleTrace = await installBubbleTrace(page, o.out, o.tag);
    const issues: Issue[] = [],
      runs: LevelRun[] = [],
      consoleSeen = new Set<string>();
    let eyes: Eyes | null = null;
    const { capture, photoPresentation } = createSessionCapture(page, o, heapProbe, log);
    const issue = createIssueReporter({ out: o.out, tag: o.tag, issues, eyes: () => eyes, capture, log });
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

    const levelExercises = createLevelExercises();
    const combatPolicies = createLevelCombatPolicies();
    const navigationPolicies = createLevelNavigationPolicies(o);
    const endingPolicies = createLevelEndingPolicies();
    const see = createSessionObserver({
      page,
      o,
      noFrameTiming,
      capture,
      log,
      photoPresentation,
      get press() {
        return press;
      },
      get releaseAim() {
        return releaseAim;
      },
      onEyes: updated => {
        eyes = updated;
      },
    });
    const assist = (what: string, data: object = {}) => {
      log({ assist: what, level: eyes?.level, tick: eyes?.tick, ...data });
    };
    const actorAudit = createActorAudit(issue);
    const { keysDown, press, safe, walkTowardScreenPoint } = createPhysicalInput(page, () => releaseAim());
    const progressAudit = createProgressAudit(page, keysDown, capture, log);
    const vehicleInput = createVehicleDriver(navigationPolicies, keysDown, press, log);
    const { drive } = vehicleInput;
    const { cpu, shaderGuard, cpuStartedAt, cpuNavigationStartMs } = await enterSession(page, context, o, webgpu, cueAudio, holdAudit, log);

    // --- per-level state ---
    let run = null as LevelRun | null,
      wallStart = 0,
      tickStart = 0;
    let lastProgress = { key: '', tick: 0, wall: Date.now(), best: Infinity };
    let visibleProgress = new PlaytestProgress();
    let stuckLogged = new Set<string>(),
      lastClick = 0,
      lastE = 0,
      zoomed = false,
      assistMode = false,
      lastDeathTick = -1;
    let fetchHint: { x: number; z: number } | null = null,
      escort: { id: number; x: number; z: number } | null = null;
    let interactTarget: { x: number; z: number } | null = null;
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
    const levelDeadline = () => wallStart + o.levelMinutes * 60_000;
    const navigationView = createNavigationView(page, visibleOnly, navigationPolicies);
    const { markerRing, drawnRing } = navigationView;
    let lastRingRead = 0;
    let ring: { x: number; y: number; z: number } | null = null,
      ringKey = '';
    const approach = new InteractionApproach(),
      switchGuard = new WeaponSwitchGuard();
    const startLevel = async (e: Eyes) => {
      await press([]);
      await releaseAim();
      combat.reset();
      vehicleInput.reset();
      mounts.reset();
      levelSearch.reset();
      interactTarget = null;
      lastE = lastClick = 0;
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
      await installRunInstrumentation(page, {
        audit: process.env.PLAYTEST_COMBAT_AUDIT === '1',
        companionTrace: process.env.PLAYTEST_COMPANION_TRACE === '1',
        config: browserLevelConfig,
      });
      runs.push(run);
      lastShot = -1e9;
      wallStart = Date.now();
      tickStart = e.tick;
      zoomed = false;
      assistMode = false;
      stuckLogged = new Set();
      actorAudit.reset();
      fetchHint = null;
      escort = null;
      lastProgress = { key: '', tick: e.tick, wall: Date.now(), best: Infinity };
      visibleProgress = new PlaytestProgress();
      progressAudit.reset();
      navigationPolicies(e.level).reset();
      log({
        levelStart: e.level,
        worldSeed: await page.evaluate(() => window.__SCENE__!.game.world.seed),
        tick: e.tick,
        ...levelSearch.get(e.level)?.startFields(),
        weapons: run.weaponsStart,
        owned: await page.evaluate(() => window.__SS__!.campaign.state()?.ownedActions ?? []),
      });
      await levelScript(e.level).lifecycle.setup({ phase: 'level', page, out: o.out });
    };
    const finishLevel = async (e: Eyes) => {
      if (run) prevWeapons = await finishLevelRun(e, run, wallStart, tickStart, { page, o, runs, capture, log });
    };

    // --- combat and following ---
    const combat = createSessionCombat({
      page,
      press,
      o,
      get lastProgress() {
        return lastProgress;
      },
      keysDown,
      log,
      issue,
      safe,
      walkTowardScreenPoint,
      policy: combatPolicies,
      get ring() {
        return ring;
      },
      get wasdToward() {
        return wasdToward;
      },
      get awayKeys() {
        return awayKeys;
      },
      get travelEscapeKeys() {
        return travelEscapeKeys;
      },
      get interactTarget() {
        return interactTarget;
      },
      get navUntil() {
        return navUntil;
      },
      get goalScreen() {
        return goalScreen;
      },
      get escort() {
        return escort;
      },
      get lastClick() {
        return lastClick;
      },
      set lastClick(value) {
        lastClick = value;
      },
      get navPos() {
        return navPos;
      },
      set navPos(value) {
        navPos = value;
      },
      get stairFrame() {
        return stairFrame;
      },
      set stairFrame(value) {
        stairFrame = value;
      },
    });
    const { fight, releaseAim } = combat;
    const driverIo = { page, visibleOnly, press, releaseAim, hold, wasdToward, log };
    const mounts = createMountDriver({ page, keysDown, navigationPolicies, press, hold, wasdToward, log, assist, drive });
    const travelEscapeKeys = async (e: Eyes, threat: Body, destination = ring): Promise<string[]> =>
      navigationPolicies(e.level).escape(e, threat, destination, {
        page,
        awayKeys,
        nextPhase: () => (stairFrame++ % 12) / 12,
      });
    const goalScreen = (e: Eyes) => navigationView.goalScreen(e, ring);

    // --- main loop ---
    let lastLevel: string | null = null,
      levelIndex = 0,
      lastPhase = '',
      idleScreens = 0,
      bootWall = Date.now(),
      lastSeenWall = Date.now();
    let manual = false,
      latestShot = 0;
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
        await endingPolicies(e.level).act({ phase: 'capture', eyes: e, page, log, capture });
      }
      if (
        await processManualControl(e, run, {
          page,
          o,
          issue,
          press,
          releaseAim,
          walkTowardScreenPoint,
          capture,
          see,
          log,
          assist,
          get manual() {
            return manual;
          },
          set manual(value) {
            manual = value;
          },
        })
      )
        continue;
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
      const frameState: { frameCursor: number; forcedDeath: boolean; renderErrorsSeen: number } = {
        frameCursor,
        forcedDeath,
        renderErrorsSeen,
      };
      await auditSessionFrames(e, run, frameState, { page, o, tickStart, log, issue });
      ({ frameCursor, forcedDeath, renderErrorsSeen } = frameState);
      // An ending can run past the segment deadline. Its next frame is the
      // completion screen, where a pause-menu save is no longer available.
      const canYield = !e.ending && (!o.saveOnYield || e.phase === 'playing');
      if (run && canYield && o.sampleSeconds !== undefined && Date.now() - wallStart >= o.sampleSeconds * 1000) {
        await press([]);
        await releaseAim();
        run.wallSeconds = Math.round((Date.now() - wallStart) / 1000);
        run.simSeconds = Math.round((e.tick - tickStart) / 60);
        run.weaponsEnd = e.player?.weapons ?? [];
        run.attacks = await page.evaluate(() => ({
          ...(window as unknown as { __playtestAttacks: Record<string, number> }).__playtestAttacks,
        }));
        if (o.saveOnYield) await endingPolicies(e.level).act({ phase: 'yield', page, quality: o.quality, log });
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
          if (isLevelId(e.level) && previousLevel(e.level) === lastLevel)
            await endingPolicies(e.level).act({ phase: 'handover', previous: lastLevel, page, capture });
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
      const screenState = { idleScreens, lastDeathTick, lastPhase };
      const screenOutcome = await advanceMissionScreen(e, run, screenState, {
        page,
        o,
        levelIndex,
        endingPolicies,
        press,
        releaseAim,
        finishLevel,
        log,
        issue,
      });
      ({ idleScreens, lastDeathTick, lastPhase } = screenState);
      if (screenOutcome === 'continue') continue;
      if (screenOutcome === 'stop') break;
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
        await levelScript(e.level).lifecycle.sample({ phase: 'loaded', page });
        assert.equal(quality, o.quality, `Playtest requested ${o.quality} but ${e.level} rendered ${quality}`);
        log({ quality, level: e.level, tick: e.tick });
        await levelScript(e.level).lifecycle.sample({ phase: 'bodies', page });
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
              const w = window.__SCENE__!.game.world;
              w.systems.combat!.runner.loadout.input(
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
      if (await navigationPolicies(e.level).act({ phase: 'approach', eyes: e, services: { log, walkTowardScreenPoint, hold } })) continue;
      const key = `${e.step}|${e.completed}|${e.checkpoint}|${e.objective
        .replace(/ · [\d.]+\s?m\b/g, '')
        .replace(/ · \d+:\d\d/g, '')
        .replace(/\d+\/\d+ ?s\b/g, '#')}`;
      if (key !== lastProgress.key) {
        if (lastProgress.key) log({ progress: key, tick: e.tick, after: Math.round((e.tick - lastProgress.tick) / 60) });
        await levelScript(e.level).lifecycle.sample({ phase: 'progress', page, log });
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
      const landmarkState: NavigationLandmarkAction['state'] = { console: interactTarget, fetchHint, escort };
      await navigationPolicies(e.level).act({
        phase: 'landmark',
        eyes: e,
        state: landmarkState,
        services: { page, ring, run, assist, markerRing, log },
      });
      ({ console: interactTarget, fetchHint, escort } = landmarkState);
      const searchResult: { handled: boolean; ring: { x: number; y: number; z: number } | null } | undefined = await levelSearch
        .get(e.level)
        ?.run(e, { page, run, log, assist, press, releaseAim, hold }, ring);
      if (searchResult) {
        ring = searchResult.ring;
        if (searchResult.handled) continue;
      }
      const observed = visibleProgress.update({
        context: `${e.level}|${e.step}|${e.checkpoint}|${run.deaths}`,
        text: e.tracker || e.objective,
        distance: e.distance,
        player: e.player,
        marker: ring,
        enemies: e.enemies.filter(body => body.drawn),
        megaBand: levelScript(e.level).lifecycle.describe(e).progressBand,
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
      await progressAudit.sample(e, ring, observed.seconds);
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
      await actorAudit.sample(e);
      if (
        await levelExercises(e.level).act({
          phase: 'guard',
          eyes: e,
          services: { page, log, capture, press, releaseAim, hold, wasdToward, fight },
        })
      )
        continue;
      if (await levelExercises(e.level).act({ phase: 'death', eyes: e, services: { page, releaseAim, press, wasdToward, hold, log } }))
        continue;
      if (
        await levelExercises(e.level).act({
          phase: 'exercise',
          eyes: e,
          services: {
            page,
            target: interactTarget,
            releaseAim,
            press,
            hold,
            capture,
            nextPhase: () => (stairFrame++ % 12) / 12,
            log,
          },
        })
      )
        continue;
      const watchingEnding = endingPolicies(e.level).decide(e).watchingEnding;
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
      const consoleAction = endingPolicies(e.level).decide(e).consoleAction;
      const atRing = ringDist !== null && ringDist < (consoleAction ? 2 : 4);
      if (stuckSim > 20 && stuckWall > 20 && !watchingEnding) {
        const tag = `${key}|${atRing ? 'ring' : 'nav'}`;
        if (!stuckLogged.has(tag)) {
          stuckLogged.add(tag);
          await issue(
            'P2',
            atRing ? 'stuck-at-ring' : 'stuck-navigating',
            `${Math.round(stuckSim)} s without objective progress ${atRing ? `near the navigation target (${ringDist.toFixed(1)} m)` : `(target ${ringDist === null ? 'unknown' : ringDist.toFixed(1) + ' m'}, marker visible ${!!e.marker?.visible})`}; HUD: "${e.tracker}"`,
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
        const mandatory =
          !!navigationPolicies(e.level).decide(e, visibleOnly).stalledObjective || combatPolicies(e.level).status(e).mandatory;
        await issue(
          'P0',
          'cannot-finish',
          `Driver could not finish step ${e.step} ("${e.objective}") after ${Math.round(stuckSim)} s on it (${o.levelMinutes} min level cap: ${Date.now() > levelDeadline()}); ${o.noSkip || mandatory ? 'stopping without advancing the objective' : 'skipping it with the debug objective cheat'}`,
        );
        if (o.noSkip) {
          log({ abortedNoSkip: true, level: e.level, tick: e.tick, step: e.step });
          break;
        }
        const stalledObjective = navigationPolicies(e.level).decide(e, visibleOnly).stalledObjective;
        if (stalledObjective) {
          await issue('P0', stalledObjective.kind, stalledObjective.text);
          break;
        }
        // The L10 Mega is a mandatory kill. Completing its objective in debug mode
        // leaves the living boss active, so it kills the courier during the cure
        // step and the mission returns to mega forever. Fail this run explicitly.
        if (combatPolicies(e.level).status(e).mandatory) {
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

      if (await mounts.ride(e, ring, ringDist)) continue;
      // Cover visible walkers before advancing to the next retreat ring.
      if (e.player) {
        const groupTarget = navigationPolicies(e.level).decide(e, visibleOnly).groupTarget;
        const groupState = { navLog };
        const groupHandled = await navigationPolicies(e.level).act({
          phase: 'group',
          state: groupState,
          eyes: e,
          services: {
            page,
            ring,
            ringDist,
            observedSeconds: observed.seconds,
            groupTarget,
            nextPhase: () => (stairFrame++ % 12) / 12,
            frame: () => stairFrame,
            releaseAim,
            press,
            hold,
            log,
            wasdToward,
            assist,
          },
        });
        navLog = groupState.navLog;
        if (groupHandled) continue;
        if (groupTarget && !navigationPolicies(e.level).decide(e, visibleOnly).holdGroupMovement) {
          const screen = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), groupTarget);
          const sp = safe(screen.x, screen.y, e);
          await walkTowardScreenPoint(sp.x, sp.y);
          await hold(150);
          continue;
        }
      }
      if (
        await levelExercises(e.level).act({
          phase: 'exercise',
          eyes: e,
          services: {
            page,
            target: interactTarget,
            releaseAim,
            press,
            hold,
            capture,
            nextPhase: () => (stairFrame++ % 12) / 12,
            log,
          },
        })
      )
        continue;
      const interactionState = { lastE };
      const interactionHandled = await navigationPolicies(e.level).act({
        phase: 'interact',
        eyes: e,
        state: interactionState,
        services: { page, atRing, ranged, press, releaseAim, hold, log, goalScreen, wasdToward },
      });
      lastE = interactionState.lastE;
      if (interactionHandled) continue;
      if (await combat.retreat(e)) continue;
      // An E objective needs her inside its activation radius: walk in before fighting at its edge, then hold E there.
      const approachState = { lastE, navLog };
      const approached = await approachInteraction(approach, e, ring, ringDist, consoleAction, approachState, driverIo);
      ({ lastE, navLog } = approachState);
      if (approached) continue;
      const crowdWeapon = combatPolicies(e.level).observeEquipment(e, Date.now());
      const weapon =
        e.player &&
        combatPolicies(e.level).equipment({
          weapons: e.player.weapons,
          emptyWeapons: e.player.emptyWeapons,
          nearestEnemy: Math.min(Infinity, ...e.enemies.filter(b => b.drawn && b.hp > 0 && !b.corpse).map(b => b.d)),
          requested: o.weapon,
          crowd: crowdWeapon,
          closeThreat: e.enemies.some(b => b.drawn && b.hp > 0 && b.d < 6),
        });
      if (weapon && (await switchWeapon(switchGuard, e, weapon, driverIo))) continue;
      const marketEscape = navigationPolicies(e.level).decide(e, visibleOnly).routeBeforeCombat;
      const marketCrowd = marketEscape && e.enemies.filter(b => b.d < 4).length >= 3;
      if (
        await navigationPolicies(e.level).act({
          phase: 'pickup',
          eyes: e,
          state: { lastE },
          services: { page, atRing, ranged, releaseAim, press, wasdToward, hold, log, goalScreen },
        })
      )
        continue;
      const detourState = { aimHeld: combat.aimHeld, navLog };
      const detourHandled = await navigationPolicies(e.level).act({
        phase: 'detour',
        eyes: e,
        state: detourState,
        services: { page, ranged, travel: travelEscapeKeys, press, releaseAim, hold, assist, log, wasdToward },
      });
      ({ aimHeld: combat.aimHeld, navLog } = detourState);
      if (detourHandled) continue;
      // Keep the escape route in charge even between dense crowds. Chasing each
      // recovering straggler could pull the driver to the map edge indefinitely.
      if (!marketEscape && (await fight(e))) {
        await hold(120);
        continue;
      }
      if (await mounts.vehicleOrRemount(e, ring, ringDist, run)) continue;

      const routeState = { navPos, sideStep, navLog };
      const routeHandled = await navigationPolicies(e.level).act({
        phase: 'route',
        eyes: e,
        state: routeState,
        services: { page, visibleOnly, marketCrowd, run, assist, log, releaseAim, wasdToward, press, hold },
      });
      ({ navPos, sideStep, navLog } = routeState);
      if (routeHandled) continue;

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
      const movementState: MovementState = {
        ring,
        lastE,
        lastPos,
        navUntil,
        navAssist,
        navEpisodes,
        navLog,
        navPos,
        sideStep,
        unstickDir,
        lastClick,
        stairFrame,
      };
      await navigate(e, { atRing, ringDist, stuckSim, stuckWall }, movementState, {
        page,
        visibleOnly,
        run,
        lastProgress,
        goalScreen,
        levelSearch,
        navigationPolicies,
        press,
        releaseAim,
        safe,
        walkTowardScreenPoint,
        wasdToward,
        assist,
        log,
      });
      ({ ring, lastE, lastPos, navUntil, navAssist, navEpisodes, navLog, navPos, sideStep, unstickDir, lastClick, stairFrame } =
        movementState);
    }
    await press([]).catch(() => undefined);
    if (run && !run.finished) {
      const finalView = await see();
      run.wallSeconds = Math.round((Date.now() - wallStart) / 1000);
      run.simSeconds = Math.round((finalView.tick - tickStart) / 60);
      run.weaponsEnd = finalView.player?.weapons ?? [];
    }
    await writeSessionReports({ page, o, runs, issues, cpu, shaderGuard, cpuStartedAt, cpuNavigationStartMs, cueAudio, visibleOnly });
    return { runs, issues, yielded };
  } finally {
    stopBubbleTrace();
    await closeSessionObservers(page, context, o, visibleOnly, log);
  }
}

// CLI entry used by the browser-pool worker.
if (process.argv[1]?.endsWith('session.ts')) runSessionCli(runSession);
