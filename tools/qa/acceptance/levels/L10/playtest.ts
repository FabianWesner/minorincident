/** Owns the L10 decisions and observations used by real-input playtest sessions. */
import { rocketAimPoint } from '../../../../playtest/combat';
import assert from 'node:assert/strict';
import { campaignEndingComplete } from './startup';
import { campaignEndingWaiting } from '../../../../playtest/startup';
import { cure } from '../../../../../src/levels/L10/district';
import { dodgeWalkKeys, markerWalkKeys } from '../../../../playtest/input';
import type { Page } from 'playwright';
import type { Game } from '../../../../../src/game/Game';
import type { Body, Eyes } from '../../../../playtest/eyes';

/** Expands ranged target acquisition during the finale's hold and boss fight. */
export const combatReach = (eyes: Eyes, ranged: boolean): number | undefined =>
  (eyes.step === 'mega' || eyes.step === 'hold') && ranged ? 30 : undefined;

/** Handles low-health recovery and close melee pressure while travelling through the finale. */
export async function fightTravel(
  e: Eyes,
  threat: Body,
  now: number,
  ctx: {
    page: Page;
    state: { aimHeld: number | null; lastCrowdKick: number };
    ranged: RegExp;
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    wasdToward: (eyes: Eyes, x: number, y: number) => string[];
    travelEscapeKeys: (eyes: Eyes, body: Body) => Promise<string[]>;
    log: (entry: object) => void;
  },
): Promise<boolean> {
  const { page, state, ranged, releaseAim, press, wasdToward, travelEscapeKeys, log } = ctx;
  const l10FarmThreats =
    e.player && e.step !== 'mega' && e.step !== 'hold' ? e.enemies.filter(b => b.drawn && b.hp > 0 && !b.corpse && b.d < 6) : [];
  if (e.player && e.step !== 'mega' && e.step !== 'hold' && e.player.hp / e.player.max < 0.65 && l10FarmThreats.length >= 2) {
    const kit = e.healthKits?.slice().sort((a, b) => a.d - b.d)[0] ?? null;
    await releaseAim();
    state.aimHeld = null;
    if (kit) {
      const points = await page.evaluate(
        ({ p, goal }) => {
          const a = window.__SS__!,
            w = (window.__SCENE__ as unknown as { game: Game }).game.world;
          const out = { ...goal };
          window.__SS__!.steering.route(
            w.systems.infected!.nav.forPlayer(0.45),
            p,
            goal,
            { path: [], goal: -1, pathIndex: 0 },
            0.45,
            out,
            Infinity,
            true,
          );
          return [a.input.project(p, 'player'), a.input.project(out, 'player')];
        },
        { p: e.player, goal: kit },
      );
      await press(wasdToward(e, e.view.w / 2 + points[1].x - points[0].x, e.view.h / 2 + points[1].y - points[0].y));
      if (now - state.lastCrowdKick > 1500) {
        state.lastCrowdKick = now;
        log({ l10FarmMedkit: e.tick, hp: e.player.hp, threats: l10FarmThreats.length, goal: kit });
      }
    } else {
      await press(await travelEscapeKeys(e, threat));
      if (now - state.lastCrowdKick > 1500) {
        state.lastCrowdKick = now;
        log({ l10FarmKite: e.tick, hp: e.player.hp, threats: l10FarmThreats.length, enemy: threat.id });
      }
    }
    await page.mouse.move(threat.aim.x, threat.aim.y);
    if (state.aimHeld === null) await page.mouse.down();
    state.aimHeld = threat.id;
    return true;
  }
  if (
    e.player &&
    !['mega', 'hold', 'release', 'epilogue'].includes(e.step ?? '') &&
    !ranged.test(e.player.current ?? '') &&
    threat.d < 2.6
  ) {
    // Axe travel must create space before damage accumulates, including one
    // fast contact. Standing to swing lets the following crowd surround us.
    await press(await travelEscapeKeys(e, threat));
    await page.mouse.move(threat.aim.x, threat.aim.y);
    if (state.aimHeld === null) await page.mouse.down();
    state.aimHeld = threat.id;
    return true;
  }
  return false;
}

/** Steers toward the route while making space from a close threat. */
export async function travelEscapeKeys(
  e: Eyes,
  threat: Body,
  destination: { x: number; z: number } | null,
  ctx: {
    page: Page;
    awayKeys: (eyes: Eyes, threat: Body) => string[];
    nextPhase: () => number;
  },
): Promise<string[]> {
  const { page, awayKeys, nextPhase } = ctx;
  if (!e.player || !destination) return awayKeys(e, threat);
  const p = e.player;
  // Keep the map route in charge while making space. Purely fleeing the
  // nearest contact drifts into corn rows and never reaches the next pickup.
  const points = await page.evaluate(
    ({ p, goal }) => {
      const a = window.__SS__!,
        w = (window.__SCENE__ as unknown as { game: Game }).game.world;
      const out = { ...goal },
        radius = w.entities.get(1)!.combat?.radius ?? 0.3;
      if (
        !window.__SS__!.steering.route(
          w.systems.infected!.nav.forPlayer(radius),
          p,
          goal,
          { path: [], goal: -1, pathIndex: 0 },
          radius,
          out,
          Infinity,
          true,
        )
      )
        return null;
      const length = Math.hypot(out.x - p.x, out.z - p.z) || 1;
      return [
        a.input.project(p, 'player'),
        a.input.project({ x: p.x + ((out.x - p.x) / length) * 3, z: p.z + ((out.z - p.z) / length) * 3 }, 'player'),
      ];
    },
    { p, goal: destination },
  );
  return points ? markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, nextPhase()) : awayKeys(e, threat);
}

/** Saves a live finale resume through the production pause settings. */
export async function saveYield(page: Page, quality: 'low' | 'high', log: (entry: object) => void): Promise<void> {
  await page.keyboard.press('Escape');
  await page.getByTestId('pause-settings').click();
  await page.getByTestId('setting-quality').selectOption(quality);
  await page.getByTestId('settings-back').click();
  log({ productionResumeSave: await page.evaluate(() => window.__SS__!.campaign.state()?.levelResume?.current.tick) });
}

/** Exercises pulling the finale boss away from the arena console with physical movement. */
export async function pullAway(
  e: Eyes,
  ctx: {
    page: Page;
    state: { pullAway: boolean };
    cureConsole: { x: number; z: number } | null;
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
    nextPhase: () => number;
    log: (entry: object) => void;
  },
): Promise<boolean> {
  const { page, state, cureConsole, releaseAim, press, hold, nextPhase, log } = ctx;
  if (state.pullAway && e.step === 'mega' && e.player && cureConsole) {
    const goal = { x: cureConsole.x - 110, z: cureConsole.z, y: e.player.y };
    await releaseAim();
    if (Math.hypot(e.player.x - goal.x, e.player.z - goal.z) < 3) {
      state.pullAway = false;
      await press([]);
      log({ fixture: 'l10-arena-pull-complete', tick: e.tick, player: e.player, goal });
    } else {
      const screen = await page.evaluate(
        ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
        { p: e.player, goal },
      );
      await press(markerWalkKeys(screen[1].x - screen[0].x, screen[1].y - screen[0].y, nextPhase()));
    }
    await hold(150);
    return true;
  }
  return false;
}

/** Exercises one mortal retry using visible threats and physical movement. */
export async function exerciseDeath(
  e: Eyes,
  ctx: {
    page: Page;
    state: { enabled: boolean; mortal: boolean };
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    wasdToward: (eyes: Eyes, x: number, y: number) => string[];
    hold: (ms: number) => Promise<unknown>;
    log: (entry: object) => void;
  },
): Promise<boolean> {
  const { page, state, releaseAim, press, wasdToward, hold, log } = ctx;
  if (state.enabled && e.player && e.step === 'mega') {
    const deaths = await page.evaluate(() => window.__SS__!.missions.state()!.stats.deaths);
    if (deaths === 0) {
      if (!state.mortal) {
        await page.evaluate(() => window.__SS__!.cheats.god(false));
        state.mortal = true;
      }
      await releaseAim();
      const threat = e.enemies.find(body => body.drawn && body.hp > 0 && !body.corpse);
      await press(threat && threat.d > 1.3 ? wasdToward(e, threat.screen.x, threat.screen.y) : []);
      log({ fixture: 'l10-mortal-checkpoint-death', tick: e.tick, hp: e.player.hp, target: threat?.id });
      await hold(250);
      return true;
    }
    state.enabled = false;
    await page.evaluate(() => window.__SS__!.cheats.god(true));
    log({ fixture: 'l10-mortal-checkpoint-restored', tick: e.tick, deaths, player: e.player });
  }

  return false;
}

/** Walks the gun-platform and console placement diagnostic using physical input. */
export async function consoleWalk(
  e: Eyes,
  ctx: {
    page: Page;
    state: { index: number };
    cureConsole: { x: number; z: number } | null;
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
    capture: (name: string) => Promise<string>;
    log: (entry: object) => void;
  },
): Promise<boolean> {
  const { page, state, cureConsole, releaseAim, press, hold, capture, log } = ctx;
  if (state.index >= 0 && e.step === 'release' && e.player) {
    // Placement diagnostic: walk up the visible gun stair, across its deck,
    // and off the corner toward the console. All movement remains WASD.
    const console = cureConsole;
    if (console) {
      const points = [
        [1.5, -6],
        [-0.2, -6],
        [-4.5, -6],
        [-4.5, -4.7],
        [0, 0],
        [-1.5, 3],
        [3, 3],
        [2, 0],
      ];
      const point = points[state.index];
      if (point) {
        const goal = { x: console.x - 2 + point[0], z: console.z + point[1], y: e.player.y };
        await releaseAim();
        const distance = Math.hypot(e.player.x - goal.x, e.player.z - goal.z);
        const groundedBesideConsole = state.index === 4 && distance < 1.5 && e.player.y < 1.2;
        if (distance < 0.35 || groundedBesideConsole) {
          if (state.index === 2 && e.player.y < 3.5) throw new Error('Console placement diagnostic did not climb the gun platform');
          log({ fixture: 'l10-console-walk-point', point: state.index++, groundedBesideConsole, player: e.player, tick: e.tick });
          await press([]);
        } else {
          const screen = await page.evaluate(
            ({ p, goal, approach }) => {
              const a = window.__SS__!,
                out = { ...goal };
              if (approach)
                a.steering.route(
                  (window.__SCENE__ as unknown as { game: Game }).game.world.systems.infected!.nav.forPlayer(0.45),
                  p,
                  goal,
                  { path: [], goal: -1, pathIndex: 0 },
                  0.45,
                  out,
                  20000,
                  true,
                );
              return [a.input.project(p, 'player'), a.input.project(out, 'player')];
            },
            { p: e.player, goal, approach: state.index === 0 },
          );
          await press(dodgeWalkKeys(screen[1].x - screen[0].x, screen[1].y - screen[0].y));
        }
        await hold(50);
        return true;
      }
      log({ fixture: 'l10-console-walk-finished', player: e.player, tick: e.tick });
      await capture('L10-console-walk-finished');
      state.index = -1;
    }
  }
  return false;
}

/** Activates the cure console with a fresh physical interaction press. */
export async function interactConsole(
  e: Eyes,
  ctx: {
    page: Page;
    atRing: boolean;
    state: { lastE: number };
    press: (keys: string[]) => Promise<void>;
    releaseAim: () => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
    log: (entry: object) => void;
  },
): Promise<boolean> {
  const { page, atRing, state, press, releaseAim, hold, log } = ctx;
  // The explicit console action takes priority over nearby combat. Charge and
  // release require a fresh E press, which a held attack must not starve.
  if (
    (e.prompt.includes('console action') || (e.step === 'release' && atRing && /Release the cure/.test(e.objective))) &&
    Date.now() - state.lastE > 2500
  ) {
    state.lastE = Date.now();
    await press([]);
    await releaseAim();
    await page.keyboard.down('KeyE');
    await hold(1400);
    await page.keyboard.up('KeyE');
    log({ prompt: e.prompt, tick: e.tick });
    return true;
  }
  return false;
}

/** Approaches visible level pickups using physical movement. */
export async function collectPickup(
  e: Eyes,
  ctx: {
    ranged: RegExp;
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    wasdToward: (eyes: Eyes, x: number, y: number) => string[];
    hold: (ms: number) => Promise<unknown>;
  },
): Promise<boolean> {
  const { ranged, releaseAim, press, wasdToward, hold } = ctx;
  // During L10 travel, collect a visible carried weapon before the next crowd.
  // Pickups require physical approach; no rack entitlement or world state is written.
  const l10Gun =
    e.player && !['hold', 'mega', 'release', 'epilogue'].includes(e.step ?? '')
      ? e.weaponPickups?.find(pickup => ranged.test(pickup.action) && !e.player!.weapons.includes(pickup.action))
      : undefined;
  if (l10Gun && !e.enemies.some(body => body.drawn && body.hp > 0 && !body.corpse && body.d < 2)) {
    await releaseAim();
    await press(wasdToward(e, l10Gun.screen.x, l10Gun.screen.y));
    await hold(150);
    return true;
  }
  const l10Kit = e.player && e.player.hp < e.player.max * 0.65 ? e.healthKits?.slice().sort((a, b) => a.d - b.d)[0] : undefined;
  if (l10Kit && !e.enemies.some(body => body.drawn && body.hp > 0 && !body.corpse && body.d < 3)) {
    await releaseAim();
    await press(wasdToward(e, l10Kit.screen.x, l10Kit.screen.y));
    await hold(150);
    return true;
  }
  return false;
}

/** Routes to the farmhouse rifle while covering nearby threats. */
export async function farmhouseDetour(
  e: Eyes,
  ctx: {
    page: Page;
    ranged: RegExp;
    state: { aimHeld: number | null; navLog: number };
    travel: (eyes: Eyes, body: Body, goal: { x: number; y: number; z: number }) => Promise<string[]>;
    press: (keys: string[]) => Promise<void>;
    releaseAim: () => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
    assist: (what: string, data?: object) => void;
  },
): Promise<boolean> {
  const { page, ranged, state, travel: travelEscapeKeys, press, releaseAim, hold, assist } = ctx;
  const rifleAt = cure.anchors['farmhouse-rifle'];
  if (e.player && e.step === 'farmstead' && !e.player.weapons.some(id => ranged.test(id)) && Math.abs(e.player.x - rifleAt[0]) < 180) {
    const goal = { x: rifleAt[0], y: e.player.y, z: rifleAt[1] };
    const threat = e.enemies.find(body => body.drawn && body.hp > 0 && !body.corpse);
    const keys = await travelEscapeKeys(e, threat ?? ({ screen: { x: e.view.w / 2, y: e.view.h / 2 } } as Body), goal);
    await press(keys);
    if (threat && threat.d < 3) {
      await page.mouse.move(threat.aim.x, threat.aim.y);
      if (state.aimHeld === null) await page.mouse.down();
      state.aimHeld = threat.id;
    } else {
      await releaseAim();
      state.aimHeld = null;
    }
    if (Date.now() - state.navLog > 3000) {
      state.navLog = Date.now();
      assist('L10 farmhouse map detour', { goal, input: 'physical WASD + mouse; read-only navigation' });
    }
    await hold(150);
    return true;
  }
  return false;
}

/** Waits for the finale credits and verifies completion before ending the session. */
export async function finishCampaign(
  e: Eyes,
  ctx: {
    page: Page;
    run: { finished: boolean };
    press: (keys: string[]) => Promise<void>;
    releaseAim: () => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
    finishLevel: (eyes: Eyes) => Promise<void>;
    log: (entry: object) => void;
  },
): Promise<'waiting' | 'done' | undefined> {
  const { page, run, press, releaseAim, hold, finishLevel, log } = ctx;
  if (e.phase === 'progression' && e.step === null) {
    const ending = await page.evaluate(() => {
      const m = window.__SS__!.missions.state()!;
      return {
        level: m.id,
        phase: m.phase,
        creditsFinished: !!m.states['credits-finished'],
        endingPhase: m.epilogue?.phase ?? null,
        completedLevels: window.__SS__!.campaign.state()?.completedLevels ?? 0,
      };
    });
    if (!campaignEndingComplete(ending) && campaignEndingWaiting(ending.endingPhase)) {
      // The scripted epilogue and credits are timed mission phases, not a
      // result screen that should be clicked through or reported as stuck.

      await press([]);
      await releaseAim();
      await hold(200);
      return 'waiting';
    }
    assert.ok(campaignEndingComplete(ending), `L10 left play without completed credits: ${JSON.stringify(ending)}`);
    await press([]);
    await releaseAim();
    if (!run.finished) await finishLevel(e);
    log({ done: e.level, ending });
    return 'done';
  }

  return undefined;
}

/** Captures the actual crossing handover and identifies timed finale screens. */
export async function captureHandoverFrom(previous: string, page: Page, capture: (name: string) => Promise<string>): Promise<void> {
  if (previous !== 'L9') return;
  await page.evaluate(async () => {
    const a = window.__SS__!;
    a.camera.follow();
    a.camera.zoom(1.5);
    await a.screenshotReady();
  });
  await capture('L9-L10-actual-handover-high-z1.5');
}
export const endingScreen = (e: Eyes): boolean => e.phase === 'progression' && e.ending;
export const watchingEnding = (e: Eyes): boolean => e.ending || /Watch the cure spread|Minor Incident/.test(e.objective);
export const consoleAction = (e: Eyes): boolean => e.step === 'hold' || e.step === 'release';

/** Captures the visible epilogue title and credits without interacting with them. */
export async function captureEnding(
  e: Eyes,
  ctx: {
    page: Page;
    state: { creditsVisibleAt: number };
    endingShots: Set<string>;
    log: (entry: object) => void;
    capture: (name: string) => Promise<string>;
  },
): Promise<void> {
  const { page, state, endingShots, log, capture } = ctx;
  // Evidence only: capture the player-visible title and credits without input.
  if (e.ending) {
    const card = await page.evaluate(() => {
      const title = document.querySelector<HTMLElement>('[data-testid=epilogue-title]');
      const roll = document.querySelector<HTMLElement>('.credits-roll');
      return roll?.getClientRects().length
        ? { kind: 'credits', text: roll.innerText }
        : title?.getClientRects().length
          ? { kind: 'title', text: title.innerText }
          : null;
    });
    if (card) {
      if (card.kind === 'credits') state.creditsVisibleAt ||= Date.now();
      const key = card.kind === 'credits' && Date.now() - state.creditsVisibleAt >= 5000 ? 'credits-roll' : card.kind;
      if (!endingShots.has(key)) {
        endingShots.add(key);
        log({ visibleEndingCard: card, tick: e.tick });
        await capture(`L10-ending-${key}`);
      }
    }
  }
}

/** Keeps moving while firing during the finale approach. */
export const coverDistance = (e: Eyes): number | undefined => (!['hold', 'mega', 'epilogue'].includes(e.step ?? '') ? 1.2 : undefined);

/** Enables travel recovery while the finale is outside the arena fight. */
export async function recoverCoverTravel(
  e: Eyes,
  now: number,
  ring: { x: number; z: number } | null,
  state: { navPos: { x: number; z: number; wall: number } },
  releaseAim: () => Promise<void>,
): Promise<boolean> {
  if (
    ['hold', 'mega', 'epilogue'].includes(e.step ?? '') ||
    !e.player ||
    !ring ||
    Math.hypot(ring.x - e.player.x, ring.z - e.player.z) <= 1.2
  )
    return false;
  if (Math.hypot(e.player.x - state.navPos.x, e.player.z - state.navPos.z) > 0.6)
    state.navPos = { x: e.player.x, z: e.player.z, wall: now };
  if (now - state.navPos.wall <= 3000) return false;
  await releaseAim();
  return true;
}

/** Dodges finale attacks while maintaining physical mouse aim. */
export async function dodgeFinale(
  e: Eyes,
  threat: Body,
  now: number,
  ctx: {
    page: Page;
    cureConsole: { x: number; z: number } | null;
    state: {
      dodgePosition: { x: number; z: number; at: number };
      dodgeDetourUntil: number;
      dodgeDetourKeys: string[];
      dodgeAttempt: number;
      aimHeld: number | null;
      lastCrowdKick: number;
    };
    press: (keys: string[]) => Promise<void>;
    log: (entry: object) => void;
  },
): Promise<boolean> {
  const { page, cureConsole, state, press, log } = ctx;
  const defending = e.step === 'mega' || (e.step === 'hold' && /Charge \d+\/60/.test(e.objective));
  const dodge = e.player && finaleDodgeGoal(defending ? e.step : null, e.player, cureConsole, threat);
  if (dodge && e.player) {
    const points = await page.evaluate(
      ({ p, goal, enemy }) => {
        const a = window.__SS__!;
        return [a.input.project(p, 'player'), a.input.project(goal, 'destination'), a.input.project(enemy, 'destination')];
      },
      {
        p: e.player,
        goal: dodge,
        enemy: e.player.current === 'weapon.rocket-launcher' ? rocketAimPoint(e.player, threat) : { x: threat.x, z: threat.z },
      },
    );
    const dx = points[1].x - points[0].x,
      dy = points[1].y - points[0].y;
    if (Math.hypot(e.player.x - state.dodgePosition.x, e.player.z - state.dodgePosition.z) > 0.8)
      state.dodgePosition = { x: e.player.x, z: e.player.z, at: now };
    if (now > state.dodgeDetourUntil && now - state.dodgePosition.at > 800) {
      state.dodgeDetourKeys = dodgeWalkKeys(dx, dy, ++state.dodgeAttempt);
      state.dodgeDetourUntil = now + 1800;
      state.dodgePosition.at = now;
    }
    const keys = now < state.dodgeDetourUntil ? state.dodgeDetourKeys : dodgeWalkKeys(dx, dy);
    // Space auto-aims along the movement cone. During a retreat that can
    // shoot away from the visible boss; aim and hold the physical mouse.
    await press(keys);
    await page.mouse.move(points[2].x, points[2].y);
    if (state.aimHeld === null) await page.mouse.down();
    state.aimHeld = threat.id;
    if (now - state.lastCrowdKick > 1500) {
      state.lastCrowdKick = now;
      log({ visibleFinaleDodge: e.tick, keys, enemy: threat.id, recovery: now < state.dodgeDetourUntil });
    }
    return true;
  }
  return false;
}

/** Remembers the visible console landmark and restores it after a checkpoint resume. */
export async function consoleLandmark(
  e: Eyes,
  ctx: {
    page: Page;
    ring: { x: number; z: number } | null;
    state: { console: { x: number; z: number } | null };
    run: { assists: number };
    assist: (what: string, data?: object) => void;
  },
): Promise<void> {
  const { page, ring, state, run, assist } = ctx;
  if (e.step === 'hold' && ring) state.console = { x: ring.x, z: ring.z };
  if (['mega', 'release'].includes(e.step ?? '') && !state.console) {
    const console = await page.evaluate(
      () => (window.__SCENE__ as unknown as { game: Game }).game.world.systems.missions!.def.anchors['cure-console'],
    );
    state.console = { x: console.x, z: console.z };
    run.assists++;
    assist('L10 remembered arena landmark after resume', { ...state.console, input: 'physical WASD; read-only map landmark' });
  }
}

/** The finale boss must be defeated before the cure objective can proceed. */
export const mandatoryBoss = (e: Eyes): boolean => e.step === 'mega';

/** Visible-only finale runs recover toward the displayed marker. */
export const visibleMarkerRecovery = (visibleOnly: boolean): boolean => visibleOnly;

/** Reports the finale boss proximity band only during its objective. */
export const progressBand = (e: Eyes): Eyes['megaBand'] | null => (e.step === 'mega' ? e.megaBand : null);

/** Holds the optional death exercise state for this playtest session. */
export function createDeathExercise() {
  const state = { enabled: process.env.PLAYTEST_L10_DIE_ONCE === '1', mortal: false };
  return (eyes: Eyes, ctx: Omit<Parameters<typeof exerciseDeath>[1], 'state'>) => exerciseDeath(eyes, { ...ctx, state });
}

/** Keeps the optional arena movement exercises within this session. */
export function createMovementExercises() {
  const pullState = { pullAway: process.env.PLAYTEST_L10_PULL_AWAY === '1' };
  const walkState = { index: process.env.PLAYTEST_L10_CONSOLE_WALK === '1' ? 0 : -1 };
  return {
    pullAway: (eyes: Eyes, ctx: Omit<Parameters<typeof pullAway>[1], 'state'>) => pullAway(eyes, { ...ctx, state: pullState }),
    consoleWalk: (eyes: Eyes, ctx: Omit<Parameters<typeof consoleWalk>[1], 'state'>) => consoleWalk(eyes, { ...ctx, state: walkState }),
  };
}

/** Prioritizes the visible Mega Alpha during its mandatory objective. */
export const priorityThreat = (eyes: Eyes, visible: readonly Body[]): Body | undefined =>
  eyes.step === 'mega' ? visible.find(enemy => enemy.max >= 1000) : undefined;

/** A defensive walking goal derived from visible courier, console and enemy positions. */
export function finaleDodgeGoal(
  step: string | null,
  player: { x: number; z: number },
  console: { x: number; z: number } | null,
  enemy: { x: number; z: number; d: number },
): { x: number; z: number } | null {
  if ((step !== 'hold' && step !== 'mega') || enemy.d > 12) return null;
  const angle = Math.atan2(player.z - enemy.z, player.x - enemy.x);
  const goals = [angle, angle + Math.PI / 2, angle - Math.PI / 2].map(a => ({
    x: player.x + Math.cos(a) * 8,
    z: player.z + Math.sin(a) * 8,
  }));
  // The completed-charge HUD calls the courier back to the dispersal arena.
  // Keep defensive movement inside its apron too, rather than continuously
  // retreating down the road while that visible instruction is on screen.
  // A menu resume that has not observed the console still uses visible space.
  if (!console) return step === 'mega' ? goals[0] : null;
  return goals.find(g => Math.hypot(g.x - console.x, g.z - console.z) < (step === 'mega' ? 33 : 23)) ?? console;
}
