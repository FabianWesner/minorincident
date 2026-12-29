/** Owns the L4 decisions and observations used by real-input playtest sessions. */
import type { Page } from 'playwright';
import type { Body, Eyes } from '../../../../playtest/eyes';

/** Handles the L4 hold and retreat combat decisions using the session's physical input operations. */
export async function fightHold(
  e: Eyes,
  ctx: {
    page: Page;
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    keysDown: Set<string>;
    wasdToward: (eyes: Eyes, x: number, y: number) => string[];
    aimMounted: (eyes: Eyes, target: Body, keys: string[]) => Promise<void>;
  },
): Promise<boolean | undefined> {
  // The siren starts a pursuit. Stopping to duel each new arrival here pins the
  // courier at the retry point, even when the street to the key is clear.
  if (e.step === 'key' || e.step === 'hide') {
    await ctx.releaseAim();
    return false;
  }
  if (e.step === 'siren') await ctx.page.mouse.click(e.view.w / 2, e.view.h / 2);
  return undefined;
}

/** Projects the retreat route pin to a short visible piece of street. */
export async function routeScreen(e: Eyes, page: Page): Promise<{ x: number; y: number } | null> {
  if (e.step !== 'hide' || !e.route || !e.player) return null;
  return page.evaluate(
    ({ p, route }) => {
      const scale = Math.min(1, 4 / (Math.hypot(route.dx, route.dz) || 1));
      return window.__SS__!.input.project({ x: p.x + route.dx * scale, z: p.z + route.dz * scale }, 'player');
    },
    { p: e.player, route: e.route },
  );
}

/** Captures the L4 corpse route and detail views at the configured checkpoints. */
export async function captureCorpses(
  eyes: Eyes,
  ctx: {
    page: Page;
    zoom: number;
    corpseCaptured: Set<string>;
    press: (keys: string[]) => Promise<void>;
    releaseAim: () => Promise<void>;
    capture: (name: string) => Promise<string>;
    log: (entry: object) => void;
    photoPresentation: () => Promise<object>;
  },
): Promise<void> {
  const { page, zoom, corpseCaptured, press, releaseAim, capture, log, photoPresentation } = ctx;
  if (process.env.PLAYTEST_L4_CORPSE_CAPTURES === '1' && eyes.phase === 'playing' && !eyes.loading && !eyes.menu) {
    const sample = await page.evaluate(() => {
      const g = window.__SCENE__!.game,
        state = g.world.systems.missions!.state.l4!;
      const records = (
        window as unknown as {
          __acceptanceInputLedger: {
            level: string;
            l4CorpseVertices?: { worst: { x: number; y: number; z: number; topM: number } | null }[];
          }[];
        }
      ).__acceptanceInputLedger;
      return {
        tick: g.world.tick,
        phase: state.phase,
        warSeconds: state.warAt ? (g.world.tick - state.warAt) / 60 : 0,
        latest: [...records]
          .reverse()
          .find(r => r.level === 'L4')
          ?.l4CorpseVertices?.at(-1),
      };
    });
    const key = sample.phase === 'cellar' ? 'cellar' : sample.warSeconds >= 120 ? 'war120' : null;
    if (key && !corpseCaptured.has(key)) {
      corpseCaptured.add(key);
      await press([]);
      await releaseAim();
      await page.evaluate(() => window.__SS__!.pause());
      try {
        for (const zoom of [0.5, 1.5]) {
          await page.evaluate(async zoom => {
            const a = window.__SS__!,
              g = window.__SCENE__!.game;
            a.camera.follow();
            a.camera.zoom(zoom);
            g.view.view.update(g.world.entities.get(1)!.transform, 1);
            await a.screenshotReady();
          }, zoom);
          const file = await capture(`L4-corpse-${key}-z${zoom}-route`);
          log({ l4CorpsePhoto: { file, ...sample, ...(await photoPresentation()) } });
          if (sample.latest?.worst) {
            await page.evaluate(
              async ({ p, zoom }) => {
                window.__SS__!.camera.cinematic(
                  { position: [p.x + 15 * zoom, p.y + 19 * zoom, p.z + 15 * zoom], target: [p.x, p.y, p.z] },
                  true,
                );
                await window.__SS__!.screenshotReady();
              },
              { p: sample.latest.worst, zoom },
            );
            const file = await capture(`L4-corpse-${key}-z${zoom}-heap`);
            log({ l4CorpsePhoto: { file, detailOnly: true, ...sample, ...(await photoPresentation()) } });
          }
        }
      } finally {
        await page.evaluate(async zoom => {
          const a = window.__SS__!,
            g = window.__SCENE__!.game;
          a.camera.follow();
          a.camera.zoom(zoom);
          g.view.view.update(g.world.entities.get(1)!.transform, 1);
          await a.screenshotReady();
          a.resume();
        }, zoom);
      }
    }
  }
}

/** Uses the visible route bearing to recover the retreat path. */
export const visibleRouteGoal = (e: Eyes): { x: number; z: number } | null =>
  e.step === 'hide' && e.route && e.player ? { x: e.player.x + e.route.dx, z: e.player.z + e.route.dz } : null;

/** Selects the hold threat audit capture moment. */
export const threatCapture = (eyes: Eyes): boolean =>
  (eyes.step === 'key' || eyes.step === 'siren') && eyes.enemies.filter(e => e.drawn && e.hp > 0 && e.d < 6).length >= 3;

/** Keeps corpse-photo scheduling within this session. */
export function createCaptures(): import('../../../../playtest/capture-context').LevelCaptures {
  const corpseCaptured = new Set<string>();
  return {
    async observe(phase, eyes, ctx) {
      if (phase === 'middle') await captureCorpses(eyes, { ...ctx, corpseCaptured });
      return false;
    },
  };
}
