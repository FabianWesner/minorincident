import { browserLookConfig } from './level-scripts';
/** Owns observation refreshes and capture schedules for the real-input browser session. */
import type { Page } from 'playwright';
import type { Game } from '../../src/game/Game';
import type { SessionOptions } from './types';
import { look, type Eyes } from './eyes';
import { observeWithin } from './startup';
import { createLevelCaptures, observeLevelAudits, levelScript } from './level-scripts';
interface ObservationContext {
  page: Page;
  o: SessionOptions;
  noFrameTiming: boolean;
  capture(name: string): Promise<string>;
  log(entry: object): void;
  photoPresentation(): Promise<object>;
  press(keys: string[]): Promise<void>;
  releaseAim(): Promise<void>;
  onEyes(eyes: Eyes): void;
}
const hold = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export function createSessionObserver(ctx: ObservationContext) {
  const threatCaptured = new Set<string>();
  const acceptanceCaptured = new Set<string>();
  const acceptanceStarts = new Map<string, number>();
  let acceptanceTick = -Infinity;
  const levelCaptures = createLevelCaptures();
  const escortAlarms = new Set<string>();
  const see = async () => {
    const { page, o, noFrameTiming, capture, log, photoPresentation, press, releaseAim, onEyes } = ctx;
    let eyes: Eyes;
    await observeLevelAudits(page);
    eyes = await observeWithin(page.evaluate(look, browserLookConfig));
    onEyes(eyes);
    const captureContext = {
      page,
      quality: o.quality,
      zoom: o.zoom,
      captureZooms: o.captureZooms,
      capture,
      log,
      photoPresentation,
      press,
      releaseAim,
      hold,
    };
    await levelCaptures(eyes.level).observe('before', eyes, captureContext);
    if (process.env.PLAYTEST_COMPANION_TRACE === '1' && eyes.phase === 'playing' && !eyes.loading) {
      const alarm = await page.evaluate(() => {
        const g = (window.__SCENE__ as unknown as { game: Game }).game;
        const a = window.__playtestCompanion(g.world).alarm;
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
    if (await levelCaptures(eyes.level).observe('middle', eyes, captureContext)) {
      eyes = await observeWithin(page.evaluate(look, browserLookConfig));
      onEyes(eyes);
    }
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
        eyes = await observeWithin(page.evaluate(look, browserLookConfig));
        onEyes(eyes);
      }
    }
    if (
      process.env.PLAYTEST_THREAT_AUDIT === '1' &&
      !eyes.loading &&
      eyes.phase === 'playing' &&
      eyes.player &&
      eyes.level &&
      !threatCaptured.has(`${eyes.level}-${eyes.step}`) &&
      levelScript(eyes.level).lifecycle.describe(eyes).threatCapture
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
      eyes = await observeWithin(page.evaluate(look, browserLookConfig));
      onEyes(eyes);
    }
    await levelCaptures(eyes.level).observe('after', eyes, captureContext);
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
  return see;
}
