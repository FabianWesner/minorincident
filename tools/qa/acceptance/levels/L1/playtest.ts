/** Owns the L1 decisions and observations used by real-input playtest sessions. */
import type { Game } from '../../../../../src/game/Game';
import type { Page } from 'playwright';
import type { Body, Eyes } from '../../../../playtest/eyes';

/** Moves and attacks toward the L1 escape objective while respecting navigation recovery. */
export async function fightEscape(
  e: Eyes,
  ctx: {
    page: Page;
    threat: Body;
    ring: { x: number; z: number } | null;
    now: number;
    navUntil: number;
    state: { navPos: { x: number; z: number; wall: number }; aimHeld: number | null; lastCrowdKick: number };
    releaseAim: () => Promise<void>;
    goalScreen: (eyes: Eyes) => Promise<{ x: number; y: number } | null>;
    wasdToward: (eyes: Eyes, x: number, y: number) => string[];
    press: (keys: string[]) => Promise<void>;
    log: (entry: object) => void;
  },
): Promise<boolean | undefined> {
  const { page, threat, ring, now, navUntil, state, releaseAim, goalScreen, wasdToward, press, log } = ctx;
  // L1 asks the courier to escape, not clear recovering street crowds.
  // Keep physical movement toward the displayed destination while swinging.
  if ((e.step === 'weapon' || e.step === 'firestation') && e.player && ring) {
    if (Math.hypot(e.player.x - state.navPos.x, e.player.z - state.navPos.z) > 0.6)
      state.navPos = { x: e.player.x, z: e.player.z, wall: now };
    // A close infected must not bypass the normal WASD navigation recovery
    // forever. The zoom-0.5 station run held KeyA against a bollard for 90 s.
    // Yield to the existing route/side-step path until physical movement resumes.
    if (now < navUntil || now - state.navPos.wall > 3000) {
      await releaseAim();
      state.aimHeld = null;
      return false;
    }
    const goal = await goalScreen(e);
    if (goal) {
      const keys = wasdToward(e, goal.x, goal.y);
      await press(keys);
      await page.mouse.move(threat.aim.x, threat.aim.y);
      if (state.aimHeld === null) await page.mouse.down();
      state.aimHeld = threat.id;
      if (now - state.lastCrowdKick > 1500) {
        state.lastCrowdKick = now;
        log({ movingEscape: e.tick, keys, enemy: threat.id, input: 'physical WASD + mouse toward the visible objective' });
      }
      return true;
    }
  }
  return undefined;
}

/** Captures the pickup and delivery handover until the observed beat completes. */
export async function captureHandover(
  eyes: Eyes,
  ctx: {
    page: Page;
    handoversCaptured: Set<string>;
    press: (keys: string[]) => Promise<void>;
    releaseAim: () => Promise<void>;
    capture: (name: string) => Promise<string>;
    log: (entry: object) => void;
    photoPresentation: () => Promise<object>;
    hold: (ms: number) => Promise<unknown>;
  },
): Promise<boolean> {
  const { page, handoversCaptured, press, releaseAim, capture, log, photoPresentation, hold } = ctx;
  if (process.env.PLAYTEST_L1_HANDOVERS === '1' && eyes.phase === 'playing' && !eyes.loading) {
    const beat = await page.evaluate(() => {
      const beat = window.__SS__!.missions.state()?.l1?.beat;
      return beat && ['pickup', 'handover'].includes(beat.id) ? { id: beat.id, actor: beat.actor } : null;
    });
    if (beat && !handoversCaptured.has(beat.id)) {
      handoversCaptured.add(beat.id);
      await press([]);
      await releaseAim();
      let previous = '',
        lastPhoto = -Infinity,
        completed = 0;
      for (let sample = 0; sample < 50; sample++) {
        const state = await page.evaluate(({ id, actor }) => {
          const game = (window.__SCENE__ as unknown as { game: Game }).game,
            world = game.world;
          const l1 = world.systems.missions!.state.l1!,
            entity = world.entities.get(actor);
          return {
            tick: world.tick,
            beat: id,
            actor,
            carrying: l1.carrying,
            delivered: l1.delivered,
            activeBeat: l1.beat?.id ?? null,
            done: id === 'pickup' ? !l1.clerkId : l1.delivered,
            entity: entity ? { hidden: entity.hidden, at: { ...entity.transform }, story: entity.civilian?.story ?? null } : null,
            drawn: window.__SS__!.crowdFigures().find(figure => figure.id === actor)?.drawn ?? false,
            doors: [...world.doors.opened.keys()],
          };
        }, beat);
        log({ handoverSample: state });
        const key = JSON.stringify([
          state.entity?.hidden,
          state.entity?.story?.clip,
          state.entity?.story?.prop,
          state.carrying,
          state.done,
          state.doors,
        ]);
        if (key !== previous || state.tick - lastPhoto >= 60) {
          const file = await capture(`L1-${beat.id}-burst-t${state.tick}`);
          log({ handoverPhoto: { file, ...state, ...(await photoPresentation()) } });
          previous = key;
          lastPhoto = state.tick;
        }
        completed = state.done ? completed + 1 : 0;
        if (completed >= 3) break;
        await hold(300);
      }
      return true;
    }
  }
  return false;
}

/** Keeps the handover burst schedule within this session. */
export function createCaptures(): import('../../../../playtest/capture-context').LevelCaptures {
  const handoversCaptured = new Set<string>();
  return {
    async observe(phase, eyes, ctx) {
      return phase === 'middle' ? captureHandover(eyes, { ...ctx, handoversCaptured }) : false;
    },
  };
}
