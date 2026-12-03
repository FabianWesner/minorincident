/** Owns the L3 decisions and observations used by real-input playtest sessions. */
import type { Page } from 'playwright';
import type { Game } from '../../../../../src/game/Game';
import type { Eyes } from '../../../../playtest/eyes';

/** Captures the L3 armory and evacuation observations on their configured schedules. */
export async function captureScenes(
  eyes: Eyes,
  ctx: {
    page: Page;
    quality: string;
    l3ArmoryPhotos: Set<number>;
    l3EvacPhotos: Set<number>;
    capture: (name: string) => Promise<string>;
    log: (entry: object) => void;
    photoPresentation: () => Promise<object>;
  },
): Promise<void> {
  const { page, quality, l3ArmoryPhotos, l3EvacPhotos, capture, log, photoPresentation } = ctx;
  if (process.env.PLAYTEST_L3_ARMORY_CAPTURES === '1') {
    const sec = Math.floor(eyes.tick / 60);
    if (sec >= 1 && sec <= 14 && !l3ArmoryPhotos.has(sec)) {
      l3ArmoryPhotos.add(sec);
      const officers = await page.evaluate(() => {
        const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
          p = w.entities.get(1)!.transform;
        return [...w.entities.iterate()]
          .filter(e => e.id !== 1)
          .map(e => ({
            id: e.id,
            k: Object.keys(e)
              .filter(k => !['transform', 'health'].includes(k))
              .join(','),
            a: e.appearance?.asset,
            role: e.civilian?.ally?.role,
            x: +e.transform.x.toFixed(1),
            z: +e.transform.z.toFixed(1),
            hidden: !!e.hidden,
            d: +Math.hypot(e.transform.x - p.x, e.transform.z - p.z).toFixed(1),
          }))
          .filter(o => o.d < 8);
      });
      const file = await capture(`L3-armory-${quality}-s${sec}`);
      log({ l3ArmoryPhoto: { file, sec, officers } });
    }
  }
  if (process.env.PLAYTEST_L3_EVAC_CAPTURES === '1') {
    const s = await page.evaluate(() => {
      const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
        l = w.systems.missions?.state.l3;
      return l?.barrierClosedAt
        ? {
            tick: w.tick,
            since: (w.tick - l.barrierClosedAt) / 60,
            hidden: (l.evacIds ?? []).filter(id => w.entities.get(id)?.hidden).length,
            total: l.evacIds?.length ?? 0,
          }
        : null;
    });
    if (s)
      for (const seconds of [2, 8, 14])
        if (s.since >= seconds && !l3EvacPhotos.has(seconds)) {
          l3EvacPhotos.add(seconds);
          const file = await capture(`L3-evac-${quality}-plus${seconds}s`);
          log({ l3EvacPhoto: { file, requestedSeconds: seconds, ...s, ...(await photoPresentation()) } });
        }
  }
}

/** Keeps moving toward the checkpoint while covering threats. */
export const coverDistance = (e: Eyes): number | undefined => (e.step === 'checkpoint' ? 12 : undefined);

/** Selects the armory and checkpoint threat audit capture moments. */
export const threatCapture = (eyes: Eyes): boolean =>
  (eyes.step === 'armory' && ((eyes.distance !== null && eyes.distance <= 2) || /Hold still or press E/.test(eyes.objective))) ||
  (['defend', 'checkpoint'].includes(eyes.step ?? '') && eyes.enemies.some(e => e.drawn && e.hp > 0 && e.d < 6));

/** Keeps the armory and evacuation capture schedule within this session. */
export function createCaptures(): import('../../../../playtest/capture-context').LevelCaptures {
  const l3ArmoryPhotos = new Set<number>(),
    l3EvacPhotos = new Set<number>();
  return {
    async observe(phase, eyes, ctx) {
      if (phase === 'before') await captureScenes(eyes, { ...ctx, l3ArmoryPhotos, l3EvacPhotos });
      return false;
    },
  };
}
